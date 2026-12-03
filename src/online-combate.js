"use strict";

// Contrato de rede. Alterar a ordem exige alterar a versão do protocolo.
const COMANDOS_ONLINE = ["esquerda", "direita", "pula", "agacha", "soco", "chute",
  "projetil", "agarra", "especial", "defende", "provoca"];
const VERSAO_ONLINE = 1;
const PASSO_ONLINE = 1 / 60;

class SimulacaoOnline {
  constructor(jogo, semente) {
    this.jogo = jogo;
    this.semente = semente >>> 0 || 1;
    this.quadro = 0;
    this.dano = { p1: 0, p2: 0 };
    this.anterior = [0, 0];
    this.origens = new Map();
    this.ids = new WeakMap();
    this.proximoId = 1;
    this.entidades = [];
    this.entrada = Object.assign(Object.create(Entrada.prototype), {
      pressionadas: new Set(), pendentes: [], bordas: [], confirmar: false, voltar: false,
    });
    for (const slot of ["p1", "p2"]) {
      const f = jogo[slot];
      f.controle = new ControleTeclado(this.entrada, slot);
      let hp = f.hp;
      Object.defineProperty(f, "hp", {
        configurable: true,
        enumerable: true,
        get: () => hp,
        set: (valor) => {
          if (valor < hp) this.dano[slot] += hp - valor;
          hp = valor;
        },
      });
    }
  }

  sortear() {
    let n = this.semente;
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    this.semente = n >>> 0;
    return this.semente / 4294967296;
  }

  passo(comandos) {
    const j = this.jogo;
    const entrada = this.entrada;
    entrada.pressionadas.clear();
    entrada.bordas.length = 0;
    for (let i = 0; i < 2; i++) {
      const slot = i === 0 ? "p1" : "p2";
      const [seguradas, pulsos] = comandos[i];
      const bordas = pulsos | (seguradas & ~this.anterior[i]);
      this.anterior[i] = seguradas;
      COMANDOS_ONLINE.forEach((acao, indice) => {
        const bit = 1 << indice;
        if (seguradas & bit) entrada.pressionadas.add(TECLAS[slot][acao]);
        if (!(bordas & bit)) return;
        entrada.bordas.push(TECLAS[slot][acao]);
        if (["soco", "chute", "projetil", "agarra", "especial", "provoca"].includes(acao))
          entrada.pendentes.push({ slot, acao });
      });
    }
    const local = j.entrada;
    const aleatorio = Math.random;
    j.entrada = entrada;
    Math.random = () => this.sortear();
    try {
      this.origens.set(j.p1, [j.p1.x, j.p1.y]);
      this.origens.set(j.p2, [j.p2.x, j.p2.y]);
      if (j.tela === TELAS.LUTA) j._atualizar(PASSO_ONLINE);
      this.quadro++;
      this.registrarEntidades();
    } finally {
      j.entrada = local;
      Math.random = aleatorio;
    }
  }

  registrarEntidades() {
    const lista = [];
    const vistas = new Set();
    const incluir = (obj, dono, tipo) => {
      if (!obj || typeof obj !== "object" || lista.length >= 80 || vistas.has(obj)) return;
      vistas.add(obj);
      if (!this.ids.has(obj)) this.ids.set(obj, this.proximoId++);
      lista.push([this.ids.get(obj), dono, tipo, obj.x ?? null, obj.y ?? null,
        obj.tempo ?? obj.t ?? obj.restante ?? null, obj.vida ?? null]);
    };
    for (const p of this.jogo.projeteis) incluir(p, p.dono?.slot, p.tipo || p.forma || "projetil");
    for (const f of [this.jogo.p1, this.jogo.p2]) {
      incluir(f.prisaoPapel, f.prisaoPapel?.dono?.slot, "prisao");
      for (const raio of f.raios || []) incluir(raio, f.slot, "raio");
      for (const controle of Object.values(f)) {
        if (!controle || (controle.f !== f && controle.lutador !== f)) continue;
        for (const [chave, obj] of Object.entries(controle)) {
          if (obj && obj !== f && (Number.isFinite(obj.x) || Number.isFinite(obj.tempo)))
            incluir(obj, f.slot, chave);
        }
      }
    }
    this.entidades = lista;
  }

  estado() {
    const j = this.jogo;
    const lutador = (f) => [f.x, f.y, f.vx, f.vy, f.hp, f.especial, f.estado, f.golpeAtual, f.facing,
      f.invencivel, f.anim.anim, f.anim.frame];
    return {
      quadro: this.quadro,
      p1: lutador(j.p1), p2: lutador(j.p2),
      fase: j.faseRound, tempo: j.tempoRestante,
      rounds: [j.roundsP1, j.roundsP2],
      dano: [this.dano.p1, this.dano.p2],
      entidades: this.entidades,
      vencedor: j.tela === TELAS.VITORIA ? j.vencedorPartida : null,
    };
  }
}
