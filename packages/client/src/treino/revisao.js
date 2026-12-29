import { button, el } from '../dom';
import { refaz } from './replay.js';

const NAIPE = ['♠', '♥', '♦', '♣'];
const VALOR = [0, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function telaRevisao({ G, P, nomes, mao, fecha }) {
  const { vezes } = refaz(G, P, mao);
  const texto = (c) => VALOR[G.R[c]] + NAIPE[G.S[c]];
  const arruma = (cartas) => cartas.slice().sort((a, b) => G.S[a] - G.S[b] || G.R[a] - G.R[b]);
  const escreve = (cartas) => cartas.map(texto).join(' ');
  const temLimpo = (vez) => vez.sobraram.length > 0;
  let quem = 1;
  let so = false;
  let atual = null;

  const cartas = (lista, marca = () => '') =>
    el('div', 'rev-cartas', ...lista.map((c) => el('span', `rev-carta${G.S[c] === 1 || G.S[c] === 2 ? ' vermelha' : ''} ${marca(c)}`.trim(), texto(c))));
  const secao = (titulo, ...filhos) => el('section', '', el('h3', '', titulo), ...filhos);
  const pontos = (n) => (n <= 8 ? 'quase igual' : `cerca de ${n} pontos a menos`);

  function passo(p) {
    if (p.k === 'cava') return `Comprou ${escreve(p.cartas)} do monte`;
    if (p.k === 'lixo') return `Pegou o lixo: ${escreve(arruma(p.cartas))}`;
    if (p.k === 'morto') return 'Pegou o morto';
    if (p.k === 'bateu') return 'Bateu';
    if (p.k === 'desc') return `Jogou ${escreve(p.cartas)} no lixo${p.voltou ? '. A abertura não fechou os pontos, e os jogos voltaram para a mão' : ''}`;
    return p.em ? `Encaixou ${escreve(arruma(p.cartas))} em ${escreve(p.em)}` : `Baixou ${escreve(arruma(p.cartas))}`;
  }

  function opcao(a, em) {
    if (a.k === 'cava') return 'Comprar do monte';
    if (a.k === 'lixo') return 'Pegar o lixo';
    if (a.k === 'ver') return 'Ver as cartas do morto';
    if (a.k === 'desc') return `Descartar ${texto(a.c)}`;
    return `${a.i < 0 ? 'Baixar' : 'Encaixar'} ${escreve(arruma(a.c))}${em ? ` em ${escreve(em)}` : ''}`;
  }

  function porque(m) {
    if (m.tipo === 'abertura') return `A dupla estava vulnerável, e com isso ele não chegava aos ${m.minimo} pontos nesta vez.`;
    if (m.tipo === 'duque') return 'Guardou o duque: ainda havia muita carta para comprar.';
    if (m.tipo === 'espera') return 'Esperou mais uma volta para tentar fechar a canastra limpa.';
    if (m.tipo === 'conta') return m.perda <= 8 ? 'Nas contas dele, dava quase no mesmo.' : `Nas contas dele, rendia cerca de ${m.perda} pontos a menos.`;
    return 'Na conta rápida rendia menos, e ele nem chegou a comparar.';
  }

  function sobrou(vez) {
    const grupos = new Map();
    for (const item of vez.sobraram) {
      const razao = vez.p ? porque(item.motivo) : '';
      if (!grupos.has(razao)) grupos.set(razao, []);
      grupos.get(razao).push(item);
    }
    return [...grupos].map(([razao, itens]) =>
      el(
        'div',
        'rev-sobrou',
        razao ? el('p', '', razao) : null,
        el('ul', '', ...itens.map((item) => el('li', item.limpo ? 'limpo' : '', opcao(item.a, item.a.i < 0 ? null : vez.mesa[vez.p & 1][item.a.i])))),
      ),
    );
  }

  function resumo(vez) {
    const time = vez.p & 1;
    const jogos = (t) => vez.mesa[t].map(escreve).join(' | ') || 'nenhum';
    return [
      `Canastra Limpa, vez ${vez.n} de ${nomes[vez.p]}`,
      ...vez.maos.map((m) => `${m.morto ? 'Mão com o morto' : 'Mão depois de comprar'}: ${escreve(arruma(m.cartas))}`),
      `O que fez: ${vez.passos.map(passo).join('; ')}`,
      `Jogos da dupla: ${jogos(time)}`,
      `Jogos da outra dupla: ${jogos(1 - time)}`,
      `Lixo no começo da vez: ${escreve(vez.lixo) || 'vazio'}`,
      `Monte: ${vez.monte}, mortos: ${vez.mortos}, cartas nas mãos: ${vez.cartas.map((n, i) => `${nomes[i]} ${n}`).join(', ')}`,
      ...vez.sobraram.map((item) => `Não fez: ${opcao(item.a, item.a.i < 0 ? null : vez.mesa[time][item.a.i])}. ${vez.p ? porque(item.motivo) : ''}`.trim()),
      `Código: ${JSON.stringify({ ini: mao.ini, st: mao.st, vul: mao.vul, jog: mao.jog.slice(0, vez.fim + 1).join(' ') })}`,
    ].join('\n');
  }

  const corpo = el('div', 'rules rev-corpo');
  const topo = el('div', 'rev-topo');
  const caixa = el('div', 'modal rules-modal rev-modal', topo, corpo);
  const fundo = el('div', 'modal-backdrop treino-fundo', caixa);
  fundo.addEventListener('click', (evento) => {
    if (evento.target === fundo) fecha();
  });

  function copia(vez) {
    const b = button('Copiar esta vez', 'button secondary', () => {
      navigator.clipboard.writeText(resumo(vez)).then(
        () => (b.textContent = 'Copiado'),
        () => (b.textContent = 'Não deu para copiar'),
      );
    });
    return b;
  }

  function mostra() {
    const dele = vezes.filter((vez) => vez.p === quem);
    const lista = so ? dele.filter(temLimpo) : dele;
    if (!lista.includes(atual)) atual = lista.find((vez) => atual && vez.indice >= atual.indice) ?? lista[lista.length - 1] ?? null;
    const i = lista.indexOf(atual);
    const anda = (n) => () => {
      atual = lista[i + n];
      mostra();
    };
    const abas = el(
      'div',
      'segmented rev-abas',
      ...[1, 2, 3, 0].map((p) => {
        const b = button(nomes[p], 'segment', () => {
          quem = p;
          mostra();
        });
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(p === quem));
        return b;
      }),
    );
    const filtro = button('Só quando ficou jogo na mão', `button small ${so ? 'primary' : 'secondary'}`, () => {
      so = !so;
      mostra();
    });
    filtro.setAttribute('aria-pressed', String(so));
    topo.replaceChildren(
      el('div', 'modal-head', el('h2', '', 'O jogo dos bots'), button('Fechar', 'button ghost small', fecha)),
      abas,
      el(
        'div',
        'rev-passa',
        button('Anterior', 'button secondary small', anda(-1), i <= 0),
        el('b', '', atual ? `Vez ${atual.n}/${dele.length}` : 'Nenhuma'),
        button('Próxima', 'button secondary small', anda(1), i < 0 || i >= lista.length - 1),
      ),
      filtro,
    );
    if (!atual) {
      corpo.replaceChildren(el('p', '', so ? `${nomes[quem]} não deixou de baixar nada que cabia na mesa.` : `${nomes[quem]} não chegou a jogar nesta mão.`));
      return;
    }
    const vez = atual;
    const time = vez.p & 1;
    const marca = (c) => (vez.usadas.includes(c) ? 'baixou' : vez.jogou === c ? 'jogou' : '');
    const jogos = (t) => (vez.mesa[t].length ? vez.mesa[t].map((jogo) => cartas(jogo, (c) => (t === time && vez.usadas.includes(c) ? 'baixou' : ''))) : [el('p', 'muted', 'Nenhum jogo na mesa.')]);
    corpo.replaceChildren(
      ...vez.maos.map((m) => secao(`${m.morto ? 'Mão com o morto' : 'Mão depois de comprar'} (${m.cartas.length})`, cartas(arruma(m.cartas), marca))),
      el('p', 'rev-legenda', el('span', 'baixou', 'baixou nesta vez'), el('span', 'jogou', 'jogou no lixo')),
      secao('O que fez', el('ol', '', ...vez.passos.map((p) => el('li', '', passo(p))))),
      secao('Cabia na mesa e ficou na mão', ...(vez.sobraram.length ? sobrou(vez) : [el('p', 'muted', 'Nada: tudo o que dava para baixar foi baixado.')])),
      ...(vez.escolhas.length
        ? [
            el(
              'details',
              'treino-est rev-contas',
              el('summary', '', 'Outras opções que o bot comparou'),
              ...vez.escolhas.map((escolha) =>
                el('ul', '', ...escolha.opcoes.map((o, n) => el('li', n ? '' : 'escolhida', el('span', '', opcao(o.a, o.em)), el('span', '', n ? pontos(o.perda) : 'escolheu esta')))),
              ),
            ),
          ]
        : []),
      secao(vez.p === 0 ? 'Jogos da sua dupla' : 'Jogos da dupla dele', ...jogos(time)),
      secao(vez.p === 0 ? 'Jogos da outra dupla' : time ? 'Jogos da sua dupla' : 'Jogos da outra dupla', ...jogos(1 - time)),
      secao(`Lixo no começo da vez (${vez.lixo.length})`, vez.lixo.length ? cartas(vez.lixo) : el('p', 'muted', 'Vazio.')),
      el('p', 'muted', `Monte com ${vez.monte} cartas. Na mão: ${vez.cartas.map((n, p) => `${nomes[p]} ${n}`).join(', ')}.`),
      el('div', 'actions', copia(vez)),
    );
  }

  mostra();
  return fundo;
}
