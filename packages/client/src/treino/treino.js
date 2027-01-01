// Partida contra bots com dica, histórico das suas jogadas e estratégias.
// Só existe aqui: a partida online não usa nada desta pasta.
import { eventPause, explainSequence, semCanastraLimpa } from '@canastra/shared';
import { button, el } from '../dom';
import { createTable } from '../table';
import { ESTNOTA, ESTRATEGIAS } from './estrategias.js';
import { Engine } from '@canastra/shared/src/motor/motor.js';
import { PESOS } from '@canastra/shared/src/motor/pesos.js';
import { codigo } from './replay.js';
import { telaRevisao } from './revisao.js';
import { visao } from './visao.js';
import './treino.css';

const G=Engine(),P={...G.P0,...PESOS},{S,R}=G;
const SU=['♠','♥','♦','♣'],NS=['espadas','copas','ouros','paus'],RK=[0,'A','2','3','4','5','6','7','8','9','10','J','Q','K'],NM=['Você','Beto','Duda','Caio'];
const tx=c=>RK[R[c]]+SU[S[c]],lst=a=>a.map(tx).join(' ');
const sortH=h=>h.slice().sort((a,b)=>S[a]-S[b]||R[a]-R[b]);
const KEY='canastra-limpa:treino',HK='canastra-limpa:treino-historico',PAUSA={compra:1000,jogo:1000,desc:1000};
const load=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
let X=null,hist=load(HK)||[],undo=[],an=null,tip=null,timer=0,seq=0,pula=null,pausaAte=0,msg='',mesa=null;
const PADRAO={meta:2000,vulneravel:true};
const novo=(pl,st,n=1,regras=X?.regras??PADRAO)=>{const g=G.deal(Math.random,st,regras.vulneravel&&regras.meta?pl:null);return{g,pl,st,n,regras,log:[],acts:0,res:null,dec:[],id:Date.now().toString(36),
  ini:{h:g.h.map(x=>x.slice()),mortos:g.mortos.map(x=>x.slice()),cava:g.cava.slice()},jog:[],pensou:{},ant:X?.res&&X.jog?daMao(X):X?.ant}}; // ini + jog = histórico completo da mão
const daMao=x=>({ini:x.ini,jog:x.jog,st:x.st,vul:x.g.vul,pensou:x.pensou,regras:x.regras,n:x.n,pl:x.pl.map((v,t)=>v-(x.res?.teams[t].total??0))});
const sorteia=()=>Math.floor(Math.random()*4);
const save=()=>store(KEY,X);
// ---- pensador em segundo plano ----
let pensadores=[];
function pensador(){
  const w=new Worker(new URL('./pensador.js',import.meta.url),{type:'module'}),espera=new Map();let n=0;
  w.onmessage=({data})=>{espera.get(data.id)?.(data.r);espera.delete(data.id)};pensadores.push(w);
  return(g,o)=>new Promise(res=>{espera.set(++n,res);w.postMessage({id:n,g,P,o})})}
let pensaBot,pensaEu;
const same=(x,y)=>x.k===y.k&&(x.k==='desc'?x.c%52===y.c%52:x.k==='jogo'?x.i===y.i&&x.c.length===y.c.length&&x.c.every(q=>y.c.some(z=>z%52===q%52)):true);
// ---- textos ----
const nome=a=>a.k==='ver'?'Ver as cartas':a.k==='cava'?'Comprar do monte':a.k==='lixo'?'Pegar o lixo':a.k==='desc'?'Descartar '+tx(a.c):(a.i<0?'Baixar ':'Encaixar ')+lst(sortH(a.c));
const tipoC=m=>m.b===1000?'canastra de Ás a Ás (1000)':m.b===500?'canastra de Ás a Rei (500)':m.clean?'canastra limpa (200)':'canastra suja (100)';
function porque(g,a){
  const h=g.h[g.turn],t=g.turn&1,opp=g.m[1-t],o=[];
  if(g.ph===2){
    const n=g.lixo.length,f=g.lixo.filter(c=>g.m[t].some(m=>G.build(m,[c])));
    if(a.k==='lixo')return `Você ainda não viu o morto, então pode levar o lixo junto. São ${n} ${n===1?'carta':'cartas'}`+(f.length?`, e ${lst(sortH(f))} já ${f.length===1?'encaixa':'encaixam'} nos seus jogos.`:' para formar jogos.');
    if(a.k==='cava')return 'Uma carta a mais, de graça: dá mais chance de formar jogos.'+(n?' O lixo que ficou rende menos que uma carta nova.':'');
    return g.cava.length+11*g.mortos.length<8?`O monte só tem ${g.cava.length} ${g.cava.length===1?'carta':'cartas'}. Comprar agora apressa o fim da mão.`:'Carta a mais agora não ajuda, e o que sobra na mão desconta pontos se alguém bater.'}
  if(a.k==='lixo'||a.k==='cava'){
    if(!g.lixo.length)return'O lixo está vazio.';if(!G.canLixo(g))return'Com 1 carta na mão, só dá para pegar lixo de 1 carta se as duas encaixarem e você ficar sem cartas.';
    const y=G.clone(g);G.act(y,{k:'lixo'});const us=new Set();for(let i=0;i<9;i++){const b=G.bestPlay(y,P);if(!b)break;b.c.forEach(c=>g.lixo.includes(c)&&us.add(c));if(b.c.length===y.h[y.turn].length)break;G.act(y,b)}
    const q=[...us];
    if(a.k==='lixo'){o.push(q.length?`Do lixo, você já consegue usar ${lst(sortH(q))}.`:'Nada desce agora, mas essas cartas combinam com a sua mão.');
      const f=g.lixo.filter(c=>opp.some(m=>G.build(m,[c])));if(f.length)o.push(`De quebra, tira ${lst(sortH(f))} dos adversários.`);else if(g.lixo.length>4)o.push('São muitas cartas para formar jogos.')}
    else{o.push(q.length?`Do lixo você só usaria ${lst(sortH(q))}`+(g.lixo.length>q.length?`, e ficaria com mais ${g.lixo.length-q.length} na mão.`:', e uma carta nova tende a render mais.'):'Nada do lixo desce agora, e essas cartas pesariam na mão.');o.push('Quem pega o lixo também mostra a todos o que tem.')}
    return o.join(' ')}
  if(a.k==='jogo'){
    const m=a.m||G.build(a.i<0?null:g.m[t][a.i],a.c),b=a.i<0?null:g.m[t][a.i],du=a.c.some(c=>R[c]===2)&&!m.clean;
    if(G.precisa(g,t)){const v=G.somaP(g.m[t])-(b?b.pts:0)+m.pts;o.push(v>=g.min[t]?`Abre a dupla: soma ${v} pontos, e vocês precisam de ${g.min[t]}.`:`Vocês estão vulneráveis e precisam abrir com ${g.min[t]} pontos nesta vez. Com esta, somam ${v}; continue baixando antes de descartar.`)}
    if(a.c.length===h.length)o.push(g.mortos.length?'Você bate e pega o morto na hora.':'Você bate e fecha a rodada, com mais 100 pontos.');
    if(b&&!b.clean&&m.clean)o.push('O duque volta ao lugar dele e o jogo fica limpo.');
    if(m.b>(b?b.b:0))o.push('Fecha '+tipoC(m)+'.');
    else if(m.len<7)o.push(`O jogo fica com ${m.len} cartas; faltam ${7-m.len} para a canastra.`);
    else if(!o.length)o.push('Soma pontos numa canastra que já está pronta.');
    if(du)o.push(m.fix?'Usa um duque do mesmo naipe, então ainda dá para limpar. Só não passe do 8 antes disso.':'Gasta um duque e o jogo fica sujo, mas aqui a troca compensa.');
    return o.join(' ')}
  if(G.precisa(g,t))o.push(g.m[t].length?`Atenção: a abertura não chegou a ${g.min[t]}, então os jogos voltam para a mão.`:`Vocês estão vulneráveis, e abrir com ${g.min[t]} pontos agora não dá ou não compensa.`);
  const c=a.c,viz=h.filter(x=>x!==c&&S[x]===S[c]&&R[x]!==2&&Math.min(Math.abs(R[x]-R[c]),R[c]===1||R[x]===1?Math.abs((R[x]===1?14:R[x])-(R[c]===1?14:R[c])):99)<=2&&R[x]!==R[c]);
  if(h.some(x=>x!==c&&x%52===c%52))o.push('Você tem outra igual.');else if(R[c]===2)o.push('Descartar duque é raro, mas aqui é o que menos custa.');else if(!viz.length)o.push('Ela não combina com nada na sua mão.');else o.push(`Ela ainda combina com ${lst(viz.filter((x,i)=>viz.findIndex(y=>y%52===x%52)===i))}, mas as outras fariam mais falta.`);
  o.push(opp.some(m=>G.build(m,[c]))?'Cuidado: ela encaixa num jogo deles. Mesmo assim, foi a que menos custou nas simulações.':opp.length?'E não encaixa em nenhum jogo deles.':'');
  const nx=g.h[(g.turn+1)&3].length,q=NM[(g.turn+1)&3];
  if(nx===1&&!g.lixo.length)o.push(`${q} está com 1 carta e o lixo vai ficar com 1: ele não pode pegar.`);
  else if(nx<=2&&g.lixo.length){const ruim=g.lixo.filter(x=>!opp.some(m=>G.build(m,[x]))).length;o.push(ruim?`${q} está com ${nx}. Se pegar o lixo, leva junto ${ruim} ${ruim===1?'carta que não encaixa nos jogos deles':'cartas que não encaixam nos jogos deles'}, e fica mais longe de bater.`:`${q} está com ${nx} e o lixo todo encaixa nos jogos deles, então cuidado com a batida.`)}
  return o.join(' ')}
const TG={lixo_demais:['Compra','Pega o lixo quando o monte rendia mais','Antes de pegar, veja se alguma carta entra num jogo na hora. Se nenhuma entra e o lixo é pequeno, o monte rende o mesmo sem mostrar seu jogo.'],
lixo_medo:['Compra','Deixa passar lixo que valia a pena','Olhe o lixo inteiro, não só a carta de cima: duas ou três cartas que encaixam já costumam pagar o resto.'],
duque_cedo:['Duque','Gasta o duque cedo demais','Guarde o duque para fechar canastra ou bater. Sujar jogo pequeno perde os 200 da limpa.'],
duque_preso:['Duque','Segura o duque quando era hora de usar','Se o duque fecha canastra ou leva ao morto, use.'],
baixou:['Baixar','Baixa no jogo que rendia menos','Antes de baixar, veja se a mesma carta não rende mais em outro jogo da mesa, como fechar uma canastra.'],
segurou:['Baixar','Segura jogos que podiam descer','Carta na mão desconta pontos e atrasa o morto. Se encaixa limpo, em geral desça.'],
desc_adv:['Descarte','Descarta carta que encaixa nos jogos deles','Antes de descartar, olhe as pontas de cada jogo adversário.'],
desc_quebra:['Descarte','Quebra combinações da própria mão','Descarte primeiro a carta sem vizinha do mesmo naipe.'],
cego:['Morto','Não aproveita a compra extra do morto','Ao pegar o morto, antes de ver as cartas, pegue o lixo se ele tiver 3 cartas ou mais. Senão, compre mais uma do monte.'],
desc:['Descarte','Escolhe descartes que rendem menos','Prefira cartas repetidas ou com vizinhas que já saíram.']};
function tag(g,a,b){const du=x=>x.k==='jogo'&&x.c.some(c=>R[c]===2);
  if(g.ph===2)return'cego';
  if(a.k==='lixo')return'lixo_demais';if(a.k==='cava')return'lixo_medo';
  if(a.k==='jogo')return du(a)&&!du(b)?'duque_cedo':du(b)&&!du(a)?'duque_preso':'baixou';
  if(b.k==='jogo')return du(b)?'duque_preso':'segurou';
  if(g.m[1].some(m=>G.build(m,[a.c])))return'desc_adv';
  return g.h[0].some(x=>x!==a.c&&S[x]===S[a.c]&&Math.abs(R[x]-R[a.c])===1)?'desc_quebra':'desc'}
const regrasDe=regras=>['Lixo aberto, só sequência, sem trinca.','Só se bate sem descartar. A batida final pede canastra limpa.','O primeiro morto de cada dupla é livre. O segundo pede canastra limpa.','Ao pegar o morto, antes de ver as cartas, dá para pegar o lixo ou comprar mais uma do monte. Depois de ver, não pode mais.','Com 1 carta na mão, só se pega lixo de 1 carta se as duas encaixarem nos jogos da dupla e você ficar sem cartas. Só para trocar, não vale.','Quem pega um lixo de 1 carta não pode descartar essa carta nem outra igual na mesma vez.','Duque do mesmo naipe pode voltar ao lugar e limpar o jogo, se ele não tiver chegado ao 9.','Se o monte acaba sem ninguém bater, as cartas na mão não descontam.','Limpa 200, suja 100, Ás a Rei ou 2 a Ás 500, Ás a Ás 1000. Com duque de curinga, sempre 100.',...(regras.vulneravel&&regras.meta?['Vulnerável: a dupla com 1000 pontos ou mais precisa somar 75 pontos em cartas na primeira baixada da mão. Se descartar sem chegar lá, os jogos voltam e o mínimo sobe 15.']:[]),'Batida 100. Dupla sem morto perde 100.',regras.meta?`A partida vai até ${regras.meta}.`:'A partida é de uma mão só.'];

// ---- estado do motor no formato que a mesa entende ----
const {carta,idJogo,regra,mesa:naMesa}=visao(G);
const acabou=x=>x.g.over&&Math.max(...x.pl)>=(x.regras.meta||-Infinity)&&x.pl[0]!==x.pl[1];
function view(){
  const g=X.g,fimP=acabou(X);
  const top=g.turn===0&&g.ph&&g.vt>=0?g.vt:null;
  return{...naMesa(g),seat:0,rules:regra(X.regras),hand:g.h[0].map(carta),revealed:g.over?g.h.map(h=>h.map(carta)):null,lixoTop:top,
    phase:g.over?(fimP?'fimDePartida':'fimDeMao'):g.ph===1?'jogar':'comprar',starter:X.st,handNumber:X.n,scores:X.pl.slice(),history:X.res?[X.res]:[],winner:fimP?(X.pl[0]>X.pl[1]?0:1):null,log:X.log.slice(),actions:X.acts}}
const nota=e=>{X.log.push(e);X.log=X.log.slice(-12);X.acts++};
function fecha(){ // fim da rodada: soma os pontos uma vez só
  if(X.res)return;const g=X.g,s=G.score(g);
  X.res={hand:X.n,batida:g.bat<0?null:g.bat,teams:s.map((q,t)=>{const k=b=>g.m[t].filter(m=>m.b===b).length;return{cartas:q.mesa,canastrasLimpas:k(200),canastrasSujas:k(100),canastroes:k(500),canastroesReais:k(1000),bonusCanastras:q.can,batida:q.bat,mao:q.mao,morto:q.mor,total:q.tot}})};
  X.pl=[X.pl[0]+s[0].tot,X.pl[1]+s[1].tot]}
function aplica(p,a){
  const g=X.g;if(X.jog)X.jog.push(p+codigo(a));const cego=g.ph===2,n0=g.mortos.length,lx=g.lixo.slice(),k0=X.acts,mi=g.min.slice(),ev=G.act(g,a);
  if(a.k==='ver'){msg=p?msg:'Você olhou o morto. Baixe jogos ou descarte.';return ev}
  if(a.k==='cava')nota({seat:p,type:'comprar'});else if(a.k==='lixo')nota({seat:p,type:'pegarLixo',count:lx.length});
  else if(a.k==='desc'){if(g.min[p&1]>mi[p&1])nota({seat:p,type:'vulneravel',minimo:g.min[p&1]});nota({seat:p,type:'descartar',card:carta(a.c)})}
  else nota({seat:p,type:a.i<0?'baixar':'adicionar',meld:idJogo(p&1,a.i<0?g.m[p&1].length-1:a.i),count:a.c.length});
  if(ev==='morto')nota({seat:p,type:'morto'});else if(ev==='bateu')nota({seat:p,type:'bater'});
  else if(g.mortos.length<n0||g.over)nota({seat:null,type:'monteVazio'});
  msg=(p?NM[p]:'Você')+' '+(a.k==='cava'?(cego?'comprou mais uma do monte, sem ver o morto':'comprou do monte'):a.k==='lixo'?`pegou o lixo: ${lst(sortH(lx).slice(0,8))}${lx.length>8?` e mais ${lx.length-8}`:''}`:a.k==='desc'?'jogou '+tx(a.c)+' no lixo':(a.i<0?'baixou ':'encaixou ')+lst(sortH(a.c)))+(ev==='morto'?' e pegou o morto':ev==='bateu'?' e bateu!':'')+'.';
  if(g.over)fecha();
  const pausa=eventPause({log:X.log,monte:g.cava,rules:regra(X.regras)},X.acts-k0);if(pausa)pausaAte=Math.max(performance.now(),pausaAte)+pausa;
  return ev}
// ---- suas jogadas ----
function analisa(){const g=G.clone(X.g);an={g,r:null,p:null};const me=an;an.p=pensaEu(g,{worlds:1500,ms:1500,max:4}).then(r=>me.r=r)}
function anota(a){ // compara o que você fez com a melhor jogada, sem travar o jogo
  const A=an,x=X,d={ph:X.g.nt+'-'+X.g.ph,k:a.k,dica:!!tip,perda:0};if(!A)return;x.dec.push(d);
  A.p.then(async()=>{let r=A.r,me=r.list.find(q=>same(q.a,a)),b=r.list[0];
    if(!me){r=await pensaEu(A.g,{worlds:600,ms:700,cands:[a,b.a]});me=r.list.find(q=>same(q.a,a));b=r.list.find(q=>same(q.a,b.a))||r.list[0]}
    if(!me||r.n<20)return;d.perda=Math.max(0,Math.round(b.adj-me.adj));
    if(d.perda>=25){d.tag=tag(A.g,a,b.a);d.fez=nome(a);d.era=nome(b.a);d.t=(A.g.nt>>2)+1}
    if(X===x)save()})}
function jogar(a){
  anota(a);tip=null;fechaDica();
  if(a.k==='jogo')undo.push(JSON.stringify([X.g,X.log,X.acts,msg,X.jog]));else undo=[];
  if(aplica(0,a)==='morto')undo=[];
  muda()}
const nao=error=>({ok:false,error});
function act(q){
  const g=X.g;if(g.over)return nao('A mão já terminou');if(g.turn)return nao('Aguarde a sua vez.');
  if(q.type==='comprar'){if(g.ph===1)return nao('Você já comprou nesta vez.');jogar({k:'cava'});return{ok:true}}
  if(q.type==='pegarLixo'){if(g.ph===1)return nao('Você já comprou nesta vez.');if(!g.lixo.length)return nao('O lixo está vazio.');
    if(!G.canLixo(g))return nao('Com 1 carta na mão, só dá para pegar lixo de 1 carta se as duas encaixarem e você ficar sem cartas.');jogar({k:'lixo'});return{ok:true}}
  if(g.ph===2)return nao('Escolha primeiro: pegar o lixo, comprar mais uma ou ver as cartas.');
  if(!g.ph)return nao('Compre uma carta antes de jogar.');
  if(q.type==='descartar'){if(g.h[0].length<2)return nao('Não vale bater descartando a última carta.');
    if(!G.canDisc(g,q.card))return nao('Você pegou só essa carta do lixo, então não pode descartar ela nem outra igual nesta vez.');jogar({k:'desc',c:q.card});return{ok:true}}
  const i=q.type==='adicionar'?q.meld-1:-1,c=q.cards.slice(),m=G.tryPlay(g,i,c);
  if(m){jogar({k:'jogo',i,c,m});return{ok:true}}
  const old=i<0?null:g.m[0][i];
  if(!G.build(old,c))return nao(explainSequence([...(old?G.meldCards(old):[]),...c].map(carta),old?NS[old.s]:null));
  if(G.precisa(g,0)&&g.h[0].length-c.length<2)return nao(`Vulnerável: a dupla precisa abrir com ${g.min[0]} pontos antes de ficar sem cartas.`);
  const ms=g.m[0].slice(),novo=G.build(old,c);if(i<0)ms.push(novo);else ms[i]=novo;
  return nao(G.canBat(g,0,ms)?'Você ficaria com uma carta que não pode descartar. Guarde mais uma.':semCanastraLimpa(g.mortos.length))}
function desfaz(){if(!undo.length)return;const [g,log,acts,m,jog]=JSON.parse(undo.pop());X.g=g;X.jog=jog;X.log=log;X.acts=acts;msg='Jogada desfeita.';const i=X.dec.map(d=>d.k).lastIndexOf('jogo');if(i>=0)X.dec.splice(i,1);tip=null;fechaDica();muda()}
// ---- dica ----
const dica=el('div','treino-dica');dica.hidden=true;
function fechaDica(){dica.hidden=true}
async function pedeDica(){
  if(!dica.hidden){fechaDica();return}const A=an;if(!A)return;
  dica.style.bottom=(innerHeight-(document.querySelector('.dock')?.getBoundingClientRect().top??innerHeight)+8)+'px';
  dica.replaceChildren(el('b','','Simulando partidas...'));dica.hidden=false;await A.p;if(A!==an)return;
  const L=A.r.list,a=L[0].a;tip=a;
  dica.replaceChildren(el('b','',nome(a)),el('p','',porque(A.g,a)),...(L.length>1?[el('ul','',...L.slice(1,4).map(q=>{const d=Math.round(L[0].adj-q.adj);return el('li','',el('span','',nome(q.a)),el('span','',d<8?'quase igual':`cerca de ${d} pontos a menos`))}))]:[]),
    el('div','actions',button('Fazer isso','button primary',()=>jogar(a)),button('Fechar','button secondary',fechaDica)));
  avisa()}
function olha(){if(X.g.turn===0&&X.g.ph===2)jogar({k:'ver'})}
function faixa(){ // linha acima da sua mão: o que aconteceu, desfazer e dica
  const g=X.g,my=g.turn===0&&!g.over,vez=my&&!g.ph?(G.canLixo(g)?' Sua vez: monte ou lixo?':' Sua vez: compre do monte.'):'';
  if(my&&g.ph===2){ // morto na mão, ainda virado
    const b=[g.lixo.length?button(`Pegar o lixo (${g.lixo.length})`,'button secondary small',()=>jogar({k:'lixo'})):null,g.cava.length?button('Comprar mais uma','button secondary small',()=>jogar({k:'cava'})):null,button('Ver as cartas','button secondary small',olha),button('Dica','button primary small',pedeDica)];
    const c=el('div','treino-faixa treino-cego',el('p','','Você pegou o morto. Antes de ver as cartas, escolha:'),el('div','treino-opcoes',...b));c.addEventListener('click',ev=>ev.stopPropagation());return c}
  const e=el('div','treino-faixa',el('p','',(msg+vez).trim()),button('Desfazer','button secondary small',desfaz,!undo.length),button('Dica','button primary small',pedeDica,!my));
  e.addEventListener('click',ev=>ev.stopPropagation());return e}
// ---- andamento ----
const ouve=[];const avisa=()=>ouve.forEach(f=>f());
function muda(){save();avisa();anda()}
function anda(){
  clearTimeout(timer);pula=null;an=null;const g=X.g,my=++seq;if(g.over)return void setTimeout(registra,2600);
  if(g.turn===0)return analisa();
  const p=g.turn,ini=Math.max(performance.now(),pausaAte);
  pensaBot(G.clone(g),{worlds:900,ms:900,max:5}).then(r=>{if(my!==seq)return;r.list[0]={...r.list[0],a:G.completa(g,r.list[0].a,P)};
    const k=r.list[0].a.k,ate=k==='ver'?0:ini+(k==='desc'?PAUSA.desc:k==='jogo'?PAUSA.jogo:PAUSA.compra);
    const faz=()=>{if(my!==seq)return;clearTimeout(timer);pula=null;if(X.jog&&r.list.length>1)(X.pensou??={})[X.jog.length]=r.list.map(q=>[codigo(q.a),Math.round(q.adj)]);aplica(p,r.list[0].a);muda()};
    pula=()=>{if(performance.now()>=pausaAte)faz()};timer=setTimeout(faz,Math.max(0,ate-performance.now()))})}
function registra(){const x=X;if(!x.res||hist.some(h=>h.id===x.id))return;
  const rec={id:x.id,quando:new Date().toISOString(),nos:x.res.teams[0].total,eles:x.res.teams[1].total,dec:x.dec.map(d=>({...d})),...(x.jog?{st:x.st,vul:x.g.vul,placar:x.pl.slice(),bat:x.g.bat,ini:JSON.stringify(x.ini),jog:x.jog.join(' ')}:{})};hist.push(rec);hist=hist.slice(-120);store(HK,hist)}
function licao(){const er=X.dec.filter(d=>d.tag&&!d.dica).sort((a,b)=>b.perda-a.perda).slice(0,3);
  return el('div','rules',X.ini&&X.jog?el('div','actions',button('Ver o jogo dos bots','button secondary',()=>revisa(daMao(X)))):null,el('section','',el('h3','','O que mais custou nesta mão'),er.length?el('ul','',...er.map(d=>el('li','',`Vez ${d.t}: você fez "${d.fez}". "${d.era}" rendia cerca de ${d.perda} pontos a mais.`))):el('p','muted','Nenhum erro grande nas jogadas que você fez sem dica.')))}
// ---- menu: meu jogo, estratégias e regras ----
let fundo=null;const fechaMenu=()=>{fundo?.remove();fundo=null};
let revisao=null;
function fechaRevisao(){if(!revisao)return;revisao.desmonta();revisao=null}
function revisa(mao,volta){
  fechaMenu();fechaRevisao();fechaDica();const parou=!X.g.over&&X.g.turn!==0;if(parou){clearTimeout(timer);seq++;pula=null}
  revisao=telaRevisao({G,P,nomes:NM,mao:{regras:PADRAO,...mao},fecha(){fechaRevisao();if(parou)anda();volta?.()}})}
function menu(qual){
  fechaMenu();const corpo=el('div','rules'),sec=(h,...c)=>el('section','',h?el('h3','',h):null,...c);
  if(qual==='Meu jogo'){
    const ds=hist.flatMap(h=>h.dec).concat(hist.some(h=>h.id===X.id)?[]:X.dec).filter(d=>!d.dica),by={};for(const d of ds)if(d.tag&&TG[d.tag]){const b=by[d.tag]=by[d.tag]||{n:0,p:0};b.n++;b.p+=d.perda}
    const L=Object.entries(by).sort((a,b)=>b[1].p-a[1].p).slice(0,4),mx=L.length?L[0][1].p:1,ok=ds.length?Math.round(100*ds.filter(d=>!d.tag).length/ds.length):0,w=hist.filter(h=>h.nos>h.eles).length;
    corpo.append(el('p','',ds.length?`${hist.length} ${hist.length===1?'mão completa':'mãos completas'}, ${w} ${w===1?'vencida':'vencidas'}. Em ${ok}% das jogadas sem dica você escolheu a melhor opção ou algo muito perto dela.`:'Jogue algumas mãos sem pedir dica. Seus padrões aparecem aqui.'));
    if(L.length){corpo.append(sec('Onde você mais perde pontos',...L.map(([k,b])=>{const u=el('u');u.style.width=Math.max(6,100*b.p/mx)+'%';return el('div','treino-barra',el('span','',TG[k][1]),el('b','',b.n+'x'),el('i','',u))})),sec('Treine isto primeiro',el('p','',TG[L[0][0]][2]+(hist.length<5?' Ainda são poucas mãos: o padrão fica mais confiável depois de umas 5.':''))))}
    if(X.ant)corpo.append(sec('Última mão',el('div','actions',button('Ver o jogo dos bots','button secondary',()=>revisa(X.ant,()=>menu('Meu jogo'))))));
  }else if(qual==='Estratégias'){const E=ESTRATEGIAS;corpo.append(el('p','muted','Toque numa linha para abrir.'));
    for(const g of ['Comprar','Baixar e duque','Descartar','Morto e batida','Como os bots pensam'])corpo.append(sec(g,...E.filter(e=>e.g===g).map(e=>el('details','treino-est',el('summary','',e.t),el('p','',e.p),e.n?el('p','treino-num',e.n):null))));corpo.append(el('p','muted',ESTNOTA))}
  else{corpo.append(el('ul','',...regrasDe(X.regras).map(x=>el('li','',x))));let certeza=false;const z=button('Recomeçar a partida','button secondary',()=>{if(!certeza){certeza=true;z.textContent='Toque de novo para zerar o placar';return}fechaMenu();comeca(novo([0,0],sorteia()))});corpo.append(el('div','actions',z))}
  corpo.append(el('div','actions',button('Sair da partida','button secondary',()=>{fechaMenu();sair()})));
  const abas=el('div','segmented treino-abas',...['Meu jogo','Estratégias','Regras'].map(n=>{const b=button(n,'segment',()=>menu(n));b.setAttribute('aria-checked',String(n===qual));b.setAttribute('role','radio');return b}));
  fundo=el('div','modal-backdrop treino-fundo',el('div','modal rules-modal',el('div','modal-head',abas,button('Fechar','button ghost small',fechaMenu)),corpo));
  fundo.addEventListener('click',e=>{if(e.target===fundo)fechaMenu()});document.body.append(fundo)}
// ---- montagem ----
const controle={seat:0,names:NM,bots:[false,true,true,true],view,act,nextHand(){registra();comeca(novo(X.pl,(X.st+1)&3,X.n+1),true)},subscribe:f=>ouve.push(f),dispose(){}};
function comeca(x,mesmaMesa){
  X=x;undo=[];tip=null;msg='';pausaAte=performance.now()+(X.acts?0:900);fechaDica();
  if(!mesmaMesa||!mesa){ouve.length=0;mesa=createTable(controle,{onMenu:()=>menu('Meu jogo'),onRules:()=>menu('Regras'),onRestart:()=>{registra();comeca(novo([0,0],sorteia()))},dockTop:faixa,endExtra:licao,handHidden:()=>X.g.turn===0&&X.g.ph===2,tipIds:()=>tip&&tip.c!==undefined?[].concat(tip.c):[]});
    mostra(mesa);mesa.mounted(!X.acts)}else avisa();
  save();anda()}
const toque=e=>{if(pula&&e.target.closest?.('.felt')&&!e.target.closest('.pile,.hud,button'))pula()};
const tecla=e=>{if(e.key==='Escape')fechaMenu()};
let mostra=()=>{},sair=()=>{};
const salva=()=>{const x=load(KEY);return x&&x.g&&x.pl?{...x,regras:x.regras??PADRAO}:null};
/** Existe uma partida contra bots parada no meio? */
export function partidaSalva(){const x=salva();return !!x&&!acabou(x)}
export function textoRegras(regras){return el('div','rules',el('ul','',...regrasDe(regras).map(x=>el('li','',x))))}
/** Abre a partida contra bots. Com `continua`, retoma a que estava salva. `aoMostrar` recebe a mesa pronta; `aoSair` volta ao menu. */
export function abreTreino({regras,continua,aoMostrar,aoSair}){
  fechaTreino();mostra=ui=>aoMostrar(ui);sair=()=>{fechaTreino();aoSair()};
  pensaBot=pensador();pensaEu=pensador();mesa=null;document.body.append(dica);
  document.addEventListener('click',toque);document.addEventListener('keydown',tecla);
  const x=continua?salva():null;comeca(x||novo([0,0],sorteia(),1,{meta:regras.meta,vulneravel:regras.vulneravel}))}
export function fechaTreino(){
  seq++;clearTimeout(timer);pula=null;an=null;mesa=null;ouve.length=0;fechaRevisao();fechaMenu();dica.remove();
  for(const w of pensadores)w.terminate();pensadores=[];
  document.removeEventListener('click',toque);document.removeEventListener('keydown',tecla)}
