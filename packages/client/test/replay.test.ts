import { describe, expect, it } from 'vitest';
import { Engine } from '@canastra/shared/src/motor/motor.js';
import { PESOS } from '@canastra/shared/src/motor/pesos.js';
import { codigo, paradas, refaz, vezNoMomento } from '../src/treino/replay.js';

const G = Engine();
const P = { ...G.P0, ...PESOS };

function jogaMao(seed: number, placar: [number, number]) {
  const g = G.deal(G.rng(seed), seed & 3, placar);
  const mao = {
    ini: { h: g.h.map((x: number[]) => x.slice()), mortos: g.mortos.map((x: number[]) => x.slice()), cava: g.cava.slice() },
    st: seed & 3,
    vul: g.vul,
    jog: [] as string[],
  };
  const antesDoDescarte: number[][] = [];
  let devolveu = 0;
  while (!g.over && mao.jog.length < 4000) {
    const a = G.policy(g, P);
    mao.jog.push(g.turn + codigo(a));
    const minimo = g.min.slice();
    if (a.k === 'desc') antesDoDescarte.push(g.h[g.turn].slice());
    G.act(g, a);
    if (g.min.some((valor: number, time: number) => valor > minimo[time])) devolveu++;
  }
  return { g, mao, antesDoDescarte, devolveu };
}

const jogadas = Array.from({ length: 24 }, (_, i) => jogaMao(i + 1, i % 2 ? [0, 0] : [1200, 1200]));

describe('rever a mão', () => {
  it('refaz a mão inteira igual à que foi jogada', () => {
    let mortos = 0;
    for (const { g, mao, antesDoDescarte } of jogadas) {
      const refeita = refaz(G, P, JSON.parse(JSON.stringify(mao)));
      expect(refeita.g.h).toEqual(g.h);
      expect(refeita.g.m).toEqual(g.m);
      expect(refeita.g.lixo).toEqual(g.lixo);
      expect(refeita.g.vis).toEqual(g.vis);
      expect(G.score(refeita.g)).toEqual(G.score(g));
      const descartes = refeita.vezes.filter((vez) => vez.jogou !== null);
      expect(descartes).toHaveLength(antesDoDescarte.length);
      descartes.forEach((vez, i) => {
        const comprou = vez.maos.flatMap((m: { cartas: number[] }) => m.cartas);
        for (const carta of antesDoDescarte[i]) if (!comprou.includes(carta)) throw new Error(`carta ${carta} fora da mão`);
        expect(vez.fim).toBeGreaterThanOrEqual(vez.indice);
      });
      mortos += refeita.vezes.filter((vez) => vez.maos.some((m: { morto: boolean }) => m.morto)).length;
    }
    expect(mortos).toBeGreaterThan(10);
  });

  it('mostra o jogo que cabia na mesa e o motivo de ter ficado na mão', () => {
    const tipos = new Map<string, number>();
    for (const { mao } of jogadas) {
      for (const vez of refaz(G, P, mao).vezes)
        for (const item of vez.sobraram) {
          tipos.set(item.motivo.tipo, (tipos.get(item.motivo.tipo) ?? 0) + 1);
          const mao = vez.maos.flatMap((m: { cartas: number[] }) => m.cartas);
          for (const carta of item.a.c) expect(mao).toContain(carta);
          expect(item.a.c.every((carta: number) => vez.usadas.includes(carta))).toBe(false);
        }
    }
    for (const tipo of ['abertura', 'duque', 'espera']) expect(tipos.get(tipo) ?? 0, tipo).toBeGreaterThan(0);
  });

  it('usa a conta que o bot fez na hora quando ela foi guardada', () => {
    const { mao } = jogadas[3];
    const alvo = refaz(G, P, mao).vezes.find((vez) => vez.sobraram.some((item: any) => item.motivo.tipo === 'fora'));
    expect(alvo).toBeDefined();
    const item = alvo!.sobraram.find((x: any) => x.motivo.tipo === 'fora');
    const pensou = { [alvo!.fim]: [['d' + alvo!.jogou, 40], [codigo(item.a), 12]] };
    const vez = refaz(G, P, { ...mao, pensou }).vezes.find((x) => x.fim === alvo!.fim);
    expect(vez.sobraram.find((x: any) => x.motivo.tipo === 'conta').motivo.perda).toBe(28);
    expect(vez.escolhas).toHaveLength(1);
    expect(vez.escolhas[0].opcoes[1].perda).toBe(28);
  });

  it('guarda a mesa de cada momento, do começo ao fim', () => {
    for (const { g, mao, antesDoDescarte } of jogadas) {
      const { vezes, momentos } = refaz(G, P, mao);
      expect(momentos).toHaveLength(mao.jog.length + 1);
      expect(momentos[0].g.h).toEqual(mao.ini.h);
      expect(momentos[momentos.length - 1].g.h).toEqual(g.h);
      const descartes = vezes.filter((vez) => vez.jogou !== null);
      descartes.forEach((vez, i) => {
        const parada = momentos[vez.parada];
        expect(parada.g.turn).toBe(vez.p);
        expect(parada.g.h[vez.p]).toEqual(antesDoDescarte[i]);
      });
    }
  });

  it('pula entre as vezes de um jogador e acha a vez de cada momento', () => {
    const { vezes, momentos } = refaz(G, P, jogadas[2].mao);
    for (const quem of [0, 1, 2, 3]) {
      const todas = paradas(vezes, quem, false);
      const so = paradas(vezes, quem, true);
      expect(todas.every((vez) => vez.p === quem)).toBe(true);
      expect(so.every((vez) => vez.sobraram.length > 0 && todas.includes(vez))).toBe(true);
      for (const vez of todas) expect(vezNoMomento(vezes, quem, vez.parada)).toBe(vez);
      expect(vezNoMomento(vezes, quem, 0)).toBe(todas[0]);
      expect(vezNoMomento(vezes, quem, momentos.length - 1)).toBe(todas[todas.length - 1]);
    }
  });
});
