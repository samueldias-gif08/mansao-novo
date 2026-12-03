"use strict";

class LoraineCombate {
  constructor(lutador) {
    this.f = lutador;
    this.recargaLuz = 0;
    this.impacto = null;
  }

  comando(acoes) {
    const f = this.f;
    const acao = acoes.find((nome) => ["soco", "especial", "provoca"].includes(nome));
    if (!acao) return false;
    const encadear = f.janelaCancel > 0 && f.golpes[f.golpeAtual]?.cancelavel &&
      f.comboContador < f.perfil.maxCombo && acao !== "soco";
    if ((!f.podeAgir() && !encadear) || f.controle.quer("defende")) return true;
    if (acao === "provoca" && this.recargaLuz > 0) return true;
    f.comboContador = encadear ? f.comboContador + 1 : 1;
    if (acao === "provoca") {
      this.recargaLuz = 2.8;
      f.vx *= 0.3;
      if (!f.noChao) f.vy *= 0.2;
      f.irPara(ESTADOS.FIREBALL, true, "luz");
      return true;
    }
    const giro = acao === "soco";
    f.vx = giro ? 430 * f.facing : f.vx * 0.4;
    f.vy = giro ? (f.noChao ? -315 : Math.min(f.vy, 10)) : (f.noChao ? -360 : -95);
    f.noChao = false;
    f.irPara(ESTADOS.KICK, true, giro ? "voo_circular" : "queda_celestial");
    f._somChute();
    return true;
  }

  antesDaFisica(dt, lutando) {
    if (!lutando) {
      this.impacto = null;
      return;
    }
    const f = this.f;
    this.recargaLuz = Math.max(0, this.recargaLuz - dt);
    if (this.impacto) {
      this.impacto.tempo += dt;
      if (this.impacto.tempo >= 0.55) this.impacto = null;
    }
    if (f.golpeAtual === "voo_circular" && f.estadoTempo < 0.24) {
      f.vx = 430 * f.facing;
      if (f.estadoTempo >= 0.09) f.vy = Math.min(f.vy, 28);
      if (Math.floor(f.estadoTempo * 35) !== Math.floor((f.estadoTempo - dt) * 35)) {
        f.jogo.particulas.rastro(f.x - f.facing * 56, f.y - 63, "#ba83e5");
      }
    }
    if (f.golpeAtual === "queda_celestial" && f.estadoTempo >= 0.18) {
      f.vy = Math.max(f.vy, 760);
    }
  }

  pousar() {
    const f = this.f;
    if (f.golpeAtual !== "queda_celestial") return;
    f.vx = 0;
    f.irPara(ESTADOS.KICK, true, "impacto_celestial");
    this.impacto = { x: f.x, tempo: 0 };
    f.jogo.particulas.poeira(f.x, CHAO_Y, 21);
    f.jogo.particulas.faiscas(f.x, CHAO_Y - 5, 18, "#e0bd83", 220);
    f.jogo._tremor(6);
  }

  desenhar(ctx) {
    const f = this.f;
    const luz = f.golpeAtual === "luz";
    if ((luz || f.golpeAtual === "fireball") && !f.projetilLancado) {
      const [dx, dy] = f.perfil.projetil[f.golpeAtual].origem;
      const x = f.x + f.facing * dx;
      const y = f.y + dy;
      const raio = (luz ? 63 : 29) * Math.min(1, 0.3 + f.estadoTempo * 6);
      const brilho = ctx.createRadialGradient(x, y, 0, x, y, raio);
      brilho.addColorStop(0, luz ? "#fff1bcaa" : "#b979f3bb");
      brilho.addColorStop(1, "#ead1ff00");
      ctx.save();
      ctx.fillStyle = brilho;
      ctx.fillRect(x - raio, y - raio, raio * 2, raio * 2);
      ctx.restore();
    }
    if (!this.impacto) return;
    const { x, tempo } = this.impacto;
    ctx.save();
    ctx.translate(x, CHAO_Y);
    ctx.globalAlpha = 1 - tempo / 0.55;
    ctx.strokeStyle = "#201529";
    ctx.lineWidth = 3;
    for (const lado of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(lado * 21, -6);
      ctx.lineTo(lado * 39, 2);
      ctx.lineTo(lado * 62, -3);
      ctx.lineTo(lado * 84, 3);
      ctx.moveTo(lado * 39, 2);
      ctx.lineTo(lado * 52, 9);
      ctx.stroke();
    }
    ctx.strokeStyle = "#ffdfa4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16 + tempo * 200, 3 + tempo * 20, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#675061";
    for (let i = 0; i < 8; i++) {
      const lado = i % 2 ? -1 : 1;
      const altura = tempo * (116 + i * 10) - 355 * tempo ** 2;
      if (altura <= 0) continue;
      ctx.save();
      ctx.translate(lado * tempo * (72 + i * 16), -altura);
      ctx.rotate(lado * tempo * (7 + i));
      ctx.fillRect(-3, -2, 5 + i % 3, 4);
      ctx.restore();
    }
    ctx.restore();
  }
}
