export const CHAT_MAX_LENGTH = 200;
export const CHAT_HISTORY = 60;
export const CHAT_BURST = 5;
export const CHAT_WINDOW_MS = 10_000;

export const STICKERS = ['bati', 'canastra', 'lixo', 'morto', 'demora', 'kkk', 'raiva', 'sorte', 'boa'] as const;
export type StickerId = (typeof STICKERS)[number];

export interface ChatEntry {
  id: number;
  seat: number;
  name: string;
  text?: string;
  sticker?: StickerId;
}

export function isSticker(value: unknown): value is StickerId {
  return typeof value === 'string' && (STICKERS as readonly string[]).includes(value);
}
