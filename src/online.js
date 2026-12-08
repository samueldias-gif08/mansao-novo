"use strict";

class ModoOnline {
  static restaurarPreferencias(jogo) {
    try {
      const prefs = JSON.parse(localStorage.getItem("mansao-perfil"))?.preferencias || {};
      for (const item of CONFIGS) {
        const v = prefs[item.id];
        const valido = item.tipo === "toggle" ? typeof v === "boolean"
          : Number.isFinite(v) && v >= item.min && v <= item.max;
        if (!valido) continue;
        item.set(v);
        item.aplicar?.(v, jogo);
      }
    } catch {}
  }

  static salvarPreferencias() {
    try {
      const perfil = JSON.parse(localStorage.getItem("mansao-perfil")) || {};
      perfil.preferencias = Object.fromEntries(CONFIGS.map((item) => [item.id, item.get()]));
      localStorage.setItem("mansao-perfil", JSON.stringify(perfil));
      return perfil.preferencias;
    } catch { return {}; }
  }

  constructor(jogo) {
    this.jogo = jogo;
    this.el = document.querySelector("#online");
    this.hud = document.querySelector("#online-hud");
    this.perfil = this.lerPerfil();
    this.slot = "p1";
    this.relogio = 0;
    this.pings = new Map();
    this.frames = [];
    this.seq = 0;
    this.atraso = 0;
    this.iniciado = false;
    this.conectarEm = 0;
    this.ativo = false;
    this.url = this.endereco();
    this.chave = "mansao-online:" + this.url;
    this.token = this.lerStorage(sessionStorage, this.chave, null);
    this.campos();
  }

  lerStorage(storage, chave, reserva) {
    try { return JSON.parse(storage.getItem(chave)) ?? reserva; }
    catch { return reserva; }
  }

  gravar(storage, chave, valor) {
    try { storage.setItem(chave, JSON.stringify(valor)); } catch {}
  }

  lerPerfil() {
    const dados = this.lerStorage(localStorage, "mansao-perfil", {});
    return {
      id: typeof dados.id === "string" ? dados.id :
        Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join("-"),
      nome: typeof dados.nome === "string" && dados.nome.trim() ? dados.nome.trim().slice(0, 20) : "Jogador",
      retrato: PERSONAGENS.includes(dados.retrato) ? dados.retrato : PERSONAGENS[0],
      preferencias: dados.preferencias || {},
    };
  }

  endereco() {
    try {
      const salvo = localStorage.getItem("mansao-online-url");
      const configurado = salvo || window.MANSAO_ONLINE_URL;
      if (configurado) {
        const url = new URL(configurado);
        if (url.protocol === "wss:" || (url.protocol === "ws:" && location.protocol !== "https:"))
          return url.href;
      }
    } catch {}
    return ["127.0.0.1", "localhost", "::1", "[::1]"].includes(location.hostname)
      ? "ws://127.0.0.1:8765" : "";
  }

  retrato(id) {
    const r = this.jogo.recursos;
    return r.artesSelecao[id]?.retrato?.src || r.retrato(id)?.src || "";
  }

  campos() {
    this.$ = (id) => this.el.querySelector("#" + id);
    this.$("online-endereco").value = this.url;
    this.$("online-servidor").onsubmit = (e) => {
      e.preventDefault();
      let url;
      try { url = new URL(this.$("online-endereco").value.trim()); }
      catch { this.mensagem("Informe um endereço WebSocket válido (ws:// ou wss://)."); return; }
      if (!(url.protocol === "wss:" || (url.protocol === "ws:" && location.protocol !== "https:"))) {
        this.mensagem(location.protocol === "https:"
          ? "Em páginas HTTPS, o servidor precisa usar wss://."
          : "O endereço precisa começar com ws:// ou wss://.");
        return;
      }
      const endereco = url.href;
      if (endereco === this.url && this.ws?.readyState === WebSocket.OPEN) {
        this.mensagem("Conectado a esse servidor.");
        return;
      }
      try { localStorage.setItem("mansao-online-url", endereco); } catch {}
      this.url = endereco;
      this.chave = "mansao-online:" + this.url;
      this.token = this.lerStorage(sessionStorage, this.chave, null);
      this.codigo = null;
      this.$("online-codigo").value = "------";
      this.$("online-conectar").querySelector("button").disabled = true;
      this.ws?.close();
      this.ws = null;
      this.conectarEm = 0;
      this.conectar();
    };
    this.$("online-nome").value = this.perfil.nome;
    this.$("online-nome").addEventListener("input", (e) => {
      const nome = e.target.value.trim();
      if (nome) {
        this.perfil.nome = nome.slice(0, 20);
        this.salvarPerfil();
      }
    });
    this.$("online-nome").addEventListener("blur", (e) => { e.target.value = this.perfil.nome; });
    this.$("online-digitos").addEventListener("input", (e) => {
      e.target.value = e.target.value.replace(/[^0-9]/g, "").slice(0, 6);
    });
    this.$("online-copiar").onclick = async () => {
      try {
        if (!this.codigo) return;
        await navigator.clipboard.writeText(this.codigo);
        this.mensagem("Código copiado.");
      } catch {
        this.$("online-codigo").focus();
        this.$("online-codigo").select();
        this.mensagem("Código selecionado para copiar.");
      }
    };
    this.$("online-conectar").onsubmit = (e) => {
      e.preventDefault();
      const codigo = this.$("online-digitos").value;
      if (this.convitePendente) return;
      if (!/^[0-9]{6}$/.test(codigo) || codigo === this.codigo) {
        this.mensagem("Informe o código de seis dígitos do outro jogador.");
        return;
      }
      if (this.enviar({ tipo: "convidar", codigo })) {
        this.convitePendente = true;
        this.mensagem("Procurando jogador…");
      }
    };
    this.$("online-foto").onclick = () => this.$("online-retratos").showModal();
    this.$("online-confirmar-foto").onclick = () => this.$("online-retratos").close();
    this.$("online-fechar-fotos").onclick = () => this.$("online-retratos").close();
    this.$("online-aceitar").onclick = () => this.responder("aceitar");
    this.$("online-recusar").onclick = () => this.responder("recusar");
    this.$("online-voltar").onclick = () => this.sair();
    this.$("online-retomar").onclick = () => {
      this.noMenu = false;
      if (this.sala) this.aplicarSala(this.sala);
    };
    this.hud.querySelector("#online-confirmar").onclick = () => this.escolher(true);
    this.hud.querySelector("#online-sair-partida").onclick = () => this.sairSala();
    for (const botao of this.hud.querySelectorAll("[data-voto]"))
      botao.onclick = () => this.enviar({ tipo: "voto", opcao: botao.dataset.voto });
    this.hud.querySelector("#online-menu").onclick = () => {
      this.noMenu = true;
      this.jogo.tela = TELAS.ONLINE;
    };
    this.el.addEventListener("keydown", (e) => {
      // O teclado do jogo não deve interceptar espaços, setas ou Enter nos formulários.
      e.stopPropagation();
    });
    window.addEventListener("blur", () => {
      if (!this.ativo) return;
      this.jogo.entrada.pressionadas.clear();
      this.pulsos = 0;
      this.enviarEntrada(0, 0);
    });
    this.renderizarRetratos();
  }

  salvarPerfil() {
    this.perfil.preferencias = ModoOnline.salvarPreferencias();
    this.gravar(localStorage, "mansao-perfil", this.perfil);
    this.enviar({ tipo: "perfil", nome: this.perfil.nome, retrato: this.perfil.retrato });
  }

  renderizarRetratos() {
    this.$("online-avatar").src = this.retrato(this.perfil.retrato);
    const grade = this.$("online-grade");
    grade.replaceChildren();
    for (const id of PERSONAGENS) {
      const botao = document.createElement("button");
      const imagem = document.createElement("img");
      const nome = document.createElement("span");
      imagem.src = this.retrato(id);
      imagem.alt = "";
      nome.textContent = this.jogo.recursos.nome(id);
      botao.type = "button";
      botao.setAttribute("aria-pressed", id === this.perfil.retrato);
      botao.append(imagem, nome);
      botao.onclick = () => {
        this.perfil.retrato = id;
        this.$("online-avatar").src = imagem.src;
        grade.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
        botao.setAttribute("aria-pressed", "true");
        this.salvarPerfil();
      };
      grade.append(botao);
    }
  }

  mensagem(texto) {
    this.$("online-mensagem").textContent = texto;
    this.hud.querySelector("#online-evento").textContent = texto;
  }

  abrir() {
    this.ativo = true;
    this.noMenu = false;
    this.jogo.debug = false;
    this.jogo.tela = TELAS.ONLINE;
    this.jogo.audio.garantir();
    this.perfil.preferencias = ModoOnline.salvarPreferencias();
    this.gravar(localStorage, "mansao-perfil", this.perfil);
    this.conectar();
  }

  conectar() {
    if (!this.url) {
      this.conectarEm = Infinity;
      this.mensagem("Servidor online não configurado. Informe um endereço wss:// ativo acima.");
      return;
    }
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.mensagem(this.sala ? "Tentando reconectar…" : "Conectando ao servidor…");
    const ws = this.ws = new WebSocket(this.url);
    ws.onopen = () => {
      if (this.ws !== ws || !this.ativo) return ws.close();
      this.enviar({ tipo: "ola", versao: VERSAO_ONLINE, token: this.token,
        perfil: { nome: this.perfil.nome, retrato: this.perfil.retrato },
        mapas: this.jogo.catalogo.mapas.map((m) => m.arquivo) });
      this.ping();
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws || !this.ativo) return;
      try { this.receber(JSON.parse(e.data)); }
      catch (erro) {
        console.error(erro);
        this.mensagem("Falha ao carregar os recursos da partida.");
      }
    };
    ws.onerror = () => {
      if (this.ws === ws && this.ativo)
        this.mensagem("Não foi possível alcançar esse servidor. Confira o endereço e se o backend está ativo.");
    };
    ws.onclose = (e) => {
      if (this.ws !== ws || !this.ativo) return;
      this.codigo = null;
      this.$("online-codigo").value = "------";
      this.$("online-conectar").querySelector("button").disabled = true;
      this.pings.clear();
      this.convitePendente = false;
      this.remotoPausado = true;
      this.pulsos = 0;
      this.conectarEm = e.code === 4001 ? Infinity : performance.now() + 1800;
      this.mensagem(e.code === 4001 ? "Sessão aberta em outra aba." :
        this.sala ? "Jogador desconectado. Tentando reconectar…" :
          "Servidor indisponível. Confira o endereço e se o backend está ativo; tentando reconectar…");
    };
  }

  enviar(dados) {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(dados));
    return true;
  }

  ping() {
    const id = Date.now();
    this.ultimoPing = performance.now();
    this.pings.set(id, this.ultimoPing);
    if (this.pings.size > 8) this.pings.delete(this.pings.keys().next().value);
    this.enviar({ tipo: "ping", id });
  }

  responder(tipo) {
    this.enviar({ tipo });
    this.$("online-convite").hidden = true;
  }

  sair() {
    this.sairSala();
    this.ativo = false;
    this.ws?.close();
    this.ws = null;
    this.el.hidden = true;
    this.hud.hidden = true;
    this.jogo.musica.tocar("menu");
    this.jogo._entrarModo(3);
  }

  sairSala() {
    if (this.sala) this.enviar({ tipo: "sair" });
    this.sala = null;
    this.partida = null;
    this.sim = null;
    this.jogo.tela = TELAS.ONLINE;
    this.jogo.musica.tocar("menu");
    this.$("online-convite").hidden = true;
  }

  receber(d) {
    if (d.tipo === "sessao") {
      this.codigo = d.codigo;
      const renovou = this.token && this.token !== d.token;
      if (renovou && this.sala) this.sairSala();
      this.token = d.token;
      this.prontoEnviado = null;
      this.gravar(sessionStorage, this.chave, this.token);
      this.$("online-codigo").value = d.codigo;
      this.$("online-conectar").querySelector("button").disabled = false;
      this.mensagem(renovou ? "Sessão anterior expirada." : "Conexão estabelecida.");
    } else if (d.tipo === "pong" && this.pings.has(d.id)) {
      this.latencia = Math.max(0, performance.now() - this.pings.get(d.id));
      this.relogio = d.agora - Date.now() + this.latencia / 2;
      this.pings.delete(d.id);
    } else if (d.tipo === "mensagem" || d.tipo === "erro") {
      if (!d.texto.includes("Aguardando resposta")) this.convitePendente = false;
      this.mensagem(d.texto);
    } else if (d.tipo === "convite") {
      const c = this.$("online-convite");
      c.querySelector("img").src = this.retrato(d.jogador.retrato);
      c.querySelector("p").textContent = d.jogador.nome + " (" + d.jogador.codigo + ") convidou você para lutar.";
      c.hidden = false;
    } else if (d.tipo === "fechar_convite") {
      this.$("online-convite").hidden = true;
    } else if (d.tipo === "sala_encerrada") {
      this.sala = this.partida = this.sim = null;
      this.jogo.tela = TELAS.ONLINE;
      this.jogo.musica.tocar("menu");
      this.mensagem(d.texto);
    } else if (d.tipo === "sala") {
      this.aplicarSala(d);
    } else if (d.tipo === "quadros" && d.partida === this.partida) {
      for (let i = 0; i < d.frames.length; i++) this.frames[d.base + i] = d.frames[i];
      this.total = Math.max(this.total, d.total);
      if (d.estado) this.oficial = d.estado;
    }
  }

  aplicarSala(sala) {
    const anterior = this.sala;
    this.sala = sala;
    this.slot = sala.slot === 0 ? "p1" : "p2";
    this.convitePendente = false;
    this.$("online-convite").hidden = true;
    this.remotoPausado = !sala.conectados.every(Boolean);
    if (this.remotoPausado) this.mensagem("Jogador desconectado. Aguardando reconexão…");
    else if (anterior && !anterior.conectados.every(Boolean)) this.mensagem("Conexão restabelecida.");
    if (anterior?.id !== sala.id || (sala.fase !== "resultado" && anterior?.fase === "resultado"))
      this.noMenu = false;
    if (this.noMenu) return;
    this.jogo.modo = "online";
    if (sala.fase === "selecao") {
      this.partida = null;
      if (this.jogo.tela !== TELAS.SELECT) this.jogo._iniciarSelect();
      for (const [i, slot] of ["p1", "p2"].entries()) {
        const personagem = sala.escolhas[i];
        const celula = SELECT_CELULAS.findIndex((c) => c.pers === personagem);
        if (celula >= 0) this.jogo._alterarCursorSelect(slot, celula);
        this.jogo.escolha[slot] = PERSONAGENS.indexOf(personagem);
        if (sala.confirmados[i] && !this.jogo.confirmado[slot]) this.jogo.select.flash[slot] = 0.45;
        this.jogo.confirmado[slot] = sala.confirmados[i];
        if (sala.confirmados[i]) {
          this.jogo.escolhaSuporte[slot] = sala.suportes?.[i] ?? null;
          delete this.jogo.select.suporte[slot];
        }
      }
    } else {
      if (!sala.partida) return;
      if (this.partida !== sala.partida) this.preparar(sala);
      this.seq = Math.max(this.seq, (sala.ultimoSeq ?? -1) + 1);
      this.total = Math.max(this.total, sala.quadroAtual || 0);
      if (sala.fase === "carregando" && !sala.carregados[sala.slot] && this.prontoEnviado !== this.partida) {
        if (this.enviar({ tipo: "pronto", partida: this.partida })) this.prontoEnviado = this.partida;
      }
      if (sala.fase === "resultado") {
        if (this.sim?.estado().vencedor) this.jogo.tela = TELAS.VITORIA;
        this.mostrarResultado(sala);
      }
    }
  }

  preparar(sala) {
    this.partida = sala.partida;
    this.seq = 0;
    this.frames = [];
    this.total = 0;
    this.sim = null;
    this.oficial = null;
    this.trocouEstado = false;
    this.dessincronizado = false;
    this.ultimoConferido = -1;
    this.pulsos = 0;
    this.pausaApresentada = false;
    this.acumulado = 0;
    this.solicitou = 0;
    this.jogo.entrada.pressionadas.clear();
    this.jogo.escolha = Object.fromEntries(["p1", "p2"].map((id, i) =>
      [id, PERSONAGENS.indexOf(sala.escolhas[i])]));
    this.jogo.escolhaSuporte = { p1: sala.suportes?.[0] ?? null, p2: sala.suportes?.[1] ?? null };
    this.jogo._confirmarMapa(this.jogo.catalogo.mapas.find((m) => m.arquivo === sala.mapa) || null);
  }

  escolher(confirmar = false, indice = this.jogo.select.cursor[this.slot]) {
    if (this.sala?.fase !== "selecao" || this.sala.confirmados[this.sala.slot]) return;
    if (confirmar && indice === this.jogo.select.cursor[this.slot] && this.jogo._abrirComissao(this.slot)) return;
    let personagem = SELECT_CELULAS[indice]?.pers;
    if (confirmar && COMISSAO.includes(personagem) && this.jogo._abrirSuporte(this.slot)) return;
    if (!personagem) {
      if (!confirmar) return;
      personagem = PERSONAGENS[Math.floor(Math.random() * PERSONAGENS.length)];
    }
    const suporte = confirmar && COMISSAO.includes(personagem)
      ? NOMES_SUPORTE[this.jogo.select.suporte[this.slot]] ?? null : null;
    if (this.enviar({ tipo: "escolher", personagem, confirmar, suporte })) {
      this.jogo._alterarCursorSelect(this.slot, indice);
      this.jogo.somUI.tocar(confirmar ? "selecionar" : "personagem");
    }
  }

  selecionar() {
    const j = this.jogo;
    if (j.entrada.voltar) {
      if (j.select.suporte[this.slot] == null) return this.sairSala();
      delete j.select.suporte[this.slot];
      return;
    }
    if (this.sala?.confirmados[this.sala.slot]) return;
    if (j._moverCursorSelect(this.slot, "KeyA", "KeyD", "KeyW", "KeyS", j.gamepad.ler())
        && j.select.suporte[this.slot] == null)
      this.escolher();
    if (j.entrada.confirmar || j.entrada.borda("KeyF")) this.escolher(true);
  }

  enviarEntrada(segurar, pulsos) {
    if (!this.partida || this.sala?.fase !== "luta") return false;
    return this.enviar({ tipo: "entrada", partida: this.partida, seq: this.seq++, segurar, pulsos });
  }

  retomarPartida() {
    this.enviar({ tipo: "retomar", partida: this.partida });
  }

  controlar(agora) {
    const entrada = this.jogo.entrada;
    let segurar = 0;
    COMANDOS_ONLINE.forEach((acao, indice) => {
      const code = TECLAS.p1[acao];
      if (((1 << indice) & 0x20f) && entrada.estaPressionada(code)) segurar |= 1 << indice;
      if (acao === "especial" && this.jogo[this.slot]?.perfil.comissao) {
        if (entrada.borda(TECLAS[this.slot].especial)) this.pulsos |= 1 << indice;
      } else if (entrada.borda(code)) this.pulsos |= 1 << indice;
    });
    if (agora - (this.ultimaEntrada || 0) >= 15 &&
        (this.pulsos || segurar !== this.ultimoSegurar ||
         agora - (this.ultimaEntrada || 0) >= 350)) {
      if (this.enviarEntrada(segurar, this.pulsos)) this.pulsos = 0;
      this.ultimoSegurar = segurar;
      this.ultimaEntrada = agora;
    }
    entrada.limparPendentes();
  }

  atualizar(dt, agora) {
    if (!this.ativo) return false;
    if (this.url && (!this.ws || this.ws.readyState === WebSocket.CLOSED) && agora >= this.conectarEm) {
      this.conectarEm = agora + 6000;
      this.conectar();
    }
    if (this.ws?.readyState === WebSocket.OPEN && agora - (this.ultimoPing || 0) > 2500) this.ping();
    this.renderizar();
    const j = this.jogo;
    if (!this.sala || this.noMenu) {
      if (j.entrada.voltar) this.sair();
      return true;
    }
    if (this.sala.fase === "selecao") return false; // Mantém a animação da seleção atual.
    const pausaCompartilhada = this.sala.fase === "luta" && this.sala.pausadoPor != null;
    if (!pausaCompartilhada && this.pausaApresentada) {
      this.pausaApresentada = false;
      j.pausado = false;
      j.pauseModo = "menu";
      if (j.tela === TELAS.CONFIG) j.tela = TELAS.LUTA;
      j.comandoList?.fechar();
      j.entrada.pressionadas.clear();
      j.entrada.limparPendentes();
      this.pulsos = 0;
      this.ultimoSegurar = null;
    }
    if (pausaCompartilhada && this.pausaApresentada) {
      if (j.tela === TELAS.CONFIG) j._atualizar(dt);
      else j._atualizarPause();
      j.entrada.limparPendentes();
      return true;
    }
    if (j.entrada.voltar && this.sala.fase !== "resultado") {
      if (j.tela === TELAS.LUTA && this.sim && j.faseRound !== "fim") {
        if (!pausaCompartilhada) this.enviar({ tipo: "pausar", partida: this.partida });
      } else this.sairSala();
    }
    if (this.sala.fase === "luta" && !this.remotoPausado && !pausaCompartilhada && !j.entrada.voltar) this.controlar(agora);
    if (!this.partida || this.sala.fase === "carregando" || this.sala.fase === "iniciando") return true;
    if (j.tela === TELAS.VS && !this.frames[0]) {
      const restante = this.sala.inicio - Date.now() - this.relogio;
      const totalVS = VS_TIMING.entrada + VS_TIMING.confronto + VS_TIMING.round + VS_TIMING.flash;
      j._atualizarVS(Math.min(dt, Math.max(0, totalVS - 0.01 - j.vs.t)));
      this.hud.querySelector("#online-evento").textContent = this.remotoPausado ? "Aguardando reconexão…"
        : restante > 0 ? "A luta começa em " + Math.ceil(restante / 1000) : "Sincronizando…";
    }
    const atual = this.sim?.quadro || 0;
    if (this.total > atual && !this.frames[atual] && agora - this.solicitou > 250) {
      this.solicitou = agora;
      this.enviar({ tipo: "historico", partida: this.partida, quadro: atual });
    } else if (!this.total && agora - this.solicitou > 1000) {
      this.solicitou = agora;
      this.enviar({ tipo: "historico", partida: this.partida, quadro: 0 });
    }
    if (this.remotoPausado && this.sala.fase !== "resultado") return true;
    if (this.frames[0] && !this.sim) {
      j._comecarLutaAposVS();
      this.sim = new SimulacaoOnline(j, this.sala.semente);
      this.mensagem("");
    }
    if (this.sim) {
      const distancia = this.total - this.sim.quadro;
      const reserva = this.sala.fase === "resultado" || pausaCompartilhada ? 0 : 3;
      this.acumulado = Math.min(this.acumulado + dt, 0.12);
      let passos = distancia > 40 ? 100 : distancia > 10 ? 5 : Math.floor(this.acumulado / PASSO_ONLINE);
      const som = j.audio.ligado;
      if (distancia > 40) j.audio.ligado = false;
      try {
        while (passos-- > 0 && this.sim.quadro < this.total - reserva && this.frames[this.sim.quadro]) {
          this.sim.passo(this.frames[this.sim.quadro]);
          this.acumulado = Math.max(0, this.acumulado - PASSO_ONLINE);
        }
      } finally { j.audio.ligado = som; }
      this.conferirEstado();
      if (pausaCompartilhada && this.sim.quadro >= (this.sala.quadroAtual || 0)) {
        this.pausaApresentada = true;
        j.pausado = true;
        j.pauseModo = "menu";
        j.pauseIndex = 0;
        j.entrada.pressionadas.clear();
        j.entrada.limparPendentes();
        this.pulsos = 0;
        this.ultimoSegurar = null;
      }
    }
    return true;
  }

  conferirEstado() {
    if (!this.oficial || this.sim.quadro !== this.oficial.quadro || this.ultimoConferido === this.sim.quadro) return;
    this.ultimoConferido = this.sim.quadro;
    const local = this.sim.estado();
    const comparar = (a, b) => Array.isArray(a) ? Array.isArray(b) && a.length === b.length &&
      a.every((v, i) => comparar(v, b[i])) : typeof a === "number" ? Math.abs(a - b) < 0.0001 : a === b;
    const iguais = ["p1", "p2", "entidades"].every((p) => comparar(local[p], this.oficial[p]));
    if (iguais) return;
    if (!this.trocouEstado) {
      this.trocouEstado = true;
      const j = this.jogo;
      j._criarLutadores();
      j._comecarLutaAposVS();
      this.sim = new SimulacaoOnline(j, this.sala.semente);
      this.ultimoConferido = -1;
      this.mensagem("Ressincronizando a partida…");
    } else {
      this.dessincronizado = true;
      this.mensagem("Versão da simulação divergente. Confira a versão publicada do jogo.");
    }
  }

  desenharLutador(ctx, lutador, debug) {
    const pos = this.sim?.origens.get(lutador);
    const p = pos && !this.remotoPausado ? 1 - Math.min(1, this.acumulado / PASSO_ONLINE) : 0;
    if (!p || Math.abs(pos[0] - lutador.x) > 35 || Math.abs(pos[1] - lutador.y) > 35) {
      lutador.desenhar(ctx, debug);
      return;
    }
    ctx.save();
    ctx.translate((pos[0] - lutador.x) * p, (pos[1] - lutador.y) * p);
    lutador.desenhar(ctx, debug);
    ctx.restore();
  }

  mostrarResultado(sala) {
    const resultado = sala.resultado;
    if (!resultado) return;
    const box = this.hud.querySelector("#online-resultado");
    const vencedor = sala.jogadores[resultado.vencedor];
    box.querySelector("img").src = vencedor ? this.retrato(vencedor.retrato) : this.retrato(sala.escolhas[0]);
    box.querySelector("strong").textContent = vencedor ? vencedor.nome + " venceu" : "Partida encerrada";
    const estado = resultado.estado;
    const lado = sala.slot;
    const resumo = estado ? "Dano causado " + Math.round(estado.dano[1 - lado]) + " · recebido " +
      Math.round(estado.dano[lado]) + " · duração " + Math.floor(estado.quadro / 60) + " s" : "";
    box.querySelector("p").textContent = (vencedor ? this.jogo.recursos.nome(sala.escolhas[resultado.vencedor]) + " · " : "") +
      (resultado.motivo === "abandono" ? "Abandono · " : "") + resumo;
    box.querySelector("output").textContent = sala.votos[lado] ? "Aguardando adversário…" : "";
  }

  renderizar() {
    const tela = this.jogo.tela;
    this.el.hidden = tela !== TELAS.ONLINE;
    this.hud.hidden = this.el.hidden === false || !this.sala;
    this.$("online-retomar").hidden = !this.sala;
    const placa = this.hud.querySelector("#online-conexao");
    const ms = Math.round(this.latencia || 0);
    this.$("online-status").textContent = this.codigo ? "Online · " + ms + " ms" : "Sem conexão";
    this.$("online-conectar").querySelector("button").disabled = !this.codigo ||
      this.convitePendente || Boolean(this.sala);
    placa.dataset.qualidade = this.remotoPausado || ms >= 190 ? "ruim" : ms >= 100 ? "instavel" : "boa";
    placa.textContent = this.remotoPausado ? "Reconectando…" :
      ms + " ms · " + (ms >= 190 ? "conexão lenta" : ms >= 100 ? "instável" : "boa");
    const sala = this.sala;
    if (!sala) return;
    const perfil = this.hud.querySelector("#online-dupla");
    perfil.hidden = tela !== TELAS.SELECT && tela !== TELAS.VS;
    for (const [i, item] of [...perfil.children].entries()) {
      const src = this.retrato(sala.jogadores[i].retrato);
      if (item.querySelector("img").getAttribute("src") !== src) item.querySelector("img").src = src;
      item.querySelector("span").textContent = sala.jogadores[i].nome;
      item.querySelector("small").textContent = tela === TELAS.VS
        ? this.jogo.recursos.ficha(sala.escolhas[i]).estilo + (sala.carregados[i] ? " · pronto" : " · carregando…")
        : sala.confirmados[i] ? "Confirmado" : "";
    }
    const aceitar = this.hud.querySelector("#online-confirmar");
    aceitar.hidden = sala.fase !== "selecao";
    aceitar.disabled = sala.confirmados[sala.slot];
    aceitar.textContent = aceitar.disabled ? "Aguardando adversário…" : "Confirmar personagem";
    const resultado = this.hud.querySelector("#online-resultado");
    resultado.hidden = sala.fase !== "resultado" ||
      (sala.resultado?.motivo === "combate" && tela !== TELAS.VITORIA && !this.dessincronizado);
  }
}
