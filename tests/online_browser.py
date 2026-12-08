"""Dois processos Chrome independentes e um backend WebSocket real já iniciado."""
import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
import json
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlopen

from websockets.asyncio.client import connect


def exigir(teste, mensagem):
    if not teste:
        raise AssertionError(mensagem)
    print("OK", mensagem, flush=True)


class Navegador:
    def __init__(self, ws):
        self.ws = ws
        self.id = 0

    async def avaliar(self, codigo):
        self.id += 1
        await self.ws.send(json.dumps({"id": self.id, "method": "Runtime.evaluate",
            "params": {"expression": codigo, "awaitPromise": True, "returnByValue": True}}))
        while True:
            msg = json.loads(await asyncio.wait_for(self.ws.recv(), 10))
            if msg.get("id") == self.id:
                resposta = msg.get("result", {})
                if resposta.get("exceptionDetails"):
                    raise AssertionError(resposta["result"].get("description"))
                return resposta.get("result", {}).get("value")

    async def esperar(self, codigo, tempo=18):
        async with asyncio.timeout(tempo):
            while not (res := await self.avaliar(codigo)):
                await asyncio.sleep(0.08)
            return res

    async def executar(self, codigo):
        return await self.avaliar("cliente.eval(" + json.dumps(codigo) + ")")


@asynccontextmanager
async def navegador(url):
    chrome = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as pasta:
        proc = subprocess.Popen([chrome, "--headless", "--disable-gpu", "--remote-debugging-port=0",
            "--no-first-run", "--disable-background-timer-throttling", "--user-data-dir=" + pasta, url],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            porta = Path(pasta) / "DevToolsActivePort"
            async with asyncio.timeout(12):
                while not porta.exists():
                    await asyncio.sleep(0.1)
            numero = porta.read_text().splitlines()[0]
            with urlopen(f"http://127.0.0.1:{numero}/json/list", timeout=5) as resp:
                abas = json.load(resp)
            async with connect(next(a["webSocketDebuggerUrl"] for a in abas if a["type"] == "page"),
                               max_size=4_000_000) as ws:
                nav = Navegador(ws)
                await nav.esperar('document.querySelector("#resultado")?.textContent === "Pronto"', 50)
                yield nav
        finally:
            proc.terminate()
            proc.wait()


async def teste():
    url = os.getenv("ONLINE_TEST_URL", "http://127.0.0.1:8000/tests/online.html")
    async with AsyncExitStack() as stack:
        a = await stack.enter_async_context(navegador(url))
        b = await stack.enter_async_context(navegador(url))
        for nav in (a, b):
            servidor = json.dumps(os.getenv("ONLINE_TEST_SERVER", "ws://127.0.0.1:8765"))
            await nav.executar(f"window.MANSAO_ONLINE_URL = {servidor}; jogoTeste._abrirOnline(false); true")
            await nav.esperar("Boolean(cliente.jogoTeste.online?.codigo)")
        codigo = await a.executar("jogoTeste.online.codigo")
        exigir(len(codigo) == 6 and codigo != await b.executar("jogoTeste.online.codigo"),
               "sessões independentes com códigos únicos")
        await a.executar("""let nome = document.querySelector("#online-nome");
            nome.value = "A <teste>"; nome.dispatchEvent(new Event("input"));
            document.querySelector("#online-grade button:nth-child(2)").click(); true""")
        perfil = await a.executar("JSON.parse(localStorage.getItem('mansao-perfil'))")
        exigir(perfil["nome"] == "A <teste>" and perfil["retrato"] == "p2", "nome e retrato persistidos")
        await b.executar(f"""document.querySelector('#online-digitos').value = {json.dumps(codigo)};
            document.querySelector('#online-conectar').requestSubmit(); true""")
        await a.esperar('!cliente.document.querySelector("#online-convite").hidden')
        await a.executar("document.querySelector('#online-recusar').click(); true")
        await b.esperar('cliente.document.querySelector("#online-mensagem").textContent.includes("recusado")')
        await asyncio.sleep(3.1)
        await b.executar("document.querySelector('#online-conectar').requestSubmit(); true")
        await a.esperar('!cliente.document.querySelector("#online-convite").hidden')
        await a.executar("document.querySelector('#online-aceitar').click(); true")
        for nav in (a, b):
            await nav.esperar('cliente.jogoTeste.tela === "select"')
            await nav.executar("jogoTeste.online.escolher(false, PERSONAGENS.indexOf('tesoura')); true")
        await a.esperar('cliente.jogoTeste.online.sala.escolhas.every(p=>p==="tesoura")')
        for nav in (a, b):
            await nav.executar("document.querySelector('#online-confirmar').click(); true")
        for nav in (a, b):
            await nav.esperar('cliente.jogoTeste.tela === "vs"')
        for nav in (a, b):
            await nav.esperar('cliente.jogoTeste.faseRound === "lutando" && cliente.jogoTeste.online.sim?.quadro > 100')
        exigir(await a.executar("jogoTeste.online.slot") == "p1" and
               await b.executar("jogoTeste.online.slot") == "p2", "VS e início com os lados corretos")
        await a.executar("window.dispatchEvent(new KeyboardEvent('keydown', {code:'Escape'})); true")
        for nav in (a, b):
            await nav.esperar("cliente.jogoTeste.pausado")
        quadro = await a.executar("jogoTeste.online.sim.quadro")
        await b.executar("jogoTeste.pauseIndex=2; jogoTeste._selecionarOpcaoPause(); true")
        await b.esperar('!cliente.document.querySelector("#comando-list").hidden')
        await asyncio.sleep(0.2)
        exigir(await a.executar("jogoTeste.online.sim.quadro") == quadro ==
               await b.executar("jogoTeste.online.sim.quadro"), "A Comando List congela a mesma luta nos dois navegadores")
        await b.executar("document.querySelector('[data-comando-voltar]').click(); true")
        await a.executar("jogoTeste.pauseIndex=0; jogoTeste._selecionarOpcaoPause(); true")
        for nav in (a, b):
            await nav.esperar(f"!cliente.jogoTeste.pausado && cliente.jogoTeste.online.sim.quadro > {quadro}")
        for nav, key in [(a, "KeyD"), (b, "KeyA")]:
            await nav.executar(f"window.dispatchEvent(new KeyboardEvent('keydown', {{code:'{key}'}})); true")
        await asyncio.sleep(0.7)
        for nav, key in [(a, "KeyD"), (b, "KeyA")]:
            await nav.executar(f"window.dispatchEvent(new KeyboardEvent('keyup', {{code:'{key}'}})); true")
        await a.executar("window.dispatchEvent(new KeyboardEvent('keydown', {code:'KeyF'})); true")
        await asyncio.sleep(0.15)
        await a.executar("window.dispatchEvent(new KeyboardEvent('keyup', {code:'KeyF'})); true")
        for nav in (a, b):
            await nav.esperar("cliente.jogoTeste.p2.hp < cliente.jogoTeste.p2.vidaMax")
        exigir(await a.executar("jogoTeste.p2.hp") == await b.executar("jogoTeste.p2.hp"),
               "A/D nos dois teclados, ataque e vida sincronizados")
        await b.executar("jogoTeste.online.ws.close(); true")
        await a.esperar("cliente.jogoTeste.online.remotoPausado")
        await a.esperar("!cliente.jogoTeste.online.remotoPausado")
        await b.esperar("Boolean(cliente.jogoTeste.online.codigo)")
        exigir(await b.executar("jogoTeste.p2.hp") == await a.executar("jogoTeste.p2.hp") and
               not await b.executar("jogoTeste.online.dessincronizado"), "reconexão conserva a partida")
        await b.executar("jogoTeste.online.enviar({tipo:'sair'}); true")
        await a.esperar('cliente.jogoTeste.online.sala.resultado?.motivo === "abandono"')
        exigir(await a.executar("jogoTeste.online.sala.resultado.vencedor") == 0,
               "o servidor informa a vitória por abandono")


if __name__ == "__main__":
    asyncio.run(teste())
