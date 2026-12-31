import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, applyAction, createGame, viewFor, type Action, type Card, type GameState, type Suit } from '@canastra/shared';
import { recapText, turnHint } from '../src/recap';

const NAMES = ['Você', 'Ana', 'Beto', 'Duda'];
let next = 900;
const carta = (rank: number, suit: Suit = 'copas'): Card => ({ id: next++, rank, suit });

function play(state: GameState, seat: number, action: Action): string | null {
  const before = viewFor(state, 0);
  expect(applyAction(state, seat, action)).toEqual({ ok: true });
  return recapText(NAMES, before, viewFor(state, 0));
}

function game(): GameState {
  return createGame(4, DEFAULT_RULES, 3, 0);
}

describe('faixa que conta as jogadas na sala', () => {
  it('conta compra, jogo baixado, encaixe, descarte e lixo com as cartas', () => {
    const state = game();
    const mao = [3, 4, 5, 6].map((rank) => carta(rank));
    const fora = carta(13, 'paus');
    state.hands[0] = [...mao, fora, carta(9, 'ouros'), carta(10, 'ouros')];
    expect(turnHint(viewFor(state, 0))).toBe('Sua vez: compre do monte.');
    expect(play(state, 0, { type: 'comprar' })).toBe('Você comprou do monte.');
    expect(play(state, 0, { type: 'baixar', cards: mao.slice(0, 3).map((card) => card.id) })).toBe('Você baixou 3♥ 4♥ 5♥.');
    expect(play(state, 0, { type: 'adicionar', meld: state.melds[0].id, cards: [mao[3].id] })).toBe('Você encaixou 6♥.');
    expect(play(state, 0, { type: 'descartar', card: fora.id })).toBe('Você jogou K♣ no lixo.');
    expect(play(state, 1, { type: 'pegarLixo' })).toBe('Ana pegou o lixo: K♣.');
  });

  it('conta o morto virado e a escolha', () => {
    const state = game();
    const mao = [3, 4, 5].map((rank) => carta(rank));
    state.hands[0] = [...mao];
    state.phase = 'jogar';
    expect(play(state, 0, { type: 'baixar', cards: mao.map((card) => card.id) })).toBe('Você baixou 3♥ 4♥ 5♥ e pegou o morto.');
    const copia = JSON.parse(JSON.stringify(state)) as GameState;
    expect(play(copia, 0, { type: 'verMorto' })).toBe('Você olhou o morto. Baixe jogos ou descarte.');
    expect(play(state, 0, { type: 'comprar' })).toBe('Você comprou mais uma do monte, sem ver o morto.');
  });

  it('ao entrar no meio da mão, conta a última jogada sem inventar cartas', () => {
    const state = game();
    const mao = [3, 4, 5].map((rank) => carta(rank));
    state.hands[0] = [...mao, carta(9, 'ouros'), carta(10, 'ouros')];
    state.phase = 'jogar';
    applyAction(state, 0, { type: 'baixar', cards: mao.map((card) => card.id) });
    expect(recapText(NAMES, null, viewFor(state, 0))).toBe('Você baixou um jogo.');
    expect(recapText(NAMES, viewFor(state, 0), viewFor(state, 0))).toBeNull();
  });
});
