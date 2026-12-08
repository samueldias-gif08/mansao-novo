"""Adaptador sem DOM para executar no servidor os scripts originais do jogo."""
import json
from pathlib import Path
import re

from py_mini_racer import MiniRacer

ROOT = Path(__file__).resolve().parent


def ler_json(arquivo):
    return json.loads((ROOT / arquivo).read_text(encoding="utf-8-sig"))


class Motor:
    def __init__(self):
        self.ctx = MiniRacer()
        self.ctx.eval("""
            const noop = () => {};
            const performance = { now: () => 0 };
            const audioMudo = new Proxy({}, { get: () => noop });
            const ctx = { save: noop, restore: noop, scale: noop, fillRect: noop,
                createRadialGradient: () => ({ addColorStop: noop }) };
            const canvas = { getContext: () => ctx, closest: () => null, addEventListener: noop };
            const document = { createElement: () => canvas };
            const window = { addEventListener: noop };
        """)
        html = (ROOT / "index.html").read_text(encoding="utf8")
        for script in re.findall(r'<script src="(src/[\w-]+\.js)"></script>', html):
            if script not in ("src/main.js", "src/online.js", "src/online-config.js"):
                self.ctx.eval((ROOT / script).read_text(encoding="utf-8-sig"))
        manifest = ler_json("assets/manifest.json")
        dados = {}
        for id, ref in manifest["players"].items():
            ficha = ler_json(f"assets/{ref}") if isinstance(ref, str) else ref
            manifest["players"][id] = ficha
            dados[id] = {}
            for nome, meta in ficha.get("animacoes", {}).items():
                pasta = ROOT / "assets/sprites" / ficha.get("pastaSprites", id)
                frames = []
                for i in range(meta["frames"]):
                    arquivo = f"pose_{meta['poses'][i]}" if meta.get("poses") else f"{nome}_{i}"
                    ok = (pasta / f"{arquivo}.png").is_file()
                    par = meta.get("posesPar")
                    if par and par[i] is not None:
                        ok = ok and (pasta / f"par_{par[i]}.png").is_file()
                    frames.append({"ok": ok})
                meta["framesReais"] = next((i for i, f in enumerate(frames) if not f["ok"]), len(frames))
                dados[id][nome] = {"meta": meta, "frames": frames}
        self.ctx.eval("const recursos = new Recursos(" + json.dumps(manifest) + ");")
        self.ctx.eval("recursos.dados = " + json.dumps(dados) + ";")
        self.ctx.eval("""
            const partidas = new Map();
            function consultaMotor({ tipo, id, personagens, suportes, semente, frames }) {
              if (tipo === "criar") {
                const jogo = new Jogo(canvas, recursos, null, audioMudo, audioMudo);
                jogo.audio = audioMudo;
                jogo.modo = "online";
                jogo.escolha = { p1: PERSONAGENS.indexOf(personagens[0]), p2: PERSONAGENS.indexOf(personagens[1]) };
                jogo.escolhaSuporte = { p1: suportes?.[0], p2: suportes?.[1] };
                if (jogo.escolha.p1 < 0 || jogo.escolha.p2 < 0) throw Error("Personagem inexistente");
                jogo._criarLutadores();
                jogo._comecarLutaAposVS();
                const luta = new SimulacaoOnline(jogo, semente);
                partidas.set(id, luta);
                return { estado: luta.estado() };
              }
              if (tipo === "passo") {
                const luta = partidas.get(id);
                const aplicados = [];
                for (const frame of frames) {
                  luta.passo(frame);
                  aplicados.push(frame);
                  if (luta.jogo.tela === TELAS.VITORIA) break;
                }
                return { estado: luta.estado(), aplicados };
              }
              if (tipo === "remover") partidas.delete(id);
              return {};
            }
        """)

    async def consultar(self, mensagem):
        try:
            return self.ctx.call("consultaMotor", mensagem)
        except Exception as erro:
            raise RuntimeError("Falha na simulação") from erro
