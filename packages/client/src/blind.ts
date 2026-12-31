import type { Action, PlayerView } from '@canastra/shared';
import { button, el } from './dom';

export function blindChoice(view: PlayerView, act: (action: Action) => unknown): HTMLElement | null {
  if (view.cego !== true || view.turn !== view.seat) return null;
  const option = (label: string, action: Action) => button(label, 'button secondary small', () => void act(action));
  const choice = el(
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
  choice.addEventListener('click', (event) => event.stopPropagation());
  return choice;
}
