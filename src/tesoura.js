"use strict";

const TESOURA = {
  transforma: { recarga: 18, custo: 45, investida: 0.64, retorno: 1.17, fim: 1.62 },
  giro: { recarga: 12, preparo: 0.2, fim: 2 },
};

class TesouraCombate {
  constructor(f) {
    this.f = f;
    this.limpar();
  }

  limpar() {
    this.recargas = { especial: 0, provoca: 0 };
    this.chuta = 1;
    this.xAnterior = null;
    this.travouInvestida = false;
    this.contato = 0;
  }

  disponivel(acao) {
    const f = this.f;
    if (!f.estaVivo() || !f.podeAgir() || !f.noChao) return false;
    if (acao === "soco") return true;
    return this.recargas[acao] <= 0 && (acao !== "especial" || f.especial >= TESOURA.transforma.custo);
  }

  comando(acoes) {
    const acao = acoes.find((nome) =>
      ["soco", "especial", "provoca"].includes(nome) && this.disponivel(nome));
    if (!acao) return false;
    const f = this.f;
    f.vx = 0;
    f.comboContador = 1;
    f.estaAgachado = false;
    f.estaDefendendoBaixo = false;
    if (acao === "soco") {
      f.irPara(ESTADOS.PUNCH, true, "cisao_dupla");
    } else if (acao === "especial") {
      f.especial -= TESOURA.transforma.custo;
      f.invencivel = 0;
      this.recargas.especial = TESOURA.transforma.recarga;
      this.travouInvestida = false;
      this.contato = 0;
      f.irPara(ESTADOS.SPECIAL, true, "transforma_tesoura");
    } else {
      f.invencivel = 0;
      this.recargas.provoca = TESOURA.giro.recarga;
      f.irPara(ESTADOS.SPECIAL, true, "giro_tesoura");
    }
    f.jogo.audio.tesoura(acao === "especial" ? "funde" : "corte");
    return true;
  }

  get emTransformacao() {
    return this.f.estado === ESTADOS.SPECIAL && this.f.golpeAtual === "transforma_tesoura";
  }

  get gigante() {
    return this.emTransformacao && this.f.estadoTempo >= TESOURA.transforma.investida &&
      this.f.estadoTempo < TESOURA.transforma.retorno;
  }

  get fundidos() {
    return this.emTransformacao && this.f.estadoTempo >= 0.44 && this.f.estadoTempo < 1.45;
  }

  get emGiro() {
    return this.f.estado === ESTADOS.SPECIAL && this.f.golpeAtual === "giro_tesoura";
  }

  antesDaFisica(dt, lutando) {
    const f = this.f;
    this.xAnterior = f.x;
    if (!lutando) return;
    for (const acao of ["especial", "provoca"]) this.recargas[acao] = Math.max(0, this.recargas[acao] - dt);
    const t = f.estadoTempo;
    if (this.emTransformacao) {
      f.vx = this.gigante && !this.travouInvestida ? f.facing * (760 + Math.min(220, (t - 0.64) * 580)) : 0;
      if (this.gigante && t - dt < TESOURA.transforma.investida) f.jogo.audio.tesoura("investida");
    } else if (this.emGiro && t >= TESOURA.giro.preparo) {
      f.vx = f.facing * 172 * Math.min(1, (TESOURA.giro.fim - t) * 3);
    }
  }

  impacto(g) {
    if (this.emTransformacao) {
      this.travouInvestida = true;
      this.contato = this.f.estadoTempo;
      this.f.vx = 0;
      this.f.jogo.audio.tesoura("fecha");
    } else if (this.emGiro || g.membro != null) this.f.jogo.audio.tesoura("corte");
  }

  posicoes() {
    const f = this.f;
    const t = f.estadoTempo;
    let separacao = 36;
    let fase = 0;
    if (this.emGiro) {
      fase = Math.max(0, t - TESOURA.giro.preparo) * 12.8;
      separacao = 39 * Math.cos(fase);
    } else if (this.emTransformacao) {
      const p = t < 0.64 ? Math.max(0, (t - 0.22) / 0.42) : Math.min(1, (1.62 - t) / 0.45);
      separacao = 36 - 24 * p;
    } else if ([ESTADOS.BLOCK, ESTADOS.ENTRY, ESTADOS.VICTORY].includes(f.estado)) {
      separacao = 31;
    }
    return [-1, 1].map((lado, membro) => {
      const avanco = f.golpeAtual === "cisao_dupla" && membro === (t < 0.24 ? 0 : 1)
        ? 22 * Math.sin(Math.PI * Math.min(1, (t % 0.24) / 0.24)) : 0;
      const cercando = membro === 1 && f.captura && f.oponente.estado === ESTADOS.CAPTURED;
      const pinca = cercando ? f.oponente.x + f.facing * 40 : f.x + f.facing * (lado * separacao + avanco);
      return { x: Math.max(28, Math.min(MUNDO_L - 28, pinca)),
        y: f.y + (this.emGiro ? (lado * 13 * Math.sin(fase) - 13) *
          Math.max(0, Math.min(1, t / 0.2, (TESOURA.giro.fim - t) * 4)) : 0),
        lado: cercando ? -f.facing : f.facing, membro };
    });
  }

  caixas() {
    const f = this.f;
    if (this.fundidos) {
      const compacto = Math.min(1, (f.estadoTempo - 0.44) / 0.2, (1.45 - f.estadoTempo) / 0.28);
      const frente = 60 + compacto * 34;
      const tras = 55 + compacto * 3;
      return [{ x: f.x - (f.facing > 0 ? tras : frente), y: f.y - 171 + compacto * 43,
        w: frente + tras, h: 164 - compacto * 99 }];
    }
    const baixa = f.estado === ESTADOS.CROUCH || (f.estado === ESTADOS.BLOCK && f.estaDefendendoBaixo);
    return this.posicoes().map(({ x, y, membro }) => {
      const h = baixa ? 104 + membro * 8 : 175 + membro * 13;
      const w = baixa ? 47 : 42;
      return { x: x - w / 2, y: y - h, w, h };
    });
  }

  caixaUnida() {
    const caixas = this.caixas();
    const x = Math.min(...caixas.map((b) => b.x));
    const y = Math.min(...caixas.map((b) => b.y));
    return { x, y, w: Math.max(...caixas.map((b) => b.x + b.w)) - x,
      h: Math.max(...caixas.map((b) => b.y + b.h)) - y };
  }

  hitbox(g) {
    const f = this.f;
    if (this.gigante) {
      const anterior = this.xAnterior ?? f.x;
      return { x: Math.min(anterior, f.x) - (f.facing > 0 ? 52 : 97), y: f.y - 127,
        w: 149 + Math.abs(f.x - anterior), h: 65 };
    }
    if (this.emGiro) return { x: f.x - 106, y: f.y - 145, w: 212, h: 112 };
    const i = g.membro ?? (f.estado === ESTADOS.KICK ? this.chuta : null);
    if (i === null) return null;
    const corpo = this.posicoes()[i];
    return { x: f.facing > 0 ? corpo.x + g.alcance[0] : corpo.x - g.alcance[1],
      y: corpo.y + g.altura[0], w: g.alcance[1] - g.alcance[0], h: g.altura[1] - g.altura[0] };
  }

  static metal(ctx, recursos, x, y, angulo, comprimento, peloPivo = false, lado = 1) {
    const arma = recursos.armaTesoura;
    if (!arma) return;
    const proporcao = arma.height / arma.width;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(lado, 1);
    ctx.rotate(angulo);
    ctx.drawImage(arma, -comprimento * (peloPivo ? 0.395 : 0.13),
      -comprimento * proporcao / 2, comprimento, comprimento * proporcao);
    ctx.restore();
  }

  static membro(ctx, recursos, img, x, y, lado, escala, pose, numero, angulo, arma = true) {
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(lado * escala, escala);
    ctx.drawImage(img, -128, -256);
    if (arma) {
      const ancoras = recursos.manifest.players.tesoura.combate.tesoura.maos[numero];
      const [mx, my] = ancoras[pose] || ancoras[0];
      if (Math.sin(angulo) * 89 > -my - 2) {
        const tangente = Math.asin(Math.max(0, (-my - 2) / 89));
        angulo = Math.cos(angulo) < 0 ? Math.PI - tangente : tangente;
      }
      TesouraCombate.metal(ctx, recursos, mx, my, angulo, 102);
    }
    ctx.restore();
  }

  static apresentar(ctx, recursos, x, y, lado) {
    const frame = recursos.frame("tesoura", "entry", 0);
    if (!frame?.ok) return;
    TesouraCombate.membro(ctx, recursos, frame.img, x - 32 * lado, y, lado, 1, 0, 0, 1.63);
    TesouraCombate.membro(ctx, recursos, frame.par, x + 32 * lado, y, lado, 1, 0, 1, 1.52);
  }

  desenhar(ctx, fr, visivel) {
    const f = this.f;
    const t = f.estadoTempo;
    const r = f.recursos;
    const poseConjunta = r.artesSelecao.tesoura?.principal;
    if (poseConjunta && ((f.estado === ESTADOS.ENTRY && t >= 0.39 && t < 0.76) ||
        (f.estado === ESTADOS.VICTORY && t >= 0.42))) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(f.facing, 1);
      ctx.drawImage(poseConjunta, -66, -198, 132, 198);
      ctx.restore();
      return;
    }
    if (f.estado === ESTADOS.ENTRY && t < 0.35) {
      ctx.save();
      ctx.globalAlpha *= Math.min(1, t * 7);
      for (const lado of [-1, 1])
        TesouraCombate.metal(ctx, r, f.x + lado * 64, f.y - 84, 1.58, 98);
      ctx.restore();
      if (t < 0.14) return;
    }
    if (this.emTransformacao && t >= 0.29 && t < 1.55) {
      this.desenharTransformacao(ctx);
      if (t >= 0.44 && t < 1.45) return;
      ctx.save();
      ctx.globalAlpha *= t < 0.44 ? (0.44 - t) / 0.15 : (t - 1.45) / 0.1;
    } else ctx.save();
    if (visivel && fr?.ok) {
      const normal = this.posicoes();
      if (this.emGiro) normal.sort((a, b) => a.y - b.y);
      for (const { x, y, lado, membro } of normal) {
        const cobertura = f.estado === ESTADOS.KICK && this.chuta !== membro;
        const meta = cobertura ? r.meta("tesoura", "idle") : f.anim.meta;
        const pose = (membro === 0 ? meta?.poses : meta?.posesPar)?.[cobertura ? 0 : f.anim.frame] ?? 0;
        let angulo = membro ? 1.42 : 1.62;
        if (f.estado === ESTADOS.BLOCK) angulo = membro ? Math.PI - 0.75 : -0.78;
        else if (this.emGiro) angulo = (membro ? Math.PI : 0) + Math.max(0, t - 0.2) * 12.8;
        else if (f.captura) angulo = membro ? -0.49 : 0.48;
        else if (f.golpeAtual === "cisao_dupla") angulo = (membro ? -1 : 1) *
          (0.92 - 2.14 * Math.min(1, Math.max(0, (t - membro * 0.23) * 5)));
        else if (f.estado === ESTADOS.FIREBALL) angulo = (membro ? -1 : 1) * (1 - Math.min(1, t * 5));
        else if (f.estado === ESTADOS.KICK || f.estado === ESTADOS.JUMP) angulo = membro ? 0.78 : 0.92;
        const imagem = cobertura
          ? r.frame("tesoura", "idle", 0)?.[membro ? "par" : "img"]
          : membro ? fr.par : fr.img;
        TesouraCombate.membro(ctx, r, imagem, x, y, lado, 1, pose, membro, angulo);
      }
      this.desenharRastros(ctx);
    }
    ctx.restore();
  }

  desenharTransformacao(ctx) {
    const f = this.f;
    const t = f.estadoTempo;
    const r = f.recursos;
    const { investida, retorno } = TESOURA.transforma;
    const mistura = t < investida ? (t - 0.29) / (investida - 0.29)
      : t >= retorno ? 1 - (t - retorno) / (1.55 - retorno) : 1;
    const y = f.y - 97;
    if (mistura < 1) {
      const etapa = Math.min(2.999, Math.max(0, mistura * 3));
      const i = Math.floor(etapa);
      for (const [id, alfa] of [[i, 1 - etapa % 1], [i + 1, etapa % 1]]) {
        const im = r.metamorfoseTesoura?.[id];
        if (!im || alfa <= 0) continue;
        ctx.save();
        ctx.globalAlpha *= alfa * Math.min(1, mistura * 3, (1.55 - t) * 10);
        ctx.translate(f.x, f.y - 2);
        ctx.scale(f.facing, 1);
        const w = 143 + mistura * 55;
        const h = 192 - mistura * 98;
        ctx.drawImage(im, -w / 2, -h - mistura * 45, w, h);
        ctx.restore();
      }
    }
    if (mistura < 0.8) return;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, (mistura - 0.8) * 5);
    const contato = this.contato ? Math.min(1, (t - this.contato) * 13) : 0;
    const abertura = (0.44 + Math.sin(t * 9) * 0.18) * (1 - contato) + 0.04;
    if (this.gigante && !this.contato) {
      for (let i = 4; i > 0; i--) {
        ctx.save();
        ctx.globalAlpha *= (5 - i) * 0.065;
        TesouraCombate.metal(ctx, r, f.x - f.facing * i * 18, y, abertura, 166, true, f.facing);
        ctx.restore();
      }
    }
    for (const lado of [-1, 1])
      TesouraCombate.metal(ctx, r, f.x, y, lado * abertura, 198, true, f.facing);
    const metal = ctx.createRadialGradient(f.x - 3, y - 3, 1, f.x, y, 10);
    metal.addColorStop(0, "#fff");
    metal.addColorStop(0.45, "#d6dbe3");
    metal.addColorStop(1, "#393e49");
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.arc(f.x, y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  desenharRastros(ctx) {
    const f = this.f;
    const t = f.estadoTempo;
    if (!this.emGiro && f.golpeAtual !== "cisao_dupla") return;
    ctx.save();
    ctx.translate(f.x, f.y - 95);
    ctx.scale(f.facing, 1);
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i ? "#b6c8e480" : "#f7fbffda";
      ctx.beginPath();
      if (this.emGiro) ctx.ellipse(0, i * 6, 106 - i * 9, 26, -0.13, t * 13 + i, t * 13 + i + 4);
      else {
        const a = t < 0.24 ? -0.68 : 0.66;
        ctx.ellipse(36 + i * 4, 0, 73, 16 + i * 3, a, -1.35, 1.35);
      }
      ctx.stroke();
    }
    if (!this.emGiro && t >= 0.24 && t < 0.43) {
      ctx.globalAlpha *= Math.max(0, 1 - (t - 0.24) / 0.19);
      ctx.strokeStyle = "#f6faff";
      ctx.beginPath();
      ctx.ellipse(40, 0, 73, 16, -0.68, -1.35, 1.35);
      ctx.stroke();
    }
    ctx.restore();
  }
}
