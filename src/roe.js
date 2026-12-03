"use strict";

class RoeCombate {
  constructor(lutador) {
    this.lutador = lutador;
    this.config = lutador.perfil.roe;
    this.reiniciar();
  }

  reiniciar() {
    this.recargaCoelho = 0;
    this.janelaEsquiva = 0;
    this.lutador.backdashCooldown = 0;
    this.limparInvocacao();
  }

  limparInvocacao() {
    this.coelho = null;
    this.disparos = 0;
    this.apresentacao = null;
  }

  tentarEsquiva() {
    const f = this.lutador;
    if (!f.controle.borda?.(f.facing === 1 ? "esquerda" : "direita")) return false;
    if (f.backdashCooldown <= 0 && this.janelaEsquiva > 0 && this.ladoEsquiva === f.facing) {
      this.janelaEsquiva = 0;
      f.iniciarBackdash();
      return true;
    }
    this.janelaEsquiva = this.config.esquiva.janela;
    this.ladoEsquiva = f.facing;
    return false;
  }

  iniciar(solo) {
    const f = this.lutador;
    if (solo ? f.recargaRaios > 0 : this.recargaCoelho > 0 || this.coelho?.vivo) return false;
    if (!f.podeAgir() || !f.noChao || !f.oponente?.estaVivo()) return false;
    this.disparos = 0;
    f.vx = 0;
    if (solo) f.recargaRaios = this.config.solo.recarga;
    else this.recargaCoelho = this.config.coelho.recarga;
    f.irPara(ESTADOS.SPECIAL, true, solo ? "roe_solo" : "roe_coelho");
    if (solo) f.anim.tocar("solo", true);
    return true;
  }

  atualizar(dt, lutando) {
    const f = this.lutador;
    if (!lutando && (f.estado === ESTADOS.ENTRY || f.estado === ESTADOS.VICTORY)) {
      this.atualizarApresentacao(dt);
    }
    if (!lutando) return;
    this.apresentacao = null;
    this.recargaCoelho = Math.max(0, this.recargaCoelho - dt);
    this.janelaEsquiva = Math.max(0, this.janelaEsquiva - dt);
    if (f.estado !== ESTADOS.SPECIAL) return;

    if (f.golpeAtual === "roe_coelho" && !this.disparos && f.estadoTempo >= this.config.coelho.tempo) {
      this.disparos = 1;
      const coelho = new CoelhoRoe(f, this.config.coelho);
      this.coelho = coelho;
      f.jogo.projeteis.push(coelho);
      f.jogo.audio.guitarraRoe(110, true);
      f.jogo.particulas.faiscas(coelho.x, CHAO_Y - 5, 16, "#a2ffca", 100);
    } else if (f.golpeAtual === "roe_solo") {
      const tempos = this.config.solo.tempos;
      if (this.disparos < tempos.length && f.estadoTempo >= tempos[this.disparos]) {
        const segundo = this.disparos++ === 1;
        const raio = new Projetil(f, segundo ? "roe_raio2" : "roe_raio1");
        raio.origemImpacto = f.x;
        f.jogo.projeteis.push(raio);
        f.jogo.audio.guitarraRoe(segundo ? 147 : 110, true);
        f.jogo.particulas.faiscas(raio.x, raio.y, 14, raio.cor, 140);
        f.jogo._tremor(segundo ? 5 : 3);
      }
    }
  }

  atualizarApresentacao(dt) {
    const f = this.lutador;
    const vitoria = f.estado === ESTADOS.VICTORY;
    if (this.apresentacao?.estado !== f.estado) {
      this.apresentacao = { estado: f.estado, notas: 0, coelho: null };
    }
    const cena = this.apresentacao;
    const notas = vitoria ? [110, 165, 196, 220, 330] : [110, 165];
    if (cena.notas < notas.length && f.estadoTempo >= 0.38 + 0.15 * cena.notas) {
      f.jogo.audio.guitarraRoe(notas[cena.notas++]);
      if (!cena.coelho) {
        cena.coelho = new CoelhoRoe(f, this.config.coelho);
        cena.coelho.x = f.x - f.facing * 62;
        cena.coelho.direcao = f.facing;
      }
    }
    if (cena.coelho) cena.coelho.t += dt;
  }

  desenhar(ctx) {
    const f = this.lutador;
    const cena = this.apresentacao;
    if (cena?.estado === f.estado && cena.coelho && cena.coelho.t < 1.45) {
      cena.coelho.dissolucao = Math.max(0, cena.coelho.t - 1.15);
      cena.coelho.desenhar(ctx);
    }
    if (f.estado !== ESTADOS.SPECIAL || f.golpeAtual !== "roe_solo") return;
    const pulso = 0.6 + Math.sin(f.estadoTempo * 16) * 0.18;
    const [x, y] = f.perfil.projetil.roe_raio1.origem;
    const cx = f.x + x * f.facing;
    const cy = f.y + y;
    const luz = ctx.createRadialGradient(cx, cy, 1, cx, cy, 110);
    luz.addColorStop(0, this.disparos >= 2 ? "rgba(245,65,98,0.33)" : "rgba(61,255,170,0.32)");
    luz.addColorStop(1, "transparent");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = pulso;
    ctx.fillStyle = luz;
    ctx.fillRect(cx - 110, cy - 110, 220, 220);
    ctx.restore();
  }
}

class CoelhoRoe {
  constructor(dono, config) {
    this.dono = dono;
    this.config = config;
    this.alvo = dono.oponente;
    this.x = Math.max(22, Math.min(MUNDO_L - 22, dono.x + dono.facing * 48));
    this.y = CHAO_Y;
    this.direcao = dono.facing;
    this.vx = 0;
    this.vy = 0;
    this.t = 0;
    this.dissolucao = 0;
    this.esperaSalto = 0;
    this.rastro = 0;
    this.dano = config.dano;
    this.knockback = 155;
    this.vivo = true;
    this.acertou = false;
  }

  atualizar(dt) {
    this.t += dt;
    if (this.acertou || this.t >= this.config.duracao) {
      this.acertou = true;
      this.dissolucao += dt;
      this.vivo = this.dissolucao < 0.32;
      return;
    }
    if (this.t < 0.25) return;
    const dx = this.alvo.x - this.x;
    const desejada = Math.sign(dx) * this.config.velocidade;
    const passo = this.config.aceleracao * dt;
    this.vx += Math.max(-passo, Math.min(passo, desejada - this.vx));
    if (Math.abs(this.vx) > 35) this.direcao = Math.sign(this.vx);
    this.x = Math.max(22, Math.min(MUNDO_L - 22, this.x + this.vx * dt));
    this.esperaSalto -= dt;
    if (this.y >= CHAO_Y && this.esperaSalto <= 0 && this.alvo.y < CHAO_Y - 43 && Math.abs(dx) < 150) {
      this.vy = -495;
      this.esperaSalto = 0.85;
    }
    if (this.vy || this.y < CHAO_Y) {
      this.vy += 1060 * dt;
      this.y = Math.min(CHAO_Y, this.y + this.vy * dt);
      if (this.y === CHAO_Y) this.vy = 0;
    }
    this.rastro += dt;
    if (this.rastro >= 0.045) {
      this.rastro = 0;
      this.dono.jogo.particulas.rastro(this.x - this.direcao * 17, this.y - 10, "#65eab2");
    }
  }

  caixa() {
    if (this.t < 0.25) return { x: -100, y: -100, w: 0, h: 0 };
    return { x: this.x - 21, y: this.y - 35, w: 42, h: 35 };
  }

  get origemImpacto() {
    return this.x - 22 * this.direcao;
  }

  impactar() {
    this.dono.jogo.particulas.faiscas(this.x, this.y - 19, 23, "#a6ffd3", 210);
  }

  desenhar(ctx) {
    const chao = this.y === CHAO_Y;
    let pose = 0;
    if (!chao) pose = this.vy < 0 ? 6 : 7;
    else if (Math.abs(this.vx) > 35) pose = 1 + Math.floor(this.t * 19) % 5;
    else if (this.t > 0.65) pose = 8;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = 0.82 * Math.min(1, this.t / 0.25) * Math.max(0, 1 - this.dissolucao / 0.32);
    ctx.shadowColor = "#3dffae";
    ctx.shadowBlur = 14;
    if (this.t < 0.38) {
      ctx.strokeStyle = "#abffd0";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -2, 18 + this.t * 51, 6 + this.t * 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const img = this.dono.recursos.coelhoRoe?.[pose];
    if (img) {
      ctx.scale(this.direcao, 1);
      ctx.drawImage(img, -34, -56, 68, 56);
    }
    ctx.restore();
  }
}
