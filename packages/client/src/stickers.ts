import type { StickerId } from '@canastra/shared';

const INK = '#1d2230';
const RED = '#c8283c';
const FONT = "font-family=\"'Fredoka Variable', Fredoka, sans-serif\" font-weight=\"700\"";

export const STICKER_LABELS: Record<StickerId, string> = {
  bati: 'Bati!',
  canastra: 'Canastra!',
  lixo: 'Que lixo',
  morto: 'Morto!',
  demora: 'Joga logo!',
  kkk: 'KKKK',
  raiva: 'Aff!',
  sorte: 'Sorte!',
  boa: 'Boa!',
};

function label(text: string, size = 22, y = 108): string {
  return `<text x="60" y="${y}" text-anchor="middle" ${FONT} font-size="${size}" fill="#fff" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" paint-order="stroke">${text}</text>`;
}

function card(x: number, y: number, rotation: number, rank: string, suit: string, color: string): string {
  return `<g transform="rotate(${rotation} ${x + 17} ${y + 46})"><rect x="${x}" y="${y}" width="34" height="46" rx="5" fill="#fff" stroke="${INK}" stroke-width="2.5"/><text x="${x + 5}" y="${y + 15}" ${FONT} font-size="13" fill="${color}">${rank}</text><text x="${x + 17}" y="${y + 37}" text-anchor="middle" font-size="19" fill="${color}">${suit}</text></g>`;
}

function burst(cx: number, cy: number, outer: number, inner: number, points: number): string {
  const coords = Array.from({ length: points * 2 }, (_, i) => {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI * i) / points - Math.PI / 2;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  });
  return `<polygon points="${coords.join(' ')}" fill="#f2c14e" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
}

const ART: Record<StickerId, string> = {
  bati: `${burst(60, 50, 48, 36, 14)}${card(24, 22, -16, 'A', '♥', RED)}${card(43, 18, 0, 'K', '♠', INK)}${card(62, 22, 16, 'Q', '♦', RED)}${label('BATI!', 26)}`,
  canastra: `${card(22, 40, -18, '7', '♣', INK)}${card(43, 36, 0, '7', '♥', RED)}${card(64, 40, 18, '7', '♠', INK)}<polygon points="36,34 42,12 54,26 60,8 66,26 78,12 84,34" fill="#f2c14e" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><circle cx="60" cy="8" r="4" fill="${RED}" stroke="${INK}" stroke-width="2"/><circle cx="42" cy="12" r="3.5" fill="#6cc3ff" stroke="${INK}" stroke-width="2"/><circle cx="78" cy="12" r="3.5" fill="#6cc3ff" stroke="${INK}" stroke-width="2"/>${label('CANASTRA!', 19)}`,
  lixo: `${card(58, 6, 24, '2', '♣', INK)}<polygon points="36,44 84,44 79,94 41,94" fill="#7d8ba3" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 54 L51 86 M60 54 L60 86 M70 54 L69 86" stroke="${INK}" stroke-width="2.5" stroke-linecap="round" opacity="0.55"/><rect x="50" y="26" width="20" height="9" rx="3" fill="none" stroke="${INK}" stroke-width="3"/><rect x="30" y="33" width="60" height="11" rx="4" fill="#95a3bb" stroke="${INK}" stroke-width="3"/>${label('QUE LIXO', 21, 112)}`,
  morto: `<path d="M30 26 Q30 12 44 12 L76 12 Q90 12 90 26 L90 84 L82 77 L74 85 L66 77 L58 85 L50 77 L42 85 L34 77 L30 84 Z" fill="#ebe6ff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M45 37 L55 47 M55 37 L45 47 M65 37 L75 47 M75 37 L65 47" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><ellipse cx="60" cy="61" rx="8" ry="6" fill="${INK}"/><circle cx="40" cy="55" r="4" fill="#ff9fb0" opacity="0.8"/><circle cx="80" cy="55" r="4" fill="#ff9fb0" opacity="0.8"/>${label('MORTO!', 23)}`,
  demora: `<path d="M40 22 L80 22 Q80 40 64 51 Q80 62 80 80 L40 80 Q40 62 56 51 Q40 40 40 22 Z" fill="#dff3ff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M47 30 L73 30 Q71 40 60 47 Q49 40 47 30 Z" fill="#f2c14e"/><path d="M45 78 Q52 64 60 62 Q68 64 75 78 Z" fill="#f2c14e"/><path d="M60 47 L60 64" stroke="#e39a2d" stroke-width="2.5" stroke-dasharray="3 3"/><rect x="33" y="13" width="54" height="10" rx="4" fill="#e39a2d" stroke="${INK}" stroke-width="3"/><rect x="33" y="79" width="54" height="10" rx="4" fill="#e39a2d" stroke="${INK}" stroke-width="3"/>${label('JOGA LOGO!', 18)}`,
  kkk: `<circle cx="60" cy="48" r="37" fill="#ffd54a" stroke="${INK}" stroke-width="3"/><path d="M39 40 Q46 31 53 40 M67 40 Q74 31 81 40" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M38 52 Q60 86 82 52 Z" fill="#7a1f2b" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="60" cy="69" rx="10" ry="5" fill="#ff7a8a"/><path d="M27 44 q-9 13 0 18 q9 -5 0 -18 Z M93 44 q-9 13 0 18 q9 -5 0 -18 Z" fill="#6cc3ff" stroke="${INK}" stroke-width="2"/>${label('KKKK', 26)}`,
  raiva: `<path d="M22 22 q-6 -8 2 -12 q4 -8 12 -2 q8 -2 6 8 q4 6 -4 10 q-8 6 -12 -2 q-8 2 -4 -2 Z M98 22 q6 -8 -2 -12 q-4 -8 -12 -2 q-8 -2 -6 8 q-4 6 4 10 q8 6 12 -2 q8 2 4 -2 Z" fill="#e8edf2" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="60" cy="50" r="36" fill="#ff5a4a" stroke="${INK}" stroke-width="3"/><path d="M36 34 L54 42 M84 34 L66 42" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><circle cx="47" cy="50" r="4.5" fill="${INK}"/><circle cx="73" cy="50" r="4.5" fill="${INK}"/><path d="M44 72 Q60 60 76 72" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/><path d="M80 18 l6 -6 l2 8 l8 -2 l-5 7 l7 4 l-9 2 l1 8 l-6 -6 Z" fill="#c8283c" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>${label('AFF!', 26)}`,
  sorte: `<path d="M60 50 Q64 70 76 86" fill="none" stroke="#2e8a4c" stroke-width="6" stroke-linecap="round"/>${[0, 90, 180, 270]
    .map((angle) => `<path transform="rotate(${angle} 60 50)" d="M60 50 C46 44 38 30 47 23 C53 19 60 24 60 31 C60 24 67 19 73 23 C82 30 74 44 60 50 Z" fill="#3fbf6a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`)
    .join('')}<path d="M95 14 L98 22 L106 25 L98 28 L95 36 L92 28 L84 25 L92 22 Z" fill="#f2c14e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>${label('SORTE!', 23)}`,
  boa: `<g transform="translate(0 -4)"><path d="M60 90 C20 64 18 34 38 24 C50 18 58 26 60 34 C62 26 70 18 82 24 C102 34 100 64 60 90 Z" fill="#ff5d73" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M38 38 Q42 31 50 31" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><text x="60" y="66" text-anchor="middle" font-size="24" fill="#fff">♠</text></g>${label('BOA!', 26, 110)}`,
};

export function stickerElement(id: StickerId, className = ''): HTMLElement {
  const element = document.createElement('span');
  element.className = `sticker${className ? ` ${className}` : ''}`;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', STICKER_LABELS[id]);
  element.innerHTML = `<svg viewBox="-6 -6 132 132" aria-hidden="true"><g class="cut">${ART[id]}</g>${ART[id]}</svg>`;
  return element;
}
