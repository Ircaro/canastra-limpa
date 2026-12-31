export const codigo = (a) => (a.k === 'ver' ? 'v' : a.k === 'cava' ? 'm' : a.k === 'lixo' ? 'l' : a.k === 'desc' ? 'd' + a.c : 'j' + a.i + ':' + a.c.join('.'));

export function acao(texto) {
  const tipo = texto[0];
  if (tipo === 'v') return { k: 'ver' };
  if (tipo === 'm') return { k: 'cava' };
  if (tipo === 'l') return { k: 'lixo' };
  if (tipo === 'd') return { k: 'desc', c: Number(texto.slice(1)) };
  const [i, cartas] = texto.slice(1).split(':');
  return { k: 'jogo', i: Number(i), c: cartas.split('.').map(Number) };
}

export function inicio(G, mao) {
  const g = G.deal(() => 0.5, mao.st, null);
  g.h = mao.ini.h.map((cartas) => cartas.slice());
  g.mortos = mao.ini.mortos.map((cartas) => cartas.slice());
  g.cava = mao.ini.cava.slice();
  g.vul = mao.vul.slice();
  return g;
}

export const paradas = (vezes, quem, so) => vezes.filter((vez) => vez.p === quem && (!so || vez.sobraram.length > 0));

export function vezNoMomento(vezes, quem, k) {
  const dele = vezes.filter((vez) => vez.p === quem);
  return dele.filter((vez) => vez.indice <= k).pop() ?? dele[0] ?? null;
}

const ehDuque = (G, c) => G.R[c] === 2;

function motivo(G, P, g, a, pensou, fez) {
  const time = g.turn & 1;
  if (G.precisa(g, time) && !G.chega(g, a, P)) return { tipo: 'abertura', minimo: g.min[time] };
  if (!G.precisa(g, time)) {
    if (G.segura(g, a)) return { tipo: 'duque' };
    if (g.h[g.turn].length > 1 && G.espera(g, a)) return { tipo: 'espera' };
    if (g.h[g.turn].length > 1 && G.estraga(g, a)) return { tipo: 'estraga' };
  }
  const eu = pensou?.find(([texto]) => igual(G, acao(texto), a));
  const dele = pensou?.find(([texto]) => igual(G, acao(texto), fez));
  if (eu && dele) return { tipo: 'conta', perda: Math.max(0, dele[1] - eu[1]) };
  return { tipo: 'fora' };
}

export function igual(G, x, y) {
  if (x.k !== y.k) return false;
  if (x.k === 'desc') return x.c % 52 === y.c % 52;
  if (x.k !== 'jogo') return true;
  const chave = (a) => a.c.map((c) => c % 52).sort((p, q) => p - q).join();
  return x.i === y.i && chave(x) === chave(y);
}

function sobraram(G, P, g, fez, pensou) {
  const vistos = new Set();
  return G.plays(g)
    .filter((a) => {
      const chave = a.i + ':' + a.c.map((c) => (c === a.m.w ? 'duque' : c % 52)).sort().join();
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .map((a) => ({ a, limpo: a.m.w < 0 && !a.c.some((c) => ehDuque(G, c)), motivo: motivo(G, P, g, a, pensou, fez) }))
    .sort((x, y) => Number(y.limpo) - Number(x.limpo) || (x.motivo.perda ?? 999) - (y.motivo.perda ?? 999));
}

function opcao(G, g, texto, perda) {
  const a = acao(texto);
  const jogo = a.k === 'jogo' && a.i >= 0 ? g.m[g.turn & 1][a.i] : null;
  return { a, em: jogo ? G.meldCards(jogo) : null, perda };
}

function enxuga(vez) {
  const feito = (o) => (o.a.k === 'jogo' ? o.a.c.every((c) => vez.usadas.includes(c)) : false);
  return vez.escolhas
    .map(({ a, opcoes }) => ({ a, opcoes: [opcoes[0], ...opcoes.slice(1).filter((o) => !feito(o) && !(a.k === 'jogo' && o.a.k === 'desc')).slice(0, 3)] }))
    .filter(({ opcoes }) => opcoes.length > 1);
}

export function refaz(G, P, mao) {
  const g = inicio(G, mao);
  const vezes = [];
  const momentos = [{ g: G.clone(g), p: g.turn, passos: [], cartas: [], vez: null }];
  const conta = [0, 0, 0, 0];
  let vez = null;
  mao.jog.forEach((texto, indice) => {
    const p = Number(texto[0]);
    const a = acao(texto.slice(1));
    const pensou = mao.pensou?.[indice] ?? null;
    const feitos = vez?.passos.length ?? 0;
    if (!vez) vez = { p, n: ++conta[p], indice, lixo: g.lixo.slice(), monte: g.cava.length, mortos: g.mortos.length, cartas: g.h.map((h) => h.length), passos: [], maos: [], usadas: [], jogou: null, mesa: null, sobraram: [], escolhas: [] };
    if (pensou && pensou.length > 1) vez.escolhas.push({ a, opcoes: pensou.map(([t, valor]) => opcao(G, g, t, pensou[0][1] - valor)) });
    if (g.ph === 1 && !vez.maos.length) vez.maos.push({ morto: false, cartas: g.h[p].slice() });
    if (a.k === 'cava') vez.passos.push({ k: 'cava', cartas: g.cava.slice(-1) });
    else if (a.k === 'lixo') vez.passos.push({ k: 'lixo', cartas: g.lixo.slice() });
    else if (a.k === 'jogo') {
      const antes = a.i < 0 ? null : g.m[p & 1][a.i];
      vez.passos.push({ k: 'jogo', cartas: a.c.slice(), em: antes ? G.meldCards(antes) : null });
      vez.usadas.push(...a.c);
    } else if (a.k === 'desc') {
      vez.jogou = a.c;
      vez.mesa = g.m.map((jogos) => jogos.map((m) => G.meldCards(m)));
      vez.sobraram = sobraram(G, P, g, a, pensou);
      vez.passos.push({ k: 'desc', cartas: [a.c], voltou: G.precisa(g, p & 1) && g.m[p & 1].length > 0 });
    }
    const cego = g.ph === 2;
    const evento = G.act(g, a);
    if (evento) vez.passos.push({ k: evento, cartas: [] });
    if (g.ph === 1 && (cego || (evento === 'morto' && a.k === 'jogo'))) vez.maos.push({ morto: true, cartas: g.h[p].slice() });
    const passos = a.k === 'ver' ? [{ k: 'ver', cartas: [] }] : vez.passos.slice(feitos);
    momentos.push({ g: G.clone(g), p, passos, cartas: passos.flatMap((passo) => passo.cartas), vez });
    if (a.k === 'desc' || g.over) {
      vez.mesa ??= g.m.map((jogos) => jogos.map((m) => G.meldCards(m)));
      vez.fim = indice;
      vez.escolhas = enxuga(vez);
      vezes.push(vez);
      vez = null;
    }
  });
  for (const vez of vezes) vez.parada = vez.jogou === null ? vez.fim + 1 : vez.fim;
  return { vezes, momentos, g };
}
