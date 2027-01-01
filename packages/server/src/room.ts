import { randomBytes } from 'node:crypto';
import {
  eventPause,
  applyAction,
  botAction,
  timeoutAction,
  createGame,
  fallbackAction,
  nextHand,
  nextRandom,
  randomSeed,
  viewFor,
  CHAT_BURST,
  CHAT_HISTORY,
  CHAT_WINDOW_MS,
  type Action,
  type ChatEntry,
  type ClientMessage,
  type GameState,
  type RuleSet,
  type SeatInfo,
  type ServerMessage,
} from '@canastra/shared';
import { strongAction } from './bots';

export interface Socket {
  readonly open: boolean;
  send(data: string): void;
  close(): void;
}

interface Occupant {
  token: string;
  name: string;
  socket: Socket | null;
  ready: boolean;
  voted: boolean;
  offlineSince: number | null;
  left: boolean;
  said: number[];
}

interface Spectator {
  socket: Socket;
  name: string;
  said: number[];
}

export const TURN_MS = Number(process.env.TURN_MS ?? 30_000);
export const MORTO_TURN_MS = Number(process.env.MORTO_TURN_MS ?? 60_000);
const OFFLINE_GRACE_MS = 15_000;
const LOBBY_SEAT_HOLD_MS = 60_000;
const EMPTY_ROOM_MS = 10 * 60_000;
const PING_EVERY_MS = 25_000;
const BOT_PACE = Number(process.env.BOT_PACE ?? 1);
const DELAYS = { comprar: 1000, jogar: 1000, descartar: 1000 };
const BOT_NAMES = ['Ana', 'Beto', 'Duda', 'Caio'];
export const MAX_SPECTATORS = 8;

function now(): number {
  return performance.now();
}

export class Room {
  private seats: (Occupant | null)[];
  private readonly spectators = new Set<Spectator>();
  private readonly chat: ChatEntry[] = [];
  private nextChatId = 1;
  private host = 0;
  private status: 'lobby' | 'playing' = 'lobby';
  private state: GameState | null = null;
  private readonly rng = { rngState: randomSeed() };
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private botTurn = 0;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private turnKey = '';
  private deadline: number | null = null;
  private turnTotal = TURN_MS;
  private seenActions = 0;
  private pauseUntil = 0;
  private mortoKey = '';
  private blind = false;
  private autoSeat: number | null = null;
  private presenceKey = '';
  private lastHumanAt = now();
  private lastPing = now();

  constructor(
    readonly code: string,
    seatsCount: number,
    private rules: RuleSet,
    private readonly onEmpty: (room: Room) => void,
    private readonly password = '',
  ) {
    this.seats = Array.from({ length: seatsCount }, () => null);
  }

  join(socket: Socket, name: string, token?: string, password = ''): { seat: number; token: string } | { error: string; code: string } {
    const existing = token ? this.seats.findIndex((occupant) => occupant?.token === token) : -1;
    if (existing >= 0) {
      const occupant = this.seats[existing] as Occupant;
      const replaced = this.offlineTooLong(occupant) || !this.someoneHere();
      occupant.socket?.close();
      occupant.socket = socket;
      occupant.offlineSince = null;
      occupant.left = false;
      if (replaced) this.restartClock(existing);
      if (name) occupant.name = name;
      this.afterPresenceChange();
      this.sendChatLog(socket);
      return { seat: existing, token: occupant.token };
    }
    if (this.password && !password) return { error: 'Essa sala tem senha. Peça para quem está jogando.', code: 'password-required' };
    if (this.password && password !== this.password) return { error: 'Senha errada. Confira com quem está na sala.', code: 'wrong-password' };
    const free = this.seats.findIndex((occupant) => occupant === null);
    if (this.status === 'playing' || free < 0) return this.watch(socket, name);
    return this.sit({ socket, name }, free);
  }

  private watch(socket: Socket, name: string): { seat: number; token: string } | { error: string; code: string } {
    if (this.spectators.size >= MAX_SPECTATORS) return { error: 'A sala já está cheia, inclusive de gente assistindo.', code: 'room-full' };
    this.spectators.add({ socket, name: name || 'Visitante', said: [] });
    this.broadcastRoom();
    if (this.state) this.sendState(socket, -1);
    this.sendChatLog(socket);
    return { seat: -1, token: '' };
  }

  private sit(guest: { socket: Socket; name: string; said?: number[] }, seat: number): { seat: number; token: string } {
    const occupant: Occupant = { token: randomBytes(18).toString('base64url'), name: guest.name || `Jogador ${seat + 1}`, socket: guest.socket, ready: false, voted: false, offlineSince: null, left: false, said: guest.said ?? [] };
    this.seats[seat] = occupant;
    if (!this.seats[this.host]) this.host = seat;
    this.afterPresenceChange();
    if (!guest.said) this.sendChatLog(guest.socket);
    return { seat, token: occupant.token };
  }

  detach(socket: Socket): void {
    const spectator = this.spectatorOf(socket);
    if (spectator) {
      this.spectators.delete(spectator);
      this.broadcastRoom();
      return;
    }
    const seat = this.seatOf(socket);
    if (seat < 0) return;
    const occupant = this.seats[seat] as Occupant;
    occupant.socket = null;
    occupant.offlineSince = now();
    this.afterPresenceChange();
  }

  /** Saiu pelo botão: na partida, o bot assume na hora, sem esperar a pessoa reconectar. */
  private leave(socket: Socket): void {
    const seat = this.seatOf(socket);
    if (seat < 0 || this.status === 'lobby') return this.detach(socket);
    const occupant = this.seats[seat] as Occupant;
    occupant.socket = null;
    occupant.offlineSince = now();
    occupant.left = true;
    this.afterPresenceChange();
  }

  /** Quem volta no meio da própria vez, com o bot já no lugar, recebe o tempo inteiro de novo. */
  private restartClock(seat: number): void {
    const state = this.state;
    if (!state || (state.phase !== 'comprar' && state.phase !== 'jogar')) return;
    if (state.turn !== seat && this.someoneElseHere(seat)) return;
    if (state.turn === seat) this.autoSeat = null;
    this.turnTotal = state.cego ? MORTO_TURN_MS : TURN_MS;
    this.deadline = now() + this.turnTotal;
  }

  private someoneHere(): boolean {
    return this.seats.some((occupant) => occupant?.socket);
  }

  private someoneElseHere(seat: number): boolean {
    return this.seats.some((occupant, index) => index !== seat && occupant?.socket);
  }

  handle(socket: Socket, message: ClientMessage): void {
    if (message.type === 'leave') {
      this.leave(socket);
      socket.close();
      return;
    }
    const spectator = this.spectatorOf(socket);
    if (message.type === 'chat' || message.type === 'sticker') {
      const seat = spectator ? -1 : this.seatOf(socket);
      const speaker = spectator ?? this.seats[seat];
      if (speaker) this.say(socket, speaker, seat, message);
      return;
    }
    if (spectator) {
      this.handleSpectator(spectator, message);
      return;
    }
    const seat = this.seatOf(socket);
    if (seat < 0) return;
    const occupant = this.seats[seat] as Occupant;
    this.lastHumanAt = now();
    switch (message.type) {
      case 'pong':
        return;
      case 'name':
        if (message.name) occupant.name = message.name;
        this.broadcastRoom();
        if (this.state) this.broadcastState();
        return;
      case 'ready':
        if (this.status !== 'lobby') return;
        occupant.ready = message.ready;
        this.broadcastRoom();
        return;
      case 'seat':
        if (this.status !== 'lobby' || message.seat < 0 || message.seat >= this.seats.length || this.seats[message.seat]) return;
        this.seats[message.seat] = occupant;
        this.seats[seat] = null;
        if (this.host === seat) this.host = message.seat;
        this.broadcastRoom();
        return;
      case 'config':
        if (seat !== this.host || this.status !== 'lobby') return;
        this.configure(message.seats, message.rules, socket);
        return;
      case 'start':
        if (seat !== this.host || this.status !== 'lobby') return;
        this.start(socket);
        return;
      case 'action':
        this.act(seat, message.action, socket);
        return;
      case 'nextHand':
        if (!this.state || this.state.phase !== 'fimDeMao') return;
        occupant.voted = true;
        this.checkVotes();
        return;
      case 'restart':
        if (seat !== this.host || !this.state || this.state.phase !== 'fimDePartida') return;
        this.toLobby();
        return;
      default:
        return;
    }
  }

  private say(socket: Socket, speaker: { name: string; said: number[] }, seat: number, message: Extract<ClientMessage, { type: 'chat' | 'sticker' }>): void {
    const time = now();
    const recent = speaker.said.filter((at) => time - at < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_BURST) {
      speaker.said = recent;
      this.error(socket, 'chat-limit', 'Calma! Espere uns segundos para mandar de novo.');
      return;
    }
    speaker.said = [...recent, time];
    if (seat >= 0) this.lastHumanAt = time;
    const entry: ChatEntry = { id: this.nextChatId++, seat, name: speaker.name, ...(message.type === 'chat' ? { text: message.text } : { sticker: message.id }) };
    this.chat.push(entry);
    if (this.chat.length > CHAT_HISTORY) this.chat.splice(0, this.chat.length - CHAT_HISTORY);
    const payload = JSON.stringify({ type: 'chat', entry });
    for (const occupant of this.seats) if (occupant?.socket?.open) occupant.socket.send(payload);
    for (const watcher of this.spectators) if (watcher.socket.open) watcher.socket.send(payload);
  }

  private sendChatLog(socket: Socket): void {
    this.send(socket, { type: 'chatLog', entries: this.chat });
  }

  private handleSpectator(spectator: Spectator, message: ClientMessage): void {
    if (message.type === 'name' && message.name) spectator.name = message.name;
    if (message.type !== 'seat' || this.status !== 'lobby' || message.seat < 0 || message.seat >= this.seats.length || this.seats[message.seat]) return;
    this.spectators.delete(spectator);
    const joined = this.sit(spectator, message.seat);
    this.send(spectator.socket, { type: 'joined', room: this.code, seat: joined.seat, token: joined.token });
  }

  tick(): void {
    const time = now();
    if (time - this.lastPing >= PING_EVERY_MS) {
      this.lastPing = time;
      for (const occupant of this.seats) if (occupant?.socket?.open) occupant.socket.send('{"type":"ping"}');
      for (const spectator of this.spectators) if (spectator.socket.open) spectator.socket.send('{"type":"ping"}');
    }
    if (this.status === 'lobby') {
      let changed = false;
      this.seats.forEach((occupant, seat) => {
        if (occupant && !occupant.socket && occupant.offlineSince !== null && time - occupant.offlineSince > LOBBY_SEAT_HOLD_MS) {
          this.seats[seat] = null;
          changed = true;
        }
      });
      if (changed) {
        this.migrateHost();
        this.broadcastRoom();
      }
    }
    if (this.status === 'playing' && this.awayKey() !== this.presenceKey) {
      this.broadcastRoom();
      this.broadcastState();
    }
    const anyone = this.someoneHere();
    if (anyone) this.lastHumanAt = time;
    else if (time - this.lastHumanAt > EMPTY_ROOM_MS || this.seats.every((occupant) => occupant === null)) {
      this.stop();
      this.onEmpty(this);
    }
  }

  stop(): void {
    this.clearTimers();
    for (const spectator of this.spectators) spectator.socket.close();
    this.spectators.clear();
  }

  humans(): number {
    return this.seats.filter((occupant) => occupant?.socket).length;
  }

  private spectatorOf(socket: Socket): Spectator | undefined {
    for (const spectator of this.spectators) if (spectator.socket === socket) return spectator;
    return undefined;
  }

  private seatOf(socket: Socket): number {
    return this.seats.findIndex((occupant) => occupant?.socket === socket);
  }

  private error(socket: Socket, code: string, message: string): void {
    this.send(socket, { type: 'error', code, message });
  }

  private send(socket: Socket, message: ServerMessage): void {
    if (socket.open) socket.send(JSON.stringify(message));
  }

  private offlineTooLong(occupant: Occupant): boolean {
    return !occupant.socket && (occupant.left || (occupant.offlineSince !== null && now() - occupant.offlineSince >= OFFLINE_GRACE_MS));
  }

  private away(occupant: Occupant | null): SeatInfo['away'] {
    if (!occupant || occupant.socket) return undefined;
    return occupant.left ? 'saiu' : this.offlineTooLong(occupant) ? 'bot' : 'caiu';
  }

  private awayKey(): string {
    return this.seats.map((occupant) => this.away(occupant) ?? '').join();
  }

  private isBot(seat: number): boolean {
    const occupant = this.seats[seat];
    return !occupant || this.offlineTooLong(occupant) || this.autoSeat === seat;
  }

  private names(): string[] {
    return this.seats.map((occupant, seat) => occupant?.name ?? BOT_NAMES[seat]);
  }

  private migrateHost(): void {
    const current = this.seats[this.host];
    if (current?.socket) return;
    const next = this.seats.findIndex((occupant) => occupant?.socket);
    if (next >= 0) this.host = next;
    else if (!current) {
      const any = this.seats.findIndex((occupant) => occupant !== null);
      if (any >= 0) this.host = any;
    }
  }

  private afterPresenceChange(): void {
    this.migrateHost();
    this.broadcastRoom();
    if (this.state) {
      this.checkVotes();
      this.broadcastState();
      this.schedule();
    }
  }

  private configure(seatsCount: number, rules: RuleSet, socket: Socket): void {
    const occupants = this.seats.filter((occupant): occupant is Occupant => occupant !== null);
    if (occupants.length > seatsCount) {
      this.error(socket, 'too-many', 'Tem mais jogadores na sala do que lugares nesse formato.');
      return;
    }
    const hostOccupant = this.seats[this.host];
    if (seatsCount !== this.seats.length) {
      const next: (Occupant | null)[] = Array.from({ length: seatsCount }, () => null);
      const leftovers: Occupant[] = [];
      this.seats.forEach((occupant, seat) => {
        if (!occupant) return;
        if (seat < seatsCount) next[seat] = occupant;
        else leftovers.push(occupant);
      });
      for (const occupant of leftovers) next[next.indexOf(null)] = occupant;
      this.seats = next;
    }
    this.rules = rules;
    for (const occupant of this.seats) if (occupant) occupant.ready = false;
    this.host = Math.max(0, this.seats.findIndex((occupant) => occupant === hostOccupant));
    this.broadcastRoom();
  }

  private start(socket: Socket): void {
    const waiting = this.seats.some((occupant, seat) => occupant?.socket && seat !== this.host && !occupant.ready);
    if (waiting) {
      this.error(socket, 'not-ready', 'Espere todos marcarem que estão prontos.');
      return;
    }
    this.state = createGame(this.seats.length, this.rules, randomSeed(), Math.floor(Math.random() * this.seats.length));
    this.seenActions = 0;
    this.pauseUntil = 0;
    this.status = 'playing';
    this.autoSeat = null;
    this.turnKey = '';
    for (const occupant of this.seats) if (occupant) occupant.voted = false;
    this.broadcastRoom();
    this.changed();
  }

  private toLobby(): void {
    this.clearTimers();
    this.state = null;
    this.status = 'lobby';
    this.autoSeat = null;
    this.deadline = null;
    for (const occupant of this.seats) {
      if (!occupant) continue;
      occupant.ready = false;
      occupant.voted = false;
    }
    this.broadcastRoom();
  }

  private act(seat: number, action: Parameters<typeof applyAction>[2], socket: Socket): void {
    const state = this.state;
    if (!state || state.turn !== seat || this.autoSeat === seat) return;
    const result = applyAction(state, seat, action);
    if (!result.ok) {
      this.error(socket, 'invalid', result.error);
      this.broadcastState();
      return;
    }
    this.changed();
  }

  private checkVotes(): void {
    const state = this.state;
    if (!state || state.phase !== 'fimDeMao' || !this.someoneHere()) return;
    const pending = this.seats.some((occupant) => occupant?.socket && !occupant.voted);
    if (pending) {
      this.broadcastState();
      return;
    }
    nextHand(state);
    for (const occupant of this.seats) if (occupant) occupant.voted = false;
    this.changed();
  }

  private changed(): void {
    const state = this.state;
    if (!state) return;
    const pause = eventPause(state, state.actions - this.seenActions);
    if (pause > 0) this.pauseUntil = Math.max(now(), this.pauseUntil) + pause;
    this.seenActions = state.actions;
    const key = `${state.hand}:${state.turn}:${state.phase}`;
    if (key !== this.turnKey) {
      const sameTurn = this.turnKey.startsWith(`${state.hand}:${state.turn}:`);
      this.turnKey = key;
      if (!sameTurn || this.autoSeat !== state.turn) this.autoSeat = null;
      this.turnTotal = state.cego || (sameTurn && this.blind) ? MORTO_TURN_MS : TURN_MS;
      this.deadline = state.phase === 'comprar' || state.phase === 'jogar' ? now() + this.turnTotal : null;
    } else if (state.mortoCount.join() !== this.mortoKey && state.phase === 'jogar') {
      this.deadline = now() + MORTO_TURN_MS;
      this.turnTotal = MORTO_TURN_MS;
    }
    this.mortoKey = state.mortoCount.join();
    this.blind = state.cego;
    this.broadcastState();
    this.schedule();
  }

  private clearTimers(): void {
    for (const timer of [this.botTimer, this.turnTimer, this.graceTimer]) if (timer) clearTimeout(timer);
    this.botTimer = null;
    this.turnTimer = null;
    this.graceTimer = null;
    this.botTurn++;
  }

  private schedule(): void {
    this.clearTimers();
    const state = this.state;
    if (!state || (state.phase !== 'comprar' && state.phase !== 'jogar')) return;
    if (!this.someoneHere()) return; // todos saíram: a partida espera alguém voltar
    const seat = state.turn;
    if (this.isBot(seat)) {
      const view = viewFor(state, seat);
      const occupant = this.seats[seat];
      const timedOut = this.autoSeat === seat && occupant !== null && !this.offlineTooLong(occupant);
      const random = () => nextRandom(this.rng);
      const started = now();
      const turn = this.botTurn;
      const play = (action: Action | null) => {
        if (!action || turn !== this.botTurn || this.state !== state) return;
        const pace = BOT_PACE * (action.type === 'descartar' ? DELAYS.descartar : state.phase === 'comprar' ? DELAYS.comprar : DELAYS.jogar);
        this.botTimer = setTimeout(() => {
          this.botTimer = null;
          if (this.state !== state || state.turn !== seat) return;
          const result = applyAction(state, seat, action);
          if (!result.ok) {
            const plain = botAction(viewFor(state, seat), random);
            if (!plain || !applyAction(state, seat, plain).ok) applyAction(state, seat, fallbackAction(state, seat));
          }
          this.changed();
        }, Math.max(0, Math.max(started, this.pauseUntil) + pace - now()));
      };
      const timeout = timedOut ? timeoutAction(view, random) : null;
      if (timeout) play(timeout);
      else void strongAction(view).then((action) => play(action ?? botAction(view, random)));
      return;
    }
    if (this.deadline !== null) {
      this.turnTimer = setTimeout(() => {
        this.turnTimer = null;
        if (this.state !== state || state.turn !== seat) return;
        this.autoSeat = seat;
        this.broadcastState();
        this.schedule();
      }, Math.max(0, this.deadline - now()));
    }
    const occupant = this.seats[seat];
    if (occupant && !occupant.socket && occupant.offlineSince !== null) {
      this.graceTimer = setTimeout(() => {
        this.graceTimer = null;
        this.broadcastRoom();
        this.broadcastState();
        this.schedule();
      }, Math.max(0, occupant.offlineSince + OFFLINE_GRACE_MS - now()));
    }
  }

  private seatInfos(): SeatInfo[] {
    return this.seats.map((occupant) => ({
      name: occupant?.name ?? '',
      human: occupant !== null,
      connected: Boolean(occupant?.socket),
      ready: occupant?.ready ?? false,
      ...(occupant && !occupant.socket ? { away: this.away(occupant) } : {}),
    }));
  }

  private broadcastRoom(): void {
    const seats = this.seatInfos();
    this.presenceKey = this.awayKey();
    const message = { type: 'room' as const, room: this.code, status: this.status, host: this.host, seats, seatsCount: this.seats.length, rules: this.rules, watching: this.spectators.size };
    this.seats.forEach((occupant, seat) => {
      if (occupant?.socket) this.send(occupant.socket, { ...message, you: seat, ...(this.password ? { password: this.password } : {}) });
    });
    for (const spectator of this.spectators) this.send(spectator.socket, { ...message, you: -1 });
  }

  private sendState(socket: Socket, seat: number): void {
    const state = this.state;
    if (!state) return;
    const humans = this.seats.filter((occupant) => occupant?.socket);
    this.send(socket, {
      type: 'state',
      view: seat >= 0 ? viewFor(state, seat) : { ...viewFor(state, 0), hand: [], revealed: state.hands.map((hand) => hand.map((card) => ({ ...card }))) },
      names: this.names(),
      bots: this.seats.map((_, index) => this.isBot(index)),
      votes: humans.filter((occupant) => occupant?.voted).length,
      needed: humans.length,
      voted: Boolean(this.seats[seat]?.voted),
      turnMs: this.deadline === null || this.isBot(state.turn) ? null : Math.max(0, Math.round(this.deadline - now())),
      turnTotalMs: this.turnTotal,
      spectator: seat < 0,
    });
  }

  private broadcastState(): void {
    if (!this.state) return;
    this.seats.forEach((occupant, seat) => {
      if (occupant?.socket) this.sendState(occupant.socket, seat);
    });
    for (const spectator of this.spectators) this.sendState(spectator.socket, -1);
  }
}
