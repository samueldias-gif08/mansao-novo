"use strict";

const PODERES_MOOX = {
  soco: { golpe: "santuario_raposa", efeito: "dominio", som: "dominio", espera: 0.33, duracao: 5, recarga: 15 },
  especial: { golpe: "vortice_raposa", som: "vortice", espera: 0.18, duracao: 1.5, recarga: 7.6 },
  provoca: { golpe: "bomba_mao", espera: 0.4, recarga: 2.4 },
};

const ESQUIVA_DAMBE = { vel: 565, duracao: 0.14, distancia: 73, cooldownMs: 800 };
const RAIO_BOMBA_MOOX = 33;
const ALCANCE_BOMBA_MOOX = 195;

class MooxCombate extends CombateNevoa {
  static formasNevoa = [];
  static coresNevoa = ["#fff4e6be", "#c3b8ac86", "#b9734f4a", "#67403100"];
  static coresChama = ["#a22e2733", "#ec9453", "#fff7e4", "#ffac68"];

  constructor(lutadora) {
    super(lutadora, PODERES_MOOX);
    this.corRastro = "#e89868";
    this.corImpacto = "#ffc486";
    this.velocidadeVento = 305;
    this.alcanceVento = 430;
  }

  limpar() {
    super.limpar();
    this.toqueTras = null;
    this.bomba = null;
    this.explosao = null;
  }

  reiniciar() {
    super.reiniciar();
    this.f.backdashCooldown = 0;
  }

  tentarEsquiva() {
    const f = this.f;
    if (f.controle.quer("defende") || !f.controle.borda?.(f.facing > 0 ? "esquerda" : "direita")) return false;
    const anterior = this.toqueTras;
    this.toqueTras = { t: this.tempoAura, lado: f.facing };
    const intervalo = this.tempoAura - anterior?.t;
    if (anterior?.lado !== f.facing || intervalo < 0 || intervalo > 0.25 || f.backdashCooldown > 0) return false;
    this.toqueTras = null;
    f.iniciarBackdash(ESQUIVA_DAMBE);
    return true;
  }

  origemBomba(raio) {
    const f = this.f;
    return { x: f.x + f.facing * (66 + raio * 0.46), y: f.y - 93 - raio * 0.86 };
  }

  executarPoder(poder) {
    if (poder !== this.poderes.provoca) {
      super.executarPoder(poder);
      return;
    }
    this.bomba = { ...this.origemBomba(RAIO_BOMBA_MOOX), lado: this.f.facing, restante: ALCANCE_BOMBA_MOOX };
  }

  atualizarCombate(dt) {
    if (this.explosao) {
      this.explosao.tempo -= dt;
      if (this.explosao.tempo <= 0) this.explosao = null;
    }
    const b = this.bomba;
    if (b) {
      const f = this.f;
      const alvo = f.oponente;
      const passo = Math.min(b.restante, 390 * dt);
      b.restante -= passo;
      b.x = Math.max(0, Math.min(MUNDO_L, b.x + b.lado * passo));
      const raio = RAIO_BOMBA_MOOX;
      if (alvo.hurtboxAtingida({ x: b.x - raio, y: b.y - raio, w: raio * 2, h: raio * 2 }) ||
          b.restante === 0 || b.x === 0 || b.x === MUNDO_L) {
        this.bomba = null;
        this.explosao = { x: b.x, y: b.y, tempo: 0.28 };
        f.jogo.particulas.faiscas(b.x, b.y, 18, "#ffb45d", 210, f);
        f.jogo.audio.bombaMoox();
        if (alvo.hurtboxAtingida({ x: b.x - 52, y: b.y - 52, w: 104, h: 104 })) {
          const dano = Math.round(alvo.vidaMax * 0.03);
          const resultado = alvo.receberGolpe({ atacante: f, dano, knockback: 180, origemX: b.x });
          if (!resultado.ignorado && !resultado.bloqueado) f.ganharEspecial(dano);
        }
      }
    }
    super.atualizarCombate(dt);
  }

  desenhar(ctx) {
    super.desenhar(ctx);
    const f = this.f;
    if (this.bomba) this.desenharBomba(ctx, this.bomba.x, this.bomba.y);
    if (this.explosao) {
      const { x, y, tempo } = this.explosao;
      const alfa = tempo / 0.28;
      const raio = 12 + 45 * (1 - alfa);
      const luz = ctx.createRadialGradient(x, y, 0, x, y, raio);
      luz.addColorStop(0, "#fff7cd");
      luz.addColorStop(0.45, "#ff9b45");
      luz.addColorStop(1, "#e13b1900");
      ctx.save();
      ctx.globalAlpha *= alfa;
      ctx.fillStyle = luz;
      ctx.fillRect(x - raio, y - raio, raio * 2, raio * 2);
      ctx.restore();
    }
    if (this.vento > 0) {
      const dx = f.oponente.x - f.x;
      for (let i = 0; i < 7; i++) {
        const progresso = 1 - (this.tempoAura * 1.3 + i / 7) % 1;
        const x = f.x + Math.sign(dx) * Math.min(Math.abs(dx), this.alcanceVento) * progresso;
        const y = f.y - 94 + 34 * Math.sin(progresso * 16 + this.tempoAura * 5);
        ctx.save();
        ctx.globalAlpha = Math.min(0.58, this.vento * 2);
        ctx.fillStyle = i % 2 ? "#de794d" : "#9e493b";
        ctx.fillRect(x, y, 1.8 + i % 2, 1.8);
        ctx.restore();
      }
    }
    if (f.estado === ESTADOS.VICTORY) {
      this.raposa(ctx, f.x - f.facing * (65 + Math.min(f.estadoTempo, 2) * 23),
        f.y - 95, 145, f.facing, 0.7 * Math.min(1, f.estadoTempo * 3) * Math.max(0, 1 - f.estadoTempo / 2.2));
    }
  }

  desenharSobre(ctx) {
    const f = this.f;
    if (this.conjuracao === this.poderes.provoca) {
      const progresso = Math.min(1, f.estadoTempo / this.poderes.provoca.espera);
      const raio = RAIO_BOMBA_MOOX * (0.15 + 0.85 * Math.sin(progresso * Math.PI / 2));
      const { x, y } = this.origemBomba(raio);
      this.desenharBomba(ctx, x, y, raio);
    }
    if (f.golpeAtual !== "santuario_raposa") return;
    const x = f.x + 15 * f.facing;
    const y = f.y - 159;
    const raio = 17;
    const luz = ctx.createRadialGradient(x, y, 0, x, y, raio);
    luz.addColorStop(0, "#ffb08abe");
    luz.addColorStop(0.4, "#c53c4c76");
    luz.addColorStop(1, "#a22e2700");
    ctx.save();
    ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, f.estadoTempo / 0.65));
    ctx.fillStyle = luz;
    ctx.fillRect(x - raio, y - raio, raio * 2, raio * 2);
    ctx.restore();
  }

  desenharBomba(ctx, x, y, raio = RAIO_BOMBA_MOOX) {
    ctx.save();
    const corpo = ctx.createRadialGradient(x - raio * 0.35, y - raio * 0.4, 0, x, y, raio);
    corpo.addColorStop(0, "#252525");
    corpo.addColorStop(0.65, "#0b0b0b");
    corpo.addColorStop(1, "#000");
    ctx.fillStyle = corpo;
    ctx.beginPath();
    ctx.arc(x, y, raio, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }

  desenharRaposaDominio(ctx, intensidade) {
    const t = this.tempoAura;
    for (let i = 0; i < 3; i++) {
      const ciclo = (t * 0.38 + i / 3) % 1;
      this.raposa(ctx, -85 + (LARGURA + 170) * ciclo, ALTURA - 90 - i * 96,
        115 + i * 24, 1, intensidade * 0.28 * Math.sin(Math.PI * ciclo));
    }
  }

  desenharProjetil(ctx, projetil) {
    const { x, y, raio, t, facing } = projetil;
    MooxCombate.chama(ctx, x, y, raio, t, facing);
    this.raposa(ctx, x - facing * 10, y, raio * 4.5, facing, 0.82);
  }

  raposa(ctx, x, y, largura, lado, alfa) {
    const imagem = this.f.recursos.raposaMoox;
    if (!imagem || alfa <= 0) return;
    const altura = largura * imagem.height / imagem.width;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(lado, 1);
    ctx.globalAlpha *= alfa;
    ctx.drawImage(imagem, -largura / 2, -altura / 2, largura, altura);
    ctx.restore();
  }
}
