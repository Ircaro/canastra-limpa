import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeatInfo } from '@canastra/shared';
import { AwayNotices } from '../src/saidas';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const mesa = (away?: SeatInfo['away']) => ({
  status: 'playing' as const,
  you: 0,
  seats: [
    { name: 'Eu', human: true, connected: true, ready: true },
    { name: 'Zé', human: true, connected: !away, ready: true, ...(away ? { away } : {}) },
  ],
});

it('avisa saída, queda e volta, sem avisar quem só recarregou a página', () => {
  const avisos: string[] = [];
  const notices = new AwayNotices(() => true, (text) => avisos.push(text));
  notices.update(mesa());
  notices.update(mesa('caiu'));
  vi.advanceTimersByTime(1500);
  notices.update(mesa());
  vi.advanceTimersByTime(5000);
  expect(avisos).toEqual([]);
  notices.update(mesa('caiu'));
  vi.advanceTimersByTime(4000);
  notices.update(mesa('bot'));
  notices.update(mesa());
  notices.update(mesa('saiu'));
  notices.update(mesa());
  expect(avisos.map((text) => text.split('.')[0])).toEqual(['Zé perdeu a conexão', 'Zé não voltou ainda', 'Zé voltou para a partida!', 'Zé saiu', 'Zé voltou para a partida!']);
});
