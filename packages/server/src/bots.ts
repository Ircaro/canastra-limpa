import { Worker } from 'node:worker_threads';
import { jogadaForte, temBotForte, type Action, type PlayerView } from '@canastra/shared';

const THINK_MS = Number(process.env.BOT_THINK_MS ?? 900);
const LIMIT_MS = 2_500;

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (action: Action | null) => void>();

function thinker(): Worker {
  if (worker) return worker;
  const created = new Worker(new URL('./pensador.js', import.meta.url), { execArgv: [] });
  const drop = () => {
    if (worker === created) worker = null;
    for (const resolve of waiting.values()) resolve(null);
    waiting.clear();
  };
  created.on('message', ({ id, action }: { id: number; action: Action | null }) => {
    waiting.get(id)?.(action);
  });
  created.on('error', (error) => {
    console.error('Pensador dos bots caiu:', error);
    drop();
  });
  created.on('exit', drop);
  created.unref();
  worker = created;
  return created;
}

/** Jogada dos bots novos, ou null quando as regras da sala não são as que eles sabem jogar. */
export async function strongAction(view: PlayerView): Promise<Action | null> {
  if (!temBotForte(view.seats, view.rules)) return null;
  const simulated = await new Promise<Action | null>((resolve) => {
    const id = nextId++;
    const finish = (action: Action | null) => {
      clearTimeout(timer);
      waiting.delete(id);
      resolve(action);
    };
    const timer = setTimeout(() => finish(null), LIMIT_MS);
    waiting.set(id, finish);
    try {
      thinker().postMessage({ id, view, ms: THINK_MS });
    } catch {
      finish(null);
    }
  });
  if (simulated) return simulated;
  try {
    return jogadaForte(view, { ms: 0 });
  } catch {
    return null;
  }
}
