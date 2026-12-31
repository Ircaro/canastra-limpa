import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, applyAction, createGame, houseRules, nextRandom, temBotForte, type Action, type Card, type GameState } from '../src';
import { Engine } from '../src/motor/motor.js';

const G = Engine();
const sorte = { rngState: 7 };
const random = () => nextRandom(sorte);
const copiar = (state: GameState): GameState => JSON.parse(JSON.stringify(state));
const troca = (id: number) => {
  const naipe = Math.floor((id % 52) / 13);
  return id - (id % 52) + (naipe === 2 ? 3 : naipe === 3 ? 2 : naipe) * 13 + (id % 13);
};
const carta = (id: number): Card => ({ id, rank: ((id % 52) % 13) + 1, suit: (['espadas', 'copas', 'ouros', 'paus'] as const)[Math.floor((id % 52) / 13)] });
const ids = (cards: { id: number }[]) => cards.map((card) => troca(card.id)).sort((a, b) => a - b);
const ordem = (cards: number[]) => [...cards].sort((a, b) => a - b);

function motor(state: GameState): any {
  const g = G.deal(() => 0.5, state.turn, state.scores);
  g.h = state.hands.map((cards) => cards.map((card) => troca(card.id)));
  g.mortos = state.mortos.map((cards) => cards.map((card) => troca(card.id))).reverse();
  g.cava = state.monte.map((card) => troca(card.id));
  return g;
}

function traduz(a: any, melds: number[][], team: number): Action {
  if (a.k === 'cava') return { type: 'comprar' };
  if (a.k === 'lixo') return { type: 'pegarLixo' };
  if (a.k === 'ver') return { type: 'verMorto' };
  if (a.k === 'desc') return { type: 'descartar', card: troca(a.c) };
  return a.i < 0 ? { type: 'baixar', cards: a.c.map(troca) } : { type: 'adicionar', meld: melds[team][a.i], cards: a.c.map(troca) };
}

function possiveis(g: any): any[] {
  if (g.ph === 2) return [{ k: 'ver' }, ...(g.cava.length ? [{ k: 'cava' }] : []), ...(g.lixo.length ? [{ k: 'lixo' }] : [])];
  if (!g.ph) return [{ k: 'cava' }, ...(G.canLixo(g) ? [{ k: 'lixo' }] : [])];
  const jogos = G.plays(g);
  const descartes = g.h[g.turn].filter((c: number) => G.canDisc(g, c)).map((c: number) => ({ k: 'desc', c }));
  return jogos.length && (!descartes.length || random() < 0.85) ? jogos : descartes;
}

describe('sala online e partida contra bots', () => {
  it('com uma carta na mão, concordam sobre pegar o lixo de uma carta', () => {
    let sim = 0;
    let nao = 0;
    for (let vez = 0; vez < 4000; vez++) {
      const g = G.deal(random, 0, null) as any;
      const state = createGame(4, DEFAULT_RULES, vez + 1, 0);
      const livres = [...Array(104).keys()].sort(() => random() - 0.5);
      const tira = (carta: number) => livres.splice(livres.indexOf(carta), 1)[0];
      state.melds = [];
      g.m = [[], []];
      for (let jogo = 0; jogo < 4; jogo++) {
        const naipe = Math.floor(random() * 4);
        const baixo = 3 + Math.floor(random() * 5);
        const altura = Math.min(12 - baixo, 2 + Math.floor(random() * 5));
        const cartas = Array.from({ length: altura + 1 }, (_, i) => livres.find((c) => c % 52 === naipe * 13 + baixo + i - 1));
        if (cartas.some((c) => c === undefined)) continue;
        if (random() < 0.4) {
          const duque = livres.find((c) => G.R[c] === 2);
          if (duque !== undefined) cartas[1 + Math.floor(random() * (cartas.length - 2))] = duque;
        }
        const escolhidas = cartas as number[];
        const m = G.build(null, escolhidas);
        if (!m) continue;
        escolhidas.forEach(tira);
        g.m[0].push(m);
        state.phase = 'jogar';
        state.hands[0] = [...escolhidas, livres[0], livres[1], livres[2]].map((c) => carta(troca(c)));
        expect(applyAction(state, 0, { type: 'baixar', cards: escolhidas.map(troca) }).ok).toBe(true);
      }
      const [mao, topo] = livres;
      const semMorto = random() < 0.7;
      g.h[0] = [mao];
      g.lixo = [topo];
      g.took = semMorto ? [1, 1] : [0, 0];
      if (semMorto) g.mortos = [];
      state.hands[0] = [carta(troca(mao))];
      state.lixo = [carta(troca(topo))];
      state.phase = 'comprar';
      state.mortoTaken = [semMorto, semMorto];
      if (semMorto) state.mortos = [];
      const pode = G.canLixo(g);
      expect(applyAction(state, 0, { type: 'pegarLixo' }).ok, `vez ${vez}`).toBe(pode);
      if (pode) sim++;
      else nao++;
    }
    expect(sim).toBeGreaterThan(20);
    expect(nao).toBeGreaterThan(20);
  });

  it('usam as mesmas regras nas mesmas mesas', () => {
    for (const seats of [2, 4])
      for (const lixo of ['aberto', 'fechado'] as const)
        for (const mortos of ['um', 'dois'] as const) {
          const rules = { ...DEFAULT_RULES, lixo, mortos };
          expect(houseRules({ seats, rules })).toBe(temBotForte(seats, rules));
        }
  });

  it('aceitam e recusam as mesmas jogadas, com o mesmo resultado e os mesmos pontos', () => {
    let cegos = 0;
    let batidas = 0;
    let recusas = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const state = createGame(4, DEFAULT_RULES, seed, seed % 4);
      state.scores = seed % 3 ? [0, 0] : [1200, 1200];
      const g = motor(state);
      const melds: number[][] = [[], []];
      for (let passo = 0; !g.over && passo < 700; passo++) {
        const p = g.turn;
        const team = p & 1;
        const dica = `mão ${seed}, passo ${passo}`;
        expect(state.turn, dica).toBe(p);
        expect(state.cego, dica).toBe(g.ph === 2);
        expect(state.phase, dica).toBe(g.ph === 1 ? 'jogar' : 'comprar');
        if (g.ph === 2) cegos++;
        if (g.ph === 0 && g.lixo.length) expect(applyAction(copiar(state), p, { type: 'pegarLixo' }).ok, dica).toBe(G.canLixo(g));
        if (g.ph === 1) {
          const mao: number[] = g.h[p];
          for (let vez = 0; vez < 3; vez++) {
            const naipe = Math.floor(random() * 4);
            const c = mao.filter((carta) => (G.S[carta] === naipe || G.R[carta] === 2) && random() < (mao.length < 5 ? 0.9 : 0.5));
            const i = Math.floor(random() * (melds[team].length + 1)) - 1;
            if (!c.length) continue;
            const aceita = G.tryPlay(g, i, c) !== null;
            const copia = copiar(state);
            expect(applyAction(copia, p, traduz({ k: 'jogo', i, c }, melds, team)).ok, `${dica}: ${i} ${c}`).toBe(aceita);
            if (!aceita) recusas++;
          }
          for (const c of mao) if (!G.canDisc(g, c)) expect(applyAction(copiar(state), p, { type: 'descartar', card: troca(c) }).ok, dica).toBe(false);
        }
        const opcoes = possiveis(g);
        const a = opcoes[Math.floor(random() * opcoes.length)];
        const antes = state.nextMeldId;
        const result = applyAction(state, p, traduz(a, melds, team));
        expect(result, `${dica}: ${JSON.stringify(a)}`).toEqual({ ok: true });
        G.act(g, a);
        if (a.k === 'jogo' && a.i < 0) melds[team].push(antes);
        if (!g.m[team].length) melds[team] = [];
        if (g.over) break;
        expect(state.hands.map(ids), dica).toEqual(g.h.map(ordem));
        expect(ids(state.lixo), dica).toEqual(ordem(g.lixo));
        expect(state.monte.length, dica).toBe(g.cava.length);
        expect(state.mortos.length, dica).toBe(g.mortos.length);
        expect(state.minimo, dica).toEqual(g.min);
      }
      if (!g.over) continue;
      expect(['fimDeMao', 'fimDePartida']).toContain(state.phase);
      expect(state.history[0].batida).toBe(g.bat < 0 ? null : g.bat);
      expect(state.history[0].teams.map((team) => team.total)).toEqual(G.score(g).map((team: { tot: number }) => team.tot));
      if (g.bat >= 0) batidas++;
    }
    expect(cegos).toBeGreaterThan(20);
    expect(recusas).toBeGreaterThan(100);
    expect(batidas).toBeGreaterThan(0);
  }, 60_000);
});
