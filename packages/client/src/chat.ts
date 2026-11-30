import { CHAT_MAX_LENGTH, STICKERS, sanitizeChat, teamOf, type ChatEntry } from '@canastra/shared';
import { button, el } from './dom';
import type { OnlineSession } from './online';
import { savedName } from './online';
import { stickerElement } from './stickers';

const STICKER_MS = 2600;
const TEXT_MS = 4200;

export class ChatWidget {
  private open = false;
  private unread = 0;
  private readonly toggles = new Set<HTMLButtonElement>();
  private readonly bubbles = new Map<string, HTMLElement>();
  private readonly panel: HTMLElement;
  private readonly log: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly warning: HTMLElement;
  private warningTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly session: OnlineSession) {
    this.log = el('ol', 'chat-log');
    this.input = el('input', 'text-input chat-input');
    this.input.maxLength = CHAT_MAX_LENGTH;
    this.input.placeholder = 'Mensagem';
    this.input.autocomplete = 'off';
    this.input.enterKeyHint = 'send';
    this.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.sendText();
      }
      if (event.key === 'Escape') this.toggle(false);
    });
    const tray = el(
      'div',
      'chat-stickers',
      ...STICKERS.map((id) => {
        const pick = el('button', 'chat-sticker', stickerElement(id));
        pick.type = 'button';
        pick.setAttribute('aria-label', `Mandar figurinha ${pick.firstElementChild?.getAttribute('aria-label') ?? id}`);
        pick.addEventListener('click', () => this.session.send({ type: 'sticker', id }));
        return pick;
      }),
    );
    this.warning = el('p', 'chat-warning');
    this.warning.hidden = true;
    this.warning.setAttribute('role', 'status');
    const close = button('×', 'button ghost small chat-close', () => this.toggle(false));
    close.setAttribute('aria-label', 'Fechar o chat');
    this.panel = el(
      'section',
      'chat-panel',
      el('header', 'chat-head', el('h2', '', 'Chat da sala'), close),
      this.log,
      this.warning,
      tray,
      el('div', 'chat-form', this.input, button('Enviar', 'button primary small', () => this.sendText())),
    );
    this.panel.hidden = true;
    this.panel.setAttribute('aria-label', 'Chat da sala');
    document.body.append(this.panel);
    this.setLog();
  }

  button(): HTMLButtonElement {
    const toggle = el('button', 'button ghost small chat-toggle', el('span', 'chat-icon', '💬'), el('span', 'chat-badge'));
    toggle.type = 'button';
    toggle.addEventListener('click', () => this.toggle());
    for (const old of [...this.toggles]) if (!old.isConnected) this.toggles.delete(old);
    this.toggles.add(toggle);
    this.paintToggle(toggle);
    return toggle;
  }

  setLog(): void {
    this.log.replaceChildren(...this.session.chat.map((entry) => this.line(entry)));
    this.scrollDown();
  }

  receive(entry: ChatEntry): void {
    this.log.append(this.line(entry));
    while (this.log.children.length > 80) this.log.firstElementChild?.remove();
    this.scrollDown();
    if (!this.open && !this.isMine(entry)) {
      this.unread++;
      this.paintToggles();
    }
    if (entry.sticker || !this.open) this.bubble(entry);
  }

  notice(message: string): boolean {
    if (!this.open) return false;
    this.warning.textContent = message;
    this.warning.hidden = false;
    if (this.warningTimer) clearTimeout(this.warningTimer);
    this.warningTimer = setTimeout(() => (this.warning.hidden = true), 3500);
    return true;
  }

  destroy(): void {
    if (this.warningTimer) clearTimeout(this.warningTimer);
    this.panel.remove();
    for (const bubble of this.bubbles.values()) bubble.remove();
    this.bubbles.clear();
    this.toggles.clear();
  }

  private toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    if (this.open) {
      this.panel.classList.remove('closing');
      this.panel.hidden = false;
    } else if (!this.panel.hidden) {
      this.panel.classList.add('closing');
      setTimeout(() => {
        if (!this.open) {
          this.panel.hidden = true;
          this.panel.classList.remove('closing');
        }
      }, 180);
    }
    document.body.classList.toggle('chat-open', this.open);
    if (this.open) {
      this.unread = 0;
      this.scrollDown();
      setTimeout(() => this.input.focus({ preventScroll: true }), 0);
    }
    this.paintToggles();
  }

  private sendText(): void {
    const text = sanitizeChat(this.input.value);
    if (!text) return;
    this.session.send({ type: 'chat', text });
    this.input.value = '';
  }

  private paintToggles(): void {
    for (const toggle of [...this.toggles]) {
      if (!toggle.isConnected) this.toggles.delete(toggle);
      else this.paintToggle(toggle);
    }
  }

  private paintToggle(toggle: HTMLButtonElement): void {
    const badge = toggle.querySelector('.chat-badge') as HTMLElement;
    badge.textContent = this.unread > 9 ? '9+' : String(this.unread);
    badge.hidden = this.unread === 0;
    toggle.classList.toggle('open', this.open);
    toggle.setAttribute('aria-expanded', String(this.open));
    toggle.setAttribute('aria-label', this.unread > 0 ? `Chat, ${this.unread} novas` : 'Chat');
  }

  private scrollDown(): void {
    requestAnimationFrame(() => (this.log.scrollTop = this.log.scrollHeight));
  }

  private isMine(entry: ChatEntry): boolean {
    const you = this.session.info?.you ?? -1;
    if (you >= 0) return entry.seat === you;
    return entry.seat < 0 && entry.name === (savedName() || 'Visitante');
  }

  private tone(entry: ChatEntry): string {
    if (entry.seat < 0) return 'watch';
    const you = this.session.info?.you ?? -1;
    if (you < 0) return teamOf(entry.seat) === 0 ? 'us' : 'them';
    return teamOf(entry.seat) === teamOf(you) ? 'us' : 'them';
  }

  private who(entry: ChatEntry): string {
    return entry.seat < 0 ? `${entry.name} (assistindo)` : entry.name;
  }

  private line(entry: ChatEntry): HTMLElement {
    const name = el('b', `chat-name ${this.tone(entry)}`, this.who(entry));
    const body = entry.sticker ? stickerElement(entry.sticker, 'in-log') : el('span', 'chat-text', entry.text ?? '');
    return el('li', `chat-line${this.isMine(entry) ? ' mine' : ''}${entry.sticker ? ' has-sticker' : ''}`, name, body);
  }

  private anchor(entry: ChatEntry): DOMRect | null {
    if (entry.seat < 0) return null;
    const seat = document.querySelector<HTMLElement>(`[data-anchor="seat-${entry.seat}"]`);
    if (seat) {
      const visible = [...seat.querySelectorAll<HTMLElement>('.avatar, .seat-head')].map((part) => part.getBoundingClientRect()).find((rect) => rect.width > 0);
      return visible ?? seat.getBoundingClientRect();
    }
    if (entry.seat === this.session.info?.you) return document.querySelector('.dock')?.getBoundingClientRect() ?? null;
    return null;
  }

  private bubble(entry: ChatEntry): void {
    const who = entry.seat < 0 ? `w:${entry.name}` : `s:${entry.seat}`;
    const key = `${who}:${entry.sticker ? 'sticker' : 'text'}`;
    this.bubbles.get(key)?.remove();
    const other = this.bubbles.get(`${who}:${entry.sticker ? 'text' : 'sticker'}`);
    const shift = other?.isConnected ? other.offsetHeight + 6 : 0;
    const rect = this.anchor(entry);
    const content = entry.sticker ? stickerElement(entry.sticker, 'in-bubble') : el('span', 'bubble-text', entry.text ?? '');
    const bubble = el('div', `chat-bubble ${entry.sticker ? 'sticker-pop' : 'speech'} ${this.tone(entry)}`, content, el('span', 'bubble-name', this.who(entry)));
    bubble.setAttribute('aria-hidden', 'true');
    const margin = 90;
    if (rect) {
      const below = rect.top < 140;
      bubble.style.left = `${Math.min(innerWidth - margin, Math.max(margin, rect.left + rect.width / 2))}px`;
      bubble.style.top = `${below ? rect.bottom + 8 + shift : rect.top - 8 - shift}px`;
      bubble.classList.add(below ? 'below' : 'above');
    } else {
      bubble.style.left = '50%';
      bubble.style.top = `${72 + shift}px`;
      bubble.classList.add('below');
    }
    document.body.append(bubble);
    this.bubbles.set(key, bubble);
    setTimeout(() => {
      bubble.classList.add('leaving');
      setTimeout(() => {
        bubble.remove();
        if (this.bubbles.get(key) === bubble) this.bubbles.delete(key);
      }, 300);
    }, entry.sticker ? STICKER_MS : TEXT_MS);
  }
}
