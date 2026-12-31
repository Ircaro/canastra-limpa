import { describe, expect, it } from 'vitest';
import { Engine } from '../src/motor/motor.js';
import { PESOS } from '../src/motor/pesos.js';

const G = Engine();
const P = { ...G.P0, ...PESOS };
const c = (naipe: number, valor: number, baralho = 0) => baralho * 52 + naipe * 13 + valor - 1;

function mesa(jogos: number[][], mao: number[], seed = 1): any {
  const g = G.deal(G.rng(seed), 2, null);
  const usadas = new Set([...jogos.flat(), ...mao]);
  const livres = G.shuffle([...Array(104).keys()].filter((x) => !usadas.has(x)), G.rng(seed));
  g.h = [livres.splice(0, 8), livres.splice(0, 10), mao, livres.splice(0, 10)];
  g.mortos = [livres.splice(0, 11), livres.splice(0, 11)];
  g.lixo = livres.splice(0, 3);
  g.cava = livres;
  g.m = [jogos.map((cartas) => G.build(null, cartas)), []];
  g.vis = [g.m[0], g.m[1], g.m[0], g.m[1]];
  g.ph = 1;
  return g;
}
const soltas = [c(0, 13), c(2, 4), c(3, 9), c(0, 6)];

describe('estratégia do bot com os jogos da dupla', () => {
  it('encaixa de uma vez tudo o que serve no mesmo jogo', () => {
    const g = mesa([[c(1, 3), c(1, 4), c(1, 5)]], [c(1, 6), c(1, 7), c(1, 8), ...soltas]);
    const a = G.completa(g, G.policy(g, P), P);
    expect([...a.c].sort((x, y) => x - y)).toEqual([c(1, 6), c(1, 7), c(1, 8)]);
    expect(G.tryPlay(g, a.i, a.c)).not.toBeNull();
  });

  it('não passa do 8 enquanto o duque ainda pode voltar ao lugar', () => {
    const jogo = [c(1, 5), c(1, 6), c(1, 2), c(1, 8)];
    const noveSozinho = (g: any) => G.candidates(g, P, 9).some((a: any) => a.k === 'jogo' && a.c.includes(c(1, 9)));
    expect(noveSozinho(mesa([jogo], [c(1, 9), ...soltas]))).toBe(false);
    const semSete = mesa([jogo], [c(1, 9), ...soltas]);
    const setes = [c(1, 7), c(1, 7, 1)];
    for (const pilha of [...semSete.h, ...semSete.mortos, semSete.cava]) for (const sete of setes) if (pilha.includes(sete)) pilha.splice(pilha.indexOf(sete), 1);
    semSete.lixo.push(...setes);
    expect(noveSozinho(semSete)).toBe(true);
  });

  it('com A-2-3-4 na mesa e 6-7-8 na mão, também pensa em esperar o 5', () => {
    const jogo = [c(0, 1), c(0, 2), c(0, 3), c(0, 4)];
    const outras = [c(1, 13), c(2, 4), c(3, 9), c(1, 6)];
    const candidatos = G.candidates(mesa([jogo], [c(0, 6), c(0, 7), c(0, 8), ...outras]), P, 5);
    expect(candidatos.some((a: any) => a.k === 'jogo' && a.i < 0)).toBe(true);
    const descartes = candidatos.filter((a: any) => a.k === 'desc').map((a: any) => a.c);
    expect(descartes.length).toBeGreaterThan(0);
    for (const carta of [c(0, 6), c(0, 7), c(0, 8)]) expect(descartes).not.toContain(carta);
  });

  it('com 3-4-5 na mesa e 7-8-9 na mão, espera o 6 em vez de baixar outro jogo', () => {
    const jogo = [c(3, 3), c(3, 4), c(3, 5)];
    const sequencia = [c(3, 7), c(3, 8), c(3, 9)];
    const outras = [c(0, 13), c(1, 4), c(2, 9), c(0, 6)];
    const baixa = (a: any) => a.k === 'jogo' && a.i < 0;
    const semDuque = mesa([jogo], [...sequencia, ...outras]);
    const jogada = G.policy(semDuque, P);
    expect(jogada.k).toBe('desc');
    expect(sequencia).not.toContain(jogada.c);
    const correndo = mesa([jogo], [...sequencia, ...outras, c(0, 2)]);
    expect(baixa(G.policy(correndo, P))).toBe(true);
    correndo.took[0] = 1;
    expect(baixa(G.policy(correndo, P))).toBe(false);
    const comSeis = mesa([jogo], [...sequencia, c(3, 6), ...outras]);
    expect(G.completa(comSeis, G.policy(comSeis, P), P).c).toHaveLength(4);
  });

  it('guarda o 8 quando o jogo da dupla vai do 10 ao Ás', () => {
    const jogo = [10, 11, 12, 13, 1].map((valor) => c(1, valor));
    const mao = [c(1, 8), ...soltas];
    const lugar = (pesos: any) => G.rankDisc(mesa([jogo], [...mao]), pesos).findIndex((a: any) => a.c === c(1, 8));
    expect(lugar(P)).toBeGreaterThan(lugar({ ...P, liga: 0 }));
    expect(lugar(P)).toBe(mao.length - 1);
  });
});
