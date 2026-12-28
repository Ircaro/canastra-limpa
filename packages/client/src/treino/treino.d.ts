import type { RuleSet } from '@canastra/shared';
import type { TableUi } from '../table';

export function partidaSalva(): boolean;
export function textoRegras(regras: Pick<RuleSet, 'meta' | 'vulneravel'>): HTMLElement;
export function abreTreino(options: {
  regras: Pick<RuleSet, 'meta' | 'vulneravel'>;
  continua: boolean;
  aoMostrar: (ui: TableUi) => void;
  aoSair: () => void;
}): void;
export function fechaTreino(): void;
