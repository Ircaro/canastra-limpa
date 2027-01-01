import '@fontsource-variable/fredoka';
import '@fontsource/roboto-condensed/latin-500.css';
import '@fontsource/roboto-condensed/latin-700.css';
import '@fontsource/roboto-condensed/latin-900.css';
import './style.css';
import { DEFAULT_RULES, PASSWORD_MAX_LENGTH, ROOM_CODE_LENGTH, TARGETS, botAction, isRoomCode, normalizeRoomCode, sanitizeName, sanitizePassword, sanitizeRules, temBotForte, type ClientMessage, type RuleSet } from '@canastra/shared';
import { cardElement } from './cards';
import { ChatWidget } from './chat';
import { blindChoice } from './blind';
import { button, el } from './dom';
import { LocalMatch, type TableController } from './local';
import { OnlineMatch, OnlineSession, saveName, savedName, savedPassword, watchKey, type RoomInfo } from './online';
import { pingBadge } from './ping';
import { startPresence } from './presence';
import { AwayNotices } from './saidas';
import { rulesContent } from './rules-text';
import { strategyContent } from './strategy';
import { createTable, type TableUi } from './table';
import { abreTreino, partidaSalva, textoRegras } from './treino/treino.js';

interface Config {
  seats: number;
  rules: RuleSet;
}

const CONFIG_KEY = 'canastra-limpa:config';
const app = document.getElementById('app') as HTMLElement;
let table: TableUi | null = null;
let current: TableController | null = null;
let session: OnlineSession | null = null;
let onlineMatch: OnlineMatch | null = null;
let chat: ChatWidget | null = null;
const pace = import.meta.env.DEV && new URLSearchParams(location.search).has('rapido') ? 0.03 : 1;

function loadConfig(): Config {
  try {
    const stored = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? '{}') as Partial<Config>;
    return { seats: stored.seats === 2 ? 2 : 4, rules: sanitizeRules(stored.rules) };
  } catch {
    return { seats: 4, rules: { ...DEFAULT_RULES } };
  }
}

function saveConfig(): void {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    return;
  }
}

let config = loadConfig();

let screenKey = '';

function screenKeyOf(screen: HTMLElement): string {
  return `${screen.className}|${screen.querySelector('h2')?.textContent ?? ''}`;
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function leaveGhost(previous: HTMLElement): HTMLElement | null {
  if (reducedMotion()) return null;
  for (const old of document.querySelectorAll('.screen-ghost')) old.remove();
  const rect = previous.getBoundingClientRect();
  const ghost = previous.cloneNode(true) as HTMLElement;
  for (const element of [ghost, ...ghost.querySelectorAll<HTMLElement>('[id]')]) element.removeAttribute('id');
  ghost.classList.add('screen-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  ghost.addEventListener('animationend', () => ghost.remove());
  setTimeout(() => ghost.remove(), 700);
  return ghost;
}

function closeAnimated(element: HTMLElement): void {
  if (reducedMotion() || element.classList.contains('closing')) {
    element.remove();
    return;
  }
  element.classList.add('closing');
  element.addEventListener('animationend', () => element.remove(), { once: true });
  setTimeout(() => element.remove(), 400);
}

function show(screen: HTMLElement): void {
  const previous = app.firstElementChild as HTMLElement | null;
  const key = screenKeyOf(screen);
  const ghost = previous && key !== screenKey ? leaveGhost(previous) : null;
  screenKey = key;
  table?.dispose();
  table = null;
  if (!screen.classList.contains('table')) onlineMatch = null;
  app.replaceChildren(screen);
  if (ghost) {
    app.append(ghost);
    screen.classList.add(screen.classList.contains('table') ? 'enter-fade' : 'enter');
    screen.addEventListener('animationend', (event) => {
      if (event.target === screen) screen.classList.remove('enter', 'enter-fade');
    });
  }
  app.style.visibility = 'visible';
  if (document.activeElement?.closest('.chat-panel')) return;
  screen.querySelector<HTMLElement>('.button.primary')?.focus({ preventScroll: true });
}

function openRules(rules: RuleSet, seats: number, content: HTMLElement = rulesContent(rules, seats), title = 'Regras'): void {
  const close = () => closeAnimated(backdrop);
  const backdrop = el(
    'div',
    'modal-backdrop',
    el('div', 'modal rules-modal', el('div', 'modal-head', el('h2', '', title), button('Fechar', 'button ghost small', close)), content),
  );
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      close();
      document.removeEventListener('keydown', onKey);
    }
  };
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop);
  backdrop.querySelector<HTMLElement>('button')?.focus();
}

function logo(): HTMLElement {
  const fan = el(
    'div',
    'logo-fan',
    ...[
      { id: -1, rank: 1, suit: 'espadas' as const },
      { id: -2, rank: 13, suit: 'copas' as const },
      { id: -3, rank: 12, suit: 'paus' as const },
      { id: -4, rank: 11, suit: 'ouros' as const },
    ].map((card) => cardElement(card)),
  );
  return el('div', 'logo', fan, el('h1', '', 'Canastra ', el('span', '', 'Limpa')), el('p', 'tagline', 'Buraco online com os amigos ou contra bots'));
}

function homeScreen(): HTMLElement {
  return el(
    'main',
    'screen home',
    logo(),
    el(
      'div',
      'menu',
      button('Jogar contra bots', 'button primary big', () => show(setupScreen())),
      button('Modo teste', 'button secondary big', () => startMatch(true)),
      button('Jogar online', 'button secondary big', () => show(onlineScreen())),
      resumeRow(),
      el(
        'div',
        'menu-pair',
        button('Estratégias', 'button ghost big', () => openRules(config.rules, config.seats, strategyContent(), 'Estratégias')),
        button('Regras', 'button ghost big', () => openRules(config.rules, config.seats)),
      ),
    ),
    el('p', 'app-version', `versão ${import.meta.env.VITE_APP_VERSION ?? ''}`),
  );
}

function optionGroup<T extends string | number | boolean>(label: string, options: { value: T; label: string; hint?: string }[], current: T, onChange: (value: T) => void): HTMLElement {
  const buttons = options.map((option) => {
    const element = el('button', 'segment', el('span', 'segment-label', option.label), option.hint ? el('small', '', option.hint) : null);
    element.type = 'button';
    element.setAttribute('role', 'radio');
    element.setAttribute('aria-checked', String(option.value === current));
    element.addEventListener('click', () => {
      for (const other of buttons) other.setAttribute('aria-checked', String(other === element));
      onChange(option.value);
      saveConfig();
    });
    return element;
  });
  const row = el('div', 'segmented', ...buttons);
  row.setAttribute('role', 'radiogroup');
  row.setAttribute('aria-label', label);
  return el('div', 'option-group', el('span', 'option-label', label), row);
}

function ruleOptions(online: boolean): HTMLElement {
  return el(
    'div',
    'options-grid',
    optionGroup(
      'Jogadores',
      online
        ? [
            { value: 2, label: '1 contra 1', hint: 'você e mais uma pessoa' },
            { value: 4, label: 'Duplas', hint: 'até 4 pessoas; lugar vazio vira bot' },
          ]
        : [
            { value: 2, label: '1 contra 1', hint: 'você e um bot' },
            { value: 4, label: 'Duplas', hint: 'você e um bot parceiro contra 2 bots' },
          ],
      config.seats,
      (value) => (config.seats = value),
    ),
    optionGroup(
      'Lixo',
      [
        { value: 'aberto', label: 'Aberto', hint: 'pega o lixo quando quiser' },
        { value: 'fechado', label: 'Fechado', hint: 'só pega usando a carta de cima' },
      ],
      config.rules.lixo,
      (value) => (config.rules.lixo = value),
    ),
    optionGroup(
      'Coringas',
      [
        { value: 'dois', label: 'Só os 2', hint: '104 cartas' },
        { value: 'doisEJokers', label: '2 e jokers', hint: '108 cartas' },
      ],
      config.rules.coringas,
      (value) => (config.rules.coringas = value),
    ),
    optionGroup(
      'Duque que limpa',
      [
        { value: 'ate8', label: 'Até o 8', hint: 'só limpa se o jogo começou até o 8' },
        { value: 'sempre', label: 'Sempre', hint: 'limpa quando o duque chega ao lugar dele' },
      ],
      config.rules.duque,
      (value) => (config.rules.duque = value),
    ),
    optionGroup(
      'Mortos por dupla',
      [
        { value: 'dois', label: 'Os dois', hint: 'bateu de novo com uma limpa, pega o outro morto' },
        { value: 'um', label: 'Só um', hint: 'depois do morto, a próxima batida encerra a mão' },
      ],
      config.rules.mortos,
      (value) => (config.rules.mortos = value),
    ),
    optionGroup(
      'Até quando',
      TARGETS.map((value) => ({ value, label: value === 0 ? '1 partida' : String(value), hint: value === 0 ? 'uma mão só; vence quem fizer mais pontos' : 'pontos' })),
      config.rules.meta,
      (value) => (config.rules.meta = value),
    ),
    optionGroup(
      'Vulnerável',
      [
        { value: true, label: 'Ligado', hint: 'com 1000 pontos, abre com 75 ou mais' },
        { value: false, label: 'Desligado', hint: 'baixa livre a partida toda' },
      ],
      config.rules.vulneravel,
      (value) => (config.rules.vulneravel = value),
    ),
  );
}

function hasNewBots({ seats, rules }: Config): boolean {
  return temBotForte(seats, rules);
}

function setupScreen(): HTMLElement {
  const note = el('p', 'muted');
  const updateNote = () => {
    note.textContent = hasNewBots(config)
      ? 'Com estas regras, você joga com dica, histórico e estratégias.'
      : 'Com estas regras, jogam os bots antigos, sem dica. Para ter os novos: duplas, lixo aberto, só os 2, até o 8 e os dois mortos.';
  };
  updateNote();
  const panel = el(
    'div',
    'panel setup',
    el('h2', '', 'Nova partida'),
    el('p', 'muted', 'Escolha o formato e as regras. Os lugares vazios são ocupados por bots.'),
    ruleOptions(false),
    note,
    el(
      'div',
      'actions',
      button('Começar', 'button primary big', () => (hasNewBots(config) ? startTraining(false) : startMatch())),
      partidaSalva() ? button('Continuar partida', 'button secondary', () => startTraining(true)) : null,
      button('Ver regras', 'button ghost', () => (hasNewBots(config) ? openRules(config.rules, config.seats, textoRegras(config.rules)) : openRules(config.rules, config.seats))),
      button('Voltar', 'button secondary', () => show(homeScreen())),
    ),
  );
  panel.addEventListener('click', updateNote);
  return el('main', 'screen', panel);
}

function nameField(): HTMLInputElement {
  const input = el('input', 'text-input');
  input.id = 'player-name';
  input.maxLength = 16;
  input.placeholder = 'Seu nome';
  input.autocomplete = 'name';
  input.value = savedName();
  input.addEventListener('change', () => {
    const name = sanitizeName(input.value);
    input.value = name;
    saveName(name);
  });
  return input;
}

function passwordField(placeholder: string): HTMLInputElement {
  const input = el('input', 'text-input');
  input.maxLength = PASSWORD_MAX_LENGTH;
  input.placeholder = placeholder;
  input.autocomplete = 'off';
  input.spellcheck = false;
  return input;
}

function currentName(input: HTMLInputElement): string {
  const name = sanitizeName(input.value);
  saveName(name);
  return name;
}

function onlineScreen(): HTMLElement {
  const name = nameField();
  const password = passwordField('Sem senha');
  const code = el('input', 'text-input code-input');
  code.maxLength = ROOM_CODE_LENGTH;
  code.placeholder = 'CÓDIGO';
  code.autocomplete = 'off';
  code.addEventListener('input', () => (code.value = normalizeRoomCode(code.value)));
  const error = el('p', 'form-error');
  const join = () => {
    const value = normalizeRoomCode(code.value);
    if (!isRoomCode(value)) {
      error.textContent = 'O código tem 4 letras, como KQXM.';
      code.focus();
      return;
    }
    startOnline({ type: 'join', room: value, name: currentName(name) });
  };
  code.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') join();
  });
  const panel = el(
    'div',
    'panel setup',
    el('h2', '', 'Jogar online'),
    el('label', 'field', el('span', 'option-label', 'Seu nome'), name),
    el('h3', 'section-title', 'Criar uma sala'),
    el('p', 'muted', 'Escolha o formato e as regras. Depois é só mandar o link para os amigos.'),
    ruleOptions(true),
    el('label', 'field', el('span', 'option-label', 'Senha da sala (opcional)'), password),
    el(
      'div',
      'actions',
      button('Criar sala', 'button primary big', () => {
        const secret = sanitizePassword(password.value);
        startOnline({ type: 'create', name: currentName(name), seats: config.seats, rules: { ...config.rules }, ...(secret ? { password: secret } : {}) });
      }),
    ),
    el('h3', 'section-title', 'Entrar numa sala'),
    el('div', 'join-row', code, button('Entrar', 'button secondary', join)),
    error,
    el('div', 'actions', button('Voltar', 'button ghost', () => show(homeScreen()))),
  );
  return el('main', 'screen', panel);
}

function joinScreen(room: string): HTMLElement {
  const name = nameField();
  const enter = () => startOnline({ type: 'join', room, name: currentName(name) });
  name.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') enter();
  });
  const panel = el(
    'div',
    'panel',
    el('h2', '', 'Entrar na sala'),
    el('p', 'muted', `Você foi convidado para a sala ${room}. Como quer ser chamado?`),
    el('label', 'field', el('span', 'option-label', 'Seu nome'), name),
    el('div', 'actions', button('Entrar', 'button primary big', enter), button('Voltar', 'button ghost', () => leaveOnline())),
  );
  setTimeout(() => name.focus(), 0);
  return el('main', 'screen', panel);
}

function passwordScreen(room: string, message: string): HTMLElement {
  const name = nameField();
  const password = passwordField('Senha');
  const enter = () => {
    const secret = sanitizePassword(password.value);
    if (!secret) {
      password.focus();
      return;
    }
    startOnline({ type: 'join', room, name: currentName(name), password: secret });
  };
  password.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') enter();
  });
  const panel = el(
    'div',
    'panel',
    el('h2', '', `Sala ${room}`),
    el('p', 'muted', message),
    el('label', 'field', el('span', 'option-label', 'Seu nome'), name),
    el('label', 'field', el('span', 'option-label', 'Senha da sala'), password),
    el('div', 'actions', button('Entrar', 'button primary big', enter), button('Voltar', 'button ghost', () => leaveOnline())),
  );
  setTimeout(() => password.focus(), 0);
  return el('main', 'screen', panel);
}

function messageScreen(title: string, text: string, busy = false): HTMLElement {
  const panel = el('div', 'panel', el('h2', '', title), el('p', 'muted', text), busy ? el('div', 'spinner') : null, el('div', 'actions', button(busy ? 'Cancelar' : 'Voltar ao menu', 'button secondary', () => leaveOnline())));
  return el('main', 'screen', panel);
}

function inviteLink(room: string): string {
  return `${location.origin}${location.pathname}?sala=${room}`;
}

function rulesSummary(rules: RuleSet): string {
  return [
    rules.lixo === 'aberto' ? 'lixo aberto' : 'lixo fechado',
    rules.coringas === 'dois' ? 'só os 2 de coringa' : '2 e jokers de coringa',
    rules.duque === 'ate8' ? 'duque limpa até o 8' : 'duque sempre limpa',
    rules.mortos === 'dois' ? 'dois mortos' : 'um morto por dupla',
    rules.meta === 0 ? 'partida de uma mão' : `até ${rules.meta} pontos`,
    rules.meta === 0 ? null : rules.vulneravel ? 'vulnerável' : 'sem vulnerável',
  ]
    .filter(Boolean)
    .join(' · ');
}

let lobbySeen: { room: string; names: string[] } | null = null;

function lobbyScreen(info: RoomInfo): HTMLElement {
  const before = lobbySeen?.room === info.room ? lobbySeen.names : null;
  lobbySeen = { room: info.room, names: info.seats.map((seat) => (seat.human ? seat.name : '')) };
  const current = session as OnlineSession;
  const you = info.you;
  const me = info.seats[you];
  const link = el('input', 'text-input invite-input');
  link.readOnly = true;
  link.value = inviteLink(info.room);
  const copy = button('Copiar link', 'button secondary', () => {
    link.select();
    void navigator.clipboard?.writeText(link.value).catch(() => undefined);
    copy.textContent = 'Copiado!';
    setTimeout(() => (copy.textContent = 'Copiar link'), 1500);
  });
  const teams = info.seatsCount === 4 ? ['Dupla 1', 'Dupla 2', 'Dupla 1', 'Dupla 2'] : ['Lado 1', 'Lado 2'];
  const rows = info.seats.map((seat, index) => {
    const tags = [
      index === you ? el('span', 'tag team-us', 'você') : null,
      index === info.host ? el('span', 'tag', 'dono da sala') : null,
      seat.human && !seat.connected ? el('span', 'tag', 'desconectado') : null,
      seat.human && index !== info.host ? el('span', `tag ${seat.ready ? 'ready' : ''}`, seat.ready ? 'pronto' : 'esperando') : null,
    ];
    const label = seat.human ? el('span', 'seat-name', seat.name) : el('span', 'seat-free', 'Lugar livre, vira bot');
    const sit = !seat.human ? button('Sentar aqui', 'button ghost small', () => current.send({ type: 'seat', seat: index })) : null;
    const arrived = before !== null && before[index] !== (seat.human ? seat.name : '');
    return el('li', `lobby-seat team-${index % 2}${arrived ? ' seat-in' : ''}`, el('span', 'seat-team', teams[index]), label, ...tags, sit);
  });
  const name = el('input', 'text-input');
  name.id = 'lobby-name';
  name.maxLength = 16;
  name.value = me?.name ?? '';
  name.addEventListener('change', () => {
    const clean = sanitizeName(name.value);
    if (!clean) return;
    saveName(clean);
    current.send({ type: 'name', name: clean });
  });
  const others = info.seats.filter((seat, index) => seat.human && seat.connected && index !== info.host);
  const allReady = others.every((seat) => seat.ready);
  const watching = you < 0;
  const free = info.seats.some((seat) => !seat.human);
  const actions = watching
    ? []
    : info.host === you
    ? [
        button('Começar partida', 'button primary big', () => current.send({ type: 'start' }), !allReady),
        button('Alterar regras', 'button ghost', () => openRoomConfig(info)),
      ]
    : [button(me?.ready ? 'Não estou pronto' : 'Estou pronto', `button ${me?.ready ? 'secondary' : 'primary'} big`, () => current.send({ type: 'ready', ready: !me?.ready }))];
  const note = watching
    ? free
      ? 'Você está assistindo. Tem lugar livre: clique em "Sentar aqui" para jogar.'
      : 'Você está assistindo. A sala está cheia; se alguém sair, aparece "Sentar aqui" no lugar livre.'
    : info.host === you ? (allReady ? 'Quando quiser, comece a partida. Os lugares livres viram bots.' : 'Esperando todos marcarem que estão prontos.') : 'Marque que está pronto e aguarde quem criou a sala começar.';
  const panel = el(
    'div',
    'panel setup lobby',
    el('div', 'lobby-head', el('h2', '', `Sala ${info.room}`), pingBadge(() => current.latency), chat?.button() ?? null),
    el('p', 'muted', rulesSummary(info.rules)),
    el('div', 'join-row', link, copy),
    info.password ? el('p', 'muted room-password', 'Senha da sala: ', el('b', '', info.password)) : null,
    el('ul', 'lobby-seats', ...rows),
    info.watching > 0 ? el('p', 'muted', info.watching === 1 ? '1 pessoa assistindo' : `${info.watching} pessoas assistindo`) : null,
    watching ? null : el('label', 'field', el('span', 'option-label', 'Seu nome'), name),
    el('p', 'muted', note),
    el('div', 'actions', ...actions, button('Sair da sala', 'button ghost', () => leaveOnline())),
  );
  return el('main', 'screen', panel);
}

function openRoomConfig(info: RoomInfo): void {
  config = { seats: info.seatsCount, rules: { ...info.rules } };
  const close = () => closeAnimated(backdrop);
  const save = () => {
    session?.send({ type: 'config', seats: config.seats, rules: { ...config.rules } });
    close();
  };
  const backdrop = el(
    'div',
    'modal-backdrop',
    el('div', 'modal rules-modal', el('div', 'modal-head', el('h2', '', 'Regras da sala'), button('Fechar', 'button ghost small', close)), ruleOptions(true), el('div', 'actions', button('Salvar', 'button primary', save))),
  );
  document.body.append(backdrop);
}

const LAST_ROOM_KEY = 'canastra-limpa:ultima-sala';

function lastRoom(): string | null {
  try {
    const room = localStorage.getItem(LAST_ROOM_KEY);
    return room && isRoomCode(room) && localStorage.getItem(`canastra-limpa:sala:${room}`) ? room : null;
  } catch {
    return null;
  }
}

function rememberRoom(room: string | null): void {
  try {
    if (room) localStorage.setItem(LAST_ROOM_KEY, room);
    else localStorage.removeItem(LAST_ROOM_KEY);
  } catch {
    return;
  }
}

function confirmLeave(text: string, onLeave: () => void): void {
  const close = () => closeAnimated(backdrop);
  const backdrop = el(
    'div',
    'modal-backdrop',
    el(
      'div',
      'modal',
      el('h2', '', 'Sair da partida?'),
      el('p', 'muted', text),
      el(
        'div',
        'actions',
        button('Continuar jogando', 'button primary', close),
        button('Sair', 'button secondary', () => {
          close();
          onLeave();
        }),
      ),
    ),
  );
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.body.append(backdrop);
  backdrop.querySelector<HTMLElement>('.button.primary')?.focus();
}

function closeChat(): void {
  chat?.destroy();
  chat = null;
  document.body.classList.remove('chat-open');
}

function leaveOnline(): void {
  closeChat();
  session?.leave();
  session = null;
  onlineMatch = null;
  current = null;
  history.replaceState(null, '', location.pathname);
  show(homeScreen());
}

function resumeRow(): HTMLElement | null {
  const room = lastRoom();
  if (!room) return null;
  const forget = button('×', 'button secondary big forget-room', () => {
    rememberRoom(null);
    row.remove();
  });
  forget.setAttribute('aria-label', `Esquecer a sala ${room}`);
  const row = el('div', 'resume-row', button(`Voltar para a sala ${room}`, 'button secondary big', () => resumeRoom(room)), forget);
  return row;
}

function resumeRoom(room: string): void {
  let token: string | null = null;
  try {
    token = localStorage.getItem(`canastra-limpa:sala:${room}`);
  } catch {
    token = null;
  }
  startOnline({ type: 'join', room, name: savedName(), ...(token ? { token } : {}) });
}

let reconnectBanner: HTMLElement | null = null;

function startOnline(first: ClientMessage): void {
  closeChat();
  session?.close();
  onlineMatch = null;
  show(messageScreen('Conectando', 'Entrando na sala...', true));
  const notices = new AwayNotices(() => created === session);
  const created: OnlineSession = new OnlineSession(first, {
    room(info) {
      if (created !== session) return;
      notices.update(info);
      if (new URLSearchParams(location.search).get('sala') !== info.room) history.replaceState(null, '', `${location.pathname}?sala=${info.room}`);
      rememberRoom(info.room);
      if (info.status === 'lobby') {
        const focused = document.activeElement?.id === 'lobby-name';
        show(lobbyScreen(info));
        if (focused) document.getElementById('lobby-name')?.focus();
      } else if (onlineMatch) onlineMatch.changed();
    },
    state() {
      if (created !== session || !created.view) return;
      if (onlineMatch) {
        onlineMatch.changed();
        return;
      }
      const match = new OnlineMatch(created);
      onlineMatch = match;
      current = match;
      const ui = createTable(match, {
        dockTop: () => blindChoice(match.view(), (action) => match.act(action)),
        onMenu: () =>
          match.spectator
            ? leaveOnline()
            : confirmLeave('Você sai da sala, e um bot joga no seu lugar. Dá para voltar pelo botão "Voltar para a sala" na tela inicial enquanto a partida durar.', () => leaveOnline()),
        onRules: () => openRules(match.view().rules, match.view().seats),
        onRestart: () => match.restart(),
        chatButton: () => chat?.button() ?? el('span', ''),
      });
      show(ui.root);
      onlineMatch = match;
      table = ui;
      ui.mounted(created.view.log.length === 0);
    },
    error(message, code) {
      if (code === 'chat-limit' && chat?.notice(message)) return;
      if (onlineMatch) onlineMatch.failed(message);
      else {
        const panel = app.querySelector('.panel');
        const note = el('p', 'form-error', message);
        panel?.querySelector('.form-error')?.remove();
        panel?.append(note);
      }
    },
    chat(entry) {
      if (created === session) chat?.receive(entry);
    },
    chatLog() {
      if (created === session) chat?.setLog();
    },
    failure(message, code) {
      if (created !== session) return;
      closeChat();
      if ((code === 'password-required' || code === 'wrong-password') && first.type === 'join') {
        session = null;
        onlineMatch = null;
        show(passwordScreen(first.room, message));
        return;
      }
      if (/não existe|já foi fechada/.test(message)) rememberRoom(null);
      session = null;
      onlineMatch = null;
      show(messageScreen('Não deu para continuar', message));
    },
    reconnecting(active) {
      reconnectBanner?.remove();
      reconnectBanner = null;
      if (!active) return;
      reconnectBanner = el('div', 'toast', 'Reconectando à sala...');
      document.body.append(reconnectBanner);
    },
  });
  session = created;
  chat = new ChatWidget(created);
}

function startMatch(practice = false): void {
  closeChat();
  session?.close();
  session = null;
  const controller = new LocalMatch(config.seats, { ...config.rules }, pace, practice);
  current = controller;
  const ui = createTable(controller, {
    onMenu: () => (practice ? show(homeScreen()) : confirmLeave('A partida contra os bots vai ser encerrada.', () => show(homeScreen()))),
    onRules: () => openRules(controller.view().rules, controller.view().seats),
    onRestart: () => startMatch(practice),
  });
  show(ui.root);
  table = ui;
  ui.mounted();
}

function startTraining(resume: boolean): void {
  closeChat();
  session?.close();
  session = null;
  current = null;
  abreTreino({
    regras: config.rules,
    continua: resume,
    aoMostrar: (ui) => {
      show(ui.root);
      table = ui;
    },
    aoSair: () => show(homeScreen()),
  });
}

if (import.meta.env.DEV) {
  Object.assign(window, {
    __canastra: {
      view: () => current?.view() ?? null,
      suggest: () => {
        const view = current?.view();
        return view ? botAction(view, Math.random) : null;
      },
    },
  });
}

const invited = normalizeRoomCode(new URLSearchParams(location.search).get('sala') ?? '');
if (isRoomCode(invited)) {
  let token: string | null = null;
  try {
    token = localStorage.getItem(`canastra-limpa:sala:${invited}`);
  } catch {
    token = null;
  }
  let watched = false;
  try {
    watched = localStorage.getItem(watchKey(invited)) === '1';
  } catch {
    watched = false;
  }
  if (token) startOnline({ type: 'join', room: invited, name: savedName(), token });
  else if (watched) {
    const secret = savedPassword(invited);
    startOnline({ type: 'join', room: invited, name: savedName(), ...(secret ? { password: secret } : {}) });
  }
  else show(joinScreen(invited));
} else show(homeScreen());

startPresence();
