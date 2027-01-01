import { expect, it } from 'vitest';
import { DEFAULT_RULES, EVENT_PAUSE_MS, MONTE_EMPTY_MS, applyAction, arrangeSequence, createGame, eventPause, type Card, type Suit } from '../src';

const card = (rank: number, suit: Suit): Card => ({ id: ['espadas', 'copas', 'paus', 'ouros'].indexOf(suit) * 13 + rank - 1, rank, suit }) as Card;
const run = (from: number, to: number, suit: Suit) => Array.from({ length: to - from + 1 }, (_, i) => card(from + i, suit));

/** Sobraram 5 de espadas e 2 de paus. As duas encaixam, a dupla já pegou um morto e há outro na mesa. */
function mesa(copasAte: number, mortos: number) {
  const state = createGame(4, DEFAULT_RULES, 1);
  state.phase = 'jogar';
  state.turn = 0;
  state.mortoTaken = [true, false];
  state.mortoCount = [1, 0];
  state.mortos = state.mortos.slice(0, mortos);
  state.hands[0] = [card(5, 'espadas'), card(2, 'paus')];
  const jogos = [run(3, 6, 'paus'), [card(7, 'espadas'), card(8, 'espadas'), card(2, 'espadas')], run(7, copasAte, 'copas')];
  state.melds = jogos.map((cards, i) => {
    const arranged = arrangeSequence(cards)!;
    return { id: i + 1, team: 0, cards: arranged.order, wild: arranged.wild, limpavel: true };
  });
  state.nextMeldId = 4;
  return state;
}
const encaixa = (state: ReturnType<typeof mesa>, c: Card, meld: number) => applyAction(state, 0, { type: 'adicionar', meld, cards: [c.id] });

it('sem canastra limpa, explica por que não pode ficar sem cartas', () => {
  expect(encaixa(mesa(11, 1), card(2, 'paus'), 1)).toMatchObject({ ok: false, error: expect.stringContaining('Para pegar o segundo morto, sua dupla precisa de uma canastra limpa') });
  expect(encaixa(mesa(11, 0), card(2, 'paus'), 1)).toMatchObject({ ok: false, error: expect.stringContaining('Para bater, sua dupla precisa de uma canastra limpa') });
});

it('com canastra limpa, aceita uma carta e depois a outra, em qualquer ordem', () => {
  for (const ordem of [[2, 5], [5, 2]]) {
    const state = mesa(13, 1);
    for (const rank of ordem) expect(rank === 2 ? encaixa(state, card(2, 'paus'), 1) : encaixa(state, card(5, 'espadas'), 2)).toEqual({ ok: true });
    expect(state.mortoCount[0]).toBe(2);
  }
});

it('quando a última carta do monte sai, o jogo espera o monte vazio aparecer e o morto chegar', () => {
  const state = createGame(4, DEFAULT_RULES, 1);
  state.monte = state.monte.slice(0, 1);
  const antes = state.actions;
  expect(applyAction(state, state.turn, { type: 'comprar' }).ok).toBe(true);
  expect(state.monte).toHaveLength(11);
  expect(eventPause(state, state.actions - antes)).toBe(MONTE_EMPTY_MS + EVENT_PAUSE_MS);
});
