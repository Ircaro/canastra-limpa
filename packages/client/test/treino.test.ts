import { describe, expect, it } from 'vitest';
import { Engine } from '@canastra/shared/src/motor/motor.js';
import { PESOS } from '@canastra/shared/src/motor/pesos.js';

const G = Engine();
const P = { ...G.P0, ...PESOS };
const SUITS = '♠♥♦♣';
const RANKS: Record<string, number> = { A: 1, J: 11, Q: 12, K: 13 };
/** Lê "5♥ 2♥ 7♥". A segunda carta igual vira a do outro baralho. */
function cards(text: string): number[] {
  const seen: Record<string, number> = {};
  return text.split(' ').map((token) => {
    const rank = token.slice(0, -1);
    const deck = (seen[token] = (seen[token] ?? -1) + 1);
    return SUITS.indexOf(token.slice(-1)) * 13 + (RANKS[rank] ?? Number(rank)) - 1 + 52 * deck;
  });
}
const middle = '3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠';

describe('regras do treino', () => {
  it('duque do mesmo naipe limpa o jogo se não passou do 8', () => {
    const start = G.build(null, cards('5♥ 2♥ 7♥ 8♥'));
    expect(start.clean).toBe(false);
    expect(G.build(start, cards('6♥ 4♥ 3♥')).clean).toBe(true);
    const locked = G.build(start, cards('9♥'));
    expect(G.build(locked, cards('6♥ 4♥ 3♥')).clean).toBe(false);
  });

  it('conta os bônus das canastras', () => {
    expect(G.build(null, cards(`A♠ 2♠ ${middle}`)).b).toBe(500);
    expect(G.build(null, cards(`2♠ ${middle} A♠`)).b).toBe(500);
    expect(G.build(null, cards(`A♠ A♠ 2♠ ${middle}`)).b).toBe(1000);
    expect(G.build(null, cards(`A♠ 2♥ ${middle}`)).b).toBe(100);
  });

  it('com uma carta na mão, não pega lixo de uma carta', () => {
    const g = G.deal(G.rng(1), 0);
    g.h[0] = cards('7♦');
    g.lixo = cards('8♦');
    expect(G.canLixo(g)).toBe(false);
    g.lixo = cards('8♦ 9♦');
    expect(G.canLixo(g)).toBe(true);
  });

  it('não devolve a carta que pegou do lixo nem a igual', () => {
    const g = G.deal(G.rng(1), 0);
    const [mine, picked] = cards('A♥ A♥');
    g.h[0] = [mine, ...cards('9♠ 4♦')];
    g.lixo = [picked];
    G.act(g, { k: 'lixo' });
    expect(G.canDisc(g, picked)).toBe(false);
    expect(G.canDisc(g, mine)).toBe(false);
    expect(G.canDisc(g, cards('9♠')[0])).toBe(true);
    expect(G.rankDisc(g, P).some((action: { c: number }) => action.c === mine || action.c === picked)).toBe(false);
  });

  it('vulnerável que não abre devolve os jogos e sobe o mínimo', () => {
    const g = G.deal(G.rng(1), 0, [1000, 0]);
    g.h[0] = cards('3♦ 4♦ 5♦ 9♠ 10♠ K♣');
    g.ph = 1;
    G.act(g, { k: 'jogo', i: -1, c: cards('3♦ 4♦ 5♦') });
    G.act(g, { k: 'desc', c: cards('K♣')[0] });
    expect(g.m[0]).toHaveLength(0);
    expect(g.h[0]).toHaveLength(5);
    expect(g.min[0]).toBe(90);
  });

  it('morto chega virado e só dá para comprar antes de ver', () => {
    const g = G.deal(G.rng(1), 0);
    g.h[0] = cards('3♦ 4♦ 5♦');
    g.ph = 1;
    expect(G.act(g, { k: 'jogo', i: -1, c: cards('3♦ 4♦ 5♦') })).toBe('morto');
    expect(g.ph).toBe(2);
    G.act(g, { k: 'ver' });
    expect(g.ph).toBe(1);
  });
});

describe('bots do treino', () => {
  it('jogam mãos inteiras sem jogada ilegal nem carta perdida', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const g = G.deal(G.rng(seed), seed & 3, [seed % 3 ? 1200 : 0, seed % 2 ? 1500 : 0]);
      while (!g.over) {
        const action = G.policy(g, P);
        if (action.k === 'desc') expect(G.canDisc(g, action.c)).toBe(true);
        if (action.k === 'lixo' && g.ph === 0) expect(G.canLixo(g)).toBe(true);
        G.act(g, action);
        const all = [...g.h.flat(), ...g.cava, ...g.lixo, ...g.mortos.flat(), ...g.m.flat().flatMap((meld: unknown) => G.meldCards(meld))];
        expect(new Set(all).size).toBe(104);
        expect(all).toHaveLength(104);
      }
    }
  });

  it('não gastam duque de curinga em jogo pequeno no começo', () => {
    const g = G.deal(G.rng(1), 0);
    g.h[0] = cards('8♥ 9♥ 2♠ 3♦ K♣ 5♣ J♠ 6♦ A♣ 4♠ Q♦ 7♣');
    g.ph = 1;
    const options = G.candidates(g, P, 5);
    expect(options.some((option: { k: string }) => option.k === 'jogo')).toBe(false);
  });

  it('não descartam segurando jogo limpo pronto', () => {
    const g = G.deal(G.rng(1), 0);
    g.h[0] = cards('10♠ J♠ Q♠ 3♦ K♣ 5♣ 8♥ 6♦ A♣ 4♠ Q♦ 7♣');
    g.ph = 1;
    const options = G.candidates(g, P, 5);
    expect(options.every((option: { k: string }) => option.k === 'jogo')).toBe(true);
  });
});
