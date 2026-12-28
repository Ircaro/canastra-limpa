import { expect, it } from 'vitest';
import { nextRandom } from '../src';
import { Engine } from '../src/motor/motor.js';
import { PESOS } from '../src/motor/pesos.js';

const G = Engine();

it.each([false, true])('bot vulnerável só começa a baixar se chegar ao mínimo (regras online: %s)', (livre) => {
  const P = { ...G.P0, ...PESOS };
  let opened = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const holder = { rngState: seed };
    const rnd = () => nextRandom(holder);
    const g = G.deal(rnd, seed % 4, [1200, 1200]);
    if (livre) g.livre = true;
    while (!g.over && !(g.ab[0] && g.ab[1])) {
      G.act(g, G.think(G.clone(g), P, { worlds: 2, max: 5, rnd }).list[0].a);
      expect(g.min).toEqual([75, 75]);
    }
    opened += Number(g.ab[0]) + Number(g.ab[1]);
  }
  expect(opened).toBeGreaterThan(18);
}, 60_000);
