import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, applyAction, botAction, createGame, jogadaForte, nextRandom, temBotForte, viewFor } from '../src';

function seeded(seed: number): () => number {
  const holder = { rngState: seed };
  return () => nextRandom(holder);
}

/** Uma mão com os bots novos no time 0 e os antigos no time 1. Devolve o saldo do time 0. */
function playHand(seed: number, scores: number[], worlds: number): number {
  const random = seeded(seed * 77 + 5);
  const state = createGame(4, DEFAULT_RULES, seed, seed % 4);
  state.scores = [...scores];
  while (state.phase === 'comprar' || state.phase === 'jogar') {
    const seat = state.turn;
    const view = viewFor(state, seat);
    const action = seat % 2 === 0 ? jogadaForte(view, { ms: worlds ? 5000 : 0, worlds, minimo: 1, random }) : botAction(view, random);
    if (!action) throw new Error('Bot sem ação');
    const result = applyAction(state, seat, action);
    if (!result.ok) throw new Error(`Jogada inválida: ${result.error} (${JSON.stringify(action)})`);
  }
  const [mine, theirs] = state.history[0].teams;
  return mine.total - theirs.total;
}

describe('bots novos nas salas', () => {
  it('só fazem jogadas que o jogo aceita e ganham dos antigos', () => {
    let total = 0;
    for (let seed = 1; seed <= 120; seed++) total += playHand(seed, seed % 3 ? [0, 0] : [1200, 1200], 0);
    expect(total / 120).toBeGreaterThan(100);
  });

  it('também jogam certo quando simulam', () => {
    for (let seed = 1; seed <= 2; seed++) playHand(seed, [1200, 0], 3);
  }, 60_000);

  it('ficam de fora quando as regras são outras', () => {
    expect(temBotForte(4, DEFAULT_RULES)).toBe(true);
    expect(temBotForte(2, DEFAULT_RULES)).toBe(false);
    expect(jogadaForte(viewFor(createGame(4, { ...DEFAULT_RULES, lixo: 'fechado' }, 1), 0))).toBeNull();
  });
});
