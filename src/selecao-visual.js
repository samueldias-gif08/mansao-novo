"use strict";

const ALTURA_ARTE_SELECT = 326;
const AMPLIACAO_COMISSAO_SELECT = 1.14;

const AMBIENTES_SELECT = {
  p1: ["#d5a578", "faísca", "Projétil em arco"],
  p2: ["#a8c75c", "faísca", "Recuo evasivo"],
  p3: ["#86b7e3", "faísca", "Investidas e contra-ataques"],
  serena: ["#97db77", "folha", "Chutes encadeados"],
  android67: ["#b4ecff", "pulso", "Combos de boxe e laser"],
  belyx: ["#bc79f5", "faísca", "Teleporte e defesa sombria"],
  alessander: ["#c1a0f5", "onda", "Tornado e ondas sônicas"],
  carter: ["#f3cb7a", "folha", "Combate aéreo"],
  greeg: ["#a4e66c", "onda", "Defesa e agarrões"],
  tesoura: ["#dce6f5", "raio", "Ataques sincronizados e transformação"],
  papel: ["#e8edf6", "raio", "Papel, aprisionamento e controle de campo"],
  pedra: ["#bfc4cc", "raio", "Rochas e controle do terreno"],
  swan: ["#d9deec", "raio", "Defesa, dualidade e contra-ataques"],
  richard: ["#7bcaff", "raio", "Recuperação e absorção de vida"],
  moox: ["#eb8a51", "raio", "Bomba negra e controle de campo"],
  "young-fu": ["#c1a9ed", "raio", "Névoa espiritual e controle de campo"],
  loraine: ["#d9a8ff", "raio", "Combate aéreo e luz"],
  roe: ["#51e4a3", "raio", "Energia musical e invocação espiritual"],
  morgana: ["#ef557d", "raio", "Agarrões e poderes sobrenaturais"],
};

// Recortes ajustados à altura da cintura em cada arte.
const ENQUADRAMENTOS_SELECT = {
  greeg: [0.60],
  moox: [0.48, 0.53],
  "young-fu": [0.53],
  loraine: [0.34, 0.62],
  roe: [0.51, 0.48],
  tesoura: [0.49],
  papel: [0.37, 0.57],
  pedra: [0.48],
  swan: [0.48, 0.48],
  richard: [0.39, 0.47],
};

class SelecaoVisual {
  desenhar(jogo, ctx, agora) {
    const S = jogo.select;
    const confronto = S.saindo > 0 ? Math.min(1, (0.85 - S.saindo) / 0.48) : 0;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "low";
    this._fundo(ctx, agora, jogo);
    this._jogador(jogo, ctx, "p1", agora, confronto);
    this._jogador(jogo, ctx, "p2", agora, confronto);
    this._faixaSelecao(ctx, jogo.recursos.fundoFaixaSelecao);
    this._grade(jogo, ctx);

    ctx.textAlign = "center";
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#b8bbc9";
    const controles = jogo.modo === "2p" ? "P1  WASD + F     ·     P2  Setas + J"
      : "WASD + F / ENTER  ·  Escolha seu lutador e o da CPU";
    ctx.fillText(`${controles}     ·     Clique para escolher     ·     ESC volta`, LARGURA / 2, 530);

    for (const p of S.particulas) {
      ctx.globalAlpha = Math.max(0, p.vida / p.vidaMax) * 0.68;
      ctx.fillStyle = p.cor;
      ctx.fillRect(p.x, p.y, p.raio * 2, p.raio);
    }
    ctx.globalAlpha = 1;
    if (S.intro > 0) {
      ctx.fillStyle = `rgba(4,6,12,${Math.min(0.58, S.intro * 0.8)})`;
      ctx.fillRect(0, 0, LARGURA, ALTURA);
    }
    ctx.restore();
  }

  _pintarBase(ctx) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, LARGURA, ALTURA);
  }

  _fumaca(ctx, agora, jogo) {
    const t = agora * 0.001;
    ctx.save();
    // Volumes em três planos; somas de ondas não sincronizadas evitam um loop aparente.
    for (let plano = 0; plano < 3; plano++) {
      ctx.globalCompositeOperation = plano === 1 ? "screen" : "source-over";
      for (let i = 0; i < 13; i++) {
        const seed = i * 17.13 + plano * 29.7;
        const fase = t * (0.11 + (i % 4) * 0.018) + seed;
        const borda = i % 2 === 0 ? -85 : LARGURA + 85;
        const x = borda + Math.sin(fase * .31) * 82 + Math.sin(fase * .73) * 26;
        const y = 105 + (i * 83 + plano * 37) % 305
          + Math.sin(fase * .58) * (24 + plano * 8) - t * (plano === 2 ? 2 : 4) % 42;
        const escala = 1 + Math.sin(fase * .42) * .19;
        const rx = (88 + (i % 4) * 27) * (plano === 0 ? 1.35 : 1) * escala;
        const ry = (36 + (i % 3) * 14) * (plano === 0 ? 1.2 : 1) * escala;
        const alpha = (plano === 0 ? .11 : plano === 1 ? .19 : .12)
          * (.72 + .28 * Math.sin(fase * .37));
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(fase * .47) * .31);
        ctx.scale(rx, ry);
        const nuvem = ctx.createRadialGradient(-.2, -.12, .015, 0, 0, 1);
        nuvem.addColorStop(0, plano === 1 ? `rgba(173,82,255,${alpha * 1.55})` : `rgba(105,64,139,${alpha})`);
        nuvem.addColorStop(.34, `rgba(75,47,100,${alpha * .88})`);
        nuvem.addColorStop(.72, `rgba(38,31,51,${alpha * .48})`);
        nuvem.addColorStop(1, "rgba(12,10,19,0)");
        ctx.fillStyle = nuvem;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    }
    // Névoa rasteira, concentrada no chão e com deriva lateral lenta.
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 8; i++) {
      const x = (i * 173 + Math.sin(t * .17 + i * 2.8) * 72 + t * (5 + i % 3 * 2)) % (LARGURA + 220) - 110;
      const y = 372 + Math.sin(t * .24 + i * 3.1) * 17;
      const g = ctx.createRadialGradient(x, y, 3, x, y, 165 + i % 3 * 25);
      g.addColorStop(0, "rgba(118,70,150,.13)");
      g.addColorStop(1, "rgba(47,29,66,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - 190, y - 70, 380, 140);
    }
    ctx.restore();
  }

  _fundo(ctx, agora, jogo) {
    if (!this.fundoBase) {
      this.fundoBase = document.createElement("canvas");
      this.fundoBase.width = LARGURA;
      this.fundoBase.height = ALTURA;
      this._pintarBase(this.fundoBase.getContext("2d"));
    }
    if (!this.imagemFundoSelect) {
      this.imagemFundoSelect = new Image();
      this.imagemFundoSelect.src = "assets/lala.png";
    }
    const fundo = this.imagemFundoSelect;
    if (fundo.complete && fundo.naturalWidth > 0) {
      const proporcaoAlvo = LARGURA / ALTURA;
      const larguraFonte = Math.min(fundo.naturalWidth, fundo.naturalHeight * proporcaoAlvo);
      const alturaFonte = Math.min(fundo.naturalHeight, fundo.naturalWidth / proporcaoAlvo);
      ctx.drawImage(fundo,
        (fundo.naturalWidth - larguraFonte) / 2,
        (fundo.naturalHeight - alturaFonte) / 2,
        larguraFonte, alturaFonte, 0, 0, LARGURA, ALTURA);
      ctx.fillStyle = "rgba(0,0,0,.42)";
      ctx.fillRect(0, 0, LARGURA, ALTURA);
    } else {
      ctx.drawImage(this.fundoBase, 0, 0);
    }
    this.cursorFundo ??= { ...jogo.select.cursor };
    this.pulsoSelecao ??= { p1: -Infinity, p2: -Infinity };
    for (const slot of ["p1", "p2"]) {
      if (this.cursorFundo[slot] !== jogo.select.cursor[slot]) {
        this.cursorFundo[slot] = jogo.select.cursor[slot];
        this.pulsoSelecao[slot] = agora;
      }
    }
    this._fumaca(ctx, agora, jogo);
    // O destaque nasce em cada lado ao confirmar; os dois prontos criam o selo de confronto.
    const S = jogo.select;
    const duplo = jogo.confirmado.p1 && jogo.confirmado.p2;
    for (const slot of ["p1", "p2"]) {
      const pulsoSelecao = Math.max(0, 1 - (agora - this.pulsoSelecao[slot]) / 850);
      const energia = Math.max(S.flash[slot] / .45, jogo.confirmado[slot] ? .22 : 0, pulsoSelecao * .58);
      if (energia <= .01) continue;
      const x = slot === "p1" ? 228 : 732;
      const pulso = .5 + .5 * Math.sin(agora * .008);
      const radius = 74 + pulso * 27 + (duplo ? 18 : 0);
      const aura = ctx.createRadialGradient(x, 205, 4, x, 205, radius);
      aura.addColorStop(0, `rgba(173,83,255,${.14 * energia})`);
      aura.addColorStop(1, "rgba(127,51,210,0)");
      ctx.fillStyle = aura;
      ctx.fillRect(x - radius, 205 - radius, radius * 2, radius * 2);
    }
  }

  _ambiente(ctx, pers, esquerda, agora) {
    if (!pers || !AMBIENTES_SELECT[pers]) return;
    const [cor, tipo] = AMBIENTES_SELECT[pers];
    const origem = esquerda ? 228 : 732;
    ctx.save();
    ctx.fillStyle = cor;
    ctx.strokeStyle = cor;
    for (let i = 0; i < 13; i++) {
      const x = origem + Math.sin(i * 2.15 + agora * 0.0006) * (119 + i % 4 * 15);
      const y = 309 - (i * 41 + agora * (0.017 + i % 2 * 0.007)) % 255;
      ctx.globalAlpha = 0.13 + (i % 3) * 0.11;
      ctx.beginPath();
      if (tipo === "folha") {
        ctx.ellipse(x, y, 6, 2.15, i + agora * 0.001, 0, Math.PI * 2);
        ctx.fill();
      } else if (tipo === "onda" || tipo === "pulso") {
        ctx.ellipse(x, y, 7 + i % 4, 2.2, -0.4, 0, Math.PI * 2);
        ctx.stroke();
      } else if (tipo === "raio" && i % 3 === 0) {
        ctx.moveTo(x - 4, y - 6);
        ctx.lineTo(x + 1, y - 1);
        ctx.lineTo(x - 2, y + 1);
        ctx.lineTo(x + 4, y + 8);
        ctx.stroke();
      } else {
        ctx.fillRect(x, y, 2 + i % 3, 2);
      }
    }
    ctx.restore();
  }

  _arte(jogo, ctx, cel, esquerda, agora, alfa, deslize, confronto, flash, emDupla = false) {
    if (alfa <= 0) return;
    const pers = cel.pers;
    const arte = jogo.recursos.artesSelecao?.[pers]?.principal;
    const img = arte || jogo.recursos.retrato(pers);
    const comissao = COMISSAO.includes(pers);
    const lado = esquerda ? 1 : -1;
    const centro = (esquerda ? 242 : 718) + lado * ((emDupla ? 60 : 0) + confronto * 13 - deslize);
    ctx.save();
    ctx.globalAlpha = alfa;
    if (comissao) ctx.imageSmoothingQuality = "high";
    if (!img) {
      ctx.textAlign = "center";
      ctx.font = "italic 900 168px 'Arial Black', sans-serif";
      ctx.fillStyle = SELECT_TEMA.ouro;
      ctx.globalAlpha *= 0.54;
      ctx.fillText("?", centro, 251);
      ctx.restore();
      return;
    }
    const voo = pers === "carter";
    const y = voo ? Math.sin(agora * 0.0037) * 8 : Math.sin(agora * 0.0018) * 2;
    const [cintura, centroArte = 0.5] = (arte && ENQUADRAMENTOS_SELECT[pers])
      || [comissao || pers === "serena" || voo ? 1 : 0.76];
    const alturaFonte = Math.round(img.height * cintura);
    const larguraFonte = Math.min(img.width, Math.round(alturaFonte * 455 / ALTURA_ARTE_SELECT));
    const inicioFonte = Math.max(0, Math.min(
      img.width - larguraFonte, Math.round(img.width * centroArte - larguraFonte / 2),
    ));
    // O elenco segue a escala da Serena; Tenente Carter e MC Greeg mantêm
    // enquadramentos próprios para respeitar a composição das artes deles.
    const escala = (voo ? 302 : ALTURA_ARTE_SELECT) / alturaFonte;
    const animacao = 1 + confronto * 0.063 + flash * 0.045;
    const ampliar = comissao || pers === "serena" || ["swan", "pedra", "tesoura"].includes(pers)
      ? AMPLIACAO_COMISSAO_SELECT : pers === "greeg" ? 0.86 : 1;
    const escalaFinal = escala * animacao * ampliar;
    const escalaComposta = emDupla ? Math.min(escalaFinal, 324 / larguraFonte) : escalaFinal;
    const w = larguraFonte * escalaComposta;
    const h = alturaFonte * escalaComposta;
    const alturaBase = (voo ? 302 : ALTURA_ARTE_SELECT) * animacao;
    const yArte = emDupla || ampliar < 1 ? 354 - h : 354 - alturaBase;
    ctx.translate(centro, y - Math.sin(flash * Math.PI * 2) * 5);
    if (!esquerda) ctx.scale(-1, 1);
    ctx.drawImage(img, inicioFonte, 0, larguraFonte, alturaFonte, -w / 2, yArte, w, h);
    ctx.restore();
  }

  _jogador(jogo, ctx, slot, agora, confronto) {
    const S = jogo.select;
    const esquerda = slot === "p1";
    const tema = SELECT_TEMA[slot];
    const cel = SELECT_CELULAS[S.cursor[slot]];
    const t = 1 - (1 - S.trans[slot]) ** 3;
    const flash = S.flash[slot];
    const x = esquerda ? 24 : LARGURA - 24;
    const confirmado = jogo.confirmado[slot];
    const comissao = COMISSAO.includes(cel.pers);
    const mostrarGrupo = comissao && !S.comissaoAberta[slot] && !confirmado;
    const suporte = confirmado && comissao ? jogo.escolhaSuporte?.[slot] : null;
    ctx.save();
    ctx.beginPath();
    ctx.rect(esquerda ? 0 : LARGURA / 2, 0, LARGURA / 2, 386);
    ctx.clip();
    if (mostrarGrupo) {
      this._grupoComissao(jogo, ctx, esquerda, agora);
    } else {
      this._ambiente(ctx, cel.pers, esquerda, agora);
      if (suporte) this._arteSuporte(jogo, ctx, suporte, esquerda, agora, confronto);
      if (t < 1 && !suporte) this._arte(jogo, ctx, SELECT_CELULAS[S.prevCursor[slot]], esquerda, agora, 1 - t, -13 * t, 0, 0);
      this._arte(jogo, ctx, cel, esquerda, agora, suporte ? 1 : t, suporte ? 0 : 36 * (1 - t),
        confronto, flash, Boolean(suporte));
    }
    if (flash > 0 || confronto > 0) {
      const brilho = ctx.createRadialGradient(x + (esquerda ? 210 : -210), 157, 9,
        x + (esquerda ? 210 : -210), 157, 213);
      brilho.addColorStop(0, tema.cor);
      brilho.addColorStop(1, "#00000000");
      ctx.globalAlpha = flash * 0.4 + confronto * 0.1;
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = brilho;
      ctx.fillRect(0, 0, LARGURA, 340);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    ctx.textAlign = esquerda ? "left" : "right";
    ctx.fillStyle = tema.brilho;
    ctx.font = "italic 900 26px 'Bahnschrift', 'Arial Black', sans-serif";
    ctx.fillText(esquerda ? "P1" : jogo.modo === "1p" ? "CPU" : "P2", x, 35);
    if (confirmado) {
      ctx.fillStyle = "#fff2cd";
      ctx.font = "bold 12px 'Segoe UI', sans-serif";
      ctx.fillText("CONFIRMADO", x, 54);
    }
    this._ficha(jogo, ctx, cel, esquerda, tema, t, mostrarGrupo, suporte);
    if (S.suporte[slot] != null) this._cartoesSuporte(jogo, ctx, slot);
    else if (comissao && S.comissaoAberta[slot] && !confirmado) this._cartoesComissao(jogo, ctx, slot, cel.pers, agora);
  }

  _arteSuporte(jogo, ctx, id, esquerda, agora, confronto) {
    const img = jogo.recursos.retratosSuporte[id];
    if (!img) return;
    const lado = esquerda ? 1 : -1;
    const x = (esquerda ? 148 : LARGURA - 148) + lado * confronto * 5;
    const escala = Math.min(326 / img.height, 288 / img.width);
    const w = img.width * escala;
    const h = img.height * escala;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.translate(x, 334 - h + Math.sin(agora * 0.0018 + 1) * 2);
    ctx.scale(lado, 1);
    ctx.drawImage(img, -w / 2, 0, w, h);
    ctx.restore();
  }

  _cartoesSuporte(jogo, ctx, slot) {
    const tema = SELECT_TEMA[slot];
    const selecionado = jogo.select.suporte[slot];
    const base = retanguloSuporte(0, slot);
    ctx.save();
    ctx.textAlign = "center";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#10131dee";
    ctx.fillRect(base.x - 7, 79, 322, 188);
    ctx.fillStyle = "#f2d6a0";
    ctx.font = "italic 900 21px 'Bahnschrift Condensed', sans-serif";
    ctx.fillText("Suporte", base.x + 154, 101);
    for (const [i, id] of NOMES_SUPORTE.entries()) {
      const { x, y, w, h } = retanguloSuporte(i, slot);
      const { nome, habilidade } = SUPORTES_COMISSAO[id];
      const img = jogo.recursos.retratosSuporte[id];
      ctx.fillStyle = selecionado === i ? tema.forte : "#161b28";
      ctx.fillRect(x, y, w, h);
      if (img) {
        const altura = h - 36;
        const fonteW = Math.min(img.width, img.height * (w - 2) / altura) * 0.86;
        const fonteH = fonteW * altura / (w - 2);
        ctx.drawImage(img, (img.width - fonteW) / 2, 0, fonteW, fonteH,
          x + 1, y + 1, w - 2, altura);
      }
      ctx.fillStyle = "#111521";
      ctx.fillRect(x + 1, y + h - 35, w - 2, 34);
      ctx.strokeStyle = selecionado === i ? tema.brilho : "#5e6375";
      ctx.lineWidth = selecionado === i ? 2 : 1;
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = "#fff5e8";
      ctx.font = "bold 15px 'Bahnschrift', 'Segoe UI', sans-serif";
      ctx.fillText(nome, x + w / 2, y + h - 22);
      ctx.font = "12px 'Segoe UI', sans-serif";
      ctx.fillText(habilidade, x + w / 2, y + h - 6);
    }
    ctx.restore();
  }

  _grupoComissao(jogo, ctx, esquerda, agora) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const centro = esquerda ? 242 : 718;
    const lado = esquerda ? 1 : -1;
    const passo = 110;
    const larguraRetrato = 220;
    const ordem = esquerda ? [2, 1, 0] : [0, 1, 2];
    for (const i of ordem) {
      const pers = COMISSAO[i];
      const img = jogo.recursos.artesSelecao[pers]?.principal;
      if (!img) continue;
      const altura = img.height * larguraRetrato / img.width;
      const x = centro + (i - 1) * passo;
      const movimento = Math.sin(agora * 0.0018 + i) * 2;
      ctx.save();
      ctx.translate(x, 273 - altura + movimento);
      ctx.scale(lado, 1);
      ctx.drawImage(img, -larguraRetrato / 2, 0, larguraRetrato, altura);
      ctx.restore();
    }
    ctx.restore();
  }

  _cartoesComissao(jogo, ctx, slot, escolhido, agora) {
    const tema = SELECT_TEMA[slot];
    const ativo = jogo.select.clicadoComissao[slot] === jogo.select.cursor[slot];
    ctx.textAlign = "center";
    for (const [i, pers] of COMISSAO.entries()) {
      const recebeFoco = pers === escolhido;
      const area = retanguloComissao(i, slot, jogo.select.comissaoAberta[slot], agora);
      const img = jogo.recursos.artesSelecao[pers]?.retrato;
      ctx.fillStyle = recebeFoco ? tema.forte : "#161b28";
      ctx.fillRect(area.x, area.y, area.w, area.h);
      if (img) {
        const h = area.h - 20;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, img.width, img.height * h / area.w, area.x, area.y + 20, area.w, h);
      }
      ctx.strokeStyle = recebeFoco ? tema.brilho : "#5e6375";
      ctx.lineWidth = recebeFoco && ativo ? 3 : 1;
      ctx.strokeRect(area.x, area.y, area.w, area.h);
      ctx.fillStyle = "#fff5e8";
      ctx.font = "bold 13px 'Bahnschrift', 'Segoe UI', sans-serif";
      ctx.fillText(jogo.recursos.nome(pers), area.x + area.w / 2, area.y + 15);
    }
  }

  _ficha(jogo, ctx, cel, esquerda, tema, t, mostrarGrupo, suporte) {
    const x = esquerda ? 25 : LARGURA - 25;
    const largura = 410;
    const inicio = esquerda ? x : x - largura;
    const nome = mostrarGrupo ? "Comissão" : cel.pers ? jogo.recursos.nome(cel.pers).toUpperCase() : "ALEATÓRIO";
    const ficha = mostrarGrupo ? FICHA_PADRAO : cel.pers ? jogo.recursos.ficha(cel.pers) : null;
    const grad = ctx.createLinearGradient(inicio, 0, inicio + largura, 0);
    grad.addColorStop(esquerda ? 0 : 1, tema.forte);
    grad.addColorStop(esquerda ? 1 : 0, "#12121c");
    ctx.save();
    ctx.globalAlpha = 0.45 + 0.55 * t;
    ctx.translate((esquerda ? -1 : 1) * (1 - t) * 18, 0);
    ctx.fillStyle = grad;
    ctx.strokeStyle = tema.cor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(inicio + (esquerda ? 0 : 18), 277);
    ctx.lineTo(inicio + largura, 277);
    ctx.lineTo(inicio + largura - (esquerda ? 18 : 0), 321);
    ctx.lineTo(inicio, 321);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = esquerda ? "left" : "right";
    const textoX = x + (esquerda ? 14 : -14);
    ctx.fillStyle = "#fff5e8";
    ctx.font = "italic 900 37px 'Bahnschrift Condensed', 'Arial Narrow', 'Arial Black', sans-serif";
    ctx.fillText(nome, textoX, 310, largura - 35);
    ctx.fillStyle = "#10131de8";
    ctx.fillRect(inicio, 324, largura, 55);
    ctx.fillStyle = "#f3e5cf";
    ctx.font = "bold 13px 'Segoe UI', sans-serif";
    const especialidade = AMBIENTES_SELECT[cel.pers]?.[2];
    const estilo = COMISSAO.includes(cel.pers) ? "Estilo de luta: Indefinido"
      : ficha ? ficha.estilo.toUpperCase() : "SORTEAR LUTADOR";
    const dificuldade = ficha ? `   ·   DIFICULDADE ${ficha.dificuldade}/5` : "";
    ctx.fillText(estilo + dificuldade, textoX, 340, largura - 26);
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#c0c5d1";
    const lore = ficha?.lore?.find((frase) => !frase.startsWith("Especialidade:"));
    const apoio = suporte ? SUPORTES_COMISSAO[suporte] : null;
    const linha = mostrarGrupo ? COMISSAO.map((pers) => jogo.recursos.nome(pers)).join("  ·  ")
      : apoio ? `Suporte: ${apoio.nome}  ·  ${apoio.habilidade}`
        : [especialidade, lore].filter(Boolean).join("  ·  ");
    ctx.fillText(linha || "Escolha um personagem do elenco ao acaso.", textoX, 356, largura - 28);
    if (ficha) {
      ctx.fillStyle = tema.brilho;
      ctx.font = "bold 11px 'Segoe UI', sans-serif";
      const { forca, velocidade, defesa, especial } = ficha.atributos;
      const atributos = `FOR ${forca}   ·   VEL ${velocidade}   ·   DEF ${defesa}   ·   ESP ${especial}`;
      ctx.fillText(atributos, textoX, 372, largura - 30);
    }
    ctx.restore();
  }

  _faixaSelecao(ctx, fundo) {
    ctx.textAlign = "center";
    if (fundo) {
      ctx.drawImage(fundo, 0, 389, LARGURA, ALTURA - 389);
    } else {
      ctx.fillStyle = "#0a0c14";
      ctx.fillRect(0, 389, LARGURA, ALTURA - 389);
    }
    ctx.fillStyle = SELECT_TEMA.ouro;
    ctx.fillRect(0, 388, LARGURA, 1);
    ctx.fillStyle = "#f2d6a0";
    ctx.font = "italic 900 22px 'Bahnschrift Condensed', 'Arial Black', sans-serif";
    ctx.fillText("SELECIONE SEU LUTADOR", LARGURA / 2, 409);
  }

  _pintarRetratos(jogo, ctx) {
    for (const [i, cel] of SELECT_CELULAS.entries()) {
      if (COMISSAO.includes(cel.pers)) {
        if (cel.pers !== COMISSAO[0]) continue;
        const { x, y, w, h } = retanguloGrupoComissao();
        ctx.fillStyle = "#161b28";
        ctx.fillRect(x, y, w, h);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        for (const [indice, pers] of COMISSAO.entries()) {
          const img = jogo.recursos.artesSelecao[pers]?.retrato;
          if (!img) continue;
          const mini = retanguloMiniaturaComissao(indice);
          const altura = h - 14;
          ctx.drawImage(img, 0, 0, img.width, img.width * altura / mini.w,
            mini.x + 1, y + 1, mini.w - 2, altura);
        }
        ctx.restore();
        ctx.fillStyle = "#111521";
        ctx.fillRect(x, y + h - 13, w, 13);
        ctx.textAlign = "center";
        ctx.font = "bold 10px 'Bahnschrift', 'Segoe UI', sans-serif";
        ctx.fillStyle = "#f2f0e9";
        ctx.fillText("Comissão", x + w / 2, y + h - 4);
        ctx.lineWidth = 1;
        ctx.strokeStyle = "#5e6375";
        ctx.strokeRect(x, y, w, h);
        continue;
      }
      const { x, y, w, h } = retanguloCelulaSelect(i);
      const nomeH = h > 64 ? 17 : 14;
      const img = cel.pers && (jogo.recursos.artesSelecao?.[cel.pers]?.principal
        || jogo.recursos.artesSelecao?.[cel.pers]?.retrato || jogo.recursos.retrato(cel.pers));
      ctx.fillStyle = "#161b28";
      ctx.fillRect(x, y, w, h);
      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 1, y + 1, w - 2, h - nomeH - 1);
        ctx.clip();
        const arte = jogo.recursos.artesSelecao?.[cel.pers]?.principal;
        const [fracaoAltura, centroArte = 0.5] = (arte && ENQUADRAMENTOS_SELECT[cel.pers])
          || [cel.pers === "serena" || cel.pers === "carter" ? 1 : 0.76];
        const areaW = w - 2;
        const areaH = h - nomeH - 1;
        const fonteH = img.height * fracaoAltura;
        const fonteW = Math.min(img.width, fonteH * areaW / areaH);
        const fonteX = Math.max(0, Math.min(img.width - fonteW,
          img.width * centroArte - fonteW / 2));
        ctx.drawImage(img, fonteX, 0, fonteW, fonteH,
          x + 1, y + 1, areaW, areaH);
        ctx.restore();
      } else {
        ctx.textAlign = "center";
        ctx.fillStyle = SELECT_TEMA.ouro;
        ctx.font = `italic 900 ${Math.floor(h * 0.54)}px 'Arial Black', sans-serif`;
        ctx.fillText("?", x + w / 2, y + (h - nomeH) * 0.73);
      }
      ctx.fillStyle = "#111521";
      ctx.fillRect(x, y + h - nomeH, w, nomeH);
      ctx.font = "bold 10px 'Bahnschrift', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#f2f0e9";
      ctx.fillText(cel.pers ? jogo.recursos.nome(cel.pers).toUpperCase() : "ALEATÓRIO",
        x + w / 2, y + h - 5, w - 6);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#5e6375";
      ctx.strokeRect(x, y, w, h);
    }
  }

  _grade(jogo, ctx) {
    const S = jogo.select;
    const larguraCanvas = jogo.canvas.width;
    if (!this.retratosBase || this.retratosBase.width !== larguraCanvas) {
      const escala = larguraCanvas / LARGURA;
      const base = this.retratosBase = document.createElement("canvas");
      base.width = larguraCanvas;
      base.height = Math.ceil(97 * escala);
      const atlas = base.getContext("2d");
      atlas.setTransform(escala, 0, 0, escala, 0, -415 * escala);
      this._pintarRetratos(jogo, atlas);
    }
    const h = this.retratosBase.height * LARGURA / larguraCanvas;
    ctx.drawImage(this.retratosBase, 0, 415, LARGURA, h);
    const areaCursor = (slot) => {
      const indice = S.cursor[slot];
      const membro = COMISSAO.indexOf(SELECT_CELULAS[indice]?.pers);
      if (membro < 0) return retanguloCelulaSelect(indice);
      return S.comissaoAberta[slot] || jogo.confirmado[slot]
        ? retanguloMiniaturaComissao(membro) : retanguloGrupoComissao();
    };
    const areas = { p1: areaCursor("p1"), p2: areaCursor("p2") };
    const duplo = areas.p1.x === areas.p2.x && areas.p1.y === areas.p2.y && areas.p1.w === areas.p2.w;
    for (const slot of ["p1", "p2"]) {
      const { x, y, w, h } = areas[slot];
      const esquerda = slot === "p1";
      const tema = SELECT_TEMA[slot];
      const largura = duplo ? w / 2 : w;
      const borda = x + (duplo && !esquerda ? largura : 0);
      ctx.save();
      ctx.lineWidth = S.flash[slot] > 0 ? 10 : 6;
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = tema.cor;
      ctx.strokeRect(borda, y, largura, h);
      ctx.globalAlpha = 1;
      ctx.lineWidth = jogo.confirmado[slot] ? 3 : 2;
      ctx.strokeStyle = jogo.confirmado[slot] ? tema.brilho : tema.cor;
      ctx.strokeRect(borda, y, largura, h);
      const etiqueta = esquerda ? x + 2 : x + w - 25;
      ctx.fillStyle = tema.forte;
      ctx.fillRect(etiqueta, y + 2, 23, 14);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 9px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(esquerda ? "P1" : jogo.modo === "1p" ? "CPU" : "P2", etiqueta + 11.5, y + 12);
      ctx.restore();
    }
  }
}
