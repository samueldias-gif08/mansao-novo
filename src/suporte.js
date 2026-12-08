"use strict";

const SUPORTES_COMISSAO = {
  brenda: { nome: "Brenda", habilidade: "Soco Forte", dano: 19, recarga: 7, knockback: 440,
    entrada: 0.48, preparo: 0.18, ataque: 0.13, recuperacao: 0.2, saida: 0.26 },
  luciano: { nome: "Luciano", habilidade: "Joga um Carro", dano: 23, recarga: 9, knockback: 520,
    entrada: 0.25, preparo: 0.48, ataque: 0.16, recuperacao: 0.23, saida: 0.28,
    velocidadeCarro: 640, gravidadeCarro: 390, impulsoCarro: -86 },
};
const ESCALA_CARRO_SUPORTE = 1.3;
const LARGURA_CARRO_SUPORTE = 204 * ESCALA_CARRO_SUPORTE;
const ALTURA_CARRO_SUPORTE = 82 * ESCALA_CARRO_SUPORTE;
function retanguloSuporte(indice, slot) {
  return { x: (slot === "p1" ? 86 : LARGURA / 2 + 86) + 156 * indice, y: 110, w: 152, h: 152 };
}

class SuporteComissao {
  constructor(f, id) {
    this.f = f;
    this.id = id;
    this.cfg = SUPORTES_COMISSAO[id];
    this.reiniciar();
  }

  reiniciar() {
    this.recarga = 0;
    this.acao = null;
  }

  convocar() {
    const { f, cfg } = this;
    const j = f.jogo;
    if (this.acao || this.recarga > 0 || j.tela !== TELAS.LUTA || j.pausado
        || j.faseRound !== "lutando" || !f.estaVivo() || !f.oponente?.estaVivo()) return;
    const lado = Math.sign(f.oponente.x - f.x) || f.facing;
    this.acao = { x: this.limitarX(f.x - lado * 72), lado, tempo: 0, pose: 1, executado: false };
    this.recarga = cfg.recarga;
  }

  limitarX(x) {
    return Math.max(24, Math.min(MUNDO_L - 24, x));
  }

  atualizar(dt) {
    this.recarga = Math.max(0, this.recarga - dt);
    const a = this.acao;
    if (!a) return;
    const { f, cfg } = this;
    const alvo = f.oponente;
    const brenda = this.id === "brenda";
    a.tempo += dt;
    const t = a.tempo;
    const impacto = cfg.entrada + cfg.preparo;
    const fimAtaque = impacto + cfg.ataque;
    const retirada = fimAtaque + cfg.recuperacao;

    if (t < cfg.entrada) {
      const destino = brenda ? alvo.x - a.lado * 74 : f.x + a.lado * 38;
      const distancia = this.limitarX(destino) - a.x;
      a.x += Math.sign(distancia) * Math.min(Math.abs(distancia), dt * (brenda ? 1050 : 550));
      a.pose = brenda ? 1 + Math.floor(t * 15) % 2 : 1;
    } else if (t < impacto) {
      a.lado = Math.sign(alvo.x - a.x) || a.lado;
      a.pose = brenda || t < cfg.entrada + cfg.preparo / 2 ? (brenda ? 3 : 2) : 3;
    } else if (t < fimAtaque || !a.executado) {
      if (brenda && a.pose !== 4) f.jogo.audio.socoBrenda();
      a.pose = 4;
      if (brenda) {
        if (!a.executado) this.socar(alvo, a);
      } else if (!a.executado) {
        a.executado = true;
        f.jogo.audio.arremessoLuciano();
        f.jogo.projeteis.push(new CarroSuporte(f, a, cfg));
      }
      if (t >= fimAtaque) a.executado = true;
    } else if (t < retirada) {
      a.pose = 5;
    } else {
      a.pose = brenda ? 1 + Math.floor(t * 15) % 2 : 1;
      a.x -= a.lado * 420 * dt;
      if (t >= retirada + cfg.saida) this.acao = null;
    }
  }

  socar(alvo, a) {
    const { f, cfg } = this;
    const j = f.jogo;
    const caixa = { x: a.x + (a.lado > 0 ? 16 : -120), y: CHAO_Y - 154, w: 104, h: 70 };
    const corpo = alvo.hurtboxAtingida(caixa, undefined, a.x);
    const barreira = j._barreiraNoAtaque(caixa, a.x, a.lado, alvo, corpo, j._muralhasPedra());
    if (!corpo && !barreira) return;
    a.executado = true;
    if (barreira) {
      barreira.atingirBarreira(cfg.dano, CHAO_Y - 115);
      return;
    }
    const res = alvo.receberGolpe({ atacante: f, dano: cfg.dano, knockback: cfg.knockback, origemX: a.x });
    j._feedbackAcerto(f, alvo, res, cfg.dano, a.x + a.lado * 105, CHAO_Y - 115, false);
  }

  desenhar(ctx) {
    const a = this.acao;
    if (!a) return;
    const img = this.f.recursos.spritesSuporte[this.id]?.[a.pose];
    if (!img) return;
    ctx.save();
    ctx.translate(a.x, CHAO_Y);
    ctx.scale(a.lado, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, -128, -256, 256, 256);
    if (this.id === "luciano" && (a.pose === 2 || a.pose === 3)) {
      const carro = this.f.recursos.carroSuporte;
      const elevacao = Math.min(1, (a.tempo - this.cfg.entrada) / (this.cfg.preparo * 0.65));
      if (carro) ctx.drawImage(carro, 40 - LARGURA_CARRO_SUPORTE / 2 - elevacao * 24,
        2 - ALTURA_CARRO_SUPORTE - elevacao * 187, LARGURA_CARRO_SUPORTE, ALTURA_CARRO_SUPORTE);
    }
    ctx.restore();
  }
}

class CarroSuporte {
  constructor(dono, acao, cfg) {
    this.dono = dono;
    this.tipo = "carro_suporte";
    this.facing = acao.lado;
    this.x = acao.x + acao.lado * 88 * ESCALA_CARRO_SUPORTE;
    this.y = CHAO_Y - 169;
    this.vx = cfg.velocidadeCarro * acao.lado;
    this.vy = cfg.impulsoCarro;
    this.gravidade = cfg.gravidadeCarro;
    this.dano = cfg.dano;
    this.knockback = cfg.knockback;
    this.vivo = true;
    this.t = 0;
  }

  caixa() {
    const w = 176 * ESCALA_CARRO_SUPORTE;
    const h = 64 * ESCALA_CARRO_SUPORTE;
    return { x: this.x - w / 2, y: this.y - h / 2, w, h };
  }

  atualizar(dt) {
    this.t += dt;
    this.vy += this.gravidade * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.y >= CHAO_Y - 26 * ESCALA_CARRO_SUPORTE) this.impactar();
    if (this.x < -110 || this.x > MUNDO_L + 110) this.vivo = false;
  }

  impactar() {
    this.vivo = false;
    const j = this.dono.jogo;
    j.audio.colisaoCarro();
    j._tremor(8);
    const suporte = this.dono.suporteComissao;
    j.particulas.poeira(this.x, Math.min(CHAO_Y, this.y + 30), 14, suporte);
    j.particulas.faiscas(this.x, this.y, 22, "#a6a5a1", 300, suporte);
    j.particulas.faiscas(this.x, this.y, 18, "#ffd68e", 240, suporte);
  }

  desenhar(ctx) {
    const img = this.dono.recursos.carroSuporte;
    if (!img) return;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(this.facing, 1);
    ctx.rotate(Math.min(0.22, this.t * 0.38 - 0.16));
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, -LARGURA_CARRO_SUPORTE / 2, -ALTURA_CARRO_SUPORTE / 2,
      LARGURA_CARRO_SUPORTE, ALTURA_CARRO_SUPORTE);
    ctx.restore();
  }
}
