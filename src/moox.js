"use strict";

const PODERES_MOOX = {
  soco: { golpe: "sopro_raposa", som: "sopro", espera: 0.1, duracao: 1, recarga: 2.4 },
  especial: { golpe: "vortice_raposa", som: "vortice", espera: 0.18, duracao: 1.5, recarga: 7.6 },
  provoca: { golpe: "santuario_raposa", som: "dominio", espera: 0.33, duracao: 5, recarga: 15 },
};

const ESQUIVA_DAMBE = { vel: 565, duracao: 0.14, distancia: 73, cooldownMs: 800 };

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

  desenhar(ctx) {
    super.desenhar(ctx);
    const f = this.f;
    if (this.nuvem) {
      const { tempo, x, y } = this.nuvem;
      this.raposa(ctx, x + f.facing * (30 * tempo - 10), y - 22, 52, f.facing,
        0.48 * Math.sin(Math.PI * tempo));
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
