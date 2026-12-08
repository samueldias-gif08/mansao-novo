import asyncio
import json
import time
import unittest
from unittest.mock import patch

from websockets.asyncio.client import connect
from websockets.asyncio.server import serve
from websockets.exceptions import InvalidStatus

from online_engine import Motor
from online_server import ELENCO, RedeJogo, RECONEXAO


async def esperar(ws, tipo, condicao=lambda d: True):
    async with asyncio.timeout(15):
        while True:
            d = json.loads(await ws.recv())
            if d.get("tipo") == tipo and condicao(d):
                return d


async def enviar(ws, tipo, **dados):
    await ws.send(json.dumps({"tipo": tipo, **dados}))


class OnlineTeste(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.motor = Motor()
        self.rede = RedeJogo(self.motor)
        self.ws = await serve(self.rede.conexao, "127.0.0.1", 0, origins=["http://127.0.0.1:8000"])
        self.url = f"ws://127.0.0.1:{self.ws.sockets[0].getsockname()[1]}"
        self.relogio = asyncio.create_task(self.rede.relogio())
        self.clientes = []

    async def asyncTearDown(self):
        self.relogio.cancel()
        await asyncio.gather(self.relogio, return_exceptions=True)
        for cliente in self.clientes:
            await cliente.close()
        self.ws.close()
        await self.ws.wait_closed()

    async def abrir(self, nome, token=None):
        ws = await connect(self.url, origin="http://127.0.0.1:8000", max_queue=None)
        self.clientes.append(ws)
        await enviar(ws, "ola", versao=1, token=token, perfil={"nome": nome, "retrato": "p1"},
                     mapas=["arena1.png"])
        return ws, await esperar(ws, "sessao")

    async def test_convites_validacao_reconexao_e_abandono(self):
        with patch("online_server.secrets.randbelow", side_effect=[0, 0, 7, 8]):
            a, sa = await self.abrir("A")
            b, sb = await self.abrir("B")
            c, _ = await self.abrir("C")
        self.assertEqual(sa["codigo"], "000000")
        self.assertEqual(sb["codigo"], "000007")
        with self.assertRaises(InvalidStatus):
            await connect(self.url, origin="https://origem-nao-autorizada.invalid")
        await enviar(a, "convidar", codigo=sa["codigo"])
        await esperar(a, "erro", lambda d: "inválido" in d["texto"])
        await enviar(b, "convidar", codigo=sa["codigo"])
        await esperar(a, "convite")
        await enviar(a, "aceitar")
        sala = await esperar(a, "sala")
        self.assertEqual(sala["slot"], 0)
        self.assertEqual((await esperar(b, "sala"))["slot"], 1)
        await enviar(c, "convidar", codigo=sa["codigo"])
        await esperar(c, "erro", lambda d: "indisponível" in d["texto"])
        await enviar(c, "escolher", personagem="paper", confirmar=True)
        await esperar(c, "erro", lambda d: "não está" in d["texto"])
        await enviar(b, "escolher", personagem="tesoura", confirmar=True)
        await esperar(a, "sala", lambda s: s["confirmados"] == [False, True])
        await enviar(a, "escolher", personagem="tesoura", confirmar=True)
        sala = await esperar(a, "sala", lambda s: s["fase"] == "carregando")
        partida = sala["partida"]
        await enviar(a, "pronto", partida=partida)
        await esperar(a, "sala", lambda s: s["carregados"] == [True, False])
        await enviar(b, "pronto", partida=partida)
        await esperar(a, "sala", lambda s: s["fase"] == "luta")
        await enviar(a, "entrada", partida=partida, seq=1, segurar=4096, pulsos=0)
        await esperar(a, "erro", lambda d: "Comando inválido" in d["texto"])
        await enviar(a, "estado", hp=999999, vencedor=0)
        await esperar(a, "erro")
        await enviar(a, "entrada", partida=partida, seq=2, segurar=2, pulsos=0)
        await enviar(a, "entrada", partida=partida, seq=1, segurar=1, pulsos=0)
        quadro = await esperar(a, "quadros", lambda d: d["estado"]["quadro"] > 112)
        self.assertEqual(quadro["estado"]["p1"][4], 92)
        self.assertGreater(quadro["estado"]["p1"][0], 570)
        await enviar(a, "pausar", partida=partida)
        pausa = await esperar(a, "sala", lambda s: s["pausadoPor"] == 0)
        await esperar(b, "sala", lambda s: s["pausadoPor"] == 0)
        sala_pausada = self.rede.sessoes[sa["token"]].sala
        estado_pausado = sala_pausada.estado.copy()
        await enviar(b, "entrada", partida=partida, seq=1, segurar=1, pulsos=1 << 4)
        await asyncio.sleep(0.12)
        self.assertEqual(len(sala_pausada.historico), pausa["quadroAtual"])
        self.assertEqual(sala_pausada.estado, estado_pausado)
        self.assertEqual(sala_pausada.comandos, [[0, 0], [0, 0]])
        await enviar(a, "retomar", partida=partida)
        await esperar(b, "sala", lambda s: s["pausadoPor"] is None)
        await esperar(a, "quadros", lambda d: d["total"] > pausa["quadroAtual"])
        await b.close()
        await esperar(a, "sala", lambda s: not s["conectados"][1])
        b, retorno = await self.abrir("B", sb["token"])
        self.assertEqual(retorno["codigo"], sb["codigo"])
        await esperar(a, "sala", lambda s: all(s["conectados"]))
        await enviar(b, "historico", partida=partida, quadro=0)
        self.assertTrue((await esperar(b, "quadros", lambda d: d["base"] == 0))["frames"])
        sala_real = self.rede.sessoes[sa["token"]].sala
        await self.rede.resultado(sala_real, 0, "combate")
        await esperar(a, "sala", lambda s: s["fase"] == "resultado")
        await enviar(a, "voto", opcao="revanche")
        await esperar(b, "sala", lambda s: s["votos"] == ["revanche", None])
        await enviar(b, "voto", opcao="revanche")
        revanche = await esperar(a, "sala", lambda s: s["fase"] == "carregando")
        self.assertNotEqual(revanche["partida"], partida)
        self.assertEqual(revanche["escolhas"], ["tesoura", "tesoura"])
        await self.rede.resultado(sala_real, 1, "combate")
        await enviar(a, "voto", opcao="trocar")
        await enviar(b, "voto", opcao="trocar")
        selecao = await esperar(a, "sala", lambda s: s["fase"] == "selecao")
        self.assertEqual(selecao["id"], revanche["id"])
        self.assertEqual(selecao["confirmados"], [False, False])
        await enviar(a, "escolher", personagem="p1", confirmar=True)
        await enviar(b, "escolher", personagem="p2", confirmar=True)
        await esperar(a, "sala", lambda s: s["fase"] == "carregando")
        await b.close()
        await esperar(a, "sala", lambda s: not s["conectados"][1])
        self.rede.sessoes[sb["token"]].desde = time.monotonic() - RECONEXAO - 1
        resultado = await esperar(a, "sala", lambda s: s["fase"] == "resultado")
        self.assertEqual((resultado["resultado"]["vencedor"], resultado["resultado"]["motivo"]),
                         (0, "abandono"))

    async def test_motor_com_elenco_e_comandos_reproduziveis(self):
        for i, personagem in enumerate(sorted(ELENCO)):
            par = [personagem, personagem]
            ids = [f"teste-{i}-{j}" for j in (0, 1)]
            for id in ids:
                await self.motor.consultar({"tipo": "criar", "id": id, "personagens": par, "semente": 123})
            # Percurso, aproximação e rotação de todos os comandos de ataque.
            entradas = [[[2, 0], [1, 0]]] * 155
            entradas += [[[0, 1 << tecla], [512, 0]] for tecla in (4, 5, 6, 7, 8, 10)
                         for _ in range(32)]
            r1, r2 = [await self.motor.consultar({"tipo": "passo", "id": id, "frames": entradas})
                      for id in ids]
            self.assertEqual(r1, r2, personagem)
            self.assertNotEqual(r1["estado"]["p1"][0], 548, personagem)
            for id in ids:
                await self.motor.consultar({"tipo": "remover", "id": id})

    async def test_motor_conclui_partida_por_combate(self):
        id = "resultado-oficial"
        await self.motor.consultar({"tipo": "criar", "id": id,
                                    "personagens": ["tesoura", "p1"], "semente": 40})
        for _ in range(65):
            frames = [[[0, 64], [0, 0]]] + [[[0, 0], [0, 0]]] * 59
            r = await self.motor.consultar({"tipo": "passo", "id": id, "frames": frames})
            if r["estado"]["vencedor"]:
                break
        self.assertEqual(r["estado"]["vencedor"], "p1")
        self.assertGreater(r["estado"]["dano"][1], 100)
        self.assertEqual(r["estado"]["dano"][0], 0)
