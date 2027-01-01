import type { SeatInfo } from '@canastra/shared';
import { el } from './dom';

const BLINK_MS = 3000;
const NOTICE_MS = 5000;

interface Table {
  status: 'lobby' | 'playing';
  you: number;
  seats: SeatInfo[];
}

function show(text: string, tone: 'out' | 'back'): void {
  let list = document.querySelector<HTMLElement>('.avisos');
  if (!list) {
    list = el('div', 'avisos');
    list.setAttribute('role', 'status');
    document.body.append(list);
  }
  const item = el('div', `aviso ${tone}`, text);
  list.append(item);
  setTimeout(() => item.remove(), NOTICE_MS);
}

/** Avisa quando alguém sai, cai ou volta durante a partida online. */
export class AwayNotices {
  private before: SeatInfo['away'][] | null = null;
  private readonly told = new Set<number>();
  private readonly waiting = new Map<number, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly alive: () => boolean,
    private readonly notice: (text: string, tone: 'out' | 'back') => void = show,
  ) {}

  update(table: Table): void {
    if (table.status !== 'playing') {
      for (const timer of this.waiting.values()) clearTimeout(timer);
      this.waiting.clear();
      this.told.clear();
      this.before = null;
      return;
    }
    const now = table.seats.map((seat) => seat.away);
    const before = this.before;
    this.before = now;
    if (!before) {
      now.forEach((away, seat) => away && this.told.add(seat));
      return;
    }
    table.seats.forEach((seat, index) => {
      if (index === table.you || seat.away === before[index]) return;
      const timer = this.waiting.get(index);
      if (timer) clearTimeout(timer);
      this.waiting.delete(index);
      const say = (text: string) => {
        this.told.add(index);
        this.notice(text, 'out');
      };
      if (seat.away === 'saiu') say(`${seat.name} saiu. Um bot joga no lugar até a volta.`);
      else if (seat.away === 'bot') say(`${seat.name} não voltou ainda. Um bot joga no lugar até a volta.`);
      else if (seat.away === 'caiu') {
        // recarregar a página leva um instante: só avisa se a pessoa não voltar logo
        this.waiting.set(index, setTimeout(() => {
          this.waiting.delete(index);
          if (this.alive()) say(`${seat.name} perdeu a conexão. Se demorar, um bot assume.`);
        }, BLINK_MS));
      } else if (this.told.delete(index)) this.notice(`${seat.name} voltou para a partida!`, 'back');
    });
  }
}
