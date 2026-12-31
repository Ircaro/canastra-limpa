import { button, el } from '../dom';
import { createTable } from '../table';
import { paradas, refaz, vezNoMomento } from './replay.js';
import { visao } from './visao.js';

const NAIPE = ['♠', '♥', '♦', '♣'];
const VALOR = [0, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function telaRevisao({ G, P, nomes, mao, fecha }) {
  const { vezes, momentos } = refaz(G, P, mao);
  const { carta, regra, mesa } = visao(G);
  const ultimo = momentos.length - 1;
  const texto = (c) => VALOR[G.R[c]] + NAIPE[G.S[c]];
  const arruma = (cartas) => cartas.slice().sort((a, b) => G.S[a] - G.S[b] || G.R[a] - G.R[b]);
  const escreve = (cartas) => cartas.map(texto).join(' ');
  const resume = (cartas) => (cartas.length > 6 ? `${escreve(cartas.slice(0, 5))} e mais ${cartas.length - 5}` : escreve(cartas));
  const secao = (titulo, ...filhos) => el('section', '', el('h3', '', titulo), ...filhos);
  const pontos = (n) => (n <= 8 ? 'quase igual' : `cerca de ${n} pontos a menos`);
  const ligado = (b, sim) => {
    b.setAttribute('aria-pressed', String(sim));
    return b;
  };

  let quem = 1;
  let so = false;
  let outros = false;
  let painel = null;
  let k = paradas(vezes, quem, so).pop()?.parada ?? ultimo;
  let avisaMesa = () => undefined;

  function passo(p) {
    if (p.k === 'cava') return `Comprou ${escreve(p.cartas)} do monte`;
    if (p.k === 'lixo') return `Pegou o lixo: ${escreve(arruma(p.cartas))}`;
    if (p.k === 'morto') return 'Pegou o morto';
    if (p.k === 'bateu') return 'Bateu';
    if (p.k === 'ver') return 'Olhou as cartas do morto';
    if (p.k === 'desc') return `Jogou ${escreve(p.cartas)} no lixo${p.voltou ? '. A abertura não fechou os pontos, e os jogos voltaram para a mão' : ''}`;
    return p.em ? `Encaixou ${escreve(arruma(p.cartas))} em ${escreve(p.em)}` : `Baixou ${escreve(arruma(p.cartas))}`;
  }

  function curto(p, aberto) {
    if (p.k === 'cava') return aberto ? `comprou ${escreve(p.cartas)} do monte` : 'comprou do monte';
    if (p.k === 'lixo') return `pegou o lixo (${resume(arruma(p.cartas))})`;
    if (p.k === 'jogo') return `${p.em ? 'encaixou' : 'baixou'} ${resume(arruma(p.cartas))}`;
    const frase = passo(p);
    return frase[0].toLowerCase() + frase.slice(1);
  }

  const paradaDe = () => vezes.find((vez) => vez.p === quem && vez.parada === k) ?? null;

  function frase() {
    const agora = momentos[k];
    if (!agora.vez) return `Cartas distribuídas. ${nomes[agora.p]} ${agora.p ? 'começa' : 'começou'}.`;
    const aberto = outros || agora.p === quem;
    const vez = paradaDe();
    const fim = k === ultimo && agora.g.bat < 0 ? ' O monte acabou.' : '';
    if (vez && vez.jogou !== null) {
      const antes = vez.passos.filter((p) => p.k !== 'desc').map((p) => curto(p, true));
      return `${nomes[quem]} vai jogar ${texto(vez.jogou)} no lixo${vez.sobraram.length ? ' e ficou com jogo na mão (azul)' : ''}. Antes, ${antes.length > 3 ? `${antes[0]} e fez mais ${antes.length - 1} jogadas` : antes.join(', ')}.`;
    }
    return `${nomes[agora.p]} ${agora.passos.map((p) => curto(p, aberto)).join(', ')}.${fim}`;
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
    if (m.tipo === 'estraga') return 'Não quis passar do 8: o jogo ainda podia ficar limpo com o duque voltando ao lugar.';
    if (m.tipo === 'conta') return m.perda <= 8 ? 'Nas contas dele, dava quase no mesmo.' : `Nas contas dele, rendia cerca de ${m.perda} pontos a menos.`;
    return 'Na conta rápida rendia menos, e ele nem chegou a comparar.';
  }

  const alvoDe = (vez, a) => (a.i < 0 ? null : vez.mesa[vez.p & 1][a.i]);

  function sobrou(vez) {
    const grupos = new Map();
    for (const item of vez.sobraram) {
      const razao = vez.p ? porque(item.motivo) : '';
      if (!grupos.has(razao)) grupos.set(razao, []);
      grupos.get(razao).push(item);
    }
    return [...grupos].map(([razao, itens]) =>
      el('div', 'rev-sobrou', razao ? el('p', '', razao) : null, el('ul', '', ...itens.map((item) => el('li', item.limpo ? 'limpo' : '', opcao(item.a, alvoDe(vez, item.a)))))),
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
      ...vez.sobraram.map((item) => `Não fez: ${opcao(item.a, alvoDe(vez, item.a))}. ${vez.p ? porque(item.motivo) : ''}`.trim()),
      `Código: ${JSON.stringify({ ini: mao.ini, st: mao.st, vul: mao.vul, jog: mao.jog.slice(0, vez.fim + 1).join(' ') })}`,
    ].join('\n');
  }

  function copia(vez) {
    const b = button('Copiar esta vez', 'button secondary', () => {
      navigator.clipboard.writeText(resumo(vez)).then(
        () => (b.textContent = 'Copiado'),
        () => (b.textContent = 'Não deu para copiar'),
      );
    });
    return b;
  }

  function fechaPainel() {
    painel?.remove();
    painel = null;
  }

  function abrePainel(vez) {
    fechaPainel();
    const comparou = vez.escolhas.map((escolha) =>
      el('ul', '', ...escolha.opcoes.map((o, n) => el('li', n ? '' : 'escolhida', el('span', '', opcao(o.a, o.em)), el('span', '', n ? pontos(o.perda) : 'escolheu esta')))),
    );
    painel = el(
      'div',
      'modal-backdrop',
      el(
        'div',
        'modal rules-modal rev-painel',
        el('div', 'modal-head', el('h2', '', `Vez ${vez.n} de ${nomes[vez.p]}`), button('Fechar', 'button ghost small', fechaPainel)),
        el(
          'div',
          'rules rev-corpo',
          secao('Cabia na mesa e ficou na mão', ...(vez.sobraram.length ? sobrou(vez) : [el('p', 'muted', 'Nada: tudo o que dava para baixar foi baixado.')])),
          secao('O que fez', el('ol', '', ...vez.passos.map((p) => el('li', '', passo(p))))),
          comparou.length ? el('details', 'treino-est rev-contas', el('summary', '', 'Outras opções que o bot comparou'), ...comparou) : null,
          el('div', 'actions', copia(vez)),
        ),
      ),
    );
    const fundo = painel;
    fundo.addEventListener('click', (evento) => {
      if (evento.target === fundo) fechaPainel();
    });
    tela.append(fundo);
  }

  function pinta(raiz) {
    const marca = (cartas, classe, onde = '') => {
      for (const c of cartas) raiz.querySelector(`${onde} .card[data-id="${c}"]`)?.classList.add(classe);
    };
    const vez = paradaDe();
    const agora = momentos[k];
    marca(vez ? vez.usadas : agora.passos.some((p) => p.k === 'cava') && agora.p !== quem ? [] : agora.cartas, 'rev-agora');
    if (!vez || vez.jogou === null) return;
    const duques = agora.g.h[quem].filter((c) => G.R[c] === 2);
    marca(vez.sobraram.flatMap((item) => (item.a.c.includes(item.a.m.w) ? [...item.a.c, ...duques] : item.a.c)), 'dica', '.hand');
    marca([vez.jogou], 'rev-vai', '.hand');
  }

  const controle = {
    seat: quem,
    names: nomes,
    bots: [false, true, true, true],
    spectator: true,
    view() {
      const { g } = momentos[k];
      return {
        ...mesa(g),
        seat: 0,
        rules: regra(mao.regras),
        hand: [],
        revealed: g.h.map((cartas, p) => (p === quem || outros ? cartas.map(carta) : null)),
        lixoTop: null,
        turn: g.over ? -1 : g.turn,
        phase: g.ph === 1 ? 'jogar' : 'comprar',
        starter: mao.st,
        handNumber: mao.n ?? 1,
        scores: mao.pl ?? [0, 0],
        history: [],
        winner: null,
        log: [],
        actions: 0,
      };
    },
    act: () => ({ ok: false, error: '' }),
    nextHand() {},
    subscribe(aviso) {
      avisaMesa = aviso;
    },
    dispose() {},
  };

  const topo = el('div', 'rev-topo');
  const lista = el('div', 'rev-outros');
  const palco = el('div', 'rev-palco');
  const conta = el('p', 'rev-frase');
  conta.setAttribute('aria-live', 'polite');
  const barra = el('input', 'rev-barra');
  barra.type = 'range';
  barra.min = '0';
  barra.max = String(ultimo);
  barra.setAttribute('aria-label', 'Momento da mão');
  barra.addEventListener('input', () => vai(Number(barra.value)));
  const passa = el('div', 'rev-passa');
  const chaves = el('div', 'rev-chaves');
  const tela = el('div', 'rev', topo, lista, palco, el('div', 'rev-pe', conta, barra, passa, chaves));
  tela.setAttribute('role', 'dialog');
  tela.setAttribute('aria-label', 'O jogo dos bots');

  function vai(n) {
    k = Math.min(ultimo, Math.max(0, n));
    mostra();
  }

  function mostra() {
    const pontosDeParada = paradas(vezes, quem, so).map((vez) => vez.parada);
    const antes = pontosDeParada.filter((n) => n < k).pop();
    const depois = pontosDeParada.find((n) => n > k);
    const vez = vezNoMomento(vezes, quem, k);
    const total = vezes.filter((v) => v.p === quem).length;
    const icone = (simbolo, nome, acao, parado) => {
      const b = button(simbolo, 'button secondary small', acao, parado);
      b.setAttribute('aria-label', nome);
      b.title = nome;
      return b;
    };
    topo.replaceChildren(
      el(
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
      ),
      button('Fechar', 'button ghost small', fecha),
    );
    lista.hidden = !outros;
    lista.replaceChildren(
      ...(outros
        ? [1, 2, 3].map((d) => {
            const p = (quem + d) & 3;
            const cartas = arruma(momentos[k].g.h[p]);
            const fila = el('div', 'rev-cartas', el('b', '', `${nomes[p]} ${cartas.length}`), ...cartas.map((c) => el('span', `rev-carta${G.S[c] === 1 || G.S[c] === 2 ? ' vermelha' : ''}`, texto(c))));
            return el('div', `rev-mao ${d === 2 ? 'nossa' : 'deles'}`, fila);
          })
        : []),
    );
    conta.textContent = frase();
    barra.value = String(k);
    passa.replaceChildren(
      icone('«', `Vez anterior de ${nomes[quem]}`, () => vai(antes), antes === undefined),
      icone('‹', 'Jogada anterior', () => vai(k - 1), k === 0),
      el('b', '', vez ? `Vez ${vez.n}/${total}` : 'Sem vez'),
      icone('›', 'Próxima jogada', () => vai(k + 1), k === ultimo),
      icone('»', `Próxima vez de ${nomes[quem]}`, () => vai(depois), depois === undefined),
    );
    const semSobra = so && !pontosDeParada.length;
    chaves.replaceChildren(
      ligado(
        button('Cartas dos outros', `button small ${outros ? 'primary' : 'secondary'}`, () => {
          outros = !outros;
          mostra();
        }),
        outros,
      ),
      ligado(
        button(semSobra ? 'Nada ficou na mão' : 'Só com jogo na mão', `button small ${so ? 'primary' : 'secondary'}`, () => {
          so = !so;
          const alvos = so ? paradas(vezes, quem, true).map((v) => v.parada) : [];
          if (alvos.length) k = alvos.filter((n) => n <= k).pop() ?? alvos[0];
          mostra();
        }),
        so,
      ),
      button('Por quê?', 'button secondary small', () => abrePainel(vez), !vez),
    );
    avisaMesa(false);
  }

  function tecla(evento) {
    if (evento.key === 'Escape') {
      evento.stopImmediatePropagation();
      if (painel) fechaPainel();
      else fecha();
    } else if (!painel && evento.target !== barra && (evento.key === 'ArrowLeft' || evento.key === 'ArrowRight')) {
      evento.preventDefault();
      vai(k + (evento.key === 'ArrowLeft' ? -1 : 1));
    }
  }

  const ui = createTable(controle, {
    onMenu() {},
    onRules() {},
    onRestart() {},
    review: { seat: () => quem, teams: ['dupla Você e Duda', 'dupla Beto e Caio'], paint: pinta },
  });
  palco.append(ui.root);
  document.body.append(tela);
  document.addEventListener('keydown', tecla, true);
  ui.mounted(false);
  mostra();

  return {
    desmonta() {
      document.removeEventListener('keydown', tecla, true);
      ui.dispose();
      tela.remove();
    },
  };
}
