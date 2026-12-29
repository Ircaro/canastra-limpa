import type { Action } from '../game';
import type { RuleSet } from '../rules';
import type { PlayerView } from '../view';

export function estadoDoMotor(view: PlayerView, random?: () => number): { ids: number[][]; g: any };
export function temBotForte(seats: number, rules: RuleSet): boolean;
export function jogadaForte(view: PlayerView, options?: { ms?: number; worlds?: number; minimo?: number; random?: () => number }): Action | null;
