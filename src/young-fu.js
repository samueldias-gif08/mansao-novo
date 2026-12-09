"use strict";

const PODERES_YOUNG_FU = {
  soco: { golpe: "sopro", efeito: "nuvem", espera: 0.1, duracao: 1, recarga: 2.2 },
  especial: { golpe: "vortice", espera: 0.18, duracao: 1.5, recarga: 7 },
  provoca: { golpe: "dominio", efeito: "dominio", espera: 0.32, duracao: 5, recarga: 15 },
};

class CombateNevoa {
  static formasNevoa = [];
  static coresNevoa = ["#ecdeffc4", "#b9a2e587", "#8973bc50", "#52416e00"];
  static coresChama = ["#8459ca33", "#b98cf9", "#f8efff", "#b691ff"];

  constructor(lutador, poderes = PODERES_YOUNG_FU) {
    this.f = lutador;
    this.poderes = poderes;
    this.duracaoDominio = Object.values(poderes).find((poder) => poder.efeito === "dominio").duracao;
    this.corRastro = "#aa88e0";
    this.corImpacto = "#b8a0e2";
    this.velocidadeVento = 280;
    this.alcanceVento = 470;
    this.tempoAura = 0;
    this.reiniciar();
  }

  reiniciar() {
    this.recargas = { soco: 0, especial: 0, provoca: 0 };
    this.limpar();
  }

  limpar() {
    this.nuvem = null;
    this.vento = 0;
    this.dominio = 0;
    this.recuoGuarda = 0;
    this.conjuracao = null;
  }

  comando(acoes) {
    const f = this.f;
    const acao = acoes.find((nome) => this.poderes[nome]);
    if (!acao) return false;
    if (!f.podeAgir() || !f.noChao || this.recargas[acao] > 0 || f.controle.quer("defende")) {
      return false;
    }
    const poder = this.poderes[acao];
    this.recargas[acao] = poder.recarga;
    this.conjuracao = poder;
    f.vx = 0;
    f.irPara(ESTADOS.SPECIAL, true, poder.golpe);
    return true;
  }

  atualizarAura(dt) {
    this.tempoAura = (this.tempoAura + dt) % 120;
    this.recuoGuarda = Math.max(0, this.recuoGuarda - dt);
  }

  atualizarCombate(dt) {
    const f = this.f;
    for (const acao of Object.keys(this.poderes)) {
      this.recargas[acao] = Math.max(0, this.recargas[acao] - dt);
    }
    if ((f.estado === ESTADOS.KICK || Math.abs(f.vx) > 65) &&
        Math.floor(this.tempoAura * 22) !== Math.floor((this.tempoAura - dt) * 22)) {
      const chutando = f.estado === ESTADOS.KICK;
      f.jogo.particulas.rastro(f.x + f.facing * (chutando ? 55 : -34),
        f.y - (chutando ? 78 : 9), this.corRastro, f);
    }
    this.atualizarNuvem(dt);
    this.dominio = Math.max(0, this.dominio - dt);
    if (this.vento > 0) {
      this.puxar(Math.min(dt, this.vento));
      this.vento = Math.max(0, this.vento - dt);
    }
    const poder = this.conjuracao;
    if (!poder) return;
    if (f.estado !== ESTADOS.SPECIAL || f.golpeAtual !== poder.golpe) {
      this.conjuracao = null;
      return;
    }
    if (f.estadoTempo + 1e-8 < poder.espera) return;
    this.conjuracao = null;
    f.jogo.audio.espirito(poder.som || poder.golpe, !!f.perfil.moox);
    this.executarPoder(poder);
  }

  executarPoder(poder) {
    if (poder.efeito === "nuvem") {
      const f = this.f;
      this.nuvem = {
        x: Math.max(40, Math.min(MUNDO_L - 40, f.x + f.facing * 94)),
        y: f.y - 75, tempo: 0, pulso: 0, duracao: poder.duracao,
        dano: Math.round(f.oponente.vidaMax * 0.03),
      };
    } else if (poder === this.poderes.especial) {
      this.vento = poder.duracao;
    } else {
      this.dominio = poder.duracao;
    }
  }

  atualizarNuvem(dt) {
    const nuvem = this.nuvem;
    if (!nuvem) return;
    nuvem.tempo = Math.min(nuvem.duracao, nuvem.tempo + dt);
    while (nuvem.pulso < 3 && nuvem.tempo + 1e-8 >= (nuvem.pulso + 1) * 0.25) {
      nuvem.pulso++;
      const alvo = this.f.oponente;
      const caixa = { x: nuvem.x - 60, y: nuvem.y - 60, w: 120, h: 120 };
      if (!alvo.estaVivo() || alvo.invencivel > 0 || alvo.swan?.anulaDano(this.f) || alvo.estado === ESTADOS.SHELL_GUARD ||
          alvo.estado === ESTADOS.SHADOW_GUARD || !alvo.hurtboxAtingida(caixa)) continue;
      const defendeu = (alvo.estado === ESTADOS.BLOCK || alvo.swan?.emGuarda()) &&
        (nuvem.x - alvo.x) * alvo.facing >= 0;
      const parcela = Math.round(nuvem.dano * nuvem.pulso / 3) -
        Math.round(nuvem.dano * (nuvem.pulso - 1) / 3);
      const dano = defendeu ? Math.floor(parcela * 0.15) : parcela;
      alvo.hp = Math.max(0, alvo.hp - dano);
      if (dano > 0) this.f.ganharEspecial(dano);
      if (alvo.hp <= 0) alvo.irPara(ESTADOS.KO, true);
    }
    if (nuvem.tempo + 1e-8 >= nuvem.duracao) this.nuvem = null;
  }

  puxar(dt) {
    const f = this.f;
    const alvo = f.oponente;
    if (!f.estaVivo() || !alvo.estaVivo() || alvo.invencivel > 0 ||
        [ESTADOS.CAPTURED, ESTADOS.SHELL_GUARD, ESTADOS.SHADOW_GUARD, ESTADOS.TELEPORT].includes(alvo.estado) ||
        Math.abs(alvo.y - f.y) > 170) return;
    const dx = f.x - alvo.x;
    const distancia = Math.abs(dx);
    const minima = Math.max(73, (f.hurtbox().w + alvo.hurtbox().w) / 2 + 8);
    if (distancia <= minima || distancia > this.alcanceVento) return;
    const guarda = alvo.estado === ESTADOS.BLOCK && Math.sign(dx) === alvo.facing;
    const passo = Math.min(distancia - minima, (guarda ? 76 : this.velocidadeVento) * dt);
    alvo.x = Math.max(40, Math.min(MUNDO_L - 40, alvo.x + Math.sign(dx) * passo));
  }

  intensidadeDominio() {
    const duracao = this.duracaoDominio;
    return Math.max(0, Math.min(1, (duracao - this.dominio) / 1.05, this.dominio / 0.85));
  }

  desenhar(ctx) {
    const f = this.f;
    const t = this.tempoAura;
    const abatido = [ESTADOS.DEFEAT, ESTADOS.KO].includes(f.estado);
    const aura = abatido ? Math.max(0, 1 - f.estadoTempo / 1.4) : 1;
    const forte = this.vento > 0 || this.dominio > 0 ||
      [ESTADOS.VICTORY, ESTADOS.BLOCK].includes(f.estado);
    const comprimido = [ESTADOS.CROUCH, ESTADOS.KNOCKDOWN, ESTADOS.GETUP, ESTADOS.KO, ESTADOS.DEFEAT].includes(f.estado);
    const altura = comprimido ? 106 : 177;
    if (f.estado === ESTADOS.ENTRY) {
      this.constructor.nevoa(ctx, f.x, f.y - 15 - 55 * Math.min(f.estadoTempo, 0.75),
        112, 60, Math.max(0, 0.9 - f.estadoTempo * 0.5), t * 2.5);
    }
    for (let i = 0; i < 7; i++) {
      const fase = t * (1.3 + i * 0.16) + i * 2.4;
      const x = f.x + f.facing * (Math.sin(fase) * (35 + i * 3) - f.vx * 0.045 * f.facing);
      const y = f.y - altura * i / 6 + 8 * Math.sin(fase * 2);
      this.constructor.nevoa(ctx, x, y, 23 + i * 2, 12 + i, aura * (forte ? 0.64 : 0.36), fase);
    }
    const carregando = f.golpeAtual === "fireball" && !f.projetilLancado;
    if (carregando || [ESTADOS.IDLE, ESTADOS.ENTRY, ESTADOS.VICTORY].includes(f.estado)) {
      const raio = carregando ? 9 + 32 * Math.min(0.22, f.estadoTempo) : 7.5;
      this.constructor.chama(ctx, f.x + f.facing * 43, f.y - 110 + 3 * Math.sin(t * 5),
        raio, t, f.facing);
    }
    const nuvem = this.nuvem;
    if (nuvem) {
      const opacidade = Math.min(1, nuvem.tempo * 11, (1 - nuvem.tempo) * 4);
      for (let i = 0; i < 5; i++) {
        this.constructor.nevoa(ctx, nuvem.x + 26 * Math.sin(t * 6 + i),
          nuvem.y + 14 * Math.cos(t * 4 + i * 2), 53, 37, opacidade * 0.67, t * 4 + i);
      }
    }
    if (this.vento > 0) {
      const dx = f.oponente.x - f.x;
      const distancia = Math.min(Math.abs(dx), 460);
      for (let i = 0; i < 9; i++) {
        const fase = ((i / 9 - t * 1.5) % 1 + 1) % 1;
        this.constructor.nevoa(ctx, f.x + Math.sign(dx) * (35 + fase * distancia),
          f.y - 85 + Math.sin(fase * 12 + t * 7) * 32, 48, 10,
          Math.min(0.75, this.vento * 3), fase * 6);
      }
    }
  }

  static nevoa(ctx, x, y, w, h, alfa, fase) {
    if (alfa <= 0) return;
    const variante = Math.round((Math.sin(fase) + 1) * 3);
    const textura = this.formasNevoa[variante] ??=
      this.criarTexturaNevoa(variante / 3 - 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(fase) * 0.31);
    ctx.globalAlpha *= alfa;
    ctx.drawImage(textura, -w, -h, w * 2, h * 2);
    ctx.restore();
  }

  static criarTexturaNevoa(curva) {
    const textura = document.createElement("canvas");
    textura.width = 160;
    textura.height = 96;
    const ctx = textura.getContext("2d");
    ctx.translate(80, 48);
    ctx.scale(80, 48);
    const g = ctx.createRadialGradient(-0.16, 0.22, 0.04, 0, 0, 1);
    const [nucleo, meio, borda, fim] = this.coresNevoa;
    g.addColorStop(0, nucleo);
    g.addColorStop(0.38, meio);
    g.addColorStop(0.71, borda);
    g.addColorStop(1, fim);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-1, 0.27);
    ctx.bezierCurveTo(-0.78, -0.53, -0.39, -0.1, -0.26, -0.92);
    ctx.bezierCurveTo(0.13, -0.52, 0.35, -0.95 * curva, 0.94, -0.49);
    ctx.bezierCurveTo(0.56, 0.28, 0.97, 0.81, 0.34, 0.99);
    ctx.bezierCurveTo(-0.38, 0.87, -0.72, 0.85, -1, 0.27);
    ctx.fill();
    return textura;
  }

  static chama(ctx, x, y, raio, t, lado) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(lado, 1);
    const [cauda, meio, nucleo, brilho] = this.coresChama;
    ctx.shadowColor = brilho;
    ctx.shadowBlur = 12;
    const g = ctx.createLinearGradient(-raio * 1.8, 0, raio, 0);
    g.addColorStop(0, cauda);
    g.addColorStop(0.66, meio);
    g.addColorStop(1, nucleo);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-raio * 2.1, Math.sin(t * 18) * raio * 0.48);
    ctx.bezierCurveTo(-raio, -raio * 0.35, -raio * 0.7, -raio * 1.28, raio * 0.4, -raio * 0.71);
    ctx.bezierCurveTo(raio * 1.46, -raio * 0.21, raio * 0.94, raio * 0.78, 0, raio * 0.7);
    ctx.quadraticCurveTo(-raio * 0.83, raio * 0.61, -raio * 2.1, Math.sin(t * 18) * raio * 0.48);
    ctx.fill();
    ctx.restore();
  }

  static desenharDominio(ctx, p1, p2) {
    const ativos = [p1.combateNevoa, p2.combateNevoa].filter((nevoa) => nevoa?.dominio > 0);
    if (!ativos.length) return;
    const intensidade = Math.max(...ativos.map((nevoa) => nevoa.intensidadeDominio()));
    const t = ativos[0].tempoAura;
    for (let camada = 0; camada < 6; camada++) {
      for (let i = 0; i < 7; i++) {
        const passo = (LARGURA + 440) / 7;
        const x = (i * passo + camada * 91 + t * (28 + camada * 13)) % (LARGURA + 440) - 220;
        const y = ALTURA + 16 - camada * (54 + intensidade * 61) + 23 * Math.sin(i * 2 + t * 1.8);
        const efeito = ativos[(camada + i) % ativos.length];
        efeito.constructor.nevoa(ctx, x, y, 250 + camada * 8, 123, intensidade * 0.32, t + i + camada);
      }
    }
    ativos.find((efeito) => efeito.f.perfil.moox)?.desenharRaposaDominio(ctx, intensidade);
  }
}

class YoungFuCombate extends CombateNevoa {}
