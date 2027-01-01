import { MONTE_EMPTY_MS, isVulnerable, lockedByLixo, needsOpening, openingPoints, metaLabel, CANASTRA_BONUS, CANASTRA_SIZE, arrangeSequence, canastraKind, cardPoints, extendMeld, isWild, rankLabel, type CanastraKind, tablePoints, teamOf, type Action, type Card, type HandResult, type LastAction, type Meld, type PlayerView, type Suit } from '@canastra/shared';
import { play, snapshot, stopAnimations } from './animate';
import { SUIT_ORDER, cardBack, cardElement, insertCards, sortHand, type SortMode } from './cards';
import { button, el } from './dom';
import type { SandboxCard, TableController } from './local';
import { pingBadge } from './ping';
import { sound as speaker, type SoundName } from './sfx';

export interface TableOptions {
  onMenu: () => void;
  onRules: () => void;
  onRestart: () => void;
  chatButton?: () => HTMLElement;
  // Ganchos do treino contra bots. Sem eles, a mesa fica igual.
  dockTop?: () => HTMLElement | null;
  endExtra?: () => HTMLElement | null;
  tipIds?: () => number[];
  handHidden?: () => boolean;
  review?: { seat(): number; teams: [string, string]; paint(root: HTMLElement): void };
}

export interface TableUi {
  root: HTMLElement;
  mounted(fresh?: boolean): void;
  dispose(): void;
}

const HURRY_MS = 10_000;
const REVEAL_MS = 5_000;
const REVEAL_GAP = 8;

function timerBar(timer: { endsAt: number; total: number }): HTMLElement {
  const remaining = Math.max(0, timer.endsAt - performance.now());
  const bar = el('div', 'turn-bar', el('span', 'turn-fill'));
  bar.style.setProperty('--from', String(Math.min(1, remaining / timer.total)));
  bar.style.setProperty('--left', `${remaining}ms`);
  if (remaining <= HURRY_MS) bar.classList.add('hurry');
  else setTimeout(() => bar.classList.add('hurry'), remaining - HURRY_MS);
  return bar;
}

const TEAM_LABELS = ['Nós', 'Eles'];
const CANASTRA_NAMES: Record<CanastraKind, string> = {
  limpa: 'Canastra limpa',
  suja: 'Canastra suja',
  canastrao: 'Canastrão',
  canastraoReal: 'Canastrão Real',
};
const CELEBRATION_MS = 1300;
const SORT_KEY = 'canastra-limpa:ordem';

function loadSort(): SortMode {
  try {
    return localStorage.getItem(SORT_KEY) === 'valor' ? 'valor' : 'naipe';
  } catch {
    return 'naipe';
  }
}


const SILENT: typeof speaker = { enabled: false, unlock: () => undefined, play: () => undefined, toggle: () => false };

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

const ACTION_SOUNDS: Partial<Record<LastAction['type'], SoundName>> = {
  comprar: 'draw',
  pegarLixo: 'lixo',
  baixar: 'meld',
  adicionar: 'add',
  descartar: 'discard',
  bater: 'bater',
};

const EVENT_MS = 2100;
const NARROW_PX = 760;
const MIN_VISIBLE = 0.5;
const HAND_DROP_MARGIN = 12;
const SIDE_STACK_MAX = 86;
const SIDE_STACK_MIN = 30;
const SIDE_CARD = 18;
const SIDE_STEP_MIN = 2;
const LIXO_GAP = 14;
const LONG_MELD = 4;
const SCROLL_KEEP = ['.felt', '.melds.theirs', '.melds.ours'];
const phoneQuery = window.matchMedia('(max-width: 760px) and (orientation: portrait)');
const shortQuery = window.matchMedia('(max-height: 520px) and (orientation: landscape)');
const narrowQuery = window.matchMedia(`(max-width: ${NARROW_PX}px)`);
const CENTER_PHASE_MS = 1150;
const SPREAD_CARD_MS = 480;
const SPREAD_STAGGER_MS = 42;
const MORTO_CARDS = 11;
const BANNER_MS = 2200;

export function createTable(controller: TableController, options: TableOptions): TableUi {
  const root = el('div', 'table');
  const review = options.review;
  const sound = review ? SILENT : speaker;
  const selection = new Set<number>();
  const sortMode = loadSort();
  let choosingMeld = false;
  let lixoOpen = false;
  let toast: { text: string; until: number } | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  let zoomed: number | null = null;

  const watching = controller.spectator === true;
  let base = controller.seat;
  const me = watching ? -1 : base;
  let myTeam = teamOf(base);
  const teamLabels = review
    ? review.teams
    : watching
    ? controller.view().seats === 4
      ? ['Dupla 1', 'Dupla 2']
      : [controller.names[0], controller.names[1]]
    : myTeam === 0
      ? TEAM_LABELS
      : [TEAM_LABELS[1], TEAM_LABELS[0]];

  function notify(text: string, error = true): void {
    if (error) sound.play('error');
    toast = { text, until: performance.now() + 3200 };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast = null;
      render();
    }, 3200);
    render();
  }

  function perform(action: Action): boolean {
    if (performance.now() < mortoBlockUntil) {
      if (blockReason) notify(blockReason);
      else sound.play('error');
      return false;
    }
    const previous = [...selection];
    const wasChoosing = choosingMeld;
    selection.clear();
    choosingMeld = false;
    const wasOpen = lixoOpen;
    lixoOpen = false;
    const result = controller.act(action);
    if (!result.ok) {
      for (const id of previous) selection.add(id);
      choosingMeld = wasChoosing;
      lixoOpen = wasOpen;
      notify(result.error);
      return false;
    }
    return true;
  }

  function myTurn(view: PlayerView): boolean {
    return view.turn === me && (view.phase === 'comprar' || view.phase === 'jogar');
  }

  function playing(view: PlayerView): boolean {
    return myTurn(view) && view.phase === 'jogar';
  }

  function cardsOf(view: PlayerView, ids: Iterable<number>): Card[] {
    const wanted = new Set(ids);
    return view.hand.filter((card) => wanted.has(card.id));
  }

  function fitsMeld(meld: Meld, cards: readonly Card[]): boolean {
    return cards.length > 0 && extendMeld(meld, cards, controller.view().rules) !== null;
  }

  function formsMeld(cards: readonly Card[]): boolean {
    return cards.length >= 3 && arrangeSequence(cards) !== null;
  }

  function toggle(card: Card): void {
    if (selection.has(card.id)) {
      selection.delete(card.id);
      sound.play('deselect');
    } else {
      const suit = cardsOf(controller.view(), selection).find((item) => !isWild(item))?.suit;
      if (!isWild(card) && suit && card.suit !== suit) selection.clear();
      selection.add(card.id);
      sound.play('select');
    }
    render(false);
  }

  function baixar(ids: number[]): void {
    const view = controller.view();
    if (!playing(view)) return;
    if (ids.length < 3) {
      notify('Um jogo precisa de pelo menos 3 cartas.');
      return;
    }
    perform({ type: 'baixar', cards: ids });
  }

  function descartar(ids: number[]): void {
    if (!playing(controller.view())) return;
    if (ids.length !== 1) {
      notify('Para descartar, use uma carta só.');
      return;
    }
    perform({ type: 'descartar', card: ids[0] });
  }

  function vulnerableTag(view: PlayerView, team: number): HTMLElement | null {
    if (!isVulnerable(view, team) || (view.phase !== 'comprar' && view.phase !== 'jogar')) return null;
    if (!needsOpening(view, team)) return el('span', 'tag vulneravel open', 'Vulnerável · aberta');
    const points = openingPoints(view.melds, team);
    const text = points > 0 ? `Abertura ${points}/${view.minimo[team]}` : `Vulnerável · abre com ${view.minimo[team]}`;
    const tag = el('span', `tag vulneravel${points > 0 ? ' opening' : ''}`, text);
    tag.title = 'A primeira baixada da dupla nesta mão precisa somar o mínimo em cartas antes do descarte.';
    return tag;
  }

  let lastMinimo: number[] | null = null;

  function watchPenalty(view: PlayerView): void {
    const previous = lastMinimo;
    lastMinimo = [...view.minimo];
    if (!previous || !mounted || review) return;
    for (const team of [0, 1]) {
      if (view.minimo[team] <= previous[team]) continue;
      const entry = [...view.log].reverse().find((item) => item.type === 'vulneravel');
      const seat = entry && entry.seat !== null ? entry.seat : null;
      const who = seat === me ? 'Você' : seat !== null ? controller.names[seat] : watching ? teamLabels[team] : team === myTeam ? 'Sua dupla' : 'A outra dupla';
      notify(`${who} não abriu com ${previous[team]}: os jogos voltaram para a mão. Agora a abertura é ${view.minimo[team]}.`);
    }
  }

  function clickMonte(view: PlayerView): void {
    if (!myTurn(view)) {
      notify(watching ? 'Você está só assistindo.' : 'Aguarde a sua vez.');
      return;
    }
    if (view.phase !== 'comprar') {
      notify('Você já comprou nesta vez.');
      return;
    }
    perform({ type: 'comprar' });
  }

  function canTakeLixo(view: PlayerView): boolean {
    return lixoOpen && myTurn(view) && view.phase === 'comprar' && view.lixo.length > 0;
  }

  function clickLixo(view: PlayerView): void {
    if (playing(view) && selection.size > 0) {
      descartar([...selection]);
      return;
    }
    if (view.lixo.length === 0) {
      lixoOpen = false;
      notify('O lixo está vazio.');
      return;
    }
    if (view.rules.lixo === 'fechado' && myTurn(view) && view.phase === 'comprar') {
      choosingMeld = !choosingMeld;
      sound.play(choosingMeld ? 'select' : 'deselect');
      render(false);
      return;
    }
    lixoOpen = !lixoOpen;
    sound.play(lixoOpen ? 'select' : 'deselect');
    render();
  }

  function takeLixo(view: PlayerView): void {
    if (view.rules.lixo === 'aberto') perform({ type: 'pegarLixo' });
  }

  function clickMeld(view: PlayerView, meld: Meld): void {
    const sandbox = controller.sandbox;
    if (sandbox && draft.length > 0 && (paletteTarget === 'nos' || paletteTarget === 'eles')) {
      const team = paletteTarget === 'nos' ? myTeam : 1 - myTeam;
      if (meld.team === team) {
        const error = sandbox.meldAs(team, draft, meld.id);
        if (error) notify(error);
        else draft = [];
        return;
      }
    }
    const picking = view.phase === 'comprar' && choosingMeld;
    if (!myTurn(view) || meld.team !== myTeam || (selection.size === 0 && !picking)) {
      zoomed = meld.id;
      sound.play('select');
      render(false);
      return;
    }
    if (picking) {
      perform({ type: 'pegarLixo', meld: meld.id, cards: [...selection] });
      return;
    }
    if (view.phase !== 'jogar') return;
    perform({ type: 'adicionar', meld: meld.id, cards: [...selection] });
  }

  function closeZoom(): void {
    zoomed = null;
    render(false);
  }

  /** O jogo tocado, com as cartas grandes e inteiras. Um toque em qualquer lugar fecha. */
  function zoomElement(view: PlayerView): HTMLElement | null {
    const meld = zoomed === null ? undefined : view.melds.find((item) => item.id === zoomed);
    if (!meld || handEnded(view)) {
      zoomed = null;
      return null;
    }
    const special = canastraKind(meld.cards, meld.wild);
    const points = meld.cards.reduce((sum, card) => sum + cardPoints(card), 0) + (special ? CANASTRA_BONUS[special] : 0);
    const cards = meld.cards.map((card) => {
      const element = cardElement(card);
      delete element.dataset.id;
      if (card.id === meld.wild) element.classList.add('zoom-wild');
      return element;
    });
    const at = meld.cards.findIndex((card) => card.id === meld.wild);
    const anchor = meld.cards.findIndex((card, index) => index !== at && card.rank !== 1);
    const place = at < 0 || anchor < 0 ? null : rankLabel((((meld.cards[anchor].rank - anchor + at - 1) % 13) + 13) % 13 + 1);
    const panel = el(
      'div',
      'zoom-panel',
      el('strong', '', special ? CANASTRA_NAMES[special] : 'Jogo'),
      el('span', 'muted', `${plural(meld.cards.length, 'carta', 'cartas')}, ${points} pontos na mesa`),
      el('div', 'zoom-cards', ...cards),
      place ? el('span', 'muted', `O ${meld.cards[at].rank === 2 ? '2' : 'joker'} marcado está no lugar do ${place}.`) : null,
      button('Fechar', 'button secondary small', closeZoom),
    );
    const back = el('div', 'meld-zoom', panel);
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-label', 'Jogo ampliado');
    back.addEventListener('click', (event) => {
      event.stopPropagation();
      closeZoom();
    });
    return back;
  }

  function handsCount(view: PlayerView): boolean {
    return !handEnded(view) || view.history[view.history.length - 1]?.batida !== null;
  }

  function revealedCards(cards: readonly Card[], peek = false, costs = true): HTMLElement {
    return el(
      'div',
      peek ? 'revealed peek' : 'revealed',
      ...cards.map((card, index) => {
        const face = cardElement(card);
        face.classList.add('rv-face');
        const item = el('div', 'revealed-card', el('div', 'rv-inner', cardBack('rv-back'), face), peek || !costs ? null : el('span', 'deduct', `-${cardPoints(card)}`));
        item.style.setProperty('--i', String(index));
        return item;
      }),
    );
  }

  function seatElement(view: PlayerView, seat: number, position: string): HTMLElement {
    const team = teamOf(seat);
    const count = seatHold.get(seat) ?? view.handCounts[seat];
    const shown = cardsOpen(view) ? view.revealed?.[seat] ?? null : null;
    const peek = watching && !shown && !phoneQuery.matches && !shortQuery.matches ? view.revealed?.[seat] ?? null : null;
    const costs = handsCount(view);
    const backs = shown
      ? revealedCards(review ? shown : sortHand(shown, sortMode), false, costs)
      : peek
        ? revealedCards(sortHand(peek, sortMode), true)
        : el('div', 'backs', ...Array.from({ length: count }, () => cardBack('mini')), el('span', 'pile-badge', String(count)));
    backs.style.setProperty('--count', String(Math.max(shown ? 2 : 1, shown ? shown.length : count)));
    if (!shown) backs.dataset.anchor = `hand-${seat}`;
    const lost = shown && costs ? shown.reduce((sum, card) => sum + cardPoints(card), 0) : 0;
    const name = el('span', 'seat-name', controller.names[seat]);
    const away = controller.away?.[seat];
    const tags = el('span', 'seat-tags', away ? el('span', 'tag seat-out', away === 'caiu' ? 'sem conexão' : away === 'saiu' ? 'saiu' : 'caiu') : null, controller.bots[seat] ? el('span', 'tag', 'bot') : null, team === myTeam && (!watching || review) ? el('span', 'tag team-us', 'parceiro') : null);
    const countLabel = shown ? el('span', 'seat-count lost', lost > 0 ? `-${lost} pontos` : shown.length > 0 ? 'sem desconto' : 'sem cartas') : el('span', 'seat-count', plural(count, 'carta', 'cartas'));
    const avatar = el('span', 'avatar', el('span', 'avatar-initial', (controller.names[seat] || '?').slice(0, 1).toUpperCase()), el('span', 'avatar-count', shown ? (lost > 0 ? `-${lost}` : '0') : String(count)));
    const element = el('div', `seat seat-${position} team-${team === myTeam ? 'us' : 'them'}${shown ? ' revealing' : ''}`, avatar, el('div', 'seat-head', name, tags), backs, countLabel);
    const active = view.turn === seat && (view.phase === 'comprar' || view.phase === 'jogar');
    if (active) element.classList.add('active');
    if (away) {
      element.classList.add('away');
      avatar.append(el('span', 'avatar-away', away === 'caiu' ? 'caiu' : 'bot'));
    }
    if (controller.turnTimer !== undefined) element.append(active && controller.turnTimer ? timerBar(controller.turnTimer) : el('div', 'turn-bar idle'));
    element.dataset.anchor = `seat-${seat}`;
    return element;
  }

  function meldElement(view: PlayerView, meld: Meld): HTMLElement {
    const ours = meld.team === myTeam;
    const cards = el(
      'div',
      'meld-cards',
      ...meld.cards.map((card, index, all) => {
        const element = cardElement(card);
        if (index >= 2 && index < all.length - 1 && all[index - 1].id !== meld.wild) element.classList.add('squeeze');
        return element;
      }),
    );
    const canastra = meld.cards.length >= CANASTRA_SIZE;
    const special = canastraKind(meld.cards, meld.wild);
    const kind = canastra ? (meld.wild === null ? 'limpa' : 'suja') : '';
    const badge = el('span', `meld-badge ${kind}`.trim(), String(meld.cards.length));
    badge.title = special ? `${CANASTRA_NAMES[special]}, ${plural(meld.cards.length, 'carta', 'cartas')}` : plural(meld.cards.length, 'carta', 'cartas');
    const royal = special === 'canastrao' || special === 'canastraoReal' ? ` ${special}` : '';
    const remove = controller.sandbox ? button('×', 'meld-remove', () => controller.sandbox?.removeMeld(meld.id)) : null;
    if (remove) {
      remove.setAttribute('aria-label', 'Tirar este jogo da mesa');
      remove.addEventListener('click', (event) => event.stopPropagation());
    }
    const line = canastra ? el('span', 'meld-line') : null;
    const element = el('div', `${canastra ? `meld canastra ${kind}${royal}` : 'meld'}${meld.cards.length >= LONG_MELD ? ' long' : ''}`, cards, line, badge, remove);
    const party = celebrating.get(meld.id);
    if (party && canastra) {
      const elapsed = performance.now() - party;
      if (elapsed < CELEBRATION_MS) {
        element.classList.add('celebrate');
        if (cleanedMelds.has(meld.id)) element.classList.add('cleaned');
        element.style.setProperty('--party-delay', `${-Math.max(0, elapsed)}ms`);
      } else {
        celebrating.delete(meld.id);
        cleanedMelds.delete(meld.id);
      }
    }
    element.dataset.meld = String(meld.id);
    if (ours) element.dataset.drop = `meld:${meld.id}`;
    const top = view.lixo[view.lixo.length - 1];
    const selected = cardsOf(view, selection);
    const clickable =
      ours &&
      ((playing(view) && fitsMeld(meld, selected)) || (choosingMeld && myTurn(view) && view.phase === 'comprar' && top !== undefined && fitsMeld(meld, [top, ...selected])));
    if (clickable) {
      element.classList.add('target');
      element.tabIndex = 0;
      element.setAttribute('role', 'button');
      element.setAttribute('aria-label', 'Acrescentar as cartas selecionadas a este jogo');
    }
    element.addEventListener('click', () => clickMeld(controller.view(), meld));
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') clickMeld(controller.view(), meld);
    });
    return element;
  }

  /** O primeiro morto em pé; o segundo, deitado por cima. */
  function mortoCards(count: number): HTMLElement {
    return el('div', `stack mortos${count > 1 ? ' two' : ''}`, cardBack(), count > 1 ? cardBack('crossed') : null);
  }

  function mortoTag(count: number): HTMLElement | null {
    if (count <= 0) return null;
    return el('span', 'tag morto-ok', mortoCards(count), count > 1 ? 'Pegou 2 mortos' : 'Pegou 1 morto');
  }

  function meldZone(view: PlayerView, team: number): HTMLElement {
    const melds = view.melds.filter((meld) => meld.team === team);
    const label = watching
      ? view.seats === 4
        ? `Jogos da ${teamLabels[team]}`
        : `Jogos de ${teamLabels[team]}`
      : team === myTeam
        ? view.seats === 4
          ? 'Jogos da nossa dupla'
          : 'Seus jogos'
        : view.seats === 4
          ? 'Jogos da outra dupla'
          : 'Jogos do adversário';
    const morto = mortoTag(view.mortoCount[team]);
    const ours = team === myTeam;
    const items = melds.map((meld) => meldElement(view, meld));
    const withTop = choosingMeld && myTurn(view) && view.phase === 'comprar' && view.lixo.length > 0;
    if (ours && ((playing(view) && selection.size >= 3) || (withTop && selection.size >= 2))) {
      const chosen = cardsOf(view, selection);
      const valid = formsMeld(withTop ? [view.lixo[view.lixo.length - 1], ...chosen] : chosen);
      const slot = el('div', `meld new-slot${valid ? ' target' : ' invalid'}`, el('span', 'new-plus', '+'), el('span', 'new-label', valid ? 'Baixar novo jogo' : 'Não forma sequência'));
      slot.dataset.drop = 'new';
      slot.tabIndex = 0;
      slot.setAttribute('role', 'button');
      const lay = () => {
        if (!valid) sound.play('error');
        else if (withTop) perform({ type: 'pegarLixo', cards: [...selection] });
        else baixar([...selection]);
      };
      slot.addEventListener('click', lay);
      slot.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') lay();
      });
      items.push(slot);
    }
    const zone = el(
      'section',
      `melds ${ours ? 'ours' : 'theirs'}`,
      el('div', 'zone-head', el('span', 'zone-label', label), morto, vulnerableTag(view, team)),
      items.length === 0 ? el('p', 'zone-empty', 'Nenhum jogo baixado') : el('div', 'meld-list', ...items),
    );
    if (ours) {
      zone.dataset.drop = 'new';
      zone.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        if (target.closest('.meld') || selection.size === 0) return;
        const current = controller.view();
        const top = current.lixo[current.lixo.length - 1];
        if (!myTurn(current)) notify(watching ? 'Você está só assistindo.' : 'Aguarde a sua vez.');
        else if (current.phase === 'comprar' && choosingMeld && top) {
          if (formsMeld([top, ...cardsOf(current, selection)])) perform({ type: 'pegarLixo', cards: [...selection] });
          else sound.play('error');
        } else if (current.phase === 'comprar') notify('Compre uma carta antes de baixar um jogo.');
        else baixar([...selection]);
      });
    }
    return zone;
  }

  function pile(label: string, content: HTMLElement, count: string, onClick: (() => void) | null, active: boolean, amount = 0): HTMLElement {
    const element = el('div', `pile${active ? ' target' : ''}`, content, el('span', 'pile-label', label), el('span', 'pile-count', count), amount > 0 ? el('span', 'pile-badge', String(amount)) : null);
    element.dataset.anchor = label.toLowerCase();
    if (label === 'Lixo') element.dataset.drop = 'lixo';
    if (onClick) {
      element.tabIndex = 0;
      element.setAttribute('role', 'button');
      element.addEventListener('click', onClick);
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') onClick();
      });
    }
    return element;
  }

  function centerElement(view: PlayerView): HTMLElement {
    const drawing = myTurn(view) && view.phase === 'comprar';
    const discarding = playing(view) && selection.size === 1;
    // enquanto o morto não chega, o monte que acabou aparece vazio e o morto continua no lugar dele
    const monteCount = monteHold > 0 ? 0 : view.monteCount;
    const mortosLeft = view.mortosLeft + mortoHold;
    const monte = pile('Monte', monteCount === 0 ? el('div', 'card empty', 'vazio') : el('div', 'stack', cardBack()), plural(monteCount, 'carta', 'cartas'), () => clickMonte(controller.view()), drawing && monteHold === 0, monteCount);
    const closed = view.rules.lixo === 'fechado';
    const visible = closed ? view.lixo.slice(-2) : view.lixo;
    const lixoCards = visible.map((card, index) => cardElement(card, { selected: closed && choosingMeld && index === visible.length - 1 }));
    const expanded = lixoOpen && !closed;
    const lixoContent =
      view.lixo.length === 0
        ? el('div', 'card empty', 'vazio')
        : el('div', 'lixo-wrap', el('div', `lixo-cards${expanded ? ' open' : ''}`, ...lixoCards));
    const lixo = pile('Lixo', lixoContent, plural(view.lixo.length, 'carta', 'cartas'), () => clickLixo(controller.view()), (drawing && view.lixo.length > 0) || discarding || lixoOpen, view.lixo.length);
    const mortos = pile('Mortos', mortosLeft === 0 ? el('div', 'card empty', 'vazio') : mortoCards(mortosLeft), mortosLeft === 0 ? 'nenhum' : `${mortosLeft} na mesa`, null, false, mortosLeft);
    return el('section', 'center', monte, lixo, mortos);
  }

  let manualOrder: number[] | null = null;
  let manualHand = -1;
  let dropOrigins: Map<string, DOMRect> | null = null;

  function handOrder(view: PlayerView): Card[] {
    if (manualHand !== view.handNumber) {
      manualHand = view.handNumber;
      manualOrder = null;
    }
    const sorted = sortHand(view.hand, sortMode);
    if (!manualOrder) return sorted;
    const placed = insertCards(manualOrder, sorted.filter((card) => !manualOrder?.includes(card.id)).map((card) => card.id), manualOrder.length);
    manualOrder = placed;
    return [...sorted].sort((a, b) => placed.indexOf(a.id) - placed.indexOf(b.id));
  }

  function handSpot(x: number, y: number, ids: readonly number[]): { index: number; left: number; top: number; height: number } | null {
    const hand = root.querySelector<HTMLElement>('.hand');
    const area = hand?.getBoundingClientRect();
    if (!hand || !area || x < area.left || x > area.right || y < area.top || y > area.bottom + HAND_DROP_MARGIN) return null;
    const cards = [...hand.querySelectorAll<HTMLElement>('.card[data-id]')].map((element) => ({ id: Number(element.dataset.id), rect: element.getBoundingClientRect() }));
    if (cards.length < 2) return null;
    const tops = cards.map((card) => card.rect.top + card.rect.height / 2);
    const nearest = tops.reduce((best, middle) => (Math.abs(middle - y) < Math.abs(best - y) ? middle : best));
    const row = cards.map((card, position) => ({ ...card, position })).filter((card, position) => Math.abs(tops[position] - nearest) < card.rect.height / 2);
    const step = row.length > 1 ? row[1].rect.left - row[0].rect.left : row[0].rect.width;
    const next = row.find((card) => x < card.rect.left + Math.min(step, card.rect.width) / 2);
    const last = row[row.length - 1];
    const position = next ? next.position : last.position + 1;
    const index = cards.slice(0, position).filter((card) => !ids.includes(card.id)).length;
    return { index, left: next ? next.rect.left - 2 : last.rect.right + 1, top: (next ?? last).rect.top, height: last.rect.height };
  }

  function moveInHand(ids: readonly number[], index: number): void {
    const shown = handOrder(controller.view()).map((card) => card.id);
    const moved = shown.filter((id) => ids.includes(id));
    const order = insertCards(shown, moved, index);
    if (order.join() === shown.join()) return;
    manualOrder = order;
    selection.clear();
    sound.play('select');
  }

  function sortButton(): HTMLElement {
    const element = button('', 'button secondary small sort-hand', () => {
      manualOrder = null;
      sound.play('select');
      render();
    });
    element.addEventListener('click', (event) => event.stopPropagation());
    element.append(el('span', '', '⇅'), el('span', 'sort-label', 'Organizar'));
    element.title = 'Voltar para a ordem automática';
    element.setAttribute('aria-label', 'Organizar as cartas automaticamente');
    return element;
  }

  function handHidden(view: PlayerView): boolean {
    return options.handHidden?.() ?? (view.cego === true && view.turn === me);
  }

  function dockTools(view: PlayerView): HTMLElement | null {
    const top = options.dockTop?.() ?? null;
    if (!manualOrder || manualHand !== view.handNumber || handHidden(view) || cardsOpen(view)) return top;
    if (!top) return el('div', 'hand-tools', sortButton());
    const first = top.querySelector(':scope > button');
    if (first) first.before(sortButton());
    else top.append(sortButton());
    return top;
  }

  let picked = new Set<number>();
  let pickedSeen = -1;
  let handBefore = new Set<number>();

  function trackPicked(view: PlayerView): void {
    if (pickedSeen >= 0 && view.actions !== pickedSeen) {
      const latest = view.log[view.log.length - 1];
      if (latest && latest.seat === me && (latest.type === 'comprar' || latest.type === 'pegarLixo')) {
        picked = new Set(view.hand.filter((card) => !handBefore.has(card.id)).map((card) => card.id));
      }
    }
    pickedSeen = view.actions;
    if (!playing(view)) picked = new Set();
    handBefore = new Set(view.hand.map((card) => card.id));
  }

  function handElement(view: PlayerView): HTMLElement {
    const showing = cardsOpen(view);
    const hidden = !showing && handHidden(view);
    const cards = hidden ? view.hand.map((_, index) => {
      const back = cardBack();
      back.style.setProperty('--i', String(index));
      return back;
    }) : handOrder(view).map((card, index) => {
      const element = cardElement(card, { selected: selection.has(card.id) });
      element.style.setProperty('--i', String(index));
      if (!showing && picked.has(card.id)) element.classList.add('picked');
      if (!showing && playing(view) && lockedByLixo(view, card)) element.classList.add('picked', 'locked');
      if (!showing && options.tipIds?.().includes(card.id)) element.classList.add('dica');
      if (showing && handsCount(view)) element.append(el('span', 'deduct', `-${cardPoints(card)}`));
      element.tabIndex = 0;
      element.setAttribute('role', 'button');
      element.setAttribute('aria-pressed', String(selection.has(card.id)));
      element.addEventListener('click', () => {
        if (suppressClick) return;
        const current = controller.view();
        if (canTakeLixo(current) && current.rules.lixo === 'aberto') return;
        toggle(card);
      });
      element.addEventListener('pointerdown', (event) => startPress(event, card));
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle(card);
        }
      });
      return element;
    });
    const hand = el('div', `hand${popHand ? ' deal-in' : ''}${handLayout.rows ? ' rows' : ''}`, ...cards);
    hand.style.cssText = handLayout.style;
    popHand = false;
    hand.dataset.anchor = 'hand';
    return hand;
  }

  function resultRows(result: HandResult): HTMLElement {
    const kinds: { label: string; count: (score: HandResult['teams'][number]) => number; bonus: number }[] = [
      { label: 'Canastras limpas', count: (score) => score.canastrasLimpas, bonus: CANASTRA_BONUS.limpa },
      { label: 'Canastras sujas', count: (score) => score.canastrasSujas, bonus: CANASTRA_BONUS.suja },
      { label: 'Canastrão', count: (score) => score.canastroes, bonus: CANASTRA_BONUS.canastrao },
      { label: 'Canastrão Real', count: (score) => score.canastroesReais, bonus: CANASTRA_BONUS.canastraoReal },
    ];
    const canastraRows: [string, (team: number) => string][] = kinds
      .filter((kind, index) => index < 2 || result.teams.some((score) => kind.count(score) > 0))
      .map((kind) => [
        kind.label,
        (team) => {
          const count = kind.count(result.teams[team]);
          return count ? `${count} × ${kind.bonus} = +${count * kind.bonus}` : '0';
        },
      ]);
    const rows: [string, (index: number) => string][] = [
      ['Cartas nos jogos', (team) => String(result.teams[team].cartas)],
      ...canastraRows,
      ['Batida', (team) => (result.teams[team].batida ? '+100' : '0')],
      ['Cartas na mão', (team) => String(result.teams[team].mao)],
      ['Morto', (team) => (result.teams[team].morto ? '-100' : '0')],
      ['Total da mão', (team) => String(result.teams[team].total)],
    ];
    const order = [myTeam, 1 - myTeam];
    const head = el('tr', '', el('th', ''), ...order.map((team) => el('th', team === myTeam ? 'us' : 'them', teamLabels[team])));
    return el(
      'table',
      'score-table',
      el('thead', '', head),
      el('tbody', '', ...rows.map(([label, value]) => el('tr', label === 'Total da mão' ? 'total' : '', el('th', '', label), ...order.map((team) => el('td', '', value(team)))))),
    );
  }

  function endModal(view: PlayerView): HTMLElement | null {
    if (view.phase !== 'fimDeMao' && view.phase !== 'fimDePartida') return null;
    if (revealing(view)) return null;
    const result = view.history[view.history.length - 1];
    if (!result) return null;
    const finished = view.phase === 'fimDePartida';
    const title = watching
      ? finished
        ? `${teamLabels[view.winner ?? 0]} venceu a partida`
        : result.batida === null
          ? `Fim da mão ${result.hand}: o monte acabou`
          : `Fim da mão ${result.hand}: ${batedor(view) ?? `${teamLabels[result.batida]} bateu`}`
      : finished
      ? view.winner === myTeam
        ? view.seats === 4
          ? 'Sua dupla venceu a partida!'
          : 'Você venceu a partida!'
        : view.seats === 4
          ? 'A outra dupla venceu a partida'
          : `${controller.names[(base + 1) % view.seats]} venceu a partida`
      : result.batida === null
        ? `Fim da mão ${result.hand}: o monte acabou`
        : `Fim da mão ${result.hand}: ${batedor(view) ?? (result.batida === myTeam ? (view.seats === 4 ? 'sua dupla bateu' : 'você bateu') : 'a outra dupla bateu')}`;
    const totals = el(
      'p',
      'totals',
      `Placar: ${teamLabels[myTeam]} ${view.scores[myTeam]} × ${view.scores[1 - myTeam]} ${teamLabels[1 - myTeam]} (${view.rules.meta === 0 ? 'partida de uma mão' : `meta ${view.rules.meta}`})`,
    );
    const waiting = controller.waitingNext;
    const nextLabel = waiting?.voted ? `Aguardando os outros (${waiting.votes}/${waiting.needed})` : 'Próxima mão';
    const restart =
      controller.isHost === false ? el('p', 'muted', 'Aguardando quem criou a sala começar outra partida.') : button('Jogar de novo', 'button primary', options.onRestart);
    const next = () => button(nextLabel, 'button primary', () => controller.nextHand(), Boolean(waiting?.voted));
    const actions = watching
      ? el('div', 'actions', el('p', 'muted', finished ? 'Aguardando quem criou a sala começar outra partida.' : `Aguardando os jogadores (${waiting?.votes ?? 0}/${waiting?.needed ?? 0})`), button('Sair', 'button secondary', options.onMenu))
      : finished
      ? el('div', 'actions', restart, button('Menu', 'button secondary', options.onMenu))
      : el('div', 'actions', next());
    const key = `${view.handNumber}:${view.phase}`;
    const toggleTable = (hide: boolean) => {
      hiddenModal = hide ? key : '';
      sound.play('select');
      render(false);
    };
    if (hiddenModal === key) {
      shownModal = '';
      return el('div', 'end-bar', button('Ver o resultado', 'button secondary', () => toggleTable(false)), watching || finished ? null : next());
    }
    const still = key === shownModal;
    shownModal = key;
    return el('div', `modal-backdrop${still ? ' still' : ''}`, el('div', `modal${still ? ' still' : ''}`, el('div', 'modal-head', el('h2', '', title), button('Ver a mesa', 'button ghost small', () => toggleTable(true))), resultRows(result), totals, options.endExtra?.() ?? null, actions));
  }

  function batedor(view: PlayerView): string | null {
    const entry = [...view.log].reverse().find((item) => item.type === 'bater');
    if (!entry || entry.seat === null) return null;
    if (entry.seat === me) return 'você bateu';
    const partner = !watching && teamOf(entry.seat) === myTeam ? ' (sua dupla)' : '';
    return `${controller.names[entry.seat]}${partner} bateu`;
  }

  let detailsOpen = false;
  let shownModal = '';
  let hiddenModal = '';
  let shownToast: { text: string; until: number } | null = null;
  let lastActions = -1;
  let eventsBusyUntil = 0;
  let mortoArrivingUntil = 0;
  let mortoBlockUntil = 0;
  const seatHold = new Map<number, number>();
  let monteHold = 0;
  let mortoHold = 0;
  let blockReason = 'Aguarde o morto chegar.';
  let popHand = false;

  function center(rect: DOMRect): { x: number; y: number } {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function anchorRect(anchor: string): DOMRect | null {
    const element = root.querySelector<HTMLElement>(`[data-anchor="${anchor}"]`);
    return element ? element.getBoundingClientRect() : null;
  }

  function schedule(duration: number, run: () => void): void {
    const start = Math.max(performance.now(), eventsBusyUntil);
    eventsBusyUntil = start + duration;
    setTimeout(() => {
      if (!disposed) run();
    }, start - performance.now());
  }

  function seatSpots(target: string, count: number): DOMRect[] {
    const backs = root.querySelector<HTMLElement>(`.backs[data-anchor="${target}"]`);
    if (!backs) return [];
    const drawn = backs.querySelectorAll('.card').length;
    const extra = Array.from({ length: Math.max(0, count - drawn) }, () => cardBack('mini'));
    const previous = backs.style.getPropertyValue('--count');
    backs.prepend(...extra);
    backs.style.setProperty('--count', String(Math.max(count, drawn, 1)));
    fitSeats();
    const spots = [...backs.querySelectorAll<HTMLElement>('.card')].map((card) => card.getBoundingClientRect()).filter((rect) => rect.width > 0);
    for (const card of extra) card.remove();
    backs.style.setProperty('--count', previous);
    fitSeats();
    return spots;
  }

  function landingSpots(target: string, count: number): DOMRect[] {
    if (target === 'hand') {
      const cards = [...root.querySelectorAll<HTMLElement>('.hand .card')].map((card) => card.getBoundingClientRect());
      if (cards.length > 0) return cards;
    }
    const seated = seatSpots(target, count);
    if (seated.length > 0) return seated;
    const own = anchorRect(target);
    const area = own && own.width >= 12 ? own : anchorRect(target.replace('hand-', 'seat-')) ?? own;
    if (!area) return [];
    const sample = root.querySelector<HTMLElement>(`[data-anchor="${target}"] .card`)?.getBoundingClientRect();
    const width = sample && sample.width > 0 ? sample.width : Math.min(area.width, 40);
    const height = width * 1.4;
    if (target === 'monte') {
      const base = sample && sample.width > 0 ? sample : area;
      return Array.from({ length: count }, (_, i) => new DOMRect(base.left + base.width / 2 - width / 2 + ((i % 3) - 1) * 1.5, base.top + base.height / 2 - height / 2 - i * 0.6, width, height));
    }
    const vertical = area.height > area.width * 1.3;
    return Array.from({ length: count }, (_, i) => {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const x = vertical ? area.left + area.width / 2 - width / 2 : area.left + t * Math.max(0, area.width - width);
      const y = vertical ? area.top + t * Math.max(0, area.height - height) : area.top + area.height / 2 - height / 2;
      return new DOMRect(x, y, width, height);
    });
  }

  function spreadCards(origin: DOMRect, spots: readonly DOMRect[], keep: boolean, onDone: () => void): void {
    const from = center(origin);
    const flying = spots.map((spot, i) => {
      const card = cardBack('morto-card');
      const lying = spot.width > spot.height * 1.1;
      const width = lying ? spot.height : spot.width;
      const height = lying ? spot.width : spot.height;
      const turn = lying ? 90 : 0;
      Object.assign(card.style, { left: `${spot.left + (spot.width - width) / 2}px`, top: `${spot.top + (spot.height - height) / 2}px`, width: `${width}px`, height: `${height}px`, transform: `rotate(${turn}deg)` });
      card.style.setProperty('--card-w', `${width}px`);
      document.body.append(card);
      const to = center(spot);
      const scale = origin.width / Math.max(1, width);
      const tilt = (i - (spots.length - 1) / 2) * 3;
      const lift = Math.min(90, Math.hypot(from.x - to.x, from.y - to.y) * 0.18);
      const animation = card.animate(
        [
          { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${scale}) rotate(${tilt}deg)` },
          { transform: `translate(${(from.x - to.x) * 0.45}px, ${(from.y - to.y) * 0.45 - lift}px) scale(${(scale + 1) / 2}) rotate(${tilt / 2 + turn / 2}deg)`, offset: 0.5 },
          { transform: `translate(0px, 0px) scale(1) rotate(${turn}deg)` },
        ],
        { duration: SPREAD_CARD_MS, delay: i * SPREAD_STAGGER_MS, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)', fill: 'backwards' },
      );
      if (!keep) animation.onfinish = () => card.remove();
      return card;
    });
    setTimeout(() => {
      for (const card of flying) card.remove();
      onDone();
    }, SPREAD_CARD_MS + Math.max(0, spots.length - 1) * SPREAD_STAGGER_MS + 30);
  }

  function mortoFlight(label: string, target: string, landing: SoundName, onLand?: () => void, onStart?: () => void): void {
    schedule(EVENT_MS, () => {
      onStart?.();
      const from = anchorRect('mortos');
      if (!from) {
        onLand?.();
        return;
      }
      const pile = center(from);
      const stack = el(
        'div',
        'morto-stack',
        cardBack(),
      );
      const glow = el('div', 'morto-glow');
      const caption = el('div', 'event-caption', label);
      stack.firstElementChild?.append(el('div', 'morto-shine'));
      const layer = el('div', 'morto-fly', glow, stack);
      layer.style.setProperty('--card-w', `${Math.min(from.width, from.height)}px`);
      Object.assign(caption.style, { position: 'fixed', left: '0px', top: '0px', zIndex: '71', pointerEvents: 'none' });
      document.body.append(layer, caption);
      const card = stack.getBoundingClientRect();
      const grow = 1.35;
      const margin = 4;
      const half = { x: (card.width * grow) / 2 + margin, y: (card.height * grow) / 2 + margin };
      const spot = {
        x: Math.min(Math.max(pile.x, half.x), window.innerWidth - half.x),
        y: Math.min(Math.max(pile.y, half.y), window.innerHeight - half.y),
      };
      const tag = caption.getBoundingClientRect();
      const above = spot.y - half.y - tag.height - 6;
      const captionTop = above >= margin ? above : spot.y + half.y + 6;
      const captionLeft = Math.min(Math.max(spot.x - tag.width / 2, margin * 2), window.innerWidth - tag.width - margin * 2);
      Object.assign(caption.style, { left: `${captionLeft}px`, top: `${captionTop}px` });
      const at = (point: { x: number; y: number }, scale: number) => `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) scale(${scale})`;
      sound.play('mortoVoa');
      layer.animate(
        [
          { transform: at(pile, 1), opacity: 1, offset: 0 },
          { transform: at(spot, grow), opacity: 1, offset: 0.4 },
          { transform: at(spot, grow), opacity: 1, offset: 1 },
        ],
        { duration: CENTER_PHASE_MS, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'both' },
      );
      caption.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], { duration: CENTER_PHASE_MS, fill: 'both' });
      glow.animate(
        [
          { opacity: 0, transform: 'scale(0.4)' },
          { opacity: 0, transform: 'scale(0.4)', offset: 0.45 },
          { opacity: 1, transform: 'scale(1.15)', offset: 0.7 },
          { opacity: 0.75, transform: 'scale(0.95)', offset: 0.85 },
          { opacity: 1, transform: 'scale(1.1)' },
        ],
        { duration: CENTER_PHASE_MS, fill: 'both' },
      );
      stack.querySelector<HTMLElement>('.morto-shine')?.animate(
        [
          { backgroundPosition: '160% 0', opacity: 0 },
          { backgroundPosition: '160% 0', opacity: 1, offset: 0.55 },
          { backgroundPosition: '-60% 0', opacity: 1 },
        ],
        { duration: CENTER_PHASE_MS, fill: 'both' },
      );
      setTimeout(() => {
        if (disposed) return;
        sound.play('brilho');
        sparkles(stack, true);
      }, CENTER_PHASE_MS * 0.55);
      setTimeout(() => {
        const cards = stack.querySelectorAll<HTMLElement>('.card');
        const top = cards[cards.length - 1]?.getBoundingClientRect();
        layer.remove();
        caption.remove();
        if (disposed) return;
        const spots = landingSpots(target, target === 'monte' ? 1 : MORTO_CARDS);
        if (!top || spots.length === 0) {
          sound.play(landing);
          onLand?.();
          return;
        }
        sound.play('deal');
        spreadCards(top, spots, target === 'hand', () => {
          sound.play(landing);
          onLand?.();
        });
      }, CENTER_PHASE_MS);
      setTimeout(() => layer.remove(), EVENT_MS + 500);
    });
  }

  function banner(title: string, subtitle: string, tone: 'us' | 'them' | 'neutral'): void {
    schedule(600, () => {
      const element = el('div', `event-banner ${tone}`, el('strong', '', title), subtitle ? el('span', '', subtitle) : null);
      document.body.append(element);
      element.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0 },
          { transform: 'translate(-50%, -50%) scale(1.08)', opacity: 1, offset: 0.12 },
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.2 },
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.85 },
          { transform: 'translate(-50%, -50%) scale(0.96)', opacity: 0 },
        ],
        { duration: BANNER_MS, easing: 'ease-out', fill: 'both' },
      ).onfinish = () => element.remove();
      setTimeout(() => sparkles(element, tone !== 'them'), 180);
      setTimeout(() => element.remove(), BANNER_MS + 400);
    });
  }

  function who(seat: number): string {
    return seat === me ? 'Você' : controller.names[seat];
  }

  function holdMortoSeats(view: PlayerView): void {
    const fresh = view.actions - lastActions;
    if (fresh < 0 || view.handNumber !== lastHandNumber) monteHold = mortoHold = 0;
    if (lastActions < 0 || !mounted || fresh <= 0) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const entry of view.log.slice(-Math.min(fresh, view.log.length))) {
      if (entry.type === 'morto' && entry.seat !== me) seatHold.set(entry.seat, 0);
      if (entry.type === 'monteVazio' && view.monteCount > 0 && !calm) {
        monteHold++;
        mortoHold++;
      }
    }
  }

  function playEvents(view: PlayerView): void {
    const previous = lastActions;
    lastActions = view.actions;
    if (previous < 0 || !mounted || view.actions <= previous) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const entries = view.log.slice(-Math.min(view.actions - previous, view.log.length));
    for (const entry of entries) {
      if (entry.type === 'morto') {
        const team = teamOf(entry.seat);
        const second = view.mortoCount[team] > 1 ? 'o segundo morto' : 'o morto';
        const label = `${who(entry.seat)} pegou ${second}!`;
        if (entry.seat === me) {
          mortoArrivingUntil = Math.max(performance.now(), eventsBusyUntil) + EVENT_MS;
          root.querySelector('.dock')?.classList.add('morto-arriving');
          mortoFlight(label, 'hand', 'morto', () => {
            mortoArrivingUntil = 0;
            popHand = true;
            render(false);
          });
        } else {
          const seat = entry.seat;
          mortoFlight(label, `hand-${seat}`, 'morto', () => {
            seatHold.delete(seat);
            render(false);
          });
        }
        mortoBlockUntil = eventsBusyUntil;
        blockReason = 'Aguarde o morto chegar.';
      } else if (entry.type === 'monteVazio') {
        if (view.monteCount > 0) {
          schedule(MONTE_EMPTY_MS, () => undefined);
          mortoFlight(
            'O morto virou monte',
            'monte',
            'mortoMonte',
            () => {
              monteHold = Math.max(0, monteHold - 1);
              render(false);
            },
            () => {
              mortoHold = Math.max(0, mortoHold - 1);
              render(false);
            },
          );
          mortoBlockUntil = eventsBusyUntil;
          blockReason = 'Aguarde o morto virar monte.';
        }
        else banner('O monte acabou', 'Mão encerrada sem batida', 'neutral');
      } else if (entry.type === 'pegarLixo' && view.rules.lixo === 'fechado' && entry.seat !== me) {
        const pile = root.querySelector<HTMLElement>('[data-anchor="lixo"]');
        if (pile) floatText(pile, `${controller.names[entry.seat]} pegou o lixo`, `big lixo-taken ${teamOf(entry.seat) === myTeam ? 'us' : 'them'}`, 80);
      } else if (entry.type === 'bater') {
        const team = teamOf(entry.seat);
        const title = entry.seat === me ? 'Você bateu!' : `${controller.names[entry.seat]} bateu!`;
        banner(title, `+100 para ${watching ? teamLabels[team] : team === myTeam ? 'nós' : 'eles'}`, team === myTeam ? 'us' : 'them');
      }
    }
  }

  function breakdown(view: PlayerView, team: number): HTMLElement {
    const melds = view.melds.filter((meld) => meld.team === team);
    const cards = melds.reduce((sum, meld) => sum + meld.cards.reduce((acc, card) => acc + cardPoints(card), 0), 0);
    const kinds = melds.map((meld) => canastraKind(meld.cards, meld.wild)).filter((kind): kind is CanastraKind => kind !== null);
    const rows: [string, number][] = [['Mãos anteriores', view.scores[team]], ['Cartas na mesa', cards]];
    for (const kind of ['limpa', 'suja', 'canastrao', 'canastraoReal'] as CanastraKind[]) {
      const count = kinds.filter((item) => item === kind).length;
      if (count > 0) rows.push([`${count}× ${CANASTRA_NAMES[kind].toLowerCase()}`, count * CANASTRA_BONUS[kind]]);
    }
    const total = view.scores[team] + (view.phase === 'comprar' || view.phase === 'jogar' ? tablePoints(view.melds, team) : 0);
    return el(
      'div',
      `breakdown ${team === myTeam ? 'us' : 'them'}`,
      el('h4', '', teamLabels[team]),
      ...rows.map(([label, value]) => el('div', 'breakdown-row', el('span', '', label), el('b', '', String(value)))),
      el('div', 'breakdown-row total', el('span', '', 'Total agora'), el('b', '', String(total))),
    );
  }

  function scoresElement(us: HTMLElement, them: HTMLElement, toggle: HTMLElement, details: HTMLElement | null): HTMLElement {
    const element = el('div', 'scores', us, el('span', 'versus', '×'), them, toggle, details);
    for (const target of [us, them]) {
      target.addEventListener('click', () => {
        detailsOpen = !detailsOpen;
        render(false);
      });
    }
    return element;
  }

  function topBar(view: PlayerView): HTMLElement {
    const score = (team: number) => {
      const mesa = view.phase === 'comprar' || view.phase === 'jogar' ? tablePoints(view.melds, team) : 0;
      const element = el('span', `score ${team === myTeam ? 'us' : 'them'}`, el('small', '', teamLabels[team]), el('b', '', String(view.scores[team] + mesa)));
      element.dataset.score = String(team);
      return element;
    };
    const toggle = button(detailsOpen ? '▴' : '▾', 'button ghost small details-toggle', () => {
      detailsOpen = !detailsOpen;
      render(false);
    });
    toggle.setAttribute('aria-label', 'Ver o detalhe dos pontos');
    toggle.setAttribute('aria-expanded', String(detailsOpen));
    const details = detailsOpen
      ? el('div', 'details-panel', el('p', 'details-meta', view.rules.meta === 0 ? metaLabel(0) : `Mão ${view.handNumber} · meta ${view.rules.meta}`), breakdown(view, myTeam), breakdown(view, 1 - myTeam))
      : null;
    return el(
      'header',
      'bar',
      button('Menu', 'button ghost small', options.onMenu),
      scoresElement(score(myTeam), score(1 - myTeam), toggle, details),
      el('span', 'bar-info', view.rules.meta === 0 ? metaLabel(0) : `Mão ${view.handNumber} · meta ${view.rules.meta}`),
      controller.latency !== undefined ? pingBadge(() => controller.latency) : null,
      watchersBadge(),
      options.chatButton?.() ?? null,
      controller.sandbox ? button('Voltar jogada', 'button ghost small', () => controller.sandbox?.undo(), !controller.sandbox.canUndo()) : null,
      controller.sandbox ? button(paletteOpen ? 'Fechar cartas' : 'Cartas', `button small ${paletteOpen ? 'primary' : 'ghost'}`, togglePalette) : null,
      soundButton(),
      button('Regras', 'button ghost small', options.onRules),
    );
  }

  let menuOpen = false;

  function watchersBadge(): HTMLElement | null {
    const count = controller.watchers ?? 0;
    if (count <= 0) return null;
    const badge = el('span', 'watchers', `👁 ${count}`);
    badge.title = count === 1 ? '1 pessoa assistindo' : `${count} pessoas assistindo`;
    badge.setAttribute('aria-label', badge.title);
    return badge;
  }

  let rotating = false;

  function rotate(): void {
    const seats = controller.view().seats;
    base = (base + 1) % seats;
    myTeam = teamOf(base);
    seatHold.clear();
    monteHold = mortoHold = 0;
    rotating = true;
    sound.play('select');
    render();
    rotating = false;
  }

  function watchDock(view: PlayerView): HTMLElement {
    const cards = sortHand(view.revealed?.[base] ?? [], sortMode).map((card, index) => {
      const element = cardElement(card);
      element.style.setProperty('--i', String(index));
      return element;
    });
    const hand = el('div', `hand${handLayout.rows ? ' rows' : ''}`, ...cards);
    hand.style.cssText = handLayout.style;
    hand.dataset.anchor = `hand-${base}`;
    const active = view.turn === base && (view.phase === 'comprar' || view.phase === 'jogar');
    const owner = el('span', `watch-owner team-${teamOf(base) === myTeam ? 'us' : 'them'}`, `Mão de ${controller.names[base]}`, controller.bots[base] ? el('span', 'tag', 'bot') : null);
    const head = el('div', 'watch-bar', owner, el('span', 'watch-note', 'Você está assistindo'), button('Girar mesa ↻', 'button ghost small', rotate));
    const dock = el('div', `dock watching${active ? ' active' : ''}`, review ? null : head, hand);
    dock.dataset.anchor = `seat-${base}`;
    if (controller.turnTimer !== undefined) dock.prepend(active && controller.turnTimer ? timerBar(controller.turnTimer) : el('div', 'turn-bar idle'));
    return dock;
  }

  function hudElement(view: PlayerView): HTMLElement {
    const toggleMenu = button('☰', `button ghost hud-menu${menuOpen ? ' open' : ''}`, () => {
      menuOpen = !menuOpen;
      sound.play(menuOpen ? 'select' : 'deselect');
      render(false);
    });
    toggleMenu.setAttribute('aria-label', 'Opções');
    toggleMenu.setAttribute('aria-expanded', String(menuOpen));
    const pick = (action: () => void) => () => {
      menuOpen = false;
      action();
      render(false);
    };
    const panel = menuOpen
      ? el(
          'div',
          'hud-panel',
          button('Menu', 'button ghost small', pick(options.onMenu)),
          button('Regras', 'button ghost small', pick(options.onRules)),
          soundButton(),
          controller.sandbox ? button('Voltar jogada', 'button ghost small', () => controller.sandbox?.undo(), !controller.sandbox.canUndo()) : null,
          controller.sandbox ? button(paletteOpen ? 'Fechar cartas' : 'Cartas', 'button ghost small', pick(togglePalette)) : null,
        )
      : null;
    const total = (team: number) => view.scores[team] + (view.phase === 'comprar' || view.phase === 'jogar' ? tablePoints(view.melds, team) : 0);
    const board = el(
      'button',
      'hud-score',
      el('span', 'us', el('small', '', watching ? teamLabels[myTeam] : 'nós'), el('b', '', String(total(myTeam)))),
      el('span', 'them', el('small', '', watching ? teamLabels[1 - myTeam] : 'eles'), el('b', '', String(total(1 - myTeam)))),
    );
    board.type = 'button';
    board.setAttribute('aria-label', 'Ver o placar e os pontos');
    board.addEventListener('click', () => {
      detailsOpen = !detailsOpen;
      render(false);
    });
    const details = detailsOpen
      ? el('div', 'details-panel hud-details', el('p', 'details-meta', view.rules.meta === 0 ? metaLabel(0) : `Mão ${view.handNumber} · meta ${view.rules.meta}`), breakdown(view, myTeam), breakdown(view, 1 - myTeam))
      : null;
    details?.addEventListener('click', () => {
      detailsOpen = false;
      render(false);
    });
    return el('div', 'hud', toggleMenu, panel, board, details, controller.latency !== undefined ? pingBadge(() => controller.latency) : null, watchersBadge(), options.chatButton?.() ?? null);
  }

  let paletteOpen = controller.sandbox !== undefined;

  function togglePalette(): void {
    paletteOpen = !paletteOpen;
    sound.play(paletteOpen ? 'select' : 'deselect');
    render();
  }

  let paletteTarget: 'mao' | 'lixo' | 'nos' | 'eles' = 'mao';
  let draft: SandboxCard[] = [];

  function pick(rank: number, suit: Suit | null): void {
    const sandbox = controller.sandbox;
    if (!sandbox) return;
    sound.play('draw');
    if (paletteTarget === 'mao') sandbox.addCard(rank, suit);
    else if (paletteTarget === 'lixo') sandbox.discardAs(rank, suit);
    else {
      draft.push({ rank, suit });
      render(false);
    }
  }

  function paletteTools(sandbox: NonNullable<TableController['sandbox']>): HTMLElement[] {
    const view = controller.view();
    const targets: [typeof paletteTarget, string][] = [
      ['mao', 'Minha mão'],
      ['lixo', 'Descarte do oponente'],
      ['nos', 'Jogo nosso'],
      ['eles', 'Jogo deles'],
    ];
    const switcher = el(
      'div',
      'palette-targets',
      ...targets.map(([value, label]) => {
        const element = button(label, `button small ${paletteTarget === value ? 'primary' : 'ghost'}`, () => {
          paletteTarget = value;
          draft = [];
          render(false);
        });
        element.setAttribute('aria-pressed', String(paletteTarget === value));
        return element;
      }),
    );
    const building = paletteTarget === 'nos' || paletteTarget === 'eles';
    const team = paletteTarget === 'nos' ? myTeam : 1 - myTeam;
    const draftRow = building
      ? el(
          'div',
          'palette-draft',
          draft.length === 0
            ? el('span', 'muted', 'Toque nas cartas para montar o jogo. Depois baixe, ou toque num jogo da mesa para acrescentar.')
            : el('div', 'palette-draft-cards', ...draft.map((item) => cardElement({ id: -1, ...item }))),
          el(
            'div',
            'palette-actions',
            button('Baixar jogo', 'button primary small', () => {
              const error = sandbox.meldAs(team, draft);
              if (error) notify(error);
              else draft = [];
            }, draft.length < 3),
            button('Limpar', 'button ghost small', () => {
              draft = [];
              render(false);
            }, draft.length === 0),
          ),
        )
      : null;
    const extras = el(
      'div',
      'palette-actions',
      button('Tirar selecionadas da mão', 'button ghost small', () => {
        sandbox.removeFromHand([...selection]);
        selection.clear();
      }, selection.size === 0),
      button('Esvaziar lixo', 'button ghost small', () => sandbox.clearLixo(), controller.view().lixo.length === 0),
    );
    const simulate = el(
      'div',
      'palette-actions',
      el('span', 'palette-label', 'Simular:'),
      button('Eu pego o morto', 'button ghost small', () => sandbox.mortoDemo('eu')),
      button('Oponente pega o morto', 'button ghost small', () => sandbox.mortoDemo('oponente')),
      button('Morto vira monte', 'button ghost small', () => sandbox.mortoDemo('monte')),
      button('Revelação do fim', 'button ghost small', () => sandbox.revealDemo(), !myTurn(view)),
      button(isVulnerable(view, myTeam) ? 'Sair do vulnerável' : 'Ficar vulnerável', 'button ghost small', () => sandbox.toggleVulnerable(), !myTurn(view)),
    );
    return [switcher, ...(draftRow ? [draftRow] : []), extras, simulate];
  }

  function paletteElement(): HTMLElement | null {
    const sandbox = controller.sandbox;
    if (!sandbox || !paletteOpen) return null;
    const rows = SUIT_ORDER.map((suit) =>
      el(
        'div',
        'palette-row',
        ...Array.from({ length: 13 }, (_, i) => {
          const rank = i + 1;
          const card = cardElement({ id: -1, rank, suit });
          delete card.dataset.id;
          card.setAttribute('role', 'button');
          card.tabIndex = 0;
          card.addEventListener('click', () => pick(rank, suit));
          return card;
        }),
      ),
    );
    const joker = cardElement({ id: -1, rank: 0, suit: null });
    delete joker.dataset.id;
    joker.setAttribute('role', 'button');
    joker.addEventListener('click', () => pick(0, null));
    const titles = { mao: 'colocar na sua mão', lixo: 'o oponente descarta no lixo', nos: 'montar um jogo da sua dupla', eles: 'montar um jogo da outra dupla' };
    const head = el('div', 'palette-head', el('p', 'palette-title', `Modo teste: toque numa carta para ${titles[paletteTarget]}. O × tira um jogo da mesa.`), button('Fechar', 'button ghost small', togglePalette));
    return el('div', 'palette', head, ...paletteTools(sandbox), ...rows, el('div', 'palette-row', joker));
  }

  function soundButton(): HTMLButtonElement {
    const label = () => [el('span', 'label-long', sound.enabled ? 'Som ligado' : 'Som desligado'), el('span', 'label-short', sound.enabled ? 'Som' : 'Mudo')];
    const element = button('', 'button ghost small', () => {
      sound.toggle();
      sound.unlock();
      sound.play('select');
      element.replaceChildren(...label());
      element.setAttribute('aria-pressed', String(sound.enabled));
    });
    element.replaceChildren(...label());
    element.setAttribute('aria-pressed', String(sound.enabled));
    return element;
  }

  let suppressClick = false;
  let press: { card: Card; x: number; y: number; pointer: number } | null = null;
  let drag: { ids: number[]; ghost: HTMLElement; mark: HTMLElement } | null = null;

  function dropTargets(ids: number[]): void {
    const view = controller.view();
    const cards = cardsOf(view, ids);
    for (const element of root.querySelectorAll<HTMLElement>('[data-drop]')) {
      const kind = element.dataset.drop as string;
      let ok = false;
      if (playing(view)) {
        if (kind === 'lixo') ok = cards.length === 1;
        else if (kind === 'new') ok = formsMeld(cards);
        else {
          const meld = view.melds.find((item) => `meld:${item.id}` === kind);
          ok = meld !== undefined && fitsMeld(meld, cards);
        }
      }
      element.classList.toggle('drop-ok', ok);
    }
  }

  function startPress(event: PointerEvent, card: Card): void {
    if (event.button !== 0) return;
    sound.unlock();
    press = { card, x: event.clientX, y: event.clientY, pointer: event.pointerId };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
    window.addEventListener('pointercancel', endDrag, { once: true });
  }

  function onMove(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointer) return;
    if (!drag) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < 8) return;
      const ids = selection.has(press.card.id) ? [...selection] : [press.card.id];
      const ghost = el('div', 'drag-ghost', ...cardsOf(controller.view(), ids).map((card) => cardElement(card)));
      const mark = el('div', 'insert-mark');
      mark.hidden = true;
      document.body.append(ghost, mark);
      drag = { ids, ghost, mark };
      root.classList.add('dragging');
      for (const id of ids) root.querySelector(`.hand .card[data-id="${id}"]`)?.classList.add('lifted');
      dropTargets(ids);
    }
    drag.ghost.style.translate = `${event.clientX}px ${event.clientY}px`;
    const spot = handSpot(event.clientX, event.clientY, drag.ids);
    drag.mark.hidden = spot === null;
    if (spot) Object.assign(drag.mark.style, { left: `${spot.left}px`, top: `${spot.top - 12}px`, height: `${spot.height + 18}px` });
  }

  function endDrag(): void {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointercancel', endDrag);
    drag?.ghost.remove();
    drag?.mark.remove();
    drag = null;
    press = null;
    root.classList.remove('dragging');
    for (const element of root.querySelectorAll('.drop-ok, .lifted')) element.classList.remove('drop-ok', 'lifted');
  }

  function onUp(event: PointerEvent): void {
    const current = drag;
    if (!current) {
      endDrag();
      return;
    }
    const spot = handSpot(event.clientX, event.clientY, current.ids);
    const origins = new Map([...current.ghost.querySelectorAll<HTMLElement>('.card[data-id]')].map((card) => [card.dataset.id as string, card.getBoundingClientRect()]));
    current.ghost.style.display = 'none';
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-drop]');
    const kind = target && root.contains(target) ? target.dataset.drop : undefined;
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    endDrag();
    if (!kind) {
      if (spot) moveInHand(current.ids, spot.index);
      dropOrigins = origins;
      render();
      dropOrigins = null;
      return;
    }
    if (kind === 'lixo') descartar(current.ids);
    else if (kind === 'new') baixar(current.ids);
    else if (!playing(controller.view())) notify('Compre uma carta antes de jogar.');
    else perform({ type: 'adicionar', meld: Number(kind.slice(5)), cards: current.ids });
  }

  const celebrating = new Map<number, number>();
  const cleanedMelds = new Set<number>();
  let meldCards = new Map<number, number>();
  let meldSizes = new Map<number, { size: number; clean: boolean; kind: CanastraKind | null }>();

  function sparkles(target: HTMLElement, clean: boolean): void {
    const rect = target.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const colors = target.classList.contains('canastraoReal')
      ? ['#ffd1e8', '#fff1a8', '#b8f5e0', '#bcd4ff', '#e7c6ff', '#ffffff']
      : target.classList.contains('canastrao')
        ? ['#e2c6ff', '#b77bff', '#9b5cf0', '#ffffff']
        : clean
          ? ['#fff4c4', '#f2c14e', '#ffd978', '#ffffff']
          : ['#f0b58a', '#c07a45', '#e39a6d', '#ffe3cc'];
    for (let i = 0; i < 18; i++) {
      const spark = el('div', `spark${i % 3 === 0 ? ' star' : ''}`);
      spark.style.left = `${x}px`;
      spark.style.top = `${y}px`;
      spark.style.background = colors[i % colors.length];
      spark.style.color = colors[i % colors.length];
      document.body.append(spark);
      const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.3;
      const distance = rect.width * 0.35 + 40 + Math.random() * 50;
      const animation = spark.animate(
        [
          { translate: '-50% -50%', scale: '0.4', opacity: 1 },
          { translate: `calc(-50% + ${Math.cos(angle) * distance}px) calc(-50% + ${Math.sin(angle) * distance}px)`, scale: '1', opacity: 0 },
        ],
        { duration: 700 + Math.random() * 400, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' },
      );
      animation.onfinish = () => spark.remove();
    }
  }

  function celebrate(meldId: number, clean: boolean, delay: number, cleaned: boolean): void {
    setTimeout(() => {
      if (disposed) return;
      celebrating.set(meldId, performance.now());
      if (cleaned) cleanedMelds.add(meldId);
      const element = root.querySelector<HTMLElement>(`.meld[data-meld="${meldId}"]`);
      if (element) {
        element.classList.remove('celebrate', 'cleaned');
        void element.offsetWidth;
        element.style.setProperty('--party-delay', '0ms');
        element.classList.add('celebrate');
        if (cleaned) element.classList.add('cleaned');
        sparkles(element, clean);
      }
      sound.play(clean ? 'canastraLimpa' : 'canastraSuja');
    }, delay);
  }

  function floatText(target: HTMLElement, text: string, className: string, delay: number): void {
    setTimeout(() => {
      if (!target.isConnected) return;
      const rect = target.getBoundingClientRect();
      const label = el('div', `float-points ${className}`, text);
      const covered = target.nextElementSibling !== null && target.parentElement?.classList.contains('meld-cards');
      label.style.left = `${rect.left + (covered ? rect.width * 0.22 : rect.width / 2)}px`;
      const index = target.parentElement ? [...target.parentElement.children].indexOf(target) : 0;
      label.style.top = `${className.startsWith('big') ? rect.top - 58 : rect.top - 30 - (index % 2) * 22}px`;
      document.body.append(label);
      label.addEventListener('animationend', () => label.remove());
      setTimeout(() => label.remove(), 2000);
    }, delay);
  }

  function showPoints(view: PlayerView, reset: boolean): void {
    const current = new Map<number, number>();
    const sizes = new Map<number, { size: number; clean: boolean; kind: CanastraKind | null }>();
    for (const meld of view.melds) {
      for (const card of meld.cards) current.set(card.id, meld.id);
      sizes.set(meld.id, { size: meld.cards.length, clean: meld.wild === null, kind: canastraKind(meld.cards, meld.wild) });
    }
    if (!reset && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let index = 0;
      for (const meld of view.melds) {
        for (const card of meld.cards) {
          if (meldCards.has(card.id)) continue;
          const element = root.querySelector<HTMLElement>(`.meld[data-meld="${meld.id}"] .card[data-id="${card.id}"]`);
          if (element) floatText(element, `+${cardPoints(card)}`, meld.team === myTeam ? 'us' : 'them', 450 + index++ * 90);
        }
        const before = meldSizes.get(meld.id);
        const canastra = meld.cards.length >= CANASTRA_SIZE;
        const was = before !== undefined && before.size >= CANASTRA_SIZE;
        const clean = meld.wild === null;
        const cleaned = before !== undefined && !before.clean && clean;
        const special = canastraKind(meld.cards, meld.wild);
        const previousKind = before ? before.kind : null;
        const upgraded = special !== null && special !== previousKind && (special === 'canastrao' || special === 'canastraoReal');
        if (canastra && (!was || cleaned || upgraded)) {
          const element = root.querySelector<HTMLElement>(`.meld[data-meld="${meld.id}"]`);
          const gain = special ? CANASTRA_BONUS[special] - (previousKind ? CANASTRA_BONUS[previousKind] : 0) : 0;
          const text = upgraded
            ? `${CANASTRA_NAMES[special as CanastraKind]}! +${gain}`
            : cleaned
              ? (was ? `Limpou! +${gain}` : 'Limpou! +200 canastra limpa')
              : clean
                ? '+200 canastra limpa!'
                : '+100 canastra suja';
          const delay = 520 + index * 90;
          if (element) floatText(element, text, `big ${meld.team === myTeam ? 'us' : 'them'}`, delay + 120);
          celebrate(meld.id, clean, delay, cleaned);
        }
      }
    }
    meldCards = current;
    meldSizes = sizes;
  }

  function packMelds(zone: HTMLElement): void {
    const list = zone.querySelector<HTMLElement>('.meld-list');
    if (!list) return;
    const items = [...list.children] as HTMLElement[];
    for (const item of items) item.style.order = '';
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    const width = list.clientWidth;
    const rows: { left: number; count: number }[] = [];
    for (const item of items) {
      if (!item.classList.contains('meld')) {
        item.style.order = String(Number.MAX_SAFE_INTEGER);
        continue;
      }
      const size = Math.ceil(item.getBoundingClientRect().width) + 1;
      let row = rows.findIndex((entry) => entry.left >= size + gap);
      if (row < 0) {
        rows.push({ left: width - size, count: 1 });
        row = rows.length - 1;
      } else {
        rows[row].left -= size + gap;
        rows[row].count++;
      }
      item.style.order = String(row * 1000 + rows[row].count);
    }
  }

  function fitMelds(): void {
    const floor = 0.35;
    for (const zone of root.querySelectorAll<HTMLElement>('.melds')) {
      let scale = 1;
      zone.style.setProperty('--meld-scale', '1');
      packMelds(zone);
      if (zone.scrollHeight > zone.clientHeight + 1) {
        zone.classList.add('compact');
        packMelds(zone);
      }
      while (zone.scrollHeight > zone.clientHeight + 1 && scale > floor) {
        scale = Math.round((scale - 0.06) * 100) / 100;
        zone.style.setProperty('--meld-scale', String(scale));
        packMelds(zone);
      }
    }
  }

  let handLayout = { rows: false, style: '' };

  function fitHand(): void {
    const hand = root.querySelector<HTMLElement>('.hand');
    if (!hand) return;
    const cards = hand.querySelectorAll<HTMLElement>('.card');
    if (cards.length < 2) return;
    const width = cards[0].offsetWidth;
    const available = hand.clientWidth - 8;
    const overlap = Math.min(6, (available - width * cards.length) / (cards.length - 1));
    const rows = narrowQuery.matches && cards.length > 8 && width + overlap < width * MIN_VISIBLE;
    hand.classList.toggle('rows', rows);
    hand.style.cssText = '';
    if (!rows) hand.style.setProperty('--gap', `${Math.max(overlap, -width * 0.72)}px`);
    else {
      const perRow = Math.ceil(cards.length / 2);
      const step = Math.min(width + 6, (available - width) / (perRow - 1));
      hand.style.setProperty('--per-row', String(perRow));
      hand.style.setProperty('--step', `${step}px`);
      hand.style.setProperty('--spill', `${Math.max(0, width - step)}px`);
    }
    handLayout = { rows, style: hand.style.cssText };
  }

  function fitSeats(): void {
    const felt = root.querySelector<HTMLElement>('.felt');
    felt?.style.removeProperty('--seat-lift');
    const monte = felt?.querySelector<HTMLElement>('.pile[data-anchor="monte"]')?.getBoundingClientRect();
    const backs = felt?.querySelector<HTMLElement>('.seat-left .backs')?.getBoundingClientRect();
    if (!felt || !phoneQuery.matches || !monte || !backs) return;
    const lixoTop = monte.top - monte.height - LIXO_GAP;
    const free = lixoTop - backs.top - LIXO_GAP;
    const room = Math.min(SIDE_STACK_MAX, Math.max(SIDE_STACK_MIN, free));
    felt.style.setProperty('--stack-max', `${room}px`);
    for (const stack of felt.querySelectorAll<HTMLElement>('.seat-left .backs, .seat-right .backs')) {
      const cards = [...stack.querySelectorAll<HTMLElement>('.card')];
      const drawn = Math.min(cards.length, Math.floor((room - SIDE_CARD) / SIDE_STEP_MIN) + 1);
      cards.forEach((card, index) => { card.hidden = index >= drawn; });
      stack.style.setProperty('--count', String(Math.max(1, drawn)));
    }
    if (free < SIDE_STACK_MIN) felt.style.setProperty('--seat-lift', `${SIDE_STACK_MIN - free}px`);
  }

  function fitRevealed(): void {
    if (!root.classList.contains('hands-open')) return;
    const felt = root.querySelector<HTMLElement>('.felt')?.getBoundingClientRect();
    if (!felt) return;
    const hands = [...root.querySelectorAll<HTMLElement>('.seat .revealed:not(.peek)')];
    const isColumn = (hand: HTMLElement) => getComputedStyle(hand).flexDirection === 'column';
    for (const hand of hands) {
      hand.classList.remove('stacked');
      const stacked = isColumn(hand);
      hand.classList.toggle('stacked', stacked);
      if (stacked) hand.style.setProperty('--step', '8px');
      else hand.style.removeProperty('--step');
    }
    for (const hand of hands) {
      const cards = hand.querySelectorAll<HTMLElement>('.revealed-card');
      const seat = hand.closest<HTMLElement>('.seat');
      const first = cards[0];
      if (!seat || !first || cards.length < 2) continue;
      const column = hand.classList.contains('stacked');
      const box = seat.getBoundingClientRect();
      const size = column ? first.offsetHeight : first.offsetWidth;
      const seatSpace = column ? box.height : box.width;
      const others = [...seat.children].filter((child) => child !== hand && getComputedStyle(child).position !== 'absolute');
      const used = column ? others.reduce((sum, child) => sum + (child as HTMLElement).offsetHeight + REVEAL_GAP, REVEAL_GAP * 2) : REVEAL_GAP * 2;
      const start = hand.getBoundingClientRect();
      const room = phoneQuery.matches ? (column ? felt.bottom - start.top : hand.clientWidth) - REVEAL_GAP : shortQuery.matches ? hand.clientWidth : column ? seatSpace - used : hand.clientWidth;
      const step = Math.min(size + 4, (room - size) / (cards.length - 1));
      hand.style.setProperty('--step', `${Math.max(8, step)}px`);
    }
  }

  let lastLogKey = '';
  let lastHandNumber = 0;
  let mounted = false;

  let lastTurnKey = '';
  let revealUntil = 0;
  let revealedHand = 0;

  function handEnded(view: PlayerView): boolean {
    return view.phase === 'fimDeMao' || view.phase === 'fimDePartida';
  }

  function cardsOpen(view: PlayerView): boolean {
    return revealing(view) || (handEnded(view) && !review);
  }

  function revealing(view: PlayerView): boolean {
    if (view.phase !== 'fimDeMao' && view.phase !== 'fimDePartida') return false;
    if (revealedHand !== view.handNumber) {
      revealedHand = view.handNumber;
      revealUntil = mounted ? performance.now() + REVEAL_MS : 0;
      if (revealUntil) setTimeout(() => render(false), REVEAL_MS + 30);
    }
    return performance.now() < revealUntil;
  }

  function playSounds(view: PlayerView, latest: LastAction | undefined, newHand: boolean): void {
    if (!mounted) return;
    if (newHand) sound.play('deal');
    else if (latest) {
      const name = ACTION_SOUNDS[latest.type];
      if (name) sound.play(name);
    }
    const turnKey = `${view.handNumber}:${view.turn}:${view.phase}`;
    if (turnKey !== lastTurnKey && view.turn === me && view.phase === 'comprar') setTimeout(() => sound.play('turn'), 250);
    lastTurnKey = turnKey;
  }

  function motionPlan(view: PlayerView) {
    const key = String(view.actions);
    const changed = key !== lastLogKey;
    const newHand = view.handNumber !== lastHandNumber;
    lastLogKey = key;
    lastHandNumber = view.handNumber;
    // o monte acabar é consequência da jogada anterior: a carta comprada ou descartada é que se move
    const last = view.log[view.log.length - 1];
    const latest = changed ? (last?.type === 'monteVazio' ? view.log[view.log.length - 2] ?? last : last) : undefined;
    const actor = latest && latest.seat !== null ? latest.seat : null;
    const owner = watching ? base : me;
    playSounds(view, latest, newHand);
    return {
      stagger: newHand,
      flights: actor !== null && actor !== owner && !newHand && latest?.type === 'comprar' ? [{ from: 'monte', to: `hand-${actor}`, count: 1 }] : [],
      forceFresh: (element: HTMLElement) => newHand && element.closest('.hand') !== null,
      vanishTarget: latest?.type === 'pegarLixo' && actor !== owner ? `hand-${actor}` : null,
      sourceFor(element: HTMLElement): string | null {
        if (element.closest('.revealed')) return null;
        const inHand = element.closest('.hand') !== null;
        if (newHand) return inHand ? 'monte' : null;
        if (rotating) return inHand ? `hand-${base}` : null;
        if (!latest) return null;
        if (inHand) {
          if (latest?.type === 'morto' && actor === owner) return null;
          if (latest?.type === 'pegarLixo' && actor === owner) return 'lixo';
          return 'monte';
        }
        if (actor !== null && actor !== me) return `hand-${actor}`;
        return 'hand';
      },
    };
  }

  function render(motion = true): void {
    if (disposed || drag) return;
    if (review) {
      base = review.seat();
      myTeam = teamOf(base);
    }
    const view = controller.view();
    trackPicked(view);
    holdMortoSeats(view);
    const valid = new Set(view.hand.map((card) => card.id));
    for (const id of [...selection]) if (!valid.has(id)) selection.delete(id);
    if (view.phase !== 'comprar') choosingMeld = false;
    const before = mounted ? snapshot(root) : null;
    if (before && dropOrigins) for (const [id, rect] of dropOrigins) before.cards.set(id, rect);
    const previousCards = new Map<string, HTMLElement>();
    for (const element of root.querySelectorAll<HTMLElement>('.card[data-id]')) previousCards.set(element.dataset.id as string, element);
    const positions = view.seats === 4 ? ['bottom', 'left', 'top', 'right'] : ['bottom', 'top'];
    const others = Array.from({ length: view.seats }, (_, i) => i).filter((seat) => seat !== base);
    const seatElements = others.map((seat) => seatElement(view, seat, positions[(seat - base + view.seats) % view.seats]));
    if (rotating) for (const element of seatElements) element.classList.add('rotate-in');
    const phone = phoneQuery.matches;
    root.classList.toggle('phone', phone);
    const felt = el('div', `felt seats-${view.seats}`, ...seatElements, meldZone(view, 1 - myTeam), centerElement(view), meldZone(view, myTeam), phone && !review ? hudElement(view) : null);
    if (view.lixo.length === 0) lixoOpen = false;
    const dock = watching
      ? watchDock(view)
      : el(
          'div',
          `dock${myTurn(view) ? ' active' : ''}${canTakeLixo(view) ? ' take-lixo' : ''}${performance.now() < mortoArrivingUntil ? ' morto-arriving' : ''}`,
          dockTools(view),
          handElement(view),
        );
    if (controller.turnTimer !== undefined && !watching) dock.prepend(myTurn(view) && controller.turnTimer ? timerBar(controller.turnTimer) : el('div', 'turn-bar idle'));
    dock.addEventListener('click', (event) => {
      if (suppressClick) return;
      const current = controller.view();
      if (!canTakeLixo(current)) return;
      if (current.rules.lixo === 'fechado' && (event.target as HTMLElement).closest('.card')) return;
      takeLixo(current);
    });

    const toastElement = toast ? el('div', `toast${toast === shownToast ? ' still' : ''}`, toast.text) : null;
    shownToast = toast;
    const palette = paletteElement();
    root.classList.toggle('with-palette', palette !== null);
    const modal = endModal(view);
    if (!modal) shownModal = '';
    if (!handEnded(view)) hiddenModal = '';
    root.classList.toggle('reveal-done', handEnded(view) && !revealing(view));
    const endBar = modal?.classList.contains('end-bar') === true;
    if (modal && endBar) dock.prepend(modal);
    root.classList.toggle('hands-open', cardsOpen(view) && !review);
    const scrolls = SCROLL_KEEP.map((selector) => root.querySelector<HTMLElement>(selector)?.scrollTop ?? 0);
    root.replaceChildren(phone || review ? '' : topBar(view), felt, dock, palette ?? '', zoomElement(view) ?? '', toastElement ?? '', modal && !endBar ? modal : '');
    SCROLL_KEEP.forEach((selector, index) => {
      const element = root.querySelector<HTMLElement>(selector);
      if (element && scrolls[index]) element.scrollTop = scrolls[index];
    });
    fitHand();
    fitMelds();
    fitSeats();
    fitRevealed();
    const plan = motionPlan(view);
    watchPenalty(view);
    if (!motion) stopAnimations();
    else if (before && root.isConnected) play(root, before, plan, previousCards);
    showPoints(view, !mounted || plan.stagger || review !== undefined);
    playEvents(view);
    review?.paint(root);
    mounted = root.isConnected;
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && zoomed !== null) return closeZoom();
    if (event.key !== 'Escape' || (selection.size === 0 && !choosingMeld && !lixoOpen)) return;
    if (document.querySelector('.rules-modal')) return;
    if (lixoOpen) lixoOpen = false;
    else selection.clear();
    choosingMeld = false;
    sound.play('deselect');
    render(false);
  }

  document.addEventListener('keydown', onKey);
  const onPhoneChange = () => render(false);
  phoneQuery.addEventListener('change', onPhoneChange);
  shortQuery.addEventListener('change', onPhoneChange);
  const observer = new ResizeObserver(() => {
    fitHand();
    fitMelds();
    fitSeats();
    fitRevealed();
  });
  observer.observe(root);
  controller.subscribe(render);
  controller.onError?.((message) => notify(message));
  render();

  return {
    root,
    mounted(fresh = true) {
      mounted = true;
      lastHandNumber = fresh ? 0 : controller.view().handNumber;
      lastLogKey = fresh ? '' : String(controller.view().actions);
      lastActions = controller.view().actions;
      render();
    },
    dispose() {
      disposed = true;
      stopAnimations();
      endDrag();
      document.removeEventListener('keydown', onKey);
      phoneQuery.removeEventListener('change', onPhoneChange);
      shortQuery.removeEventListener('change', onPhoneChange);
      observer.disconnect();
      if (toastTimer) clearTimeout(toastTimer);
      controller.dispose();
    },
  };
}
