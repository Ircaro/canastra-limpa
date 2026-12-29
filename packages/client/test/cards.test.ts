import { describe, expect, it } from 'vitest';
import { insertCards } from '../src/cards';

describe('organizar a mão', () => {
  it('move uma carta para a posição escolhida', () => {
    expect(insertCards([1, 2, 3, 4], [1], 2)).toEqual([2, 3, 1, 4]);
    expect(insertCards([1, 2, 3, 4], [4], 0)).toEqual([4, 1, 2, 3]);
    expect(insertCards([1, 2, 3, 4], [2], 3)).toEqual([1, 3, 4, 2]);
  });

  it('move várias cartas juntas e põe as novas no fim', () => {
    expect(insertCards([1, 2, 3, 4, 5], [1, 4], 2)).toEqual([2, 3, 1, 4, 5]);
    expect(insertCards([1, 2, 3], [9, 8], 3)).toEqual([1, 2, 3, 9, 8]);
  });
});
