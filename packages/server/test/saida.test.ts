import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_RULES, type ServerMessage } from '@canastra/shared';
import { Room, type Socket } from '../src/room';

class Fake implements Socket {
  open = true;
  readonly inbox: ServerMessage[] = [];
  send(data: string): void {
    this.inbox.push(JSON.parse(data) as ServerMessage);
  }
  close(): void {
    this.open = false;
  }
  last<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> {
    return this.inbox.filter((message) => message.type === type).pop() as Extract<ServerMessage, { type: T }>;
  }
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function partida() {
  const room = new Room('ABCD', 4, DEFAULT_RULES, () => undefined);
  const ana = new Fake();
  const ze = new Fake();
  room.join(ana, 'Ana');
  const { token } = room.join(ze, 'Zé') as { token: string };
  room.handle(ze, { type: 'ready', ready: true });
  room.handle(ana, { type: 'start' });
  return { room, ana, ze, token };
}
const espera = (room: Room, ms: number) => {
  for (let t = 0; t < ms; t += 1000) {
    vi.advanceTimersByTime(1000);
    room.tick();
  }
};

it('quem sai pelo botão é trocado por um bot na hora e pode voltar', () => {
  const { room, ana, ze, token } = partida();
  room.handle(ze, { type: 'leave' });
  expect(ana.last('room').seats[1]).toMatchObject({ name: 'Zé', away: 'saiu' });
  expect(ana.last('state').bots[1]).toBe(true);
  const volta = new Fake();
  expect(room.join(volta, 'Zé', token)).toMatchObject({ seat: 1 });
  expect(ana.last('room').seats[1].away).toBeUndefined();
  expect(ana.last('state').bots[1]).toBe(false);
  room.stop();
});

it('quem perde a conexão tem 15 segundos antes do bot, mesmo fora da vez', () => {
  const { room, ana, ze } = partida();
  room.detach(ze);
  expect(ana.last('room').seats[1].away).toBe('caiu');
  expect(ana.last('state').bots[1]).toBe(false);
  espera(room, 16_000);
  expect(ana.last('room').seats[1].away).toBe('bot');
  expect(ana.last('state').bots[1]).toBe(true);
  room.stop();
});

it('com todos fora, a partida espera; quem volta recebe o tempo inteiro', () => {
  const { room, ana, ze, token } = partida();
  room.handle(ze, { type: 'leave' });
  room.handle(ana, { type: 'leave' });
  const antes = ana.last('state').view.actions;
  espera(room, 60_000);
  const volta = new Fake();
  room.join(volta, 'Zé', token);
  const state = volta.last('state');
  expect(state.view.actions - antes).toBeLessThanOrEqual(1);
  if (state.view.turn === 1) expect(state.turnMs).toBeGreaterThan(29_000);
  room.stop();
});
