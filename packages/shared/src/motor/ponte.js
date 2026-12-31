// Liga os bots novos às salas online: recebe o que o jogador do lugar pode ver e devolve uma jogada do game.ts.
// Só usa a visão do lugar (viewFor), então não enxerga a mão dos outros. JavaScript puro para rodar também em worker do Node.
import { Engine } from './motor.js';
import { PESOS } from './pesos.js';

const G = Engine();
const P = { ...G.P0, ...PESOS };
// O motor guarda ouros antes de paus; o baralho do projeto, o contrário.
const troca = (id) => {
  const copia = Math.floor(id / 52) * 52;
  const naipe = Math.floor((id % 52) / 13);
  return copia + (naipe === 2 ? 3 : naipe === 3 ? 2 : naipe) * 13 + (id % 13);
};
const NAIPES = ['espadas', 'copas', 'ouros', 'paus'];
const VULNERAVEL = 1000;

/** Regras que os bots novos sabem jogar. A meta e o vulnerável são livres. */
export function temBotForte(seats, rules) {
  return seats === 4 && rules.lixo === 'aberto' && rules.coringas === 'dois' && rules.duque === 'ate8' && rules.mortos === 'dois';
}

function jogoDoMotor(meld) {
  const ids = meld.cards.map((card) => troca(card.id));
  const fixa = meld.cards.findIndex((card) => card.id !== meld.wild && card.rank !== 1);
  const inicio = meld.cards[fixa].rank - fixa;
  const cartas = Array(15).fill(-1);
  let mascara = 0;
  meld.cards.forEach((card, index) => {
    if (card.id === meld.wild) return;
    const posicao = card.rank === 1 ? (index < fixa ? 1 : 14) : card.rank;
    cartas[posicao] = ids[index];
    mascara |= 1 << posicao;
  });
  if (inicio < 0) return null;
  const jogo = G.finish(NAIPES.indexOf(meld.cards[fixa].suit), cartas, mascara, meld.wild === null ? -1 : troca(meld.wild));
  if (jogo && !meld.limpavel) jogo.fix = false;
  return jogo;
}

/** Monta o estado do motor. As cartas que o lugar não vê entram embaralhadas; a simulação sorteia de novo a cada mundo. */
export function estadoDoMotor(view, random = Math.random) {
  const vistas = new Set();
  const usa = (cards) => cards.map((card) => {
    const id = troca(card.id);
    vistas.add(id);
    return id;
  });
  const mao = usa(view.hand);
  const conhecidas = view.known.map((cards, seat) => (seat === view.seat ? [] : usa(cards)));
  const lixo = usa(view.lixo);
  view.melds.forEach((meld) => usa(meld.cards));
  const resto = G.shuffle(Array.from({ length: 104 }, (_, id) => id).filter((id) => !vistas.has(id)), random);
  const h = view.handCounts.map((count, seat) => (seat === view.seat ? mao : conhecidas[seat].concat(resto.splice(0, count - conhecidas[seat].length))));
  const mortos = Array.from({ length: view.mortosLeft }, () => resto.splice(0, 11));
  const nossos = [0, 1].map((team) => view.melds.filter((meld) => meld.team === team));
  const vale = view.rules.vulneravel && view.rules.meta !== 0;
  const meus = new Set(mao);
  const jogos = nossos.map((melds) => melds.map(jogoDoMotor));
  const compra = view.log.findLastIndex((acao) => acao.seat === view.seat && (acao.type === 'comprar' || acao.type === 'pegarLixo'));
  const minhas = view.phase === 'jogar' ? view.log.slice(compra + 1) : [];
  const mexidos = new Set(minhas.filter((acao) => acao.seat === view.seat && (acao.type === 'baixar' || acao.type === 'adicionar')).map((acao) => acao.meld));
  const time = view.seat % 2;
  const vis = [null, null, null, null];
  vis[(view.seat + 2) % 4] = jogos[time].map((jogo, index) => (mexidos.has(nossos[time][index].id) ? null : jogo));
  return {
    ids: nossos.map((melds) => melds.map((meld) => meld.id)),
    g: {
      h, mortos, cava: resto, lixo,
      m: jogos, vis,
      took: view.mortoCount.slice(), turn: view.seat, ph: view.phase === 'comprar' ? 0 : 1, over: false, bat: -1,
      known: conhecidas.map((cards, seat) => (seat === view.seat ? view.known[seat].map((card) => troca(card.id)).filter((id) => meus.has(id)) : cards)),
      nt: 0, vt: view.lixoTop === null ? -1 : troca(view.lixoTop), livre: true, ev: null,
      vul: view.scores.map((score) => vale && score >= VULNERAVEL), ab: view.aberto.slice(), min: view.minimo.slice(),
    },
  };
}

const natural = (jogo) => jogo.w < 0 || jogo.fix;
const alto = (jogo) => jogo.n.reduce((maior, carta, posicao) => (jogo.mask & (1 << posicao) && carta >= 0 ? posicao : maior), 0);

function emEtapas(g, a) {
  if (a?.k !== 'jogo' || a.i < 0) return a;
  const antes = g.m[g.turn % 2][a.i];
  if (antes.w < 0 || !antes.fix) return a;
  const depois = G.build(antes, a.c);
  if (!depois || alto(depois) < 9 || depois.w === antes.w) return a;
  const baixas = a.c.filter((c) => G.R[c] > 1 && G.R[c] < 9);
  for (const c of [baixas, baixas.filter((carta) => G.R[carta] !== 2)]) {
    const jogo = c.length ? G.tryPlay(g, a.i, c) : null;
    if (jogo && natural(jogo) && alto(jogo) < 9 && jogo.w !== antes.w) return { k: 'jogo', i: a.i, c };
  }
  return null;
}

function paraAcao(a, ids, team) {
  if (a.k === 'cava') return { type: 'comprar' };
  if (a.k === 'lixo') return { type: 'pegarLixo' };
  if (a.k === 'desc') return { type: 'descartar', card: troca(a.c) };
  return a.i < 0 ? { type: 'baixar', cards: a.c.map(troca) } : { type: 'adicionar', meld: ids[team][a.i], cards: a.c.map(troca) };
}

/**
 * Escolhe a jogada do bot. Simula por até `ms`; se a máquina for lenta e der poucas simulações,
 * o resultado seria sorte, então fica com a estratégia aprendida no treino.
 */
export function jogadaForte(view, { ms = 450, worlds = 600, minimo = 20, random = Math.random } = {}) {
  if (!temBotForte(view.seats, view.rules) || (view.phase !== 'comprar' && view.phase !== 'jogar')) return null;
  const { g, ids } = estadoDoMotor(view, random);
  if (g.m.some((melds) => melds.some((meld) => !meld))) return null;
  let escolha = emEtapas(g, G.policy(g, P));
  if (ms > 0) {
    const r = G.think(g, P, { worlds, ms, max: 5, rnd: random });
    if (r.n >= minimo) escolha = r.list.map((item) => emEtapas(g, item.a)).find(Boolean) ?? escolha;
  }
  escolha ??= G.rankDisc(g, P)[0];
  return escolha ? paraAcao(escolha, ids, view.seat % 2) : null;
}
