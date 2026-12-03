"use strict";

const PODERES_RICHARD = {
  soco: { recarga: 12, preparo: 0.28, duracao: 0.65, cura: 0.1, custo: 0, anim: "cura_rapida" },
  especial: { recarga: 20, preparo: 0.25, duracao: 0.62, custo: 0, anim: "transferencia" },
  provoca: { recarga: 35, preparo: 1.5, duracao: 1.95, cura: 0.25, custo: 50, anim: "restauracao" },
};

class RichardCombate {
  constructor(f) {
    this.f = f;
    this.reiniciar();
  }

  limpar() {
    this.ativo = null;
    this.retorno = null;
    this.indicadores = [];
  }

  reiniciar() {
    this.limpar();
    this.recargas = { soco: 0, especial: 0, provoca: 0 };
  }

  disponivel(acao) {
    const f = this.f;
    const poder = PODERES_RICHARD[acao];
    return f.estaVivo() && f.noChao && f.podeAgir() && !this.ativo &&
      this.recargas[acao] <= 0 && f.especial >= poder.custo &&
      (!poder.cura || f.hp < f.vidaMax);
  }

  comando(acoes) {
    const acao = acoes.find((nome) => PODERES_RICHARD[nome] && this.disponivel(nome));
    const f = this.f;
    if (!acao || f.jogo.faseRound !== "lutando") return false;
    const poder = PODERES_RICHARD[acao];
    this.recargas[acao] = poder.recarga;
    f.especial -= poder.custo;
    f.vx = 0;
    f.invencivel = 0;
    f.estaAgachado = false;
    f.estaDefendendoBaixo = false;
    f.irPara(ESTADOS.SPECIAL, true, poder.anim);
    this.ativo = { poder, aplicado: false };
    f.jogo.audio.pulsoRichard?.(poder.custo ? "preparo" : "carga");
    return true;
  }

  atualizar(dt) {
    const f = this.f;
    if (f.jogo.faseRound !== "lutando") return;
    for (const acao of Object.keys(this.recargas))
      this.recargas[acao] = Math.max(0, this.recargas[acao] - dt);
    for (const indicador of this.indicadores) indicador.tempo -= dt;
    this.indicadores = this.indicadores.filter((i) => i.tempo > 0);
    if (this.retorno && (this.retorno.tempo -= dt) <= 0) this.retorno = null;
    if (!this.ativo) return;
    const { poder, aplicado } = this.ativo;
    if (!f.estaVivo() || f.estado !== ESTADOS.SPECIAL || f.golpeAtual !== poder.anim) {
      this.ativo = null;
      return;
    }
    if (!aplicado && f.estadoTempo + 1e-8 >= poder.preparo) {
      this.ativo.aplicado = true;
      if (poder.cura) {
        const recuperado = f.recuperarVida(f.vidaMax * poder.cura);
        this.indicar(f, recuperado, "+");
        f.jogo.audio.pulsoRichard?.("cura");
      } else {
        f.jogo.projeteis.push(new Projetil(f, "transferencia"));
        f.jogo.audio.pulsoRichard?.("pulso");
      }
    }
    if (f.estadoTempo + 1e-8 >= poder.duracao) {
      this.ativo = null;
      f.irPara(ESTADOS.IDLE, true);
    }
  }

  transferir(alvo, quantidade) {
    if (quantidade <= 0) return;
    const f = this.f;
    this.indicar(alvo, quantidade, "−");
    this.indicar(f, f.recuperarVida(quantidade), "+");
    this.retorno = { x: alvo.x, y: alvo.y - 106, tempo: 0.48 };
    f.jogo.audio.pulsoRichard?.("absorve");
  }

  indicar(alvo, quantidade, sinal) {
    if (quantidade > 0) this.indicadores.push({
      alvo, texto: sinal + new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(
        quantidade * 100 / alvo.vidaMax) + "%", recuperacao: sinal === "+", tempo: 0.85,
    });
  }

  static cruz(ctx, x, y, tamanho) {
    ctx.fillRect(x - tamanho, y - 1, 2 * tamanho, 2);
    ctx.fillRect(x - 1, y - tamanho, 2, 2 * tamanho);
  }

  static ecg(ctx, largura, altura) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (const [x, y] of [[0.42, 0], [0.48, 0.35], [0.53, -1], [0.59, 0.6], [0.67, 0], [1, 0]])
      ctx.lineTo(x * largura, y * altura);
    ctx.stroke();
  }

  desenhar(ctx) {
    const f = this.f;
    const t = f.estadoTempo;
    const poder = this.ativo?.poder;
    const cura = f.estado === ESTADOS.SPECIAL && poder?.cura;
    const vitoria = f.estado === ESTADOS.VICTORY && t < 1.4;
    const preparandoPulso = (f.estado === ESTADOS.FIREBALL && !f.projetilLancado) ||
      (f.estado === ESTADOS.SPECIAL && poder && !poder.cura && !this.ativo.aplicado);
    const entrada = f.estado === ESTADOS.ENTRY && t > 0.6;
    if (preparandoPulso || entrada) {
      RichardCombate.desenharProjetil(ctx, {
        x: f.x + f.facing * (entrada ? 21 : 31), y: f.y - (entrada ? 139 : 130),
        facing: f.facing, raio: 3 + Math.min(4, t * 16), cor: "#71cfff", t,
      });
    }
    ctx.save();
    if (cura || vitoria) {
      const forte = cura > 0.2;
      ctx.globalCompositeOperation = "lighter";
      const alfa = cura ? Math.min(1, t * 7, (poder.duracao - t) * 6) : Math.min(1, (1.4 - t) * 2);
      ctx.globalAlpha = Math.max(0, alfa);
      const luz = ctx.createRadialGradient(f.x, f.y - 115, 1, f.x, f.y - 115, forte ? 100 : 64);
      luz.addColorStop(0, "#9ef7ff68");
      luz.addColorStop(0.62, "#50ffd231");
      luz.addColorStop(1, "#4aaaff00");
      ctx.fillStyle = luz;
      ctx.fillRect(f.x - 110, f.y - 225, 220, 220);
      ctx.strokeStyle = "#79e8ff";
      ctx.fillStyle = "#d2fff4";
      for (let i = 0; i < (forte ? 3 : 1); i++) {
        ctx.beginPath();
        ctx.ellipse(f.x, f.y - i * 19 - 2, 45 + i * 8 + Math.sin(t * 10) * 7, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < (forte ? 13 : 6); i++) {
        const p = (t * 0.8 + i / 13) % 1;
        RichardCombate.cruz(ctx, f.x + Math.sin(i * 2.4 + t) * (forte ? 71 : 43), f.y - 12 - p * 173, 2 + 2 * p);
      }
      if (forte) {
        ctx.translate(f.x - 66, f.y - 46);
        RichardCombate.ecg(ctx, 132, 13);
        ctx.translate(66 - f.x, 46 - f.y);
      }
      ctx.globalCompositeOperation = "source-over";
    }
    if (this.retorno) {
      const { x, y, tempo } = this.retorno;
      ctx.globalAlpha = Math.min(1, tempo * 4);
      ctx.fillStyle = "#8fffd4";
      for (let i = 0; i < 9; i++) {
        const p = (1 - tempo / 0.48 + i / 9) % 1;
        RichardCombate.cruz(ctx, x + (f.x - x) * p,
          y + (f.y - 120 - y) * p + Math.sin(p * 14 + i) * 13, 2);
      }
    }
    ctx.textAlign = "center";
    ctx.font = "bold 17px Segoe UI, sans-serif";
    ctx.shadowColor = "#102039";
    ctx.shadowBlur = 5;
    for (const { alvo, texto, recuperacao, tempo } of this.indicadores) {
      ctx.globalAlpha = Math.min(1, tempo * 4);
      ctx.fillStyle = recuperacao ? "#9affd0" : "#b7e8ff";
      ctx.fillText(texto, alvo.x, alvo.y - 178 - (0.85 - tempo) * 42);
    }
    ctx.restore();
  }

  static desenharProjetil(ctx, p) {
    const feixe = p.tipo === "transferencia";
    const r = p.raio;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = feixe ? "#89ffcd" : "#76daff";
    ctx.lineWidth = 2;
    ctx.shadowColor = "#40bfff";
    ctx.shadowBlur = 12;
    ctx.translate(feixe ? -73 : -46, 0);
    RichardCombate.ecg(ctx, feixe ? 73 : 46, feixe ? 12 : 8);
    ctx.translate(feixe ? 73 : 46, 0);
    const luz = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.7);
    luz.addColorStop(0, "#fff");
    luz.addColorStop(0.42, p.cor);
    luz.addColorStop(1, "#55caff00");
    ctx.fillStyle = luz;
    ctx.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
    ctx.fillStyle = "#d7fbff";
    RichardCombate.cruz(ctx, -r - 5, Math.sin(p.t * 20) * 6, 3);
    ctx.restore();
  }
}
