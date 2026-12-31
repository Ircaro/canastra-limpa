const NAIPES = ['espadas', 'copas', 'ouros', 'paus'];

export function visao(G) {
  const carta = (c) => ({ id: c, rank: G.R[c], suit: NAIPES[G.S[c]] });
  const idJogo = (time, i) => time * 100 + i + 1;
  const ordem = (m) => {
    const cartas = G.meldCards(m);
    if (m.w >= 0 && m.wp === m.lo && m.hi < 14 && cartas.length > 1) cartas.push(cartas.shift());
    return cartas;
  };
  const regra = (regras) => ({ lixo: 'aberto', coringas: 'dois', duque: 'ate8', mortos: 'dois', meta: regras.meta, vulneravel: regras.vulneravel });
  const mesa = (g) => ({
    seats: 4,
    handCounts: g.h.map((mao) => mao.length),
    known: [[], [], [], []],
    melds: [0, 1].flatMap((time) => g.m[time].map((m, i) => ({ id: idJogo(time, i), team: time, cards: ordem(m).map(carta), wild: m.w < 0 ? null : m.w, limpavel: m.w < 0 ? m.hi < 9 : m.fix }))),
    lixo: g.lixo.map(carta),
    monteCount: g.cava.length,
    mortosLeft: g.mortos.length,
    mortoTaken: g.took.map((n) => n > 0),
    mortoCount: g.took.slice(),
    minimo: g.min.slice(),
    aberto: g.ab.slice(),
    turn: g.turn,
  });
  return { carta, idJogo, regra, mesa };
}
