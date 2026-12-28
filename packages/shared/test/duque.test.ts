import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, arrangeSequence, extendMeld, nextRandom, type Card, type Suit } from '../src';
import { naturalHigh } from '../src/melds';
import { Engine } from '../src/motor/motor.js';

const G = Engine();
const SUITS: Suit[] = ['espadas', 'copas', 'ouros', 'paus'];
const card = (c: number): Card => ({ id: c, rank: (c % 13) + 1, suit: SUITS[Math.floor((c % 52) / 13)] }) as Card;

describe('duque do mesmo naipe na partida contra bots', () => {
  it('sai do lugar natural e vira curinga: 3 a 6 + 2, depois o 8', () => {
    let meld = G.build(G.build(null, [2, 3, 4, 5]), [1]);
    expect(meld.clean).toBe(true);
    meld = G.build(meld, [7]);
    expect(meld.clean).toBe(false);
    expect(G.meldCards(meld)).toEqual([2, 3, 4, 5, 1, 7]);
    meld = G.build(meld, [6]);
    expect(meld.clean).toBe(true);
    expect(G.meldCards(meld)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('aceita os mesmos encaixes que o jogo online', () => {
    const holder = { rngState: 11 };
    const pick = (n: number) => Math.floor(nextRandom(holder) * n);
    for (let i = 0; i < 4000; i++) {
      const suit = pick(4) * 13;
      const low = pick(11);
      const start = [0, 1, 2].map((k) => suit + low + k);
      if (pick(2)) start[pick(3)] = suit + 1;
      if (new Set(start).size < 3) continue;
      let mine = G.build(null, start);
      const first = arrangeSequence(start.map(card));
      expect(!!mine).toBe(!!first);
      if (!first) continue;
      let theirs = { cards: first.order, wild: first.wild, limpavel: naturalHigh(first) <= 8 };
      for (let k = 0; k < 12; k++) {
        const next = pick(2) * 52 + suit + pick(13);
        if (theirs.cards.some((c) => c.id === next)) continue;
        const a = G.build(mine, [next]);
        const b = extendMeld(theirs, [card(next)], DEFAULT_RULES);
        expect(!!a).toBe(!!b);
        if (!b) continue;
        expect(a.clean).toBe(b.wild === null);
        mine = a;
        theirs = { cards: b.order, wild: b.wild, limpavel: theirs.limpavel && naturalHigh(b) <= 8 };
      }
    }
  });
});
