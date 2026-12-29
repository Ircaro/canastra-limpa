import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, createGame, nextRandom, viewFor, type Card, type Meld, type PlayerView } from '../src';
import { Engine } from '../src/motor/motor.js';
import { PESOS } from '../src/motor/pesos.js';
import { estadoDoMotor } from '../src/motor/ponte.js';

const G = Engine();
const P = { ...G.P0, ...PESOS };
const card = (suit: number, rank: number, copy = 0) => copy * 52 + suit * 13 + rank - 1;
const [ESPADAS, COPAS, OUROS] = [0, 1, 2];
const DUQUE = card(ESPADAS, 2);

function mesa({ monte = 10, lixo = [] as number[], proximo = 6 } = {}) {
  const g = G.deal(() => 0.5, 0, null);
  const jogo = G.build(null, [6, 7, 8, 9].map((rank) => card(COPAS, rank)));
  const mao = [card(COPAS, 10), DUQUE, card(OUROS, 4), card(OUROS, 9), card(ESPADAS, 6), card(ESPADAS, 12)];
  const usadas = new Set([...mao, ...lixo, ...G.meldCards(jogo)]);
  const parceiro = [11, 12, 13].map((rank) => card(COPAS, rank)).filter((id) => !usadas.has(id));
  parceiro.forEach((id) => usadas.add(id));
  const resto = Array.from({ length: 104 }, (_, id) => id).filter((id) => !usadas.has(id) && !(id % 52 === card(COPAS, 11)));
  g.h = [mao, resto.splice(0, proximo), parceiro.concat(resto.splice(0, 3)), resto.splice(0, 6)];
  g.lixo = lixo;
  g.m = [[jogo], [G.build(null, [3, 4, 5, 6, 7, 8, 9].map((rank) => card(ESPADAS, rank, 1)))]];
  g.vis = [null, null, g.m[0], null];
  g.mortos = [];
  g.took = [1, 1];
  g.cava = resto.splice(0, monte);
  g.vt = -1;
  g.ph = 1;
  g.ev = null;
  return g;
}

const sujar = (g: ReturnType<typeof mesa>) => G.plays(g).find((a: any) => a.i === 0 && a.c.length === 2 && a.c.includes(DUQUE));

describe('duque esperando o parceiro', () => {
  it('baixa só o 10 e guarda o duque quando o parceiro ainda pode ter o valete', () => {
    const g = mesa();
    const holder = { rngState: 7 };
    while (g.turn === 0) G.act(g, G.think(G.clone(g), P, { worlds: 20, max: 5, rnd: () => nextRandom(holder) }).list[0].a);
    expect(g.m[0][0]).toMatchObject({ lo: 6, hi: 10, clean: true });
    expect(g.h[0]).toContain(DUQUE);
  });

  it('não põe o duque no lugar do 10 que tem na mão nem pula o valete com a dama', () => {
    const g = mesa();
    g.h[0].push(card(COPAS, 12, 1));
    const sujas = G.plays(g).filter((a: any) => a.i === 0 && a.c.includes(DUQUE));
    expect(sujas.length).toBeGreaterThan(1);
    expect(sujas.every((a: any) => G.espera(g, a))).toBe(true);
  });

  it('libera o duque depois que o parceiro teve a vez e não completou', () => {
    const g = mesa();
    G.act(g, G.plays(g).find((a: any) => a.i === 0 && a.c.length === 1 && a.c[0] === card(COPAS, 10)));
    const soDuque = () => G.plays(g).find((a: any) => a.i === 0 && a.c.length === 1 && a.c[0] === DUQUE);
    expect(G.espera(g, soDuque())).toBe(true);
    g.vis = [null, null, g.m[0], null];
    expect(G.espera(g, soDuque())).toBe(false);
  });

  it('não espera se os dois valetes já apareceram', () => {
    const g = mesa({ lixo: [card(COPAS, 11), card(COPAS, 11, 1)] });
    expect(G.espera(g, sujar(g))).toBe(false);
  });

  it('não espera quando o monte está acabando nem quando o próximo pode bater', () => {
    expect(G.espera(mesa(), sujar(mesa()))).toBe(true);
    expect(G.espera(mesa({ monte: 3 }), sujar(mesa({ monte: 3 })))).toBe(false);
    expect(G.espera(mesa({ proximo: 2 }), sujar(mesa({ proximo: 2 })))).toBe(false);
  });
});

it('nas salas, sabe quais jogos o parceiro ainda não viu mudar', () => {
  const carta = (id: number, suit: Card['suit'], rank: number) => ({ id, suit, rank }) as Card;
  const melds = [0, 1].map((n) => ({ id: n + 1, team: 0, wild: null, limpavel: true, cards: [6, 7, 8, 9].map((rank) => carta(n * 52 + 13 + rank - 1, 'copas', rank)) })) as unknown as Meld[];
  const base = viewFor(createGame(4, DEFAULT_RULES, 3), 0);
  const view = { ...base, melds, turn: 0, phase: 'jogar', hand: base.hand.filter((c) => c.suit !== 'copas'), known: [[], [], [], []], log: [{ seat: 0, type: 'adicionar', meld: 1, count: 1 }, { seat: 2, type: 'descartar', card: carta(0, 'espadas', 1) }, { seat: 0, type: 'comprar' }, { seat: 0, type: 'adicionar', meld: 2, count: 1 }] } as unknown as PlayerView;
  const { g } = estadoDoMotor(view, () => 0.5);
  expect(g.vis[2][0]).toBe(g.m[0][0]);
  expect(g.vis[2][1]).toBeNull();
  expect(estadoDoMotor({ ...view, phase: 'comprar' }, () => 0.5).g.vis[2][1]).not.toBeNull();
});
