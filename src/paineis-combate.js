"use strict";

const ACOES_PAINEL_COMBATE = [
  ["Andar / Correr", "↔", "esquerda", "direita"],
  ["Pular", "↥", "pula"],
  ["Agachar", "↧", "agacha"],
  ["Soco", "✊︎", "soco"],
  ["Chute", "➚", "chute"],
  ["Projétil", "➤", "projetil"],
  ["Agarrão", "✋︎", "agarra"],
  ["Especial", "ϟ", "especial"],
  ["Defender", "⛨", "defende"],
  ["Provocar", "♪", "provoca"],
];

const ROTULOS_SETAS = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
};

class PaineisCombate {
  constructor(palco, entrada) {
    this.palco = palco;
    this.entrada = entrada;
    this.visivel = false;
    this.teclas = [];
    this.rotulos = {};
    this.recargas = {};
    this.paineis = ["p1", "p2"].map((slot) => {
      this.rotulos[slot] = {};
      this.recargas[slot] = {};
      const painel = palco.querySelector(`.painel-combate--${slot}`);
      const lista = painel.querySelector("dl");
      for (const [nome, simbolo, ...acoes] of ACOES_PAINEL_COMBATE) {
        const linha = document.createElement("div");
        const rotulo = document.createElement("dt");
        const icone = document.createElement("span");
        icone.className = "icone-combate";
        icone.setAttribute("aria-hidden", "true");
        icone.textContent = simbolo;
        const texto = document.createTextNode(nome);
        rotulo.append(icone, texto);
        this.rotulos[slot][acoes[0]] = texto;

        const atalhos = document.createElement("dd");
        for (const acao of acoes) {
          const codigo = TECLAS[slot][acao];
          const tecla = document.createElement("kbd");
          tecla.textContent = ROTULOS_SETAS[codigo] || codigo.slice(3);
          atalhos.append(tecla);
          this.teclas.push({ codigo, tecla });
        }
        if (["soco", "especial", "provoca"].includes(acoes[0])) {
          const recarga = document.createElement("small");
          recarga.className = "recarga-combate";
          recarga.hidden = true;
          rotulo.append(recarga);
          this.recargas[slot][acoes[0]] = recarga;
        }
        linha.append(rotulo, atalhos);
        lista.append(linha);
      }
      return painel;
    });
  }

  definirLutador(slot, perfil) {
    const rotulos = this.rotulos[slot];
    const roe = perfil.roe;
    const nevoa = perfil.youngFu || perfil.moox;
    this.recargas[slot].soco.hidden = !nevoa;
    this.recargas[slot].especial.hidden = !(roe || perfil.especial?.controleRecarga);
    this.recargas[slot].provoca.hidden = !(roe || perfil.invocacaoRaios);
    const laser = perfil.projetil?.super?.forma === "laser";
    rotulos.soco.data = perfil.socoTriplo ? "Soco triplo" : "Soco";
    rotulos.especial.data = perfil.defesaCasco?.rotulo || perfil.teleporte?.rotulo || perfil.especial?.rotulo || (laser ? "Raio laser" : "Especial");
    rotulos.provoca.data = perfil.invocacaoRaios?.rotulo || perfil.vooPermanente?.rotuloGolpe || perfil.defesaSombria?.rotulo || perfil.ondaSonica?.rotulo || (perfil.voo ? "Voar (2 s)" : "Provocar");
    rotulos.esquerda.data = perfil.vooPermanente ? "Voar lateralmente" : "Andar / Correr";
    rotulos.pula.data = perfil.vooPermanente ? "Subir" : "Pular";
    rotulos.agacha.data = perfil.vooPermanente ? "Descer" : "Agachar";
    rotulos.chute.data = "Chute";
    rotulos.projetil.data = "Projétil";
    rotulos.agarra.data = "Agarrão";
    rotulos.defende.data = "Defender";
    if (nevoa) {
      rotulos.soco.data = "Névoa de 1 segundo";
      rotulos.especial.data = "Vento de atração";
      rotulos.provoca.data = "Névoa na tela toda";
      this.recargas[slot].especial.hidden = false;
      this.recargas[slot].provoca.hidden = false;
    }
    if (perfil.loraine) {
      rotulos.soco.data = "Voo Circular";
      rotulos.chute.data = "Chute Imperial";
      rotulos.projetil.data = "Orbe Sombria";
      rotulos.agarra.data = "Domínio Aéreo";
      rotulos.especial.data = "Queda Celestial";
      rotulos.defende.data = "Guarda Nobre";
      rotulos.provoca.data = "Luz Absoluta";
      this.recargas[slot].provoca.hidden = false;
    }
    if (perfil.tesoura) {
      rotulos.soco.data = "Corte duplo";
      rotulos.especial.data = "Transformação em tesoura";
      rotulos.provoca.data = "Giro cortante";
      this.recargas[slot].especial.hidden = false;
      this.recargas[slot].provoca.hidden = false;
    }
    if (perfil.papel) {
      rotulos.soco.data = "Prisão de papel (2 s)";
      rotulos.especial.data = "Quatro papéis amassados";
      rotulos.provoca.data = "Escudo largo de papel";
      for (const recarga of Object.values(this.recargas[slot])) recarga.hidden = false;
    }
    if (perfil.pedra) {
      rotulos.soco.data = "Muro de pedra";
      rotulos.especial.data = "Meteoro de pedra do céu";
      rotulos.provoca.data = "Pedra que lança para o alto";
      for (const recarga of Object.values(this.recargas[slot])) recarga.hidden = false;
    }
    if (perfil.swan) {
      rotulos.soco.data = "Escudo retorn?vel (3 s)";
      rotulos.especial.data = "Raio de anula??o (4 s)";
      rotulos.provoca.data = "Combo de chute e defesa";
      for (const recarga of Object.values(this.recargas[slot])) recarga.hidden = false;
    }
    if (perfil.richard) {
      rotulos.soco.data = "Recuperar 10% da vida";
      rotulos.especial.data = "Absorver 10% da vida adversária";
      rotulos.provoca.data = "Curar 25% da vida";
      for (const recarga of Object.values(this.recargas[slot])) recarga.hidden = false;
    }
    if (roe) {
      rotulos.especial.data = "Coelho fantasma";
      rotulos.provoca.data = "Dois raios da guitarra";
    }
  }

  atualizarRecarga(elemento, tempo) {
    const texto = tempo > 0 ? `${Math.ceil(tempo)} s` : "Pronto";
    if (elemento.textContent !== texto) elemento.textContent = texto;
  }

  atualizar(visivel, p1, p2) {
    if (this.visivel !== visivel) {
      this.visivel = visivel;
      this.palco.classList.toggle("com-instrucoes", visivel);
      for (const painel of this.paineis) painel.hidden = !visivel;
    }
    if (!visivel) return;
    for (const lutador of [p1, p2]) {
      if (!lutador) continue;
      const recargas = this.recargas[lutador.slot];
      const { especial, provoca } = recargas;
      if (lutador.tesoura) {
        const { tesoura } = lutador;
        for (const acao of ["especial", "provoca"]) {
          const poder = acao === "especial" ? TESOURA.transforma : TESOURA.giro;
          const ativo = acao === "especial" ? tesoura.emTransformacao : tesoura.emGiro;
          const tempo = tesoura.recargas[acao];
          const texto = ativo ? Math.max(0, poder.fim - lutador.estadoTempo).toFixed(1) + " s ativo"
            : tempo > 0 ? Math.ceil(tempo) + " s"
              : poder.custo && lutador.especial < poder.custo ? poder.custo + "% de energia" : "Pronto";
          if (recargas[acao].textContent !== texto) recargas[acao].textContent = texto;
        }
        continue;
      }
      if (lutador.papel) {
        const { recargas: tempos, escudo } = lutador.papel;
        const prisao = lutador.oponente?.prisaoPapel;
        const presa = prisao?.dono === lutador;
        const formato = (tempo) => tempo > 0 ? Math.ceil(tempo) + " s" : "Pronto";
        const relogios = {
          soco: presa ? prisao.restante.toFixed(1) + " s preso · " + formato(tempos.soco) : formato(tempos.soco),
          especial: formato(tempos.especial),
          provoca: escudo ? (PAPEL_ESCUDO.duracao - escudo.tempo).toFixed(1) + " s · " + Math.ceil(escudo.vida) + " PV"
            : tempos.provoca <= 0 && lutador.especial < PODERES_PAPEL.provoca.custo
              ? PODERES_PAPEL.provoca.custo + "% de energia" : formato(tempos.provoca),
        };
        for (const [acao, texto] of Object.entries(relogios)) {
          if (recargas[acao].textContent !== texto) recargas[acao].textContent = texto;
        }
        continue;
      }
      if (lutador.pedra) {
        for (const [acao, tempo] of Object.entries(lutador.pedra.recargas)) {
          const custo = PODERES_PEDRA[acao].custo;
          if (tempo <= 0 && lutador.especial < custo) {
            const texto = custo + "% de energia";
            if (recargas[acao].textContent !== texto) recargas[acao].textContent = texto;
          } else this.atualizarRecarga(recargas[acao], tempo);
        }
        continue;
      }
      if (lutador.swan) {
        const { recargas: tempos, anulacao } = lutador.swan;
        const recargaRaio = tempos.especial > 0 ? Math.ceil(tempos.especial) + " s" : "Pronto";
        const rotuloRaio = anulacao > 0 ? anulacao.toFixed(1) + " s de efeito ? " + recargaRaio : recargaRaio;
        if (recargas.especial.textContent !== rotuloRaio) recargas.especial.textContent = rotuloRaio;
        if (tempos.provoca <= 0 && lutador.especial < SWAN.custoCombo) {
          const custo = SWAN.custoCombo + "% de energia";
          if (recargas.provoca.textContent !== custo) recargas.provoca.textContent = custo;
        } else this.atualizarRecarga(recargas.provoca, tempos.provoca);
        this.atualizarRecarga(recargas.soco, tempos.soco);
        continue;
      }
      const poderes = lutador.richard || lutador.combateNevoa;
      if (poderes) {
        for (const [acao, tempo] of Object.entries(poderes.recargas)) {
          this.atualizarRecarga(recargas[acao], tempo);
        }
        if (lutador.richard && poderes.recargas.provoca <= 0) {
          const custo = PODERES_RICHARD.provoca.custo;
          if (lutador.especial < custo) recargas.provoca.textContent = custo + "% de energia";
        }
        continue;
      }
      if (lutador.roe) this.atualizarRecarga(especial, lutador.roe.recargaCoelho);
      else if (lutador.perfil.especial?.controleRecarga === "patrulha") this.atualizarRecarga(especial, lutador.recargaPatrulha);
      if (lutador.loraine) this.atualizarRecarga(provoca, lutador.loraine.recargaLuz);
      else if (lutador.roe) this.atualizarRecarga(provoca, lutador.recargaRaios);
      else if (lutador.perfil.invocacaoRaios) this.atualizarRecarga(provoca, lutador.recargaRaios);
    }

    for (const { codigo, tecla } of this.teclas) {
      tecla.classList.toggle("pressionada", this.entrada.estaPressionada(codigo));
    }
  }
}
