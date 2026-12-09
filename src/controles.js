"use strict";

/* ===========================================================================
   3) ENTRADA (INPUT)
   keydown/keyup mantêm teclas pressionadas; ações viram eventos de borda.
   NOVO: "bordas" guarda todos os códigos pressionados no quadro (para navegar
   menus), zeradas a cada frame pelo loop.
   =========================================================================== */

class Entrada {
  constructor() {
    this.pressionadas = new Set();
    this.pendentes = []; // ações de borda: {slot, acao}
    this.confirmar = false; // Enter/Espaço (avançar telas)
    this.voltar = false; // Esc (voltar telas)
    this.bordas = []; // todos os e.code pressionados neste quadro (menus)

    window.addEventListener("keydown", (e) => this._onDown(e));
    window.addEventListener("keyup", (e) => this._onUp(e));
  }

  _onDown(e) {
    if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
        e.code,
      )
    ) {
      e.preventDefault();
    }
    if (e.repeat) return;
    if (e.code === "Enter" || e.code === "Space") this.confirmar = true;
    if (e.code === "Escape") this.voltar = true;

    this.pressionadas.add(e.code);
    this.bordas.push(e.code);

    // Converte tecla -> ação de borda, por SLOT.
    for (const slot of ["p1", "p2"]) {
      const mapa = TECLAS[slot];
      if (e.code === mapa.soco) this.pendentes.push({ slot, acao: "soco" });
      if (e.code === mapa.chute) this.pendentes.push({ slot, acao: "chute" });
      if (e.code === mapa.projetil)
        this.pendentes.push({ slot, acao: "projetil" });
      if (e.code === mapa.agarra) this.pendentes.push({ slot, acao: "agarra" });
      if (e.code === mapa.especial)
        this.pendentes.push({ slot, acao: "especial" });
      if (e.code === mapa.provoca)
        this.pendentes.push({ slot, acao: "provoca" });
    }
  }

  _onUp(e) {
    this.pressionadas.delete(e.code);
  }

  estaPressionada(code) {
    return this.pressionadas.has(code);
  }

  consumirAcoes(slot) {
    const minhas = this.pendentes.filter((a) => a.slot === slot);
    this.pendentes = this.pendentes.filter((a) => a.slot !== slot);
    return minhas.map((a) => a.acao);
  }

  limparPendentes() {
    this.pendentes.length = 0;
  }

  // Borda única (pressionou agora) para navegação de menus.
  borda(code) {
    return this.bordas.includes(code);
  }
}

/* ===========================================================================
   3b) GAMEPAD — leitura mínima por BORDA para navegação de menus.
   Sem dependências: usa a Gamepad API nativa. Converte "segurar" do D-pad/
   analógico e botões em eventos de borda (disparam uma vez por pressionada),
   ideal para mover o cursor da seleção de mapa sem repetição descontrolada.
   =========================================================================== */
class GamepadNav {
  constructor() {
    this.anterior = {}; // estado do quadro anterior (para detectar a borda)
  }

  // Retorna {left,right,up,down,confirm,back}; true apenas no quadro da BORDA.
  ler() {
    const atual = {
      left: false,
      right: false,
      up: false,
      down: false,
      confirm: false,
      back: false,
    };
    const pads =
      typeof navigator !== "undefined" && navigator.getGamepads
        ? navigator.getGamepads()
        : [];
    for (const gp of pads) {
      if (!gp) continue;
      const ax = gp.axes[0] || 0;
      const ay = gp.axes[1] || 0;
      const b = gp.buttons;
      const apert = (i) => b[i] && b[i].pressed;
      if (ax < -0.5 || apert(14)) atual.left = true; // analógico ← ou D-pad ←
      if (ax > 0.5 || apert(15)) atual.right = true;
      if (ay < -0.5 || apert(12)) atual.up = true;
      if (ay > 0.5 || apert(13)) atual.down = true;
      if (apert(0) || apert(9)) atual.confirm = true; // A / Start
      if (apert(1)) atual.back = true; // B
    }
    const out = {};
    for (const k of Object.keys(atual)) out[k] = atual[k] && !this.anterior[k];
    this.anterior = atual;
    return out;
  }
}

/* ===========================================================================
   4) CONTROLE — abstração de "quem comanda" um lutador
   O Fighter pergunta ao seu Controle: o que está segurando? quais ações?
   Há dois tipos: teclado (humano) e IA. Isso desacopla slot x personagem e
   habilita o modo 1 Player.
   =========================================================================== */

// 4.1) Controle por teclado: traduz o slot do jogador via TECLAS + Entrada.
class ControleTeclado {
  constructor(entrada, slot) {
    this.entrada = entrada;
    this.slot = slot;
    this.tipo = "humano";
  }
  atualizar() {
    /* nada: o teclado já é lido pela Entrada */
  }
  // Direções/defesa são lidas como "segurar".
  quer(nome) {
    const code = TECLAS[this.slot][nome];
    return code ? this.entrada.estaPressionada(code) : false;
  }
  borda(acao) {
    return this.entrada.borda(TECLAS[this.slot][acao]);
  }
  // Ações de ataque e provocação aguardam consumo pelo lutador.
  consumir() {
    return this.entrada.consumirAcoes(this.slot);
  }
}

/* 4.2) Controle por IA: observa o mundo e gera as MESMAS intenções que um
   humano (segurar direções/defesa + disparar ações). Estratégia simples mas
   convincente: aproximar, manter distância, atacar no alcance, defender. */
class ControleIA {
  constructor(dificuldade) {
    this.tipo = "ia";
    this.cfg = CONFIG.ia[dificuldade] || CONFIG.ia.medio;
    this.dificuldade = dificuldade;
    this.segura = new Set(); // direções/defesa "seguradas" neste frame
    this.fila = []; // ações de borda a emitir
    this.plano = "esperar"; // aproximar | recuar | defender | esperar
    this.t = 0; // contagem regressiva até a próxima decisão
    this.queroBaixo = false; // intenção de soltar um soco baixo (agacha + soco)
  }

  // Recalcula intenções todo frame; decide um novo "plano" em intervalos.
  atualizar(dt, f) {
    const op = f.oponente;
    this.segura.clear();
    if (!op) return;

    const dist = op.x - f.x;
    const ad = Math.abs(dist);
    const dirOp = dist >= 0 ? "direita" : "esquerda";

    // (a) Desvio reativo: pula projétil que se aproxima.
    if (f.noChao) {
      for (const p of f.jogo.projeteis) {
        if (p.dono === f) continue;
        const vindo = (p.x < f.x && p.vx > 0) || (p.x > f.x && p.vx < 0);
        if (
          vindo &&
          Math.abs(p.x - f.x) < 230 &&
          Math.random() < this.cfg.pulaProjetil * dt * 8
        ) {
          if (f.perfil.voo && f.noChao && f.podeAgir()) this.fila.push("provoca");
          else this.segura.add("pula");
        }
      }
    }

    // (b) Decisão periódica de plano/ataque.
    this.t -= dt;
    if (this.t <= 0) {
      this.t = this.cfg.intervalo * (0.6 + Math.random() * 0.8);
      this._decidir(f, op, ad, dirOp);
    }

    // (c) Aplica o plano como "segurar".
    if (this.plano === "aproximar") this.segura.add(dirOp);
    else if (this.plano === "recuar")
      this.segura.add(dirOp === "direita" ? "esquerda" : "direita");
    else if (this.plano === "defender") this.segura.add("defende");

    // (d) Mixup baixo: agacha e, assim que estiver agachado, solta o soco baixo
    // (AGACHAR+SOCO). Espalhar por 2 frames garante que estado==CROUCH ao atacar.
    if (this.queroBaixo) {
      this.segura.add("agacha");
      if (f.estado === ESTADOS.CROUCH) {
        this.fila.push(f.combateNevoa || f.richard || f.swan || f.pedra || f.papel || f.tesoura ? "chute" : "soco");
        this.queroBaixo = false;
      }
    }
  }

  _decidir(f, op, ad, dirOp) {
    const c = this.cfg;
    const opAtacando = ESTADOS_GOLPE.has(op.estado);
    const especialPronto = !f.richard && !f.swan && !f.pedra && !f.papel && !f.tesoura && f.podeUsarEspecial();
    // Reavalia o mixup baixo a cada decisão (não fica agachado indefinidamente).
    this.queroBaixo = false;

    if (f.perfil.defesaCasco && especialPronto && f.noChao && f.podeAgir() &&
      opAtacando && ad < c.alcanceAtaque + 25 && Math.random() < c.blockChance) {
      this.fila.push("especial");
      this.plano = "esperar";
      return;
    }

    if (f.noChao && f.podeAgir() && f.perfil.defesaSombria &&
      f.recargaSombra <= 0 && opAtacando && ad < c.alcanceAtaque && Math.random() < c.blockChance) {
      this.fila.push("provoca");
      this.plano = "esperar";
      return;
    }
    if (f.noChao && f.podeAgir() && f.perfil.teleporte && f.recargaTeleporte <= 0 &&
      ad > c.alcanceAtaque && ad < c.alcanceMedio && Math.random() < c.projChance * 0.5) {
      this.fila.push("especial");
      this.plano = "esperar";
      return;
    }

    if (f.tesoura && f.noChao && f.podeAgir()) {
      const protegido = op.invencivel > 0 || [ESTADOS.BLOCK, ESTADOS.SHELL_GUARD, ESTADOS.SHADOW_GUARD].includes(op.estado);
      const acao = !protegido && op.noChao && ad >= 160 && ad < 520 && f.tesoura.disponivel("especial") ? "especial"
        : !opAtacando && ad >= 75 && ad < 155 && f.tesoura.disponivel("provoca") && Math.random() < c.agressao
          ? "provoca" : ad < 140 && f.tesoura.disponivel("soco") && Math.random() < c.agressao * 0.55 ? "soco" : null;
      if (acao) {
        this.fila.push(acao);
        this.plano = "esperar";
        return;
      }
    }

    if (f.papel && f.noChao && f.podeAgir()) {
      const ameaca = f.jogo.projeteis.some((p) => {
        const dx = p.x - f.x;
        const contato = Math.abs(dx) / Math.max(1, Math.abs(p.vx));
        return p.dono === op && p.vivo && dx * f.facing > 0 && dx * p.vx < 0 &&
          contato > 0.43 && contato < 0.83 && p.y > f.y - 176 && p.y < f.y - 28;
      });
      const aberto = !op.prisaoPapel && op.invencivel <= 0 &&
        ![ESTADOS.BLOCK, ESTADOS.SHELL_GUARD, ESTADOS.SHADOW_GUARD].includes(op.estado);
      const acao = ameaca && f.papel.disponivel("provoca") ? "provoca"
        : aberto && ad >= 120 && ad < 385 && f.papel.disponivel("soco") ? "soco"
          : ad >= 180 && ad < 640 && f.papel.disponivel("especial") ? "especial" : null;
      if (acao) {
        this.fila.push(acao);
        this.plano = "esperar";
        return;
      }
    }

    if (f.pedra && f.noChao && f.podeAgir()) {
      const projEmCurso = f.jogo.projeteis.some((p) => p.dono === op && p.vivo &&
        Math.abs(p.y - f.y + 90) < 75 && (f.x - p.x) * p.vx > 0 &&
        Math.abs(p.x - f.x) < 360 && Math.abs(p.x - f.x) > 170);
      const vulneravel = op.invencivel <= 0 && op.noChao &&
        ![ESTADOS.BLOCK, ESTADOS.SHELL_GUARD, ESTADOS.SHADOW_GUARD].includes(op.estado);
      const acao = projEmCurso && f.pedra.disponivel("soco") ? "soco"
        : vulneravel && ad >= 160 && ad <= 590 && f.pedra.disponivel("especial") ? "especial"
          : vulneravel && ad < 142 && f.pedra.disponivel("provoca") ? "provoca" : null;
      if (acao) {
        this.fila.push(acao);
        this.plano = "esperar";
        return;
      }
    }

    if (f.swan && f.noChao && f.podeAgir()) {
      const protegido = op.invencivel > 0 || [ESTADOS.BLOCK, ESTADOS.SHELL_GUARD, ESTADOS.SHADOW_GUARD].includes(op.estado);
      const acao = !protegido && ad >= 150 && ad < 480 && f.swan.disponivel("especial") ? "especial"
        : ad <= 113 && f.swan.disponivel("provoca") ? "provoca"
          : ad > 135 && ad < 610 && f.swan.disponivel("soco") ? "soco" : null;
      if (acao) {
        this.fila.push(acao);
        this.plano = "esperar";
        return;
      }
    }

    if (f.richard && f.noChao && f.podeAgir()) {
      const falta = 1 - f.hp / f.vidaMax;
      const ameaca = f.jogo.projeteis.some((p) => p.dono === op && (f.x - p.x) * p.vx > 0);
      const seguro = ad > 310 && !ameaca;
      const vulneravel = !op.invencivel && ![ESTADOS.BLOCK, ESTADOS.SHELL_GUARD, ESTADOS.SHADOW_GUARD].includes(op.estado);
      const acao = falta >= 0.13 && ad > 85 && ad < 310 && vulneravel && f.richard.disponivel("especial")
        ? "especial" : falta >= 0.23 && seguro && f.richard.disponivel("provoca")
          ? "provoca" : falta >= 0.09 && seguro && f.richard.disponivel("soco") ? "soco" : null;
      if (acao) {
        this.fila.push(acao);
        this.plano = "esperar";
        return;
      }
      if (falta >= 0.25 && !seguro && !opAtacando && f.richard.disponivel("provoca")) {
        this.plano = "recuar";
        return;
      }
    }

    if (f.combateNevoa && f.noChao && f.podeAgir()) {
      const { recargas } = f.combateNevoa;
      const ataque = f.perfil.moox ? "provoca" : "soco";
      const santuario = f.perfil.moox ? "soco" : "provoca";
      const acao = ad < 145 && recargas[ataque] <= 0 ? ataque
        : ad > 165 && ad < 465 && recargas.especial <= 0 ? "especial"
        : ad > 180 && recargas[santuario] <= 0 && !f.combateNevoa.dominio ? santuario : null;
      if (acao && Math.random() < c.projChance + 0.23) {
        this.fila.push(acao);
        this.plano = "esperar";
        return;
      }
    }

    if (f.roe && f.noChao && f.podeAgir() && ad > c.alcanceAtaque + 20 && ad < 500) {
      const solo = f.recargaRaios <= 0 && op.noChao && ad < f.perfil.projetil.roe_raio2.alcance;
      if ((solo || especialPronto) && Math.random() < c.projChance) {
        this.fila.push(solo ? "provoca" : "especial");
        this.plano = "esperar";
        return;
      }
    }

    // Defender se o oponente ataca de perto (reação).
    if (
      ad < c.alcanceAtaque + 25 &&
      opAtacando &&
      Math.random() < c.blockChance
    ) {
      this.plano = "defender";
      return;
    }

    if (ad <= c.alcanceAtaque) {
      // No alcance: atacar conforme agressividade.
      if (Math.random() < c.agressao) {
        const r = Math.random();
        if (especialPronto && !f.combateNevoa && !f.perfil.defesaCasco && r < 0.18) this.fila.push("especial");
        else if (r < 0.32) this.fila.push("agarra");
        else if (r < 0.5) this.queroBaixo = true; // soco baixo (mixup)
        else if (f.perfil.vooPermanente && r < 0.58) this.fila.push("provoca");
        else if (!f.richard && !f.swan && !f.pedra && !f.papel && r < 0.74 && (!f.combateNevoa || f.combateNevoa.recargas.soco <= 0)) this.fila.push("soco");
        else this.fila.push("chute");
        this.plano = "aproximar";
      } else {
        this.plano = Math.random() < 0.5 ? "esperar" : "recuar";
      }
    } else if (ad < c.alcanceMedio) {
      // Zona média: aproximar ou soltar projétil.
      if (Math.random() < c.projChance) {
        const temLaser = f.perfil.projetil?.super?.forma === "laser";
        const usarOnda = f.noChao && ((f.perfil.ondaSonica && f.recargaSonica <= 0) ||
          (f.perfil.invocacaoRaios && f.recargaRaios <= 0));
        const ataque = temLaser && especialPronto && f.noChao ? "especial" : usarOnda ? "provoca" : "projetil";
        this.fila.push(ataque);
        this.plano = "esperar";
      } else this.plano = "aproximar";
    } else {
      // Longe: projétil de pressão ou correr para cima.
      if (Math.random() < c.projChance) {
        this.fila.push("projetil");
        this.plano = Math.random() < 0.5 ? "esperar" : "aproximar";
      } else this.plano = "aproximar";
    }
  }

  quer(nome) {
    return this.segura.has(nome);
  }
  consumir() {
    const f = this.fila;
    this.fila = [];
    return f;
  }
}

