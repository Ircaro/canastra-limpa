import { el } from './dom';
import { ESTRATEGIAS } from './treino/estrategias.js';

const RESUMO: [string, string][] = [
  ['Corra para o primeiro morto.', 'É o que mais separa quem ganha de quem perde.'],
  ['Não entregue lixo grande.', 'E, quando sobrar um lixo grande para você, pegue.'],
  ['Desça o que já está limpo.', 'Jogo limpo parado na mão não ajuda nem o parceiro.'],
  ['Guarde o duque.', 'Ele serve para bater, pegar o morto ou fechar canastra.'],
  ['Dê uma volta antes de sujar.', 'O parceiro pode ter a carta que falta.'],
  ['Olhe os jogos deles antes de descartar.', 'Carta que encaixa para eles é presente.'],
  ['Perto do fim, esvazie a mão.', 'Se alguém bater, carta parada desconta, e duque parado também.'],
];

const DESCARTE: { cartas: string[]; nome: string; motivo: string }[] = [
  { cartas: ['K♥'], nome: 'Quase morta', motivo: 'Já existe um igual no jogo de vocês, e só falta uma dama de copas no baralho.' },
  { cartas: ['8♣'], nome: 'Repetida', motivo: 'Dois oitos iguais não entram na mesma sequência. Fique com um só.' },
  { cartas: ['K♠'], nome: 'Sozinha na ponta', motivo: 'Sem dama nem ás de espadas, tem pouca saída.' },
  { cartas: ['8♣'], nome: 'Sozinha do meio', motivo: 'O outro oito ainda pode virar jogo pelos dois lados.' },
  { cartas: ['7♥', '9♥'], nome: 'Par com buraco', motivo: 'Só o 8 completa o meio.' },
  { cartas: ['4♦', '5♦'], nome: 'Par colado', motivo: 'Serve o 3 ou o 6. Segure o quanto der.' },
  { cartas: ['6♠'], nome: 'Encaixa no jogo deles', motivo: 'Parece sobra, mas completa o 3-4-5 deles.' },
  { cartas: ['2♣'], nome: 'Duque', motivo: 'A carta mais valiosa da mão.' },
];

const PESSOAS: [string, string][] = [
  ['Guarde o que cada um pega do lixo', 'Quem pega uma dama e um rei quer o valete ou o ás. Enquanto essas cartas não descerem, não jogue as vizinhas para ele.'],
  ['Leia o descarte do parceiro', 'O que ele joga fora mostra o naipe que não interessa. O que ele pega mostra onde ajudar.'],
  ['Conte os duques', 'São oito no baralho todo. Se quase todos já apareceram, um jogo com buraco dificilmente será salvo.'],
  ['Conte as cartas que faltam', 'Cada carta existe duas vezes. Se as duas já saíram, pare de esperar por ela.'],
  ['Olhe quantas cartas o próximo tem', 'Com uma ou duas na mão e canastra limpa na mesa, ele pode bater. Aí a segurança vem antes do seu jogo.'],
];

const GRUPOS = ['Morto e batida', 'Comprar', 'Baixar e duque', 'Descartar'];

function chip(texto: string): HTMLElement {
  return el('span', `est-carta${/[♥♦]/.test(texto) ? ' vermelha' : ''}`, texto);
}

function section(title: string, ...children: (HTMLElement | null)[]): HTMLElement {
  return el('section', '', el('h3', '', title), ...children);
}

export function strategyContent(): HTMLElement {
  return el(
    'div',
    'rules est',
    el('p', '', 'O que os testes com os bots ensinaram e dá para usar numa mesa com pessoas.'),
    section('Para levar na cabeça', el('ol', 'est-resumo', ...RESUMO.map(([regra, motivo]) => el('li', '', el('b', '', regra), ' ', el('span', '', motivo))))),
    section(
      'O que jogar no lixo primeiro',
      el('p', '', 'Exemplo: vocês têm J♥ Q♥ K♥ na mesa, e eles têm 3♠ 4♠ 5♠. De cima para baixo, da melhor carta para jogar até a pior:'),
      el(
        'ol',
        'est-descarte',
        ...DESCARTE.map(({ cartas, nome, motivo }) => el('li', '', el('span', 'est-cartas', ...cartas.map(chip)), el('span', '', el('b', '', nome), el('small', '', motivo)))),
      ),
    ),
    ...GRUPOS.map((grupo) =>
      section(
        grupo,
        ...ESTRATEGIAS.filter((item) => item.g === grupo).map((item) =>
          el('details', 'treino-est', el('summary', '', item.t), el('p', '', item.p), el('p', item.n ? 'treino-num' : 'est-sem', item.n ?? 'Raciocínio, sem medição.')),
        ),
      ),
    ),
    section(
      'Jogando com pessoas',
      el('p', 'est-sem', 'Estas são dicas de mesa. Não foram medidas com os bots.'),
      ...PESSOAS.map(([titulo, texto]) => el('details', 'treino-est', el('summary', '', titulo), el('p', '', texto))),
    ),
    section(
      'De onde vêm os números',
      el('p', '', 'De milhares de mãos simuladas, quase sempre comparando as opções com as mesmas cartas. Os adversários eram bots, então com pessoas os valores podem mudar. Use como direção, não como conta exata.'),
      el('p', '', 'Valem para as regras dos testes: duplas, lixo aberto, só os 2 como coringa e duque que limpa até o 8. Se a sua mesa joga diferente, adapte.'),
    ),
  );
}
