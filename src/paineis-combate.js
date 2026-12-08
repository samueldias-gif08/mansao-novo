"use strict";

const COMANDOS_BASE = [
  ["esquerda", "Andar / Correr", "Movimentação", ["esquerda", "direita"]],
  ["pula", "Pular", "Movimentação"],
  ["agacha", "Agachar", "Movimentação"],
  ["soco", "Soco", "Ataques básicos"],
  ["chute", "Chute", "Ataques básicos"],
  ["projetil", "Projétil", "Ataques especiais"],
  ["especial", "Especial", "Ataques especiais"],
  ["agarra", "Agarrão", "Agarrões"],
  ["defende", "Defender", "Defesa"],
  ["provoca", "Provocar", "Provocação"],
];
const ORDEM_CATEGORIAS_COMANDO = [...new Set(COMANDOS_BASE.map(([, , categoria]) => categoria))];
const ICONES_COMANDO = {
  "Movimentação": "↔", "Ataques básicos": "◆", "Ataques especiais": "ϟ",
  "Agarrões": "✦", "Defesa": "⛨", "Provocação": "♪",
};
const ROTULOS_SETAS = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓" };
const NOMES_GOLPES_COMANDO = {
  kick_high: "Chute alto", kick_front: "Chute frontal", kick_side: "Chute lateral",
  kick_armada: "Armada", kick_martelo: "Martelo", kick_queixada: "Queixada",
  punch_step: "Soco de avanço", punch_hook: "Gancho", punch_jab: "Jab",
};

function rotuloTeclaComando(codigo) {
  return ROTULOS_SETAS[codigo] ?? codigo.replace(/^(Key|Digit)/, "");
}

function estadoComando(f, acao) {
  const segundos = (tempo) => tempo > 0 ? `${Math.ceil(tempo)} s` : "Pronto";
  const tempos = f.combateNevoa?.recargas || f.richard?.recargas || f.pedra?.recargas
    || f.papel?.recargas || f.swan?.recargas || f.tesoura?.recargas;
  if (f.tesoura && (acao === "especial" || acao === "provoca")) {
    const ativo = acao === "especial" ? f.tesoura.emTransformacao : f.tesoura.emGiro;
    if (ativo) {
      const poder = acao === "especial" ? TESOURA.transforma : TESOURA.giro;
      return `${Math.max(0, poder.fim - f.estadoTempo).toFixed(1)} s ativo`;
    }
  }
  if (f.papel && acao === "soco" && f.oponente?.prisaoPapel?.dono === f)
    return `${f.oponente.prisaoPapel.restante.toFixed(1)} s preso · ${segundos(tempos.soco)}`;
  if (f.papel?.escudo && acao === "provoca")
    return `${Math.ceil(f.papel.escudo.vida)} PV · ${segundos(PAPEL_ESCUDO.duracao - f.papel.escudo.tempo)}`;
  if (tempos && Number.isFinite(tempos[acao])) {
    const custo = (f.pedra && PODERES_PEDRA[acao]?.custo) || (f.papel && PODERES_PAPEL[acao]?.custo)
      || (f.richard && PODERES_RICHARD[acao]?.custo)
      || (f.swan && acao === "provoca" && SWAN.custoCombo)
      || (f.tesoura && acao === "provoca" && TESOURA.giro.custo);
    if (tempos[acao] <= 0 && custo > f.especial) return `${custo}% de energia`;
    return segundos(tempos[acao]);
  }
  if (acao === "especial") {
    if (f.roe) return segundos(f.roe.recargaCoelho);
    if (f.perfil.especial?.controleRecarga) return segundos(f.recargaPatrulha);
  }
  if (acao === "provoca") {
    if (f.loraine) return segundos(f.loraine.recargaLuz);
    if (f.roe || f.perfil.invocacaoRaios) return segundos(f.recargaRaios);
  }
  return "";
}

function comandosDoLutador(f, teclas = TECLAS[f.slot]) {
  const { perfil, personagem, recursos } = f;
  const dados = recursos.manifest.players[personagem]?.comandos || {};
  const tem = (...anims) => anims.some((anim) => recursos.temSprite(personagem, anim));
  const voo = perfil.vooPermanente;
  const padroes = {
    esquerda: voo ? { nome: "Voar lateralmente" } : {},
    pula: voo ? { nome: "Subir" } : {},
    agacha: voo ? { nome: "Descer" } : {},
    soco: perfil.comissao ? { nome: "Chute" } : perfil.socoTriplo ? { nome: "Soco triplo" } : { disponivel: tem("punch") },
    chute: perfil.comissao ? { nome: "Rasteira" } : { disponivel: tem("kick", "kick_mid", "kick_jump", "lunge", ...(perfil.chutes || [])) },
    projetil: { nome: perfil.projetil?.fireball?.rotulo, disponivel: tem("fireball") },
    especial: {
      nome: perfil.defesaCasco?.rotulo || perfil.teleporte?.rotulo || perfil.especial?.rotulo
        || (perfil.projetil?.super?.forma === "laser" ? "Raio laser" : undefined),
      disponivel: !perfil.comissao && (Boolean(perfil.defesaCasco || perfil.teleporte || perfil.especial) || tem("special")),
    },
    provoca: {
      nome: perfil.invocacaoRaios?.rotulo || voo?.rotuloGolpe || perfil.defesaSombria?.rotulo
        || perfil.ondaSonica?.rotulo || (perfil.voo ? "Voar (2 s)" : undefined),
      disponivel: Boolean(perfil.comissao || perfil.invocacaoRaios || voo || perfil.defesaSombria
        || perfil.ondaSonica || perfil.voo) || tem("taunt"),
      categoria: perfil.invocacaoRaios || voo || perfil.defesaSombria || perfil.ondaSonica || perfil.voo
        ? "Ataques especiais" : undefined,
    },
  };
  const acoes = new Map();
  for (const [acao, nome, categoria, chaves = [acao]] of COMANDOS_BASE) {
    const ajuste = padroes[acao];
    acoes.set(acao, { acao, nome: ajuste?.nome || nome, categoria: ajuste?.categoria || categoria,
      disponivel: ajuste?.disponivel ?? true, chaves });
  }
  for (const [acao, ficha] of Object.entries(dados.acoes || {})) {
    acoes.set(acao, { acao, chaves: [acao], ...acoes.get(acao), disponivel: true, ...ficha });
  }

  const variantes = [...(dados.variantes || [])];
  const nomeGolpe = (id, tipo) => NOMES_GOLPES_COMANDO[id]
    || `${tipo} ${id.replace(/^(kick|punch)_/, "").replaceAll("_", " ")}`;
  if (perfil.chutes?.length && !perfil.comissao) {
    const chutes = [
      [perfil.chutes[0], "Em pé"],
      [perfil.chuteAvanco, "Avançando"],
      [perfil.chuteCombo, "Durante combo"],
      ...(!perfil.chuteCombo ? perfil.chutes.slice(1).map((id) => [id, "Durante combo"]) : []),
    ];
    for (const [id, contexto] of chutes) {
      if (id && id !== "kick" && tem(id))
        variantes.push({ nome: nomeGolpe(id, "Chute"), chaves: ["chute"], categoria: "Ataques básicos", contexto });
    }
  }
  if (perfil.socos?.length && !perfil.comissao && !perfil.socoTriplo && !dados.acoes?.soco) {
    for (const id of new Set(perfil.socos.slice(1))) {
      if (id !== "punch" && tem(id))
        variantes.push({ nome: nomeGolpe(id, "Soco"), chaves: ["soco"],
          categoria: "Ataques básicos", contexto: "Durante combo" });
    }
  }
  if (perfil.chuteAereoGiro && tem(perfil.chuteAereoGiro))
    variantes.push({ nome: nomeGolpe(perfil.chuteAereoGiro, "Chute"),
      categoria: "Ataques básicos", chaves: ["chute"], contexto: "No ar, avançando ou durante combo" });
  variantes.push({ nome: "Defesa baixa", categoria: "Defesa", chaves: ["agacha", "defende"] });
  if (!perfil.comissao && !voo && !perfil.socoTriplo && !dados.acoes?.soco && tem("soco_baixo"))
    variantes.push({ nome: "Soco baixo", categoria: "Ataques básicos", chaves: ["agacha", "soco"] });
  if (!perfil.comissao && !voo && tem("kick_mid"))
    variantes.push({ nome: "Rasteira", categoria: "Ataques básicos", chaves: ["agacha", "chute"] });
  if (tem("kick_jump") && !voo)
    variantes.push({ nome: "Chute aéreo", categoria: "Ataques básicos", chaves: ["pula", perfil.comissao ? "soco" : "chute"] });
  if (personagem === CONFIG.dashFrente.exclusivoPersonagem)
    variantes.push({ nome: "Investida frontal", categoria: "Movimentação", chaves: ["especial"], direcao: "Frente" });
  if (personagem === CONFIG.backdash.exclusivoPersonagem)
    variantes.push({ nome: "Recuo rápido", categoria: "Defesa", chaves: ["especial"], direcao: "Trás" });
  if (perfil.roe?.esquiva || perfil.moox)
    variantes.push({ nome: "Esquiva para trás", categoria: "Defesa",
      chaves: ["esquerda", "direita"], direcao: "Trás ×2" });

  const linhas = [];
  for (const item of [...acoes.values(), ...variantes]) {
    if (item.disponivel === false || (item.slots && !item.slots.includes(f.slot))) continue;
    if (!item.chaves?.length || item.chaves.some((acao) => !teclas[acao])) continue;
    const teclasExibidas = item.chaves.map((acao) => rotuloTeclaComando(teclas[acao]));
    if (item.direcao) teclasExibidas.unshift(item.direcao);
    linhas.push({ nome: item.nome, categoria: item.categoria, teclas: teclasExibidas, contexto: item.contexto,
      estado: item.acao ? estadoComando(f, item.acao) : "" });
  }
  return linhas;
}

class ComandoList {
  constructor(painel, voltar) {
    this.painel = painel;
    this.colunas = painel.querySelector(".comando-colunas");
    this.botao = painel.querySelector("[data-comando-voltar]");
    this.botao.addEventListener("click", voltar);
  }

  abrir(jogo) {
    this.colunas.replaceChildren(...[jogo.p1, jogo.p2].map((f) => this._jogador(f, jogo)));
    this.painel.hidden = false;
    this.botao.focus({ preventScroll: true });
  }

  fechar() {
    this.painel.hidden = true;
    this.botao.blur();
  }

  rolar(delta) {
    for (const coluna of this.colunas.children) coluna.scrollTop += delta;
  }

  _elemento(tag, texto, classe) {
    const el = document.createElement(tag);
    if (texto) el.textContent = texto;
    if (classe) el.className = classe;
    return el;
  }

  _retrato(img) {
    if (!img) return null;
    const retrato = this._elemento("img");
    retrato.src = img.src;
    retrato.alt = "";
    return retrato;
  }

  _teclas(el, teclas) {
    for (const tecla of teclas) el.append(this._elemento("kbd", tecla));
  }

  _jogador(f, jogo) {
    const { recursos, slot, personagem } = f;
    const coluna = this._elemento("article", "", `comando-jogador comando-jogador--${slot}`);
    const perfil = this._elemento("header", "", "comando-perfil");
    const arte = recursos.artesSelecao[personagem];
    const retrato = this._retrato(arte?.retrato || recursos.retrato(personagem) || arte?.principal);
    if (retrato) perfil.append(retrato);
    const identidade = this._elemento("div");
    const estilo = recursos.manifest.players[personagem]?.ficha?.estilo;
    identidade.append(this._elemento("h2", slot === "p1" ? "JOGADOR 1" : "JOGADOR 2"),
      this._elemento("h3", recursos.nome(personagem)));
    if (estilo) identidade.append(this._elemento("p", `Estilo de luta: ${estilo}`, "comando-estilo"));
    perfil.append(identidade);
    coluna.append(perfil);

    const mapaTeclas = jogo.modo === "online" ? { ...TECLAS.p1,
      especial: f.perfil.comissao ? TECLAS[slot].especial : TECLAS.p1.especial } : TECLAS[slot];
    const grupos = new Map(ORDEM_CATEGORIAS_COMANDO.map((nome) => [nome, []]));
    for (const linha of comandosDoLutador(f, mapaTeclas)) {
      if (!grupos.has(linha.categoria)) grupos.set(linha.categoria, []);
      grupos.get(linha.categoria).push(linha);
    }
    for (const [categoria, linhas] of grupos) {
      if (!linhas.length) continue;
      const icone = ICONES_COMANDO[categoria];
      coluna.append(this._elemento("h4", icone ? `${icone}  ${categoria}` : categoria));
      const lista = this._elemento("dl");
      for (const linha of linhas) {
        const item = this._elemento("div");
        const atalhos = this._elemento("dd");
        this._teclas(atalhos, linha.teclas);
        const descricao = this._elemento("dt", linha.nome);
        if (linha.contexto) descricao.append(this._elemento("small", linha.contexto, "comando-contexto"));
        if (linha.estado && CONFIG.video.instrucoesCombate)
          descricao.append(this._elemento("small", linha.estado, "comando-recarga"));
        item.append(descricao, atalhos);
        lista.append(item);
      }
      coluna.append(lista);
    }
    const suporte = f.suporteComissao;
    if (suporte && mapaTeclas.especial) {
      const secao = this._elemento("section", "", "comando-suporte");
      const foto = this._retrato(recursos.retratosSuporte[suporte.id]);
      if (foto) secao.append(foto);
      const texto = this._elemento("div");
      const estado = suporte.acao ? "Em ação" : suporte.recarga > 0
        ? `Recarga: ${Math.ceil(suporte.recarga)} s` : "Pronto";
      texto.append(this._elemento("h4", "SUPORTE"),
        this._elemento("p", `${suporte.cfg.nome} — ${suporte.cfg.habilidade}`));
      this._teclas(texto, [rotuloTeclaComando(mapaTeclas.especial)]);
      if (CONFIG.video.instrucoesCombate) texto.append(this._elemento("small", `  ${estado}`));
      secao.append(texto);
      coluna.append(secao);
    }
    return coluna;
  }
}
