"use strict";

const SWAN = Object.freeze({
  ida: 1.15, retorno: 3, anulacao: 4, recargaRaio: 15, recargaCombo: 8, custoCombo: 35,
});

class SwanCombate {
  constructor(f) {
    this.f = f;
    this.limpar();
  }

  limpar() {
    this.escudo = null;
    this.recepcao = 0;
    this.recuo = 0;
    this.recargas = { soco: 0, especial: 0, provoca: 0 };
    this.anulacao = 0;
  }

  disponivel(acao) {
    const f = this.f;
    if (!f.estaVivo() || !f.podeAgir() || !f.noChao || this.recargas[acao] > 0) return false;
    if (acao === "soco") return !this.escudo;
    return acao !== "provoca" || f.especial >= SWAN.custoCombo;
  }

  comando(acoes) {
    const f = this.f;
    if (f.jogo.faseRound !== "lutando") return false;
    const acao = acoes.find((nome) => Object.hasOwn(this.recargas, nome) && this.disponivel(nome));
    if (!acao) return false;
    f.vx = 0;
    f.estaAgachado = false;
    f.estaDefendendoBaixo = false;
    f.invencivel = 0;
    if (acao === "soco") {
      f.irPara(ESTADOS.SPECIAL, true, "escudo_swan");
    } else if (acao === "especial") {
      this.recargas.especial = SWAN.recargaRaio;
      f.irPara(ESTADOS.FIREBALL, true, "raio_swan");
    } else {
      this.recargas.provoca = SWAN.recargaCombo;
      f.especial -= SWAN.custoCombo;
      f.irPara(ESTADOS.KICK, true, "danca_swan");
    }
    return true;
  }

  emGuarda() {
    const { golpeAtual, estado, estadoTempo } = this.f;
    if (estado !== ESTADOS.KICK || golpeAtual !== "danca_swan") return false;
    const frame = estadoTempo * 60;
    return frame < 8 || (frame >= 17 && frame < 27) || (frame >= 36 && frame < 48);
  }

  anulaDano(atacante) {
    return this.anulacao > 0 && atacante === this.f.oponente;
  }

  antebraco() {
    const f = this.f;
    const id = f.anim.meta?.poses?.[f.anim.frame] ?? 0;
    const [x, y, largura, rotacao] = f.perfil.swan.ancoras[id];
    const localX = f.facing * (x - this.recuo * 52);
    const angulo = f.estado === ESTADOS.CAPTURED ? f.anguloCaptura || 0 : 0;
    const localY = y + 72;
    return {
      x: f.x + localX * Math.cos(angulo) - localY * Math.sin(angulo),
      y: f.y - 72 + localX * Math.sin(angulo) + localY * Math.cos(angulo),
      largura, rotacao: f.facing * (rotacao - this.recuo) + angulo,
    };
  }

  receberNoEscudo() {
    const f = this.f;
    this.recuo = 0.13;
    const { x, y } = this.antebraco();
    f.jogo.particulas.faiscas(x + f.facing * 18, y, 8, "#e8f1ff", 130, f);
    f.jogo.audio.swan("metal");
  }

  atualizarTempos(dt) {
    for (const acao of ["especial", "provoca"])
      this.recargas[acao] = Math.max(0, this.recargas[acao] - dt);
    this.anulacao = this.anulacao <= dt + 1e-8 ? 0 : this.anulacao - dt;
    this.recepcao = Math.max(0, this.recepcao - dt);
    this.recuo = Math.max(0, this.recuo - dt);
  }

  atualizarEscudo(dt) {
    const f = this.f;
    if (!f.estaVivo()) return;
    if (!this.escudo) {
      if (f.golpeAtual !== "escudo_swan" || f.projetilLancado || f.estadoTempo < 0.2) return;
      this.escudo = {
        ...this.antebraco(), lado: f.facing, tempo: 0, atingiu: [false, false], curva: null,
      };
      this.recargas.soco = SWAN.retorno;
      f.projetilLancado = true;
      f.jogo.audio.swan("lanca");
      return;
    }
    const e = this.escudo;
    const t = Math.min(SWAN.retorno, e.tempo + dt);
    const ida = Math.max(0, Math.min(dt, SWAN.ida - e.tempo));
    if (ida > 0) {
      const alvo = f.oponente;
      const h = alvo.hurtbox();
      const x = Math.max(24, Math.min(MUNDO_L - 24, e.x + e.lado * ida * 650));
      const y = e.y + Math.max(-220 * ida, Math.min(220 * ida, h.y + h.h * 0.56 - e.y));
      this.percorrer(x, y, 0);
    }
    if (t >= SWAN.ida) {
      e.curva ??= { x: e.x, y: e.y };
      const p = (t - SWAN.ida) / (SWAN.retorno - SWAN.ida);
      const braco = this.antebraco();
      const x = e.curva.x + (braco.x - e.curva.x) * p;
      const y = e.curva.y + (braco.y - e.curva.y) * p - 42 * Math.sin(Math.PI * p);
      this.percorrer(x, y, 1);
    }
    e.tempo = t;
    this.recargas.soco = Math.max(0, SWAN.retorno - t);
    if (t + 1e-8 >= SWAN.retorno) {
      this.escudo = null;
      this.recargas.soco = 0;
      this.recepcao = 0.22;
      if (f.estado === ESTADOS.IDLE) f.anim.tocar("recepcao_swan", true);
      f.jogo.audio.swan("pega");
    }
  }

  percorrer(x, y, trecho) {
    const f = this.f;
    const alvo = f.oponente;
    const e = this.escudo;
    const origemX = e.x;
    const passos = Math.max(1, Math.ceil(Math.hypot(x - e.x, y - e.y) / 12));
    for (let i = 1; i <= passos && !e.atingiu[trecho] && alvo.estaVivo(); i++) {
      const px = e.x + (x - e.x) * i / passos;
      const py = e.y + (y - e.y) * i / passos;
      const caixa = { x: px - 19, y: py - 20, w: 38, h: 40 };
      const atingida = alvo.hurtboxAtingida(caixa, undefined, origemX);
      const parede = f.jogo._barreiraNoAtaque(caixa, origemX, Math.sign(x - origemX) || e.lado, alvo, atingida);
      if (parede) {
        e.atingiu[trecho] = true;
        parede.atingirBarreira(trecho ? 6 : 8, py);
        break;
      }
      if (!atingida) continue;
      e.atingiu[trecho] = true;
      const dano = trecho ? 6 : 8;
      const res = alvo.receberGolpe({ atacante: f, dano, knockback: 110, origemX });
      if (!res.ignorado) f.jogo.audio.swan("metal");
      f.jogo._feedbackAcerto(f, alvo, res, dano, px, py, true);
    }
    e.x = x;
    e.y = y;
  }

  static simbolo(ctx, raio, metal = false) {
    ctx.save();
    if (metal) {
      const borda = ctx.createLinearGradient(-raio, -raio, raio, raio);
      borda.addColorStop(0, "#f9fcff");
      borda.addColorStop(0.32, "#687387");
      borda.addColorStop(0.5, "#fdfdff");
      borda.addColorStop(0.72, "#404756");
      borda.addColorStop(1, "#cad5e3");
      for (const [r, cor] of [[raio, borda], [raio * 0.92, "#171d27"], [raio * 0.88, borda]]) {
        ctx.fillStyle = cor;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }
      raio *= 0.82;
    }
    ctx.fillStyle = "#f6f6f8";
    ctx.beginPath();
    ctx.arc(0, 0, raio, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#15161b";
    ctx.beginPath();
    ctx.arc(0, 0, raio, -Math.PI / 2, Math.PI / 2);
    ctx.arc(0, raio / 2, raio / 2, Math.PI / 2, -Math.PI / 2);
    ctx.arc(0, -raio / 2, raio / 2, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
    ctx.fill();
    for (const [lado, cor] of [[-1, "#f6f6f8"], [1, "#15161b"]]) {
      ctx.fillStyle = cor;
      ctx.beginPath();
      ctx.arc(0, lado * raio / 2, raio * 0.145, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  static escudo(ctx, x, y, largura, rotacao, giro = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotacao);
    ctx.scale(largura, 1);
    ctx.rotate(giro);
    SwanCombate.simbolo(ctx, 31, true);
    ctx.restore();
  }

  desenhar(ctx, corpoVisivel) {
    const f = this.f;
    if (this.escudo) {
      const { x, y, lado, tempo } = this.escudo;
      for (let i = 4; i >= 1; i--) {
        ctx.save();
        ctx.globalAlpha = 0.045 * (5 - i);
        SwanCombate.escudo(ctx, x - i * 8 * lado * (tempo < SWAN.ida ? 1 : -1),
          y + i * 2, 0.6, tempo * 6 - i * 0.15);
        ctx.restore();
      }
      SwanCombate.escudo(ctx, x, y, 0.25 + 0.75 * Math.abs(Math.cos(tempo * 14)), tempo * 7);
    } else if (corpoVisivel) {
      const { x, y, largura, rotacao } = this.antebraco();
      SwanCombate.escudo(ctx, x, y, largura, rotacao, this.recepcao * 8);
    }
    if (f.estado === ESTADOS.FIREBALL && !f.projetilLancado) {
      const raio = Math.max(3, Math.min(11, f.estadoTempo * 38));
      SwanCombate.desenharProjetil(ctx, {
        tipo: "fireball", x: f.x + f.facing * 38, y: f.y - 137, t: f.estadoTempo, raio,
      });
    }
    const golpe = f.golpeCorporalAtivo();
    if (f.estado === ESTADOS.KICK && golpe) {
      const { alcance, altura } = golpe;
      const quadro = f.estadoTempo * 60 - golpe.startup;
      ctx.save();
      ctx.translate(f.x + f.facing * alcance[1] * 0.58, f.y + (altura[0] + altura[1]) / 2);
      ctx.scale(f.facing, 1);
      ctx.globalAlpha = 0.55 * Math.max(0, 1 - quadro / golpe.ativo);
      ctx.strokeStyle = "#edf3ff";
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(0, i * 4, 25 + i * 7, 13, -0.24, -1.1, 1.1);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (this.anulacao > 0) {
      const alvo = f.oponente;
      ctx.save();
      ctx.translate(alvo.x, alvo.y - 85);
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = i % 2 ? "#0c0c14bd" : "#edf3ffb9";
        ctx.lineWidth = 3;
        ctx.beginPath();
        const fase = this.anulacao * 7 + i * 2;
        ctx.ellipse(0, 40 - i * 32, 47 + 6 * i, 9, -0.35, fase, fase + 4.6);
        ctx.stroke();
      }
      ctx.fillStyle = "#fff";
      ctx.font = "bold 14px Segoe UI";
      ctx.textAlign = "center";
      ctx.shadowColor = "#171c25";
      ctx.shadowBlur = 5;
      ctx.fillText(`DANO ANULADO · ${this.anulacao.toFixed(1)} s`, 0, -118);
      ctx.restore();
    }
    if (f.estado === ESTADOS.ENTRY || f.estado === ESTADOS.VICTORY || this.emGuarda()) {
      const t = f.estadoTempo;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 0.72 - t * 0.21);
      if (f.estado === ESTADOS.VICTORY) {
        ctx.translate(f.x - 43 * f.facing, f.y - 143);
        ctx.rotate(t * 0.8);
        SwanCombate.simbolo(ctx, 22);
        ctx.restore();
        return;
      }
      for (let i = 0; i < 7; i++) {
        const x = f.x + Math.sin(i * 2.3 + t * 4) * (38 + i * 4);
        const y = f.y - ((i * 25 + t * 89) % 173);
        ctx.fillStyle = i % 2 ? "#161820" : "#f5f7ff";
        ctx.beginPath();
        ctx.ellipse(x, y, 6, 1.7, i + t, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  static desenharProjetil(ctx, p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.shadowColor = "#dce4ff";
    ctx.shadowBlur = 12;
    if (p.tipo === "raio_swan") {
      const rastro = Math.min(130, p.t * Math.abs(p.vx));
      ctx.scale(p.facing, 1);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-rastro, 0);
      ctx.stroke();
      for (const lado of [-1, 1]) {
        ctx.strokeStyle = lado > 0 ? "#11121a" : "#b8bed5";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let i = 1; i <= 14; i++)
          ctx.lineTo(-rastro * i / 14, lado * Math.sin(i * 0.9 + p.t * 42) * p.raio * i / 14);
        ctx.stroke();
      }
    }
    ctx.rotate(p.t * 18);
    SwanCombate.simbolo(ctx, p.raio);
    ctx.restore();
  }
}
