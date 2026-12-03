"use strict";

const PODERES_PEDRA = {
  soco: { anim: "muralha", preparo: 0.29, recarga: 6, custo: 0 },
  especial: { anim: "meteoro", preparo: 0.41, recarga: 15, custo: 30 },
  provoca: { anim: "ascensao", preparo: 0.31, recarga: 10, custo: 0 },
};
const MURALHA_PEDRA = { largura: 42, altura: 152, vida: 30, duracao: 3 };

class PedraCombate {
  constructor(f) {
    this.f = f;
    this.limpar();
  }

  limpar() {
    this.muralha = null;
    this.invocacao = null;
    this.meteoro = null;
    this.coluna = null;
    this.marcas = [];
    this.passos = 0;
    this.recargas = { soco: 0, especial: 0, provoca: 0 };
  }

  posicaoMuralha() {
    const f = this.f;
    const alvo = f.oponente;
    if (!alvo || this.muralha) return null;
    const lado = Math.sign(alvo.x - f.x);
    const margem = MURALHA_PEDRA.largura / 2 + 5;
    const inicio = f.hurtbox().w / 2 + margem;
    const fim = Math.abs(alvo.x - f.x) - alvo.hurtbox().w / 2 - margem;
    if (fim < inicio) return null;
    const x = f.x + lado * Math.max(inicio, Math.min(106, fim));
    const outra = alvo.pedra?.muralha;
    const passagem = Math.max(f.perfil.hurtboxes?.baixa?.[0] ?? 88, alvo.perfil.hurtboxes?.baixa?.[0] ?? 88);
    return outra && Math.abs(x - outra.x) < MURALHA_PEDRA.largura + passagem + 8 ? null : x;
  }

  disponivel(acao) {
    const f = this.f;
    const poder = PODERES_PEDRA[acao];
    return f.estaVivo() && f.noChao && f.podeAgir() && f.oponente?.estaVivo() &&
      this.recargas[acao] <= 0 && f.especial >= poder.custo &&
      (acao !== "soco" || this.posicaoMuralha() !== null);
  }

  comando(acoes) {
    const f = this.f;
    if (f.jogo.faseRound !== "lutando") return false;
    const acao = acoes.find((nome) => Object.hasOwn(PODERES_PEDRA, nome) && this.disponivel(nome));
    if (!acao) return false;
    const poder = PODERES_PEDRA[acao];
    if (acao !== "soco") this.recargas[acao] = poder.recarga;
    f.especial -= poder.custo;
    f.vx = 0;
    f.invencivel = 0;
    f.estaAgachado = false;
    f.estaDefendendoBaixo = false;
    f.irPara(ESTADOS.SPECIAL, true, poder.anim);
    this.invocacao = { acao, poder, x: Math.max(38, Math.min(MUNDO_L - 38, f.oponente.x)) };
    f.jogo.audio.pedra("preparo");
    return true;
  }

  caixaBarreira() {
    const muro = this.muralha;
    if (!muro) return null;
    const { largura, altura } = MURALHA_PEDRA;
    const h = altura * Math.min(1, 0.25 + muro.tempo / 0.22);
    return { x: muro.x - largura / 2, y: CHAO_Y - h, w: largura, h };
  }

  atingirBarreira(dano, y) {
    const muro = this.muralha;
    if (!muro) return;
    muro.vida -= Math.max(0, dano || 0);
    muro.impacto = 0.13;
    this.f.jogo.particulas.faiscas(muro.x, y, 9, "#afb2bb", 145, this.f);
    if (muro.vida <= 0) this.desmoronar();
    else this.f.jogo.audio.pedra("pedra");
  }

  desmoronar() {
    const { x } = this.muralha;
    this.muralha = null;
    this.impacto(x, 37, 0.46);
  }

  impacto(x, raio, duracao) {
    const f = this.f;
    this.marcas.push({ x, raio, tempo: 0, duracao });
    f.jogo.particulas.poeira(x, CHAO_Y, 12, f);
    f.jogo.particulas.faiscas(x, CHAO_Y - 8, 14, "#969ca8", 185, f);
    f.jogo.audio.pedra("impacto");
  }

  atualizar(dt) {
    const f = this.f;
    if (!f.estaVivo()) return;
    for (const acao of Object.keys(this.recargas))
      this.recargas[acao] = Math.max(0, this.recargas[acao] - dt);
    if (this.muralha) {
      this.muralha.tempo += dt;
      this.muralha.impacto = Math.max(0, this.muralha.impacto - dt);
      if (this.muralha.tempo + 1e-8 >= MURALHA_PEDRA.duracao) this.desmoronar();
    }
    for (const marca of this.marcas) marca.tempo += dt;
    this.marcas = this.marcas.filter((marca) => marca.tempo < marca.duracao);
    this.atualizarFormacoes(dt);
    if (!this.invocacao) return;
    const { acao, poder, x } = this.invocacao;
    if (f.estado !== ESTADOS.SPECIAL || f.golpeAtual !== poder.anim || !f.estaVivo()) {
      this.invocacao = null;
      return;
    }
    if (f.estadoTempo + 1e-8 < poder.preparo) return;
    this.invocacao = null;
    if (acao === "soco") {
      const centro = this.posicaoMuralha();
      if (centro === null) return;
      this.muralha = { x: centro, vida: MURALHA_PEDRA.vida, tempo: 0, impacto: 0 };
      this.recargas.soco = poder.recarga;
      this.impacto(centro, 28, 0.35);
    } else if (acao === "especial") {
      this.meteoro = { x, tempo: f.estadoTempo - poder.preparo, impacto: 0.76 };
    } else {
      this.coluna = { x, tempo: 0, impacto: 0.21, atingiu: false };
    }
  }

  atualizarFormacoes(dt) {
    const meteoro = this.meteoro;
    if (meteoro) {
      meteoro.tempo += dt;
      if (meteoro.tempo + 1e-8 >= meteoro.impacto) {
        this.meteoro = null;
        this.impacto(meteoro.x, 83, 0.94);
        this.f.jogo._tremor(5);
        this.acertarArea(meteoro.x, 78, 140, 0.18, -270, 145);
      }
    }
    const coluna = this.coluna;
    if (coluna) {
      coluna.tempo += dt;
      if (!coluna.atingiu && coluna.tempo + 1e-8 >= coluna.impacto) {
        coluna.atingiu = true;
        this.impacto(coluna.x, 36, 0.43);
        this.f.jogo._tremor(3);
        this.acertarArea(coluna.x, 37, 117, 0.08, -570, 0);
      }
      if (coluna.tempo >= 0.62) this.coluna = null;
    }
  }

  acertarArea(x, raio, altura, percentual, impulsoVertical, knockback) {
    const f = this.f;
    const alvo = f.oponente;
    const area = { x: x - raio, y: CHAO_Y - altura, w: 2 * raio, h: altura };
    if (!alvo.estaVivo() || !alvo.hurtboxAtingida(area)) return;
    const dano = alvo.vidaMax * percentual;
    const res = alvo.receberGolpe({
      atacante: f, dano, knockback, derruba: true, impulsoVertical, origemX: f.x,
    });
    f.jogo._feedbackAcerto(f, alvo, res, res.dano ?? dano, x, CHAO_Y - 45, false);
  }

  movimento(dt, noChaoAnterior) {
    const f = this.f;
    if (noChaoAnterior !== f.noChao && (f.estado === ESTADOS.JUMP || f.estado === ESTADOS.LAND)) {
      f.jogo.particulas.poeira(f.x, CHAO_Y, f.noChao ? 12 : 6, f);
      if (f.noChao) f.jogo.audio.pedra("passo");
    }
    if (f.estado !== ESTADOS.WALK || !f.noChao) {
      this.passos = 0;
      return;
    }
    this.passos += dt * (Math.abs(f.vx) / 95);
    if (this.passos >= 0.48) {
      this.passos %= 0.48;
      f.jogo.particulas.poeira(f.x, CHAO_Y, 3, f);
      f.jogo.audio.pedra("passo");
    }
  }

  static rocha(ctx, recursos, tipo, x, y, w, h, angulo = 0) {
    const img = recursos.rochasPedra?.[tipo];
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angulo);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  static rachaduras(ctx, x, raio, tempo, opacidade) {
    ctx.save();
    ctx.globalAlpha = opacidade;
    ctx.translate(x, CHAO_Y);
    ctx.strokeStyle = "#1c1d24";
    ctx.lineWidth = 2;
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4 + 0.13;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let i = 1; i <= 5; i++) {
        const p = i / 5 * raio * Math.min(1, tempo * 8);
        ctx.lineTo(Math.cos(a + 0.15 * (i % 2)) * p, Math.sin(a) * p * 0.19);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  desenharTerreno(ctx) {
    const f = this.f;
    const r = f.recursos;
    if (f.estado === ESTADOS.ENTRY || f.estado === ESTADOS.VICTORY) {
      const t = f.estadoTempo;
      const p = f.estado === ESTADOS.ENTRY ? Math.max(0, 1 - t * 1.4) : Math.min(1, t * 1.65);
      if (p > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(f.x - 122, CHAO_Y - 192, 244, 192);
        ctx.clip();
        PedraCombate.rocha(ctx, r, "coluna", f.x - 46 * f.facing, CHAO_Y + 67 - p * 135,
          105, 147, -0.12 * f.facing);
        PedraCombate.rocha(ctx, r, "coluna", f.x + 40 * f.facing, CHAO_Y + 44 - p * 91,
          66, 94, 0.15 * f.facing);
        ctx.restore();
      }
    }
    for (const marca of this.marcas) {
      const p = marca.tempo / marca.duracao;
      PedraCombate.rachaduras(ctx, marca.x, marca.raio, marca.tempo + 0.08, 1 - p);
      for (let i = 0; i < 7; i++) {
        const tamanho = (1 - p) * (8 + i % 4 * 3);
        const x = marca.x + (i - 3) * p * marca.raio * 0.54;
        const y = CHAO_Y - Math.sin(Math.PI * p) * (18 + i % 3 * 12);
        PedraCombate.rocha(ctx, r, "rocha", x, y, tamanho, tamanho, p * (i + 1));
      }
    }
    if (this.muralha) {
      const caixa = this.caixaBarreira();
      const muro = this.muralha;
      const vibra = Math.sin(muro.impacto * 156) * muro.impacto * 21;
      ctx.save();
      ctx.beginPath();
      ctx.rect(caixa.x - 20, caixa.y, caixa.w + 40, caixa.h + 4);
      ctx.clip();
      PedraCombate.rocha(ctx, r, "muralha", muro.x + vibra, CHAO_Y + 77 - caixa.h, 58, 154);
      ctx.restore();
    }
    if (this.coluna) {
      const c = this.coluna;
      PedraCombate.rachaduras(ctx, c.x, 52, c.tempo + 0.04, Math.max(0, 1 - c.tempo));
      const p = Math.max(0, Math.min(1, (c.tempo - 0.07) / 0.14, (0.62 - c.tempo) / 0.2));
      ctx.save();
      ctx.beginPath();
      ctx.rect(c.x - 52, CHAO_Y - 134, 104, 134);
      ctx.clip();
      PedraCombate.rocha(ctx, r, "coluna", c.x, CHAO_Y + 60 - p * 122, 84, 124);
      ctx.restore();
    }
    if (this.meteoro) {
      const m = this.meteoro;
      const p = Math.max(0, (m.tempo - 0.26) / 0.5);
      ctx.save();
      ctx.translate(m.x, CHAO_Y - 2);
      ctx.fillStyle = "#10111780";
      ctx.strokeStyle = "#e2e3f0";
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -m.tempo * 93;
      ctx.beginPath();
      ctx.ellipse(0, 0, 78, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      if (p > 0) {
        const y = -101 + (CHAO_Y + 49) * p * p;
        for (let i = 1; i < 5; i++) {
          ctx.save();
          ctx.globalAlpha = 0.32 / i;
          PedraCombate.rocha(ctx, r, "rocha", m.x + i * 4, y - 24 * i, 74, 72, p * 3 - i);
          ctx.restore();
        }
        PedraCombate.rocha(ctx, r, "rocha", m.x, y, 102, 98, p * 3);
      }
    }
  }

  desenharAura(ctx) {
    const f = this.f;
    const t = f.estadoTempo;
    if (f.estado === ESTADOS.FIREBALL && !f.projetilLancado) {
      const tamanho = 7 + Math.min(22, t * 110);
      PedraCombate.rocha(ctx, f.recursos, "rocha", f.x + f.facing * 47, f.y - 122, tamanho, tamanho, t * 8);
    }
    const ritual = [ESTADOS.ENTRY, ESTADOS.VICTORY, ESTADOS.DEFEAT].includes(f.estado) ||
      f.golpeAtual === "meteoro";
    if (!ritual || t > 1.55) return;
    for (let i = 0; i < 7; i++) {
      const a = i * 2.1 + t * (f.estado === ESTADOS.VICTORY ? 3 : 0.7);
      const x = f.x + Math.cos(a) * (29 + t * 25);
      const y = f.y - Math.max(0, (156 - i * 19) * Math.max(0, 1 - t * 0.65));
      const tamanho = 4 + i % 4 * 3;
      PedraCombate.rocha(ctx, f.recursos, "rocha", x, y, tamanho, tamanho, t * 4);
    }
  }
}
