import type { Action, Card, LastAction, PlayerView } from '@canastra/shared';
import { shortName, sortHand } from './cards';
import { button, el } from './dom';

interface RecapMatch {
  readonly names: string[];
  view(): PlayerView;
  act(action: Action): unknown;
  subscribe(listener: () => void): void;
}

const LIXO_SHOWN = 8;
const list = (cards: readonly Card[]) => cards.map(shortName).join(' ');

function played(id: number, before: PlayerView | null, after: PlayerView): Card[] {
  if (!before) return [];
  const old = new Set(before.melds.flatMap((meld) => meld.cards.map((card) => card.id)));
  return after.melds.find((meld) => meld.id === id)?.cards.filter((card) => !old.has(card.id)) ?? [];
}

function describe(entry: LastAction, before: PlayerView | null, after: PlayerView): string | null {
  if (entry.type === 'comprar') return before?.cego ? 'comprou mais uma do monte, sem ver o morto' : 'comprou do monte';
  if (entry.type === 'pegarLixo') {
    const lixo = sortHand(before?.lixo ?? [], 'naipe');
    if (lixo.length === 0) return 'pegou o lixo';
    return `pegou o lixo: ${list(lixo.slice(0, LIXO_SHOWN))}${lixo.length > LIXO_SHOWN ? ` e mais ${lixo.length - LIXO_SHOWN}` : ''}`;
  }
  if (entry.type === 'descartar') return entry.card ? `jogou ${shortName(entry.card)} no lixo` : 'descartou';
  if (entry.type !== 'baixar' && entry.type !== 'adicionar') return null;
  const cards = played(entry.meld, before, after);
  if (entry.type === 'baixar') return `baixou ${cards.length > 0 ? list(cards) : 'um jogo'}`;
  return `encaixou ${cards.length > 0 ? list(cards) : 'num jogo'}`;
}

export function recapText(names: readonly string[], before: PlayerView | null, after: PlayerView): string | null {
  const sameHand = before !== null && before.handNumber === after.handNumber && before.actions <= after.actions;
  if (sameHand && before.actions === after.actions) return before.cego && !after.cego && after.turn === after.seat ? 'Você olhou o morto. Baixe jogos ou descarte.' : null;
  const from = sameHand ? before : null;
  const fresh = from ? after.log.slice(-(after.actions - from.actions)) : after.log;
  const index = fresh.reduce((last, entry, position) => (describe(entry, from, after) === null ? last : position), -1);
  if (index < 0) return '';
  const entry = fresh[index];
  const next = fresh.slice(index + 1).find((item) => item.seat === entry.seat);
  const ending = next?.type === 'morto' ? ' e pegou o morto' : next?.type === 'bater' ? ' e bateu!' : '';
  return `${names[entry.seat as number]} ${describe(entry, from, after)}${ending}.`;
}

export function turnHint(view: PlayerView): string {
  if (view.turn !== view.seat || view.phase !== 'comprar') return '';
  const lixo = view.lixo.length > 1 || (view.lixo.length === 1 && view.hand.length > 1);
  return lixo ? 'Sua vez: monte ou lixo?' : 'Sua vez: compre do monte.';
}

export class Recap {
  private last: PlayerView | null = null;
  private text = '';

  constructor(private readonly match: RecapMatch) {
    this.follow();
    match.subscribe(() => this.follow());
  }

  follow(): void {
    const view = this.match.view();
    if (view === this.last) return;
    this.text = recapText(this.match.names, this.last, view) ?? this.text;
    this.last = view;
  }

  element(): HTMLElement {
    const view = this.match.view();
    const blind = view.cego === true && view.turn === view.seat;
    const line = blind ? this.blind(view) : el('div', 'treino-faixa', el('p', '', `${this.text} ${turnHint(view)}`.trim()));
    line.addEventListener('click', (event) => event.stopPropagation());
    return line;
  }

  private blind(view: PlayerView): HTMLElement {
    const option = (label: string, action: Action) => button(label, 'button secondary small', () => void this.match.act(action));
    return el(
      'div',
      'treino-faixa treino-cego',
      el('p', '', 'Você pegou o morto. Antes de ver as cartas, escolha:'),
      el(
        'div',
        'treino-opcoes',
        view.lixo.length > 0 ? option(`Pegar o lixo (${view.lixo.length})`, { type: 'pegarLixo' }) : null,
        view.monteCount > 0 ? option('Comprar mais uma', { type: 'comprar' }) : null,
        option('Ver as cartas', { type: 'verMorto' }),
      ),
    );
  }
}
