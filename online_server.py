"""Servidor WebSocket e relógio oficial das partidas."""
import asyncio
import json
import os
from pathlib import Path
import re
import secrets
import time
from dataclasses import dataclass, field

from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed
from online_engine import Motor

ROOT = Path(__file__).resolve().parent
VERSAO = 1
RECONEXAO = 30
EXPIRA_CONVITE = 20
PASSO = 1 / 60
MAX_QUADROS = 60 * 20 * 60
MASCARA_SEGURAR = 0x20F
MASCARA_PULSOS = 0x7FF
ELENCO = frozenset(json.loads((ROOT / "assets/manifest.json").read_text(encoding="utf8"))["players"])


class RegraOnline(Exception):
    pass


async def enviar(ws, mensagem):
    if ws is None:
        return
    try:
        await asyncio.wait_for(ws.send(json.dumps(mensagem, separators=(",", ":"))), 1)
    except (ConnectionClosed, TimeoutError):
        await ws.close()


@dataclass(eq=False)
class Sessao:
    token: str
    codigo: str
    ws: object
    nome: str = "Jogador"
    retrato: str = "p1"
    mapas: set = field(default_factory=set)
    sala: object = None
    convite: object = None
    desde: float | None = None
    ultimo_convite: float = -100
    ultimo_pulso: float = field(default_factory=time.monotonic)

    def publico(self):
        return {"nome": self.nome, "retrato": self.retrato, "codigo": self.codigo}


@dataclass(eq=False)
class Sala:
    id: str
    dupla: tuple
    fase: str = "selecao"
    escolhas: list = field(default_factory=lambda: ["p1", "p2"])
    suportes: list = field(default_factory=lambda: [None, None])
    confirmados: list = field(default_factory=lambda: [False, False])
    carregados: list = field(default_factory=lambda: [False, False])
    votos: list = field(default_factory=lambda: [None, None])
    comandos: list = field(default_factory=lambda: [[0, 0], [0, 0]])
    seq: list = field(default_factory=lambda: [-1, -1])
    historico: list = field(default_factory=list)
    partida: str = ""
    mapa: str | None = None
    semente: int = 0
    inicio: float = 0
    proximo: float = 0
    estado: dict | None = None
    pausado_por: int | None = None
    resultado: dict | None = None
    alterada: float = field(default_factory=time.monotonic)

    def limpa_comandos(self):
        self.comandos = [[0, 0], [0, 0]]

    def mensagem(self, jogador):
        return {
            "tipo": "sala", "id": self.id, "partida": self.partida, "slot": self.dupla.index(jogador),
            "jogadores": [p.publico() for p in self.dupla], "conectados": [p.ws is not None for p in self.dupla],
            "fase": self.fase, "escolhas": self.escolhas, "suportes": self.suportes, "confirmados": self.confirmados,
            "carregados": self.carregados, "votos": self.votos, "mapa": self.mapa,
            "semente": self.semente, "inicio": self.inicio, "resultado": self.resultado,
            "pausadoPor": self.pausado_por,
            "ultimoSeq": self.seq[self.dupla.index(jogador)], "quadroAtual": len(self.historico),
        }


class RedeJogo:
    def __init__(self, motor):
        self.motor = motor
        self.sessoes = {}
        self.codigos = {}
        self.usados = set()
        self.salas = {}

    def codigo(self):
        if len(self.usados) == 1_000_000:
            raise RegraOnline("Servidor sem códigos disponíveis.")
        while True:
            codigo = f"{secrets.randbelow(1_000_000):06d}"
            if codigo not in self.usados:
                self.usados.add(codigo)
                return codigo

    async def atualizar_sala(self, sala):
        await asyncio.gather(*(enviar(p.ws, sala.mensagem(p)) for p in sala.dupla))

    async def mensagem(self, jogador, texto):
        await enviar(jogador.ws, {"tipo": "mensagem", "texto": texto})

    def atualizar_perfil(self, sessao, dados):
        if not isinstance(dados, dict):
            raise RegraOnline("Perfil inválido.")
        nome, retrato = dados.get("nome"), dados.get("retrato")
        if not isinstance(nome, str) or not isinstance(retrato, str) or retrato not in ELENCO:
            raise RegraOnline("Perfil inválido.")
        sessao.nome = "".join(c for c in nome if c.isprintable()).strip()[:20] or "Jogador"
        sessao.retrato = retrato

    async def entrar(self, ws, dados):
        if not isinstance(dados, dict) or dados.get("tipo") != "ola" or dados.get("versao") != VERSAO:
            raise RegraOnline("Versão incompatível. Atualize o jogo.")
        token = dados.get("token")
        sessao = self.sessoes.get(token) if isinstance(token, str) else None
        if sessao and sessao.desde is not None and time.monotonic() - sessao.desde >= RECONEXAO:
            sessao = None
        if not sessao:
            if len(self.sessoes) >= 500:
                raise RegraOnline("Servidor cheio.")
            sessao = Sessao(secrets.token_urlsafe(32), self.codigo(), ws)
            self.atualizar_perfil(sessao, dados.get("perfil") or {})
            mapas = dados.get("mapas")
            if isinstance(mapas, list):
                sessao.mapas = {m for m in mapas[:100] if isinstance(m, str) and
                                re.fullmatch(r"[\w.-]{1,100}", m)}
            self.sessoes[sessao.token] = sessao
            self.codigos[sessao.codigo] = sessao
        else:
            anterior = sessao.ws
            sessao.ws = ws
            sessao.desde = None
            sessao.ultimo_pulso = time.monotonic()
            if anterior and anterior is not ws:
                await anterior.close(code=4001, reason="Sessão transferida")
        await enviar(ws, {"tipo": "sessao", "token": sessao.token, "codigo": sessao.codigo})
        if sessao.sala:
            sala = sessao.sala
            if sala.fase == "carregando" and all(sala.carregados) and all(p.ws for p in sala.dupla):
                await self.iniciar(sala)
            else:
                await self.atualizar_sala(sala)
        return sessao

    async def cancelar_convite(self, jogador, texto=None):
        convite = jogador.convite
        if convite:
            origem, destino, _ = convite
            origem.convite = destino.convite = None
            if texto:
                await asyncio.gather(*(self.mensagem(p, texto) for p in (origem, destino)))
            await enviar(destino.ws, {"tipo": "fechar_convite"})

    async def convidar(self, origem, codigo):
        agora = time.monotonic()
        if not isinstance(codigo, str) or not re.fullmatch(r"[0-9]{6}", codigo) or codigo == origem.codigo:
            raise RegraOnline("Código inválido ou igual ao seu.")
        if origem.sala or origem.convite or agora - origem.ultimo_convite < 3:
            raise RegraOnline("Aguarde antes de enviar outro convite.")
        origem.ultimo_convite = agora
        destino = self.codigos.get(codigo)
        if not destino or not destino.ws:
            raise RegraOnline("Jogador offline ou código expirado.")
        if destino.sala or destino.convite:
            raise RegraOnline("Jogador indisponível.")
        origem.convite = destino.convite = (origem, destino, agora + EXPIRA_CONVITE)
        await enviar(destino.ws, {"tipo": "convite", "jogador": origem.publico(), "expira": EXPIRA_CONVITE})
        await self.mensagem(origem, "Jogador encontrado. Aguardando resposta.")

    async def responder(self, jogador, aceitar):
        convite = jogador.convite
        if not convite or convite[1] is not jogador:
            raise RegraOnline("Convite indisponível.")
        origem, destino, limite = convite
        if time.monotonic() >= limite or not origem.ws:
            await self.cancelar_convite(jogador, "Convite expirado.")
            return
        if not aceitar:
            await self.cancelar_convite(jogador, "Convite recusado.")
            return
        origem.convite = destino.convite = None
        sala = Sala(secrets.token_urlsafe(16), (destino, origem))
        origem.sala = destino.sala = sala
        self.salas[sala.id] = sala
        await self.atualizar_sala(sala)

    async def preparar(self, sala):
        sala.fase = "carregando"
        sala.alterada = time.monotonic()
        sala.partida = secrets.token_urlsafe(12)
        sala.semente = secrets.randbits(32)
        mapas = sorted(sala.dupla[0].mapas & sala.dupla[1].mapas)
        sala.mapa = secrets.choice(mapas) if mapas else None
        sala.historico.clear()
        sala.carregados = [False, False]
        sala.votos = [None, None]
        sala.resultado = None
        sala.estado = None
        sala.pausado_por = None
        sala.inicio = 0
        sala.seq = [-1, -1]
        sala.limpa_comandos()
        await self.atualizar_sala(sala)

    async def iniciar(self, sala):
        sala.fase = "iniciando"
        try:
            resposta = await self.motor.consultar({"tipo": "criar", "id": sala.partida,
                "personagens": sala.escolhas, "suportes": sala.suportes, "semente": sala.semente})
        except (RuntimeError, TimeoutError, ValueError, OSError):
            await self.encerrar_sala(sala, "Motor de combate indisponível.")
            return
        if sala.id not in self.salas:
            await self.motor.consultar({"tipo": "remover", "id": sala.partida})
            return
        sala.estado = resposta["estado"]
        sala.inicio = time.time() * 1000 + 6000
        sala.proximo = time.monotonic() + 6
        sala.fase = "luta"
        await self.atualizar_sala(sala)

    async def resultado(self, sala, vencedor, motivo):
        sala.fase = "resultado"
        sala.alterada = time.monotonic()
        sala.resultado = {"vencedor": vencedor, "motivo": motivo, "estado": sala.estado}
        await self.atualizar_sala(sala)
        if sala.partida:
            await self.motor.consultar({"tipo": "remover", "id": sala.partida})

    async def encerrar_sala(self, sala, texto):
        self.salas.pop(sala.id, None)
        for p in sala.dupla:
            if p.sala is sala:
                p.sala = None
        await asyncio.gather(*(enviar(p.ws, {"tipo": "sala_encerrada", "texto": texto}) for p in sala.dupla))
        if sala.partida:
            await self.motor.consultar({"tipo": "remover", "id": sala.partida})

    async def tratar(self, jogador, d):
        if not isinstance(d, dict):
            raise RegraOnline("Mensagem inválida.")
        tipo = d.get("tipo")
        if tipo == "ping":
            jogador.ultimo_pulso = time.monotonic()
            await enviar(jogador.ws, {"tipo": "pong", "id": d.get("id"), "agora": time.time() * 1000})
            return
        if tipo == "perfil":
            self.atualizar_perfil(jogador, d)
            if jogador.sala:
                await self.atualizar_sala(jogador.sala)
            return
        if tipo == "convidar":
            await self.convidar(jogador, d.get("codigo"))
            return
        if tipo in ("aceitar", "recusar"):
            await self.responder(jogador, tipo == "aceitar")
            return
        sala = jogador.sala
        if not sala:
            raise RegraOnline("Você não está em uma sala.")
        i = sala.dupla.index(jogador)
        if tipo == "sair":
            if sala.fase == "luta" and all(p.ws for p in sala.dupla):
                await self.resultado(sala, 1 - i, "abandono")
                await jogador.ws.close()
            else:
                await self.encerrar_sala(sala, "Sala encerrada.")
        elif tipo == "escolher" and sala.fase == "selecao" and not sala.confirmados[i]:
            escolha = d.get("personagem")
            if not isinstance(escolha, str) or escolha not in ELENCO:
                raise RegraOnline("Personagem inválido.")
            suporte = d.get("suporte")
            if suporte is not None and (suporte not in ("brenda", "luciano")
                    or escolha not in ("duda", "samuel", "ize") or d.get("confirmar") is not True):
                raise RegraOnline("Suporte inválido.")
            sala.escolhas[i] = escolha
            sala.suportes[i] = suporte
            if d.get("confirmar") is True:
                sala.confirmados[i] = True
            if all(sala.confirmados):
                await self.preparar(sala)
            else:
                await self.atualizar_sala(sala)
        elif tipo == "pronto" and sala.fase == "carregando" and d.get("partida") == sala.partida:
            sala.carregados[i] = True
            if all(sala.carregados) and all(p.ws for p in sala.dupla):
                await self.iniciar(sala)
            else:
                await self.atualizar_sala(sala)
        elif tipo in ("pausar", "retomar") and sala.fase == "luta" and d.get("partida") == sala.partida:
            if tipo == "pausar":
                if sala.pausado_por is not None or not sala.historico or sala.estado.get("fase") == "fim":
                    return
                sala.pausado_por = i
            else:
                if sala.pausado_por is None:
                    return
                sala.pausado_por = None
                sala.proximo = time.monotonic() + PASSO
            sala.limpa_comandos()
            await self.atualizar_sala(sala)
        elif tipo == "entrada" and sala.fase == "luta" and d.get("partida") == sala.partida:
            seq, segurar, pulsos = d.get("seq"), d.get("segurar"), d.get("pulsos")
            if (type(seq) is not int or not 0 <= seq < 2**31 or
                type(segurar) is not int or segurar < 0 or segurar & ~MASCARA_SEGURAR or
                type(pulsos) is not int or not 0 <= pulsos <= MASCARA_PULSOS):
                raise RegraOnline("Comando inválido.")
            if seq > sala.seq[i] and sala.pausado_por is None and all(p.ws for p in sala.dupla):
                sala.seq[i] = seq
                sala.comandos[i][0] = segurar
                sala.comandos[i][1] |= pulsos
        elif tipo == "historico" and sala.partida and d.get("partida") == sala.partida:
            base = d.get("quadro")
            if type(base) is not int or not 0 <= base <= len(sala.historico):
                raise RegraOnline("Posição de sincronização inválida.")
            await enviar(jogador.ws, {"tipo": "quadros", "partida": sala.partida, "base": base,
                         "frames": sala.historico[base:base + 300], "estado": sala.estado,
                         "total": len(sala.historico)})
        elif tipo == "voto" and sala.fase == "resultado":
            voto = d.get("opcao")
            if voto not in ("revanche", "trocar"):
                raise RegraOnline("Opção inválida.")
            sala.votos[i] = voto
            if sala.votos == ["revanche", "revanche"]:
                await self.preparar(sala)
            elif sala.votos == ["trocar", "trocar"]:
                sala.fase = "selecao"
                sala.partida = ""
                sala.confirmados = [False, False]
                sala.suportes = [None, None]
                sala.resultado = None
                sala.votos = [None, None]
                sala.alterada = time.monotonic()
                await self.atualizar_sala(sala)
            else:
                await self.atualizar_sala(sala)
        elif tipo != "entrada":
            raise RegraOnline("Ação indisponível nesta fase.")

    async def conexao(self, ws):
        jogador = None
        try:
            dados = json.loads(await asyncio.wait_for(ws.recv(), 5))
            jogador = await self.entrar(ws, dados)
            limite = time.monotonic()
            contagem = 0
            async for texto in ws:
                if jogador.ws is not ws:
                    break
                agora = time.monotonic()
                if agora >= limite + 1:
                    limite, contagem = agora, 0
                contagem += 1
                if contagem > 100:
                    await ws.close(code=1008, reason="Frequência excessiva")
                    break
                try:
                    await self.tratar(jogador, json.loads(texto))
                except (json.JSONDecodeError, RegraOnline) as erro:
                    await enviar(ws, {"tipo": "erro", "texto": str(erro)})
        except (json.JSONDecodeError, RegraOnline, TimeoutError, ConnectionClosed) as erro:
            if isinstance(erro, RegraOnline):
                await enviar(ws, {"tipo": "erro", "texto": str(erro)})
        finally:
            if jogador and jogador.ws is ws:
                jogador.ws = None
                jogador.desde = time.monotonic()
                await self.cancelar_convite(jogador, "Jogador desconectado.")
                if jogador.sala:
                    jogador.sala.limpa_comandos()
                    await self.atualizar_sala(jogador.sala)

    async def rodada(self, sala, agora):
        if sala.pausado_por is not None:
            return
        if not all(p.ws for p in sala.dupla):
            sala.proximo = agora + PASSO
            return
        if agora < sala.proximo:
            return
        n = min(6, 1 + int((agora - sala.proximo) / PASSO))
        base = len(sala.historico)
        if base + n >= MAX_QUADROS:
            await self.resultado(sala, None, "limite")
            return
        comandos = [c.copy() for c in sala.comandos]
        sala.comandos[0][1] = sala.comandos[1][1] = 0
        restantes = [[c[0], 0] for c in comandos]
        try:
            resposta = await self.motor.consultar({"tipo": "passo", "id": sala.partida,
                "frames": [comandos] + [restantes] * (n - 1)})
        except (RuntimeError, TimeoutError, ValueError, OSError):
            await self.encerrar_sala(sala, "Motor de combate indisponível.")
            return
        if sala.fase != "luta" or sala.id not in self.salas:
            return
        sala.proximo += n * PASSO
        sala.estado = resposta["estado"]
        frames = resposta["aplicados"]
        sala.historico.extend(frames)
        await asyncio.gather(*(enviar(p.ws, {"tipo": "quadros", "partida": sala.partida,
            "base": base, "frames": frames, "estado": sala.estado, "total": len(sala.historico)})
            for p in sala.dupla))
        if sala.estado["vencedor"]:
            await self.resultado(sala, 0 if sala.estado["vencedor"] == "p1" else 1, "combate")

    async def relogio(self):
        manutencao = 0
        while True:
            agora = time.monotonic()
            if agora > manutencao:
                manutencao = agora + 1
                await self.expirar(agora)
            ativas = [s for s in self.salas.values() if s.fase == "luta"]
            if ativas:
                await asyncio.gather(*(self.rodada(sala, agora) for sala in ativas))
            await asyncio.sleep(0.025)

    async def expirar(self, agora):
        for p in list(self.sessoes.values()):
            if p.ws and agora - p.ultimo_pulso > 20:
                await p.ws.close(code=4000, reason="Sem sinal do cliente")
            if p.convite and agora > p.convite[2]:
                await self.cancelar_convite(p, "Convite expirado.")
            if p.desde is not None and agora - p.desde >= RECONEXAO:
                sala = p.sala
                if sala:
                    op = sala.dupla[1 - sala.dupla.index(p)]
                    if op.ws and sala.fase in ("luta", "carregando", "iniciando"):
                        await self.resultado(sala, sala.dupla.index(op), "abandono")
                    if op.ws and sala.fase == "resultado":
                        p.sala = None
                    else:
                        await self.encerrar_sala(sala, "Jogador desconectado.")
                self.codigos.pop(p.codigo, None)
                self.sessoes.pop(p.token, None)
        for sala in list(self.salas.values()):
            if sala.fase != "luta" and agora - sala.alterada > 300:
                await self.encerrar_sala(sala, "Sala expirada.")


async def principal():
    rede = RedeJogo(Motor())
    origens = os.getenv("ONLINE_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000"
        ",http://localhost:5500,http://127.0.0.1:5500").split(",")
    host, porta = os.getenv("ONLINE_HOST", "127.0.0.1"), int(os.getenv("PORT", "8765"))
    async with serve(rede.conexao, host, porta, origins=[o.strip() for o in origens if o.strip()],
                     max_size=8192, max_queue=16, ping_interval=8, ping_timeout=8):
        print(f"Servidor online ativo em {host}:{porta}", flush=True)
        await rede.relogio()


if __name__ == "__main__":
    try:
        asyncio.run(principal())
    except KeyboardInterrupt:
        pass
