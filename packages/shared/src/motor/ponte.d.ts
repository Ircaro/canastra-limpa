import type { Action } from '../game';
import type { RuleSet } from '../rules';
import type { PlayerView } from '../view';

export function temBotForte(seats: number, rules: RuleSet): boolean;
export function jogadaForte(view: PlayerView, options?: { ms?: number; worlds?: number; minimo?: number; random?: () => number }): Action | null;
