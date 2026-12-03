"use strict";

const PODERES_PAPEL = {
  soco: { anim: "prisao_papel", preparo: 0.24, recarga: 10, custo: 0 },
  especial: { anim: "rajada_papel", preparo: 0.32, recarga: 12, custo: 0 },
  provoca: { anim: "fortaleza_papel", preparo: 0.36, recarga: 15, custo: 30 },
};
const PAPEL_PRISAO = 2;
const PAPEL_ESCUDO = { vida: 24, duracao: 4 };
const INTERVALO_BOLAS_PAPEL = 0.13;

class PapelCombate {
  constructor(f) {
    this.f = f;
    this.limpar();
  }

  limpar() {
    this.preparo = null;
    this.rajada = null;
    this.escudo = null;
    this.fragmentos = [];
    this.recargas = { soco: 0, especial: 0, provoca: 0 };
  }

  disponivel(acao) {
    const f = this.f;
    const poder = PODERES_PAPEL[acao];
    return f.estaVivo() && f.noChao && f.podeAgir() && f.oponente?.estaVivo() &&
      this.recargas[acao] <= 0 && f.especial >= poder.custo &&
      (acao !== "provoca" || !this.escudo) &&
      (acao !== "especial" || !this.rajada);
  }

  comando(acoes) {
    const f = this.f;
    if (f.jogo.faseRound !== "lutando") return false;
    const acao = acoes.find((nome) => Object.hasOwn(PODERES_PAPEL, nome) && this.disponivel(nome));
    if (!acao) return false;
    const poder = PODERES_PAPEL[acao];
    this.recargas[acao] = poder.recarga;
    f.especial -= poder.custo;
    f.vx = 0;
    f.invencivel = 0;
    f.estaAgachado = false;
    f.estaDefendendoBaixo = false;
    f.irPara(ESTADOS.SPECIAL, true, poder.anim);
    this.preparo = { acao, poder };
    f.jogo.audio.papel("dobra");
    return true;
  }

  prender(alvo) {
    if (alvo.prisaoPapel || !alvo.estaVivo() || alvo.estado === ESTADOS.CAPTURED) return false;
    const f = this.f;
    alvo.prisaoPapel = { dono: f, x: alvo.x, restante: PAPEL_PRISAO };
    alvo.vx = 0;
    alvo.nivelVoo = 0;
    alvo.velVoo = 0;
    alvo.estaAgachado = false;
    alvo.estaDefendendoBaixo = false;
    alvo.irPara(alvo.noChao ? ESTADOS.IDLE : ESTADOS.JUMP, true);
    this.estilhacar(alvo.x, alvo.y - 86, 11);
    return true;
  }

  caixaBarreira(origem, direcao) {
    const f = this.f;
    if (!this.escudo || direcao === f.facing || (origem - f.x) * f.facing < 0) return null;
    const x = f.x + f.facing * (f.hurtbox().w / 2 + 25);
    return { x: x - 10, y: f.y - 172, w: 20, h: 146 };
  }

  atingirBarreira(dano, y) {
    if (!this.escudo) return;
    const f = this.f;
    const x = f.x + f.facing * (f.hurtbox().w / 2 + 25);
    this.escudo.vida -= Math.max(0, dano || 0);
    this.escudo.recuo = 0.16;
    this.estilhacar(x, y, 7);
    if (this.escudo.vida <= 0) this.desfazerEscudo();
  }

  desfazerEscudo() {
    const f = this.f;
    this.escudo = null;
    this.estilhacar(f.x + f.facing * (f.hurtbox().w / 2 + 25), f.y - 102, 19);
  }

  estilhacar(x, y, n) {
    const f = this.f;
    f.jogo.audio.papel("rasga");
    f.jogo.particulas.faiscas(x, y, n, "#e0e5ee", 135, f);
    this.fragmentos.push({ x, y, n: Math.min(n, 12), tempo: 0 });
  }

  atualizar(dt) {
    const f = this.f;
    if (!f.estaVivo()) return;
    for (const acao of Object.keys(this.recargas))
      this.recargas[acao] = Math.max(0, this.recargas[acao] - dt);
    for (const fx of this.fragmentos) fx.tempo += dt;
    this.fragmentos = this.fragmentos.filter((fx) => fx.tempo < 0.48);
    if (this.escudo) {
      this.escudo.tempo += dt;
      this.escudo.recuo = Math.max(0, this.escudo.recuo - dt);
      if (this.escudo.tempo + 1e-8 >= PAPEL_ESCUDO.duracao) this.desfazerEscudo();
    }
    if (this.preparo) {
      const { acao, poder } = this.preparo;
      if (f.estado !== ESTADOS.SPECIAL || f.golpeAtual !== poder.anim) this.preparo = null;
      else if (f.estadoTempo + 1e-8 >= poder.preparo) {
        this.preparo = null;
        if (acao === "soco") {
          f.jogo.projeteis.push(new Projetil(f, "selo_papel"));
          f.jogo.audio.papel("voo");
        } else if (acao === "especial") {
          this.rajada = { lado: f.facing, disparos: 0, tempo: 0 };
        } else {
          this.escudo = { vida: PAPEL_ESCUDO.vida, tempo: 0, recuo: 0 };
          f.jogo.audio.papel("dobra");
        }
      }
    }
    if (this.rajada) {
      const r = this.rajada;
      while (r.disparos < 4 && r.tempo + 1e-8 >= r.disparos * INTERVALO_BOLAS_PAPEL) {
        const bola = new Projetil(f, "bola_papel");
        bola.facing = r.lado;
        bola.vx = r.lado * Math.abs(bola.vx);
        bola.x = f.x + r.lado * (45 + (r.disparos % 2) * 8);
        bola.y = f.y - 95 - r.disparos * 14;
        bola.dano = f.oponente.vidaMax * 0.03;
        f.jogo.projeteis.push(bola);
        f.jogo.audio.papel("voo");
        r.disparos++;
      }
      if (r.disparos === 4) this.rajada = null;
      else r.tempo += dt;
    }
  }

  static imagem(ctx, recursos, tipo, x, y, w, h, angulo = 0, lado = 1) {
    const img = recursos.texturasPapel?.[tipo];
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angulo);
    ctx.scale(lado, 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  static desenharProjetil(ctx, p) {
    const r = p.dono.recursos;
    const bola = p.tipo === "bola_papel";
    const selo = p.tipo === "selo_papel";
    const tamanho = p.raio * (bola ? 2.1 : 1.5);
    for (let i = 4; i >= 1; i--) {
      ctx.save();
      ctx.globalAlpha = (5 - i) * 0.15;
      PapelCombate.imagem(ctx, r, "dobra", p.x - i * 9 * p.facing,
        p.y + Math.sin(p.t * 16 + i) * (selo ? 11 : 4), selo ? tamanho : 10,
        selo ? tamanho * 0.56 : 6, p.t * 11 + i * 1.4);
      ctx.restore();
    }
    PapelCombate.imagem(ctx, r, bola ? "bola" : selo ? "dobra" : "lamina", p.x, p.y,
      bola ? tamanho : tamanho * 1.8, bola ? tamanho : tamanho * 0.83,
      bola ? p.t * 11 * p.facing : Math.sin(p.t * 16) * 0.27, p.facing);
  }

  static desenharPrisao(ctx, alvo) {
    const prisao = alvo.prisaoPapel;
    if (!prisao) return;
    const t = PAPEL_PRISAO - prisao.restante;
    const r = prisao.dono.recursos;
    const hb = alvo.hurtbox();
    ctx.save();
    for (let i = 0; i < 8; i++) {
      const p = Math.max(0, Math.min(1, (t + 0.05) * 9 - i * 0.23));
      ctx.globalAlpha = p * (i % 3 ? 0.92 : 0.72);
      const altura = alvo.y - hb.h * (0.12 + i * 0.079);
      const x = alvo.x + Math.cos(i * 2.3 + t * 2) * (7 + (1 - p) * 41);
      PapelCombate.imagem(ctx, r, "dobra", x, altura, hb.w * (i > 3 ? 1.16 : 0.91),
        22 + i % 3 * 3, Math.sin(i * 7.2) * 0.43, i % 2 ? -1 : 1);
    }
    ctx.restore();
  }

  desenhar(ctx, corpoVisivel) {
    const f = this.f;
    const r = f.recursos;
    if (this.escudo) {
      const { vida, tempo, recuo } = this.escudo;
      const cobertura = this.caixaBarreira(f.x + f.facing * 200, -f.facing);
      const formacao = Math.min(1, 0.72 + tempo * 3.2);
      ctx.save();
      ctx.globalAlpha = Math.max(0.55, Math.min(1, (4 - tempo) * 5));
      const x = cobertura.x + cobertura.w / 2 - f.facing * recuo * 30;
      const y = cobertura.y + cobertura.h / 2;
      PapelCombate.imagem(ctx, r, "escudo", x, y, 68 * formacao, 152,
        f.facing * (0.09 + recuo), f.facing);
      for (let i = 0; i < Math.floor((1 - vida / PAPEL_ESCUDO.vida) * 7); i++)
        PapelCombate.imagem(ctx, r, "dobra", x + Math.sin(i * 12) * 19, y - 53 + i * 19,
          25 - i, 7, i * 0.75);
      ctx.restore();
    }
    for (const { x, y, n, tempo } of this.fragmentos) {
      const p = tempo / 0.48;
      ctx.save();
      ctx.globalAlpha = 1 - p;
      for (let i = 0; i < n; i++) {
        PapelCombate.imagem(ctx, r, "dobra", x + Math.cos(i * 2.4) * p * 73,
          y + Math.sin(i * 2.4) * p * 49 + p * p * 36, 9 + i % 5, 5, p * 7 + i);
      }
      ctx.restore();
    }
    if (!corpoVisivel) return;
    const t = f.estadoTempo;
    const reunindo = this.preparo?.acao;
    if (f.captura && f.oponente.estado === ESTADOS.CAPTURED) {
      const preso = f.oponente;
      for (let i = 0; i < 3; i++) {
        PapelCombate.imagem(ctx, r, "dobra", preso.x + f.facing * (i - 1) * 16,
          preso.y - 106 - i * 9, 36, 12, f.facing * (0.2 + i * 0.29));
      }
    }
    if (f.estado === ESTADOS.KICK) {
      const golpe = f.golpeCorporalAtivo();
      if (golpe) {
        const p = (t * 60 - golpe.startup) / golpe.ativo;
        ctx.save();
        ctx.globalAlpha = 0.67 * (1 - p);
        for (let i = 0; i < 5; i++) {
          PapelCombate.imagem(ctx, r, "dobra", f.x + f.facing * (golpe.alcance[1] - i * 10),
            f.y + (golpe.altura[0] + golpe.altura[1]) / 2 + i * 2, 12 + i, 5, -f.facing * (0.3 + p), f.facing);
        }
        ctx.restore();
      }
    }
    if (reunindo === "especial" || this.rajada) {
      const restantes = 4 - (this.rajada?.disparos || 0);
      for (let i = 0; i < restantes; i++) {
        const a = t * 7 + i * Math.PI / 2;
        const escala = 0.4 + Math.min(0.6, t * 3);
        PapelCombate.imagem(ctx, r, "bola", f.x + Math.cos(a) * 47,
          f.y - 116 + Math.sin(a) * 40, 24 * escala, 23 * escala, a);
      }
    }
    if (reunindo || f.estado === ESTADOS.BLOCK || f.estado === ESTADOS.ENTRY ||
        f.estado === ESTADOS.DEFEAT || f.estado === ESTADOS.VICTORY ||
        (f.estado === ESTADOS.FIREBALL && !f.projetilLancado)) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(0.85, 1.5 - t * 0.72));
      for (let i = 0; i < (reunindo === "provoca" ? 17 : 8); i++) {
        const a = i * 2.4 + t * 3.5;
        const entrada = f.estado === ESTADOS.ENTRY ? 2 - Math.min(1, t * 2.1) : 1;
        const x = f.x + Math.cos(a) * (31 + i % 5 * 5) * entrada;
        const y = f.y - 15 - (i * 41 + t * 72) % 174;
        PapelCombate.imagem(ctx, r, "dobra", x, y, 10 + i % 6 * 2, 6, a);
      }
      if (f.estado === ESTADOS.VICTORY)
        PapelCombate.imagem(ctx, r, "lamina", f.x + f.facing * 52, f.y - 142, 30, 17, Math.sin(t * 4) * 0.4, f.facing);
      ctx.restore();
    }
  }
}
