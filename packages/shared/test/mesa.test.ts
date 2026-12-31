import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, applyAction, botAction, createGame, fallbackAction, parseClientMessage, timeoutAction, viewFor, type Card, type GameState, type Suit } from '../src';

let next = 900;
const carta = (rank: number, suit: Suit = 'copas'): Card => ({ id: next++, rank, suit });
const seguidas = (from: number, to: number, suit: Suit = 'copas') => Array.from({ length: to - from + 1 }, (_, i) => carta(from + i, suit));

function mesa(hand: Card[], limpa = false): GameState {
  const state = createGame(4, DEFAULT_RULES, 5, 0);
  state.hands[0] = hand;
  state.phase = 'jogar';
  if (limpa) state.melds = [{ id: state.nextMeldId++, team: 0, cards: seguidas(3, 9, 'paus'), wild: null, limpavel: false }];
  return state;
}

function cego(): GameState {
  const hand = seguidas(3, 5);
  const state = mesa(hand);
  expect(applyAction(state, 0, { type: 'baixar', cards: hand.map((card) => card.id) }).ok).toBe(true);
  return state;
}

describe('regras da mesa de quatro, com ou sem gente', () => {
  it('não deixa bater nem pegar o morto descartando', () => {
    const state = mesa([carta(13, 'ouros')], true);
    expect(applyAction(state, 0, { type: 'descartar', card: state.hands[0][0].id })).toEqual({ ok: false, error: 'Não vale bater descartando a última carta.' });
  });

  it('morto vem virado e aceita comprar, pegar o lixo ou ver', () => {
    const base = cego();
    expect(base).toMatchObject({ cego: true, phase: 'comprar', turn: 0 });
    expect(base.hands[0]).toHaveLength(11);
    const clone = () => JSON.parse(JSON.stringify(base)) as GameState;
    const compra = clone();
    expect(applyAction(compra, 0, { type: 'comprar' }).ok).toBe(true);
    expect(compra).toMatchObject({ cego: false, phase: 'jogar' });
    expect(compra.hands[0]).toHaveLength(12);
    const lixo = clone();
    lixo.lixo = seguidas(7, 9, 'ouros');
    expect(applyAction(lixo, 0, { type: 'pegarLixo' }).ok).toBe(true);
    expect(lixo.hands[0]).toHaveLength(14);
    const ver = clone();
    expect(applyAction(ver, 0, { type: 'verMorto' }).ok).toBe(true);
    expect(ver.hands[0]).toHaveLength(11);
    expect(applyAction(ver, 0, { type: 'comprar' }).ok).toBe(false);
    expect(applyAction(ver, 0, { type: 'verMorto' }).ok).toBe(false);
  });

  it('só deixa sobrar uma carta se ela também encaixar e fechar', () => {
    const jogo = seguidas(3, 5);
    const ids = jogo.map((card) => card.id);
    expect(applyAction(mesa([...jogo, carta(13, 'ouros')]), 0, { type: 'baixar', cards: ids }).ok).toBe(false);
    expect(applyAction(mesa([...jogo, carta(6)]), 0, { type: 'baixar', cards: ids }).ok).toBe(true);
  });

  it('quem perde o tempo com o morto virado só olha as cartas', () => {
    const state = cego();
    expect(fallbackAction(state, 0)).toEqual({ type: 'verMorto' });
    expect(timeoutAction(viewFor(state, 0), () => 0.5)).toEqual({ type: 'verMorto' });
    const action = botAction(viewFor(state, 0), () => 0.5);
    expect(action && applyAction(state, 0, action).ok).toBe(true);
  });

  it('com uma carta que só pode encaixar, o tempo esgotado encaixa', () => {
    const jogo = seguidas(3, 5);
    const state = mesa([...jogo, carta(6)]);
    applyAction(state, 0, { type: 'baixar', cards: jogo.map((card) => card.id) });
    for (const action of [fallbackAction(state, 0), timeoutAction(viewFor(state, 0), () => 0.5)]) expect(action?.type).toBe('adicionar');
  });

  it('o servidor aceita o pedido de ver o morto', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'action', action: { type: 'verMorto' } }))).toMatchObject({ action: { type: 'verMorto' } });
  });

  it('com uma carta na mão, pega a única do lixo só se for para bater', () => {
    const duque = carta(2, 'espadas');
    const montar = (topo: Card) => {
      const state = mesa([carta(12, 'paus')]);
      state.phase = 'comprar';
      state.mortos = [];
      state.mortoTaken = [true, true];
      state.lixo = [topo];
      state.melds = [
        { id: 1, team: 0, cards: seguidas(5, 11, 'espadas'), wild: null, limpavel: false },
        { id: 2, team: 0, cards: seguidas(9, 11), wild: null, limpavel: false },
        { id: 3, team: 0, cards: [carta(10, 'paus'), carta(11, 'paus'), duque, carta(13, 'paus'), carta(1, 'paus')], wild: duque.id, limpavel: false },
      ];
      return state;
    };
    expect(applyAction(montar(carta(5, 'ouros')), 0, { type: 'pegarLixo' }).ok).toBe(false);
    const topo = carta(8);
    const state = montar(topo);
    expect(applyAction(state, 0, { type: 'pegarLixo' }).ok).toBe(true);
    expect(applyAction(state, 0, { type: 'adicionar', meld: 2, cards: [topo.id] }).ok).toBe(true);
    expect(applyAction(state, 0, { type: 'adicionar', meld: 3, cards: [state.hands[0][0].id] }).ok).toBe(true);
    expect(state.phase).toBe('fimDeMao');
    expect(state.history[0].batida).toBe(0);
  });

  it('Ás que já está na mesa não troca de ponta', () => {
    const state = mesa([carta(13), carta(8, 'ouros'), carta(9, 'ouros'), carta(4, 'paus')]);
    const wild = carta(2, 'paus');
    state.melds = [{ id: 77, team: 0, cards: [carta(1), wild, ...seguidas(3, 11)], wild: wild.id, limpavel: false }];
    expect(applyAction(state, 0, { type: 'adicionar', meld: 77, cards: [state.hands[0][0].id] }).ok).toBe(false);
  });
});
