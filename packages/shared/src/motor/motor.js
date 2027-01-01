// Motor dos bots novos: regras da família + estratégia.
// Na partida contra bots, ele conduz o jogo. Nas salas online, só escolhe a jogada (ver ponte.js); quem valida é o game.ts.
export function Engine(){
let LAM=null; // força de cada pista (ver PISTAS); null = sorteio igual para todos
const S=[],R=[],PT=[];
for(let c=0;c<104;c++){const k=c%52,r=k%13+1;S[c]=k/13|0;R[c]=r;PT[c]=r===1?15:(r===2||r>7)?10:5}
const bit=p=>1<<p;
function bonus(len,clean,lo){if(len<7)return 0;if(!clean)return 100;if(len===14)return 1000;if(len===13)return 500;return 200}
// Um jogo: s naipe, n[pos]=carta natural (1=Ás baixo ... 14=Ás alto), w=duque curinga (-1 se não tem)
function finish(s,n,mask,w){
  let lo=1,hi=14,cnt=0;while(lo<15&&!(mask&bit(lo)))lo++;while(hi>0&&!(mask&bit(hi)))hi--;
  if(lo>hi)return null;
  for(let i=lo;i<=hi;i++)if(mask&bit(i))cnt++;
  const maxN=hi,gaps=hi-lo+1-cnt;let wp=0;
  if(gaps>1||(gaps===1&&w<0))return null;
  if(w>=0){
    if(gaps===1){for(let i=lo;i<=hi;i++)if(!(mask&bit(i)))wp=i}
    else if(S[w]===s?lo>1:(hi===14&&lo>1)){lo--;wp=lo}
    else if(hi<14){hi++;wp=hi}
    else if(lo>1){lo--;wp=lo}
    else return null;
  }
  const len=hi-lo+1,clean=w<0;
  let pts=w>=0?10:0;for(let i=1;i<15;i++)if(mask&bit(i))pts+=PT[n[i]];
  const fix=w>=0&&S[w]===s&&!(mask&4)&&maxN<9; // duque do próprio naipe que ainda pode voltar ao lugar
  return{s,n,mask,w,wp,lo,hi,len,clean,fix,pts,b:bonus(len,clean,lo)};
}
function build(m,cards){
  let s=m?m.s:-1;const nat=[],ac=[],tw=[];
  for(const c of cards){if(R[c]===2)tw.push(c);else{if(s<0)s=S[c];if(S[c]!==s)return null;R[c]===1?ac.push(c):nat.push(c)}}
  if(s<0||ac.length>2)return null;
  const n0=m?m.n.slice():Array(15).fill(-1);let k0=m?m.mask:0;
  for(const c of nat){const p=R[c];if(k0&bit(p))return null;k0|=bit(p);n0[p]=c}
  let fw=-1;if(m&&m.w>=0){if(m.fix)tw.push(m.w);else fw=m.w}
  if(k0&4&&n0[2]>=0){tw.push(n0[2]);n0[2]=-1;k0&=~4} // duque natural também pode sair do lugar e virar curinga
  if(tw.length>2)return null;
  let best=null,bs=-1;
  for(let t=-1;t<tw.length;t++){ // t = índice do duque que fica natural
    let k1=k0,w=fw,ok=true;const own=t>=0;
    if(own){if(S[tw[t]]!==s||(k1&4))continue;k1|=4}
    for(let i=0;i<tw.length;i++)if(i!==t){if(w>=0){ok=false;break}w=tw[i]}
    if(!ok)continue;
    const opts=ac.length===2?[3]:ac.length===1?[1,2]:[0];
    for(const o of opts){
      let k=k1;const n=n0.slice();if(own)n[2]=tw[t];
      if(o&1){if(k&2)continue;k|=2;n[1]=ac[0]}
      if(o&2){if(k&bit(14))continue;k|=bit(14);n[14]=ac[o===3?1:0]}
      const g=finish(s,n,k,w);
      if(g&&g.len>=3){const v=(g.clean?5000:0)+g.b+g.len;if(v>bs){bs=v;best=g}}
    }
  }
  return best;
}
function meldCards(m){const a=[];for(let i=m.lo;i<=m.hi;i++)a.push(i===m.wp?m.w:m.n[i]);return a}
function shuffle(a,rnd){for(let i=a.length-1;i>0;i--){const j=rnd()*(i+1)|0,t=a[i];a[i]=a[j];a[j]=t}return a}
function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function deal(rnd,start,pl){
  const d=shuffle([...Array(104).keys()],rnd),h=[];for(let p=0;p<4;p++)h.push(d.splice(0,11));
  const mortos=[d.splice(0,11),d.splice(0,11)];
  return{h,mortos,cava:d,lixo:[],m:[[],[]],took:[0,0],turn:start,ph:0,over:false,bat:-1,known:[[],[],[],[]],nt:0,ev:[],vul:[0,1].map(t=>!!pl&&pl[t]>=1000),ab:[false,false],min:[75,75]};
}
function clone(g){return{h:g.h.map(x=>x.slice()),mortos:g.mortos.map(x=>x.slice()),cava:g.cava.slice(),lixo:g.lixo.slice(),m:g.m.map(x=>x.slice()),took:g.took.slice(),turn:g.turn,ph:g.ph,over:g.over,bat:g.bat,known:g.known.map(x=>x.slice()),nt:g.nt,vt:g.vt,livre:g.livre,ev:g.ev?g.ev.slice():null,vul:g.vul,ab:g.ab&&g.ab.slice(),min:g.min&&g.min.slice(),vis:g.vis}}
const hasClean=ms=>ms.some(m=>m.clean&&m.len>=7);
function canBat(g,t,ms){return g.mortos.length&&!g.took[t]?true:hasClean(ms)}
// vulnerável (1000+): a primeira baixada da dupla na mão precisa somar g.min pontos em cartas na mesma vez
const somaP=ms=>{let v=0;for(const m of ms)v+=m.pts;return v};
function precisa(g,t){return !!g.vul&&g.vul[t]&&!g.ab[t]&&somaP(g.m[t])<g.min[t]}
function saiComLixo(g){
  const x=Object.assign({},g,{h:g.h.slice(),vt:g.lixo[0]}),a=g.lixo[0],b=g.h[g.turn][0];x.h[g.turn]=[b,a];
  return g.m[g.turn&1].some((_,i)=>tryPlay(x,i,[a])||tryPlay(x,i,[b])||tryPlay(x,i,[a,b]))}
function canLixo(g){return g.lixo.length>1||(g.lixo.length===1&&(g.h[g.turn].length>1||saiComLixo(g)))}
function canDisc(g,c){return c%52!==g.vt%52&&(g.h[g.turn].length>1||(!!g.livre&&canBat(g,g.turn&1,g.m[g.turn&1])))}
function setMeld(ms,i,m){const a=ms.slice();if(i<0)a.push(m);else a[i]=m;return a}
// devolve o jogo resultante ou null; err() explica
function tryPlay(g,i,cards){
  const t=g.turn&1,ms=g.m[t],m=build(i<0?null:ms[i],cards);if(!m)return null;
  const L=g.h[g.turn].length-cards.length;if(L>=2)return g.vt>=0&&!g.h[g.turn].some(c=>c%52!==g.vt%52&&!cards.includes(c))?null:m;
  const a=setMeld(ms,i,m);if(precisa(g,t)&&somaP(a)<g.min[t])return null;if((L===0||g.livre)&&!canBat(g,t,a))return null;
  if(L===0)return m;
  if(g.livre)return g.h[g.turn].find(c=>!cards.includes(c))%52!==g.vt%52?m:null;
  const last=g.h[g.turn].find(c=>!cards.includes(c));
  return a.some((x,k)=>{const y=build(x,[last]);return y&&canBat(g,t,setMeld(a,k,y))})?m:null;
}
function without(h,cards){return h.filter(c=>!cards.includes(c))}
// ação: {k:'cava'} {k:'lixo'} {k:'jogo',i,c:[...]} {k:'desc',c}
function act(g,a){
  const p=g.turn,t=p&1;
  if(a.k==='ver')g.ph=1; // olhou as cartas do morto: não pode mais comprar
  else if(a.k==='cava'){if(g.ev&&g.ph!==2&&g.lixo.length&&canLixo(g))g.ev.push([p,1,g.lixo.slice()]);g.vt=-1;g.h[p].push(g.cava.pop());g.ph=1;if(!g.cava.length&&g.mortos.length)g.cava=g.mortos.shift()}
  else if(a.k==='lixo'){if(g.ev&&g.ph!==2)g.ev.push([p,0,g.lixo.slice()]);g.vt=g.lixo.length===1?g.lixo[0]:-1;for(const c of g.lixo){g.h[p].push(c);g.known[p].push(c)}g.lixo=[];g.ph=1}
  else if(a.k==='jogo'){
    const m=a.m||build(a.i<0?null:g.m[t][a.i],a.c);
    g.m[t]=setMeld(g.m[t],a.i,m);g.h[p]=without(g.h[p],a.c);g.known[p]=without(g.known[p],a.c);
    if(g.vul&&g.vul[t]&&!g.ab[t]&&somaP(g.m[t])>=g.min[t])g.ab[t]=true;
    if(!g.h[p].length){if(g.mortos.length){g.h[p]=g.mortos.shift();g.took[t]++;g.ph=g.livre?1:2;return 'morto'}g.over=true;g.bat=t;return 'bateu'}
  }else{
    if(precisa(g,t)&&g.m[t].length){const v=g.m[t].flatMap(meldCards);g.m[t]=[];g.h[p].push(...v);g.known[p].push(...v);g.min[t]+=15;g.vis=null} // não abriu: jogos voltam
    g.h[p]=g.h[p].filter(c=>c!==a.c);g.known[p]=g.known[p].filter(c=>c!==a.c);g.lixo.push(a.c);if(g.ev)g.ev.push([p,2,[a.c]]);
    if(!g.h[p].length){if(g.mortos.length){g.h[p]=g.mortos.shift();g.took[t]++}else{g.over=true;g.bat=t;return 'bateu'}} // só com g.livre
    g.vis=g.vis?g.vis.slice():[null,null,null,null];g.vis[p]=g.m[t];g.vt=-1;g.turn=(p+1)&3;g.ph=0;g.nt++;
    if(!g.cava.length){if(g.mortos.length)g.cava=g.mortos.shift();else g.over=true}
  }
  return '';
}
function score(g){return[0,1].map(t=>{
  let mesa=0,can=0,mao=0;for(const m of g.m[t]){mesa+=m.pts;can+=m.b}
  if(!g.over||g.bat>=0)for(const p of[t,t+2])for(const c of g.h[p])mao-=PT[c];
  const bat=g.bat===t?100:0,mor=g.took[t]?0:-100;return{mesa,can,mao,bat,mor,tot:mesa+can+mao+bat+mor}})}

// ---------- Estratégia ----------
const NAMES=['c3','c4','c5','c6','d3','d4','d5','d6','first','fix','adj','gap','two','lam','size','ext','morto','fim','oppfit','pile','unk','take','takeN','near','um','risco'];
const P0={c3:14,c4:34,c5:62,c6:105,d3:2,d4:10,d5:24,d6:46,first:60,fix:.5,adj:9,gap:5,two:38,lam:.25,size:1.5,ext:9,morto:90,fim:40,oppfit:.5,pile:1.5,unk:1,take:12,takeN:3,near:4,um:10,risco:8};
function stage(g){return Math.min(1,(g.cava.length+g.mortos.length*11)/28)}
function meldV(m,P,e,no){
  let v=m.pts+m.b;
  if(m.len<7){const c=P['c'+m.len]*(no?1+P.first/100:1),d=P['d'+m.len];v+=e*(m.clean?c:m.fix?d+(c-d)*P.fix:d)}
  else if(m.clean&&m.len<13)v+=e*[0,P.ext,P.ext*2.2,P.ext*4,P.ext*7,P.ext*12][m.len-7];
  return v}
function tableV(ms,P,e){const no=!hasClean(ms);let v=no?0:P.first*e;for(const m of ms)v+=meldV(m,P,e,no);return v}
function handV(h,P,e){
  const k=[0,0,0,0];let v=0;
  for(const c of h){v-=PT[c]*(P.lam+(1-P.lam)*(1-e))+P.size;if(R[c]===2)v+=P.two*e;else{const b=bit(R[c]);if(k[S[c]]&b)v-=2;k[S[c]]|=b;if(R[c]===1)k[S[c]]|=bit(14)}}
  if(h.length===2)v-=P.um*e;if(h.length<7)v+=P.near*(7-h.length)*e;
  let a=0,b=0;for(let s=0;s<4;s++){let x=k[s]&(k[s]>>1);while(x){a++;x&=x-1}x=k[s]&(k[s]>>2);while(x){b++;x&=x-1}}
  return v+e*(a*P.adj+b*P.gap)}
function plays(g){
  const p=g.turn,h=g.h[p],ms=g.m[p&1],out=[],tw=h.filter(c=>R[c]===2),seen=new Set();
  const add=(i,c)=>{let m=tryPlay(g,i,c);if(!m&&i<0&&c.length>3&&h.length-c.length<2){c=c.slice(0,-1);m=tryPlay(g,i,c)}
    if(m){const key=i+':'+c.map(x=>x%52).sort().join();if(!seen.has(key)){seen.add(key);out.push({k:'jogo',i,c,m})}}};
  ms.forEach((m,i)=>{
    const so=h.filter(c=>S[c]===m.s&&R[c]!==2);
    for(const c of so)if(!(m.mask&bit(R[c]))||R[c]===1)add(i,[c]);
    if(m.w<0||m.fix)for(const w of tw){let x=build(m,[w]);if(!x)continue;add(i,[w]);
      const u=[w];for(let ch=true;ch;){ch=false;for(const c of so)if(!u.includes(c)){const y=build(x,[c]);if(y){x=y;u.push(c);ch=true}}}
      if(u.length>1)add(i,u)}
    else for(const w of tw)if(S[w]===m.s&&!(m.mask&4))add(i,[w]);
  });
  for(let s=0;s<4;s++){
    const at=Array(15).fill(-1);let k=0;for(const c of h)if(S[c]===s){const r=R[c];if(r===1&&at[1]>=0)at[14]=c;at[r]=c;k++}
    if(k<2)continue;if(at[1]>=0&&at[14]<0)at[14]=at[1];
    for(let a=1;a<=14;a++)if(at[a]>=0&&(a===1||at[a-1]<0)){let b=a;while(b<14&&at[b+1]>=0)b++;
      let run=at.slice(a,b+1);if(a===1&&b===14&&at[1]===at[14])run.pop();if(run.length>=3)add(-1,run)}
    if(tw.length)for(let a=1;a<13;a++)if(at[a]>=0){const r=[];let gap=0;for(let b=a;b<=14;b++){if(at[b]>=0){if(b!==2&&!r.includes(at[b]))r.push(at[b])}else if(gap++||r.length===0)break}
      if(r.length>=2){for(const w of tw){add(-1,r.concat(w));if(r.length>2)add(-1,r.slice(0,2).concat(w))}}}
  }
  return out;
}
function playGain(g,a,P,e,base){
  const p=g.turn,t=p&1,h=without(g.h[p],a.c),ms=setMeld(g.m[t],a.i,a.m);
  let v=tableV(ms,P,e)-base.t+handV(h,P,e)-base.h;
  if(!h.length||(g.livre&&h.length===1&&canBat(g,t,ms))){if(g.mortos.length)v+=(g.took[t]?P.morto*.6:100+P.morto);else{let o=0;for(const q of[(p+1)&3,(p+3)&3])o+=g.h[q].length*8.5;v+=100+o-g.h[(p+2)&3].length*8.5-P.fim*e}}
  return v}
// abertura do vulnerável: só começa a baixar se der para chegar ao mínimo nesta vez
function abre(g,P){
  const p=g.turn,t=p&1,x={h:g.h.slice(),mortos:g.mortos,cava:g.cava,lixo:g.lixo,m:g.m.slice(),took:g.took,turn:p,livre:g.livre,vul:g.vul,ab:g.ab,min:g.min,vt:g.vt,known:g.known,vis:g.vis},e=stage(g),b0=tableV(g.m[t],P,e)+handV(g.h[p],P,e);let first=null;
  for(let i=0;i<12;i++){const base={t:tableV(x.m[t],P,e),h:handV(x.h[p],P,e)},s0=somaP(x.m[t]);let b=null,bv=-1e9;
    for(const a of plays(x)){a.v=playGain(x,a,P,e,base);const v=a.v+1.5*Math.min(somaP(setMeld(x.m[t],a.i,a.m))-s0,x.min[t]-s0);if(v>bv){bv=v;b=a}}
    if(!b)return null;first=first||b;x.m[t]=setMeld(x.m[t],b.i,b.m);x.h[p]=without(x.h[p],b.c);
    if(somaP(x.m[t])>=x.min[t]){const v=x.h[p].length?tableV(x.m[t],P,e)+handV(x.h[p],P,e)-b0:999;return g.m[t].length||v>-15?first:null}}
  return null}
// depois desta jogada, a dupla vulnerável ainda chega ao mínimo nesta mesma vez?
function chega(g,a,P){
  const p=g.turn,t=p&1,x=Object.assign({},g,{h:g.h.slice(),m:g.m.slice()});x.m[t]=setMeld(g.m[t],a.i,a.m);x.h[p]=without(g.h[p],a.c);
  return somaP(x.m[t])>=g.min[t]||!!abre(x,P)}
// com muita carta por vir e a mão ainda cheia, o duque fica guardado: nem de curinga, nem preso num 2-3-4 novo
function segura(g,a){
  if(g.cava.length+11*g.mortos.length<=20||g.h[g.turn].length-a.c.length<=3)return false;
  const m=a.m;return (m.w>=0&&a.c.includes(m.w))||(a.i<0&&m.len<5&&a.c.some(c=>R[c]===2))}
// encaixe limpo de carta natural num jogo já limpo (ou que limpa o jogo): em regra, desce
function proximoBate(g){
  const o=(g.turn+1)&3,t=o&1;return g.h[o].length<=2&&!(g.mortos.length&&!g.took[t])&&hasClean(g.m[t])}
function espera(g,a){
  const p=g.turn,q=(p+2)&3,t=p&1,w=a.m.w,b=a.i<0?null:g.m[t][a.i];
  if(w<0||!a.c.includes(w)||(b&&b.w>=0)||g.cava.length+11*g.mortos.length<4||proximoBate(g))return false;
  let x=b||build(null,a.c.filter(c=>c!==w));if(!x||x.w>=0)return false;
  for(let mais=true;mais;){mais=false;for(const c of g.h[p])if(R[c]!==2&&S[c]===x.s&&!meldCards(x).includes(c)){const y=build(x,[c]);if(y&&y.w<0){x=y;mais=true}}}
  const antes=b&&g.vis&&g.vis[q]?g.vis[q][a.i]:null,sn=seenCount(g,p);
  if(x.len<5)return false;
  const fora=g.cava.length+11*g.mortos.length+g.h.reduce((v,h,o)=>v+(o===p?0:h.length),0);let semCarta=1;
  for(const pos of[x.lo-1,x.hi+1]){
    if(pos<1||pos>14)continue;const c=x.s*13+(pos===14?1:pos)-1,igual=y=>y%52===c;
    if(g.known[q].some(igual))return true;if(antes&&build(antes,[c]))continue;
    let n=sn[c];for(const o of[(p+1)&3,(p+3)&3])n+=g.known[o].filter(igual).length;
    semCarta*=(1-g.h[q].length/fora)**Math.max(0,2-n)}
  return x.len>=7?semCarta<1:1-semCarta>=.15}
const calma=(g,P)=>!!P.calma&&(g.took[g.turn&1]>0||g.h[g.turn].length>10||!g.h[g.turn].some(c=>R[c]===2));
function guarda(g,P){
  const p=g.turn,t=p&1,h=g.h[p];
  if(!P.junta||h.length<5||g.cava.length+11*g.mortos.length<6||precisa(g,t)||proximoBate(g))return null;
  let r=null,sn=null;const meio=calma(g,P);
  for(const m of g.m[t]){
    if(m.w>=0||m.len>P.junta||(!meio&&m.lo>1&&m.hi<14))continue;
    for(const d of[-1,1]){
      const f=d<0?m.lo-1:m.hi+1;if(f<3||f>12)continue;
      const run=[];for(let r=f+d;r>=3&&r<=14;r+=d){const k=m.s*13+(r===14?1:r)-1,c=h.find(x=>x%52===k);if(c===undefined)break;run.push(c)}
      if(run.length<3||h.length-run.length<2)continue;
      const k=m.s*13+f-1;if(h.some(x=>x%52===k))continue;
      sn=sn||seenCount(g,p);if(sn[k]>=2)continue;
      r=r?r.concat(run):run}}
  return r}
const presa=(a,q)=>a.i<0&&a.c.some(c=>q.includes(c));
function completa(g,a,P){
  if(a.k!=='jogo'||a.c.some(c=>R[c]===2))return a;
  const t=g.turn&1,i=a.i<0?g.m[t].length:a.i,x=clone(g);let c=a.c,m=a.m,r=act(x,a);
  while(!r&&x.ph===1){
    const b=policy(x,P);if(b.k!=='jogo'||b.i!==i||b.c.some(q=>R[q]===2))break;
    const junto=tryPlay(g,a.i,c.concat(b.c));if(!junto||junto.w!==b.m.w||junto.len!==b.m.len)break;
    c=c.concat(b.c);m=junto;r=act(x,b)}
  return c===a.c?a:{k:'jogo',i:a.i,c,m}}
function estraga(g,a){
  if(a.i<0||g.cava.length+11*g.mortos.length<4||proximoBate(g))return false;
  const b=g.m[g.turn&1][a.i];if(!b.fix||a.m.w<0||a.m.fix)return false;
  const sn=seenCount(g,g.turn);
  for(let r=3;r<b.hi;r++)if(!(b.mask&bit(r))&&r>=b.lo)return sn[b.s*13+r-1]<2;
  return b.lo>1&&b.lo<4}
const limpo=a=>a.m.w<0&&!a.c.some(c=>R[c]===2);
function extra(a,P,e){return !limpo(a)?0:a.i>=0?(P.enc||0):(P.novo||0)*(a.m.len>3?1:.6)}
// alguma carta do lixo entra limpa num jogo (da mesa ou novo) agora?
function serve(g){const p=g.turn,y=Object.assign({},g,{h:g.h.slice(),vt:-1});y.h[p]=g.h[p].concat(g.lixo);return plays(y).some(a=>a.m.w<0&&a.c.some(c=>g.lixo.includes(c)))}
function bestPlay(g,P){
  if(precisa(g,g.turn&1))return abre(g,P);
  const e=stage(g),base={t:tableV(g.m[g.turn&1],P,e),h:handV(g.h[g.turn],P,e)};let b=null,bv=0;
  const must=g.h[g.turn].length<2&&!g.livre;if(must)bv=-1e9;
  const q=!must&&calma(g,P)?guarda(g,P):null;
  for(const a of plays(g)){if(q&&presa(a,q))continue;if(!must&&(estraga(g,a)||segura(g,a)||espera(g,a)))continue;a.v=playGain(g,a,P,e,base)+extra(a,P,e);if(a.v>bv){bv=a.v;b=a}}
  return b}
// Tenta esvaziar a mão inteira (bater) numa sequência de jogadas; devolve a primeira delas
function goOut(g,P){
  const p=g.turn,t=p&1,n=g.h[p].length;if(n>16||(!(g.mortos.length&&!g.took[t])&&!g.m[t].some(m=>m.clean&&m.len>4)))return null;
  const x={h:g.h.slice(),mortos:g.mortos,cava:g.cava,lixo:g.lixo,m:g.m.slice(),took:g.took,turn:p,livre:g.livre,vul:g.vul,ab:g.ab,min:g.min,vt:g.vt,known:g.known,vis:g.vis},e=stage(g),b0=tableV(g.m[t],P,e)+handV(g.h[p],P,e);let first=null;
  for(let i=0;i<12;i++){
    const base={t:tableV(x.m[t],P,e),h:handV(x.h[p],P,e)};let b=null,bv=-1e9;
    for(const a of plays(x)){a.v=playGain(x,a,P,e,base);const v=a.v+a.c.length*15;if(v>bv){bv=v;b=a}}
    if(!b)return null;first=first||b;x.m[t]=setMeld(x.m[t],b.i,b.m);x.h[p]=without(x.h[p],b.c);
    if(!x.h[p].length||(g.livre&&x.h[p].length===1&&canBat(x,t,x.m[t]))){let v=tableV(x.m[t],P,e)-b0;if(g.mortos.length)v+=(g.took[t]?P.morto*.6:100+P.morto);else{let o=0;for(const q of[(p+1)&3,(p+3)&3])o+=g.h[q].length*8.5;v+=100+o-g.h[(p+2)&3].length*8.5-P.fim*e}
      first.v=v;return v>0?first:null}}
  return null}
function seenCount(g,p){const n=new Uint8Array(52);for(const c of g.lixo)n[c%52]++;for(const c of g.h[p])n[c%52]++;for(const T of g.m)for(const m of T)for(const c of meldCards(m))n[c%52]++;return n}
function liga(g,c,sn){
  if(R[c]===2)return 0;
  let v=0;
  for(const m of g.m[g.turn&1]){
    if(m.w>=0||m.s!==S[c]||m.len<4||m.len>6||(m.lo>1&&m.hi<14))continue;
    for(const r of R[c]===1?[1,14]:[R[c]]){
      const f=r===m.hi+2?m.hi+1:r===m.lo-2?m.lo-1:0;if(f<3||f>13)continue;
      const n=2-sn[m.s*13+f-1];if(n>0)v=Math.max(v,m.len<5?.5:1)}}
  return v}
function rankDisc(g,P){
  const p=g.turn,h=g.h[p],e=stage(g),opp=g.m[1-(p&1)],no=!hasClean(opp),sn=seenCount(g,p),nx=g.h[(p+1)&3].length,trava=nx===1&&!g.lixo.length&&!canBat(g,1-(p&1),opp),done=new Set(),out=[],q=guarda(g,P);
  for(const c of h){if(done.has(c%52)||(c%52===g.vt%52&&h.length>1)||(q&&q.includes(c)&&h.some(x=>!q.includes(x)&&x%52!==g.vt%52)))continue;done.add(c%52);
    let v=handV(h.filter(x=>x!==c),P,e),fit=0;
    for(const m of opp){const x=build(m,[c]);if(x)fit=Math.max(fit,meldV(x,P,e,no)-meldV(m,P,e,no)+4)}
    v-=(fit*P.oppfit+(fit>0?P.pile*g.lixo.length+(nx<4?P.risco*(4-nx):0):0))*(trava?.3:1);
    if(R[c]!==2){let u=0;const q=c%52-R[c]+1;for(const d of[-2,-1,1,2]){let r=R[c]+d;if(r===14)r=1;if(r>=1&&r<14&&r!==2)u+=(2-sn[q+r-1])*(Math.abs(d)===1?1:.5)}v-=u*P.unk}
    if(P.liga)v-=P.liga*liga(g,c,sn);
    out.push({k:'desc',c,v,fit})}
  return out.sort((a,b)=>b.v-a.v)}
function planV(g,P){ // valor da mão depois de baixar o melhor possível
  const x={h:g.h.slice(),mortos:g.mortos,cava:g.cava,lixo:[],m:g.m.slice(),took:g.took,turn:g.turn,livre:g.livre,vul:g.vul,ab:g.ab,min:g.min,known:g.known,vis:g.vis},p=g.turn,t=p&1,e=stage(g);x.vt=-1;let extra=0;
  for(let i=0;i<14;i++){const a=bestPlay(x,P);if(!a)break;x.m[t]=setMeld(x.m[t],a.i,a.m);x.h[p]=without(x.h[p],a.c);if(!x.h[p].length){extra=g.mortos.length?100+P.morto:200;break}}
  return tableV(x.m[t],P,e)+handV(x.h[p],P,e)+extra}
function drawPick(g,P){
  if(!canLixo(g)||g.nt>140||(P.util&&g.lixo.length<=P.util&&!serve(g)))return{k:'cava'};
  const a=planV(g,P),y=Object.assign({},g,{h:g.h.slice()});y.h[g.turn]=g.h[g.turn].concat(g.lixo);
  return planV(y,P)-a+P.takeN*g.lixo.length>P.take?{k:'lixo'}:{k:'cava'}}
// morto ainda virado: pega o lixo, compra mais uma ou olha as cartas, sem saber o que tem na mão
function cegas(g){const o=[{k:'ver'}];if(g.cava.length)o.push({k:'cava'});if(g.lixo.length)o.push({k:'lixo'});return o}
function escolheCego(g,P){
  const p=g.turn,e=stage(g);
  if(g.lixo.length){const y=Object.assign({},g,{h:g.h.slice()}),z=Object.assign({},g,{h:g.h.slice()});y.h[p]=g.lixo.slice();z.h[p]=[];if(planV(y,P)-planV(z,P)+P.takeN*g.lixo.length>P.take+6)return{k:'lixo'}}
  return g.cava.length?{k:'cava'}:{k:'ver'}}
function policy(g,P){if(g.ph===2)return escolheCego(g,P);if(!g.ph)return drawPick(g,P);return goOut(g,P)||bestPlay(g,P)||rankDisc(g,P)[0]}

// ---------- Dedução: que cartas escondidas combinam com o que cada um pegou, recusou e descartou ----------
const PISTAS=['pega1','pega2','pegaM','rec0','rec1','rec2','desc0','desc1','desc2','duque','as','cabeNosso','cabeDeles'];
function pistas(g,p){ // devolve f[carta 0..51] = lista de pistas (0 ou 1) para o jogador p
  const vz=()=>Array(5).fill(0).map(()=>Array(15)),T=[vz(),vz(),vz()],M=vz(),ig=[new Set(),new Set(),new Set()];
  const mk=(A,c)=>{A[S[c]][R[c]]=1;if(R[c]===1)A[S[c]][14]=1};
  for(const [q,t,cs] of g.ev||[])if(q===p)for(const c of cs){if(R[c]===2&&t!==2)continue;ig[t].add(c%52);if(t===0&&cs.length>2)mk(M,c);else if(t!==1||cs.length<7)mk(T[t],c)}
  const viz=(A,s,r,d)=>{const o=x=>(A[s][x-d]||A[s][x+d])?1:0;return r===1?(o(1)|o(14)):o(r)};
  const nos=g.m[p&1],eles=g.m[1-(p&1)],F=[];
  for(let c=0;c<52;c++){const s=S[c],r=R[c];
    if(r===2){F.push([0,0,0,0,0,0,ig[2].has(c)?1:0,0,0,1,0,0,0]);continue}
    F.push([viz(T[0],s,r,1),viz(T[0],s,r,2),viz(M,s,r,1),ig[1].has(c)?1:0,viz(T[1],s,r,1),viz(T[1],s,r,2),ig[2].has(c)?1:0,viz(T[2],s,r,1),viz(T[2],s,r,2),0,r===1?1:0,nos.some(m=>m.s===s&&build(m,[c]))?1:0,eles.some(m=>m.s===s&&build(m,[c]))?1:0])}
  return F}
// ---------- Simulação ("e se?") ----------
function sampleWorld(g,me,rnd){ // embaralha o que "me" não vê, respeitando o que todos viram sair do lixo
  const cego=g.ph===2;const w=clone(g),pool=w.cava.concat(...w.mortos),hid=[];
  for(let p=0;p<4;p++)if((p!==me||cego)){const k=w.known[p].filter(c=>w.h[p].includes(c));hid[p]=k;pool.push(...without(w.h[p],k))}
  shuffle(pool,rnd);w.ev=null;
  if(LAM&&g.ev&&g.ev.length){ // sorteio com mais chance para as cartas que combinam com as pistas de cada um
    const W=g.pesos||(g.pesos=[0,1,2,3].map(p=>p===me?(cego?Array(52).fill(1):null):pistas(g,p).map(f=>Math.exp(f.reduce((v,x,i)=>v+x*LAM[i],0))))),fal=[0,0,0,0],mais=[[],[],[],[]],resto=[];
    let tot=0;for(let p=0;p<4;p++)if((p!==me||cego))tot+=fal[p]=w.h[p].length-hid[p].length;let fora=pool.length-tot;
    for(const c of pool){let z=fora;const q=[0,0,0,0];for(let p=0;p<4;p++)if(fal[p])z+=q[p]=fal[p]*W[p][c%52];
      let x=rnd()*z,d=-1;for(let p=0;p<4;p++)if(q[p]){x-=q[p];if(x<0){d=p;break}}
      if(d<0&&!fora)d=fal.findIndex(v=>v>0);
      if(d<0){resto.push(c);fora--}else{mais[d].push(c);fal[d]--}}
    for(let p=0;p<4;p++)if((p!==me||cego))w.h[p]=hid[p].concat(mais[p]);
    pool.length=0;pool.push(...shuffle(resto,rnd))
  }else for(let p=0;p<4;p++)if((p!==me||cego)){const n=w.h[p].length-hid[p].length;w.h[p]=hid[p].concat(pool.splice(0,n))}
  w.mortos=w.mortos.map(x=>pool.splice(0,x.length));w.cava=pool;return w}
function rollout(g,P,turns,t){
  const end=g.nt+turns;let guard=0;while(!g.over&&g.nt<end&&guard++<4000)act(g,policy(g,P));
  const s=score(g);if(g.over)return s[t].tot-s[1-t].tot;
  const e=stage(g),v=q=>tableV(g.m[q],P,e)+handV(g.h[q],P,e)+handV(g.h[q+2],P,e)+(g.took[q]?0:-60);return v(t)-v(1-t)}
function candidates(g,P,max){
  if(g.ph===2)return cegas(g);
  if(!g.ph)return canLixo(g)?[{k:'cava'},{k:'lixo'}]:[{k:'cava'}];
  const e=stage(g),base={t:tableV(g.m[g.turn&1],P,e),h:handV(g.h[g.turn],P,e)};
  const falta=precisa(g,g.turn&1),meio=falta&&g.m[g.turn&1].length>0;
  let pl=plays(g);if(falta)pl=pl.filter(a=>chega(g,a,P)); // vulnerável: só começa a baixar se a conta fechar
  for(const a of pl)a.v=playGain(g,a,P,e,base);pl.sort((a,b)=>b.v-a.v);
  const q=guarda(g,P),sai=!!goOut(g,P);
  if(!falta)pl=pl.filter(a=>!segura(g,a)&&(g.h[g.turn].length<2||(!espera(g,a)&&(!estraga(g,a)||sai))));
  if(meio&&pl.length)return pl.slice(0,max+1); // já começou: termina de abrir antes de descartar
  // jogo limpo pronto, sem gastar duque, não fica parado na mão: escolhe entre as baixadas, sem a opção de só descartar
  const desce=P.desce!==0&&!falta&&!(g.livre&&g.h[g.turn].length===1)?pl.filter(limpo):[];
  const espero=q&&!sai&&!falta?desce.filter(a=>presa(a,q)):[];
  if(espero.length){const outras=desce.filter(a=>!presa(a,q));return outras.length?outras.slice(0,max+1):espero.slice(0,max-1).concat(rankDisc(g,P).slice(0,2))}
  if(desce.length)return desce.concat(pl.filter(a=>!limpo(a))).slice(0,max+1);
  const out=pl.slice(0,max);if(g.h[g.turn].length>1||(g.livre&&canBat(g,g.turn&1,g.m[g.turn&1])))out.push(...rankDisc(g,P).slice(0,max));return out}
// Avalia candidatos nos mesmos mundos. Retorna [{a,mean}] ordenado.
function think(g,P,o){
  g.pesos=null;const me=g.turn,c=o.cands||candidates(g,P,o.max||4),sum=c.map(()=>0),rnd=o.rnd||Math.random,t0=Date.now();let n=0;
  const pol=policy(g,P),same=(x,y)=>x.k===y.k&&(x.k==='desc'?x.c%52===y.c%52:x.k==='jogo'?x.i===y.i&&x.c.length===y.c.length&&x.c.every(q=>y.c.includes(q)):true);
  if(!c.some(x=>same(x,pol))&&!(pol.k==='desc'&&(P.desce!==0||precisa(g,me&1))&&c.length&&!c.some(x=>x.k==='desc')&&g.ph===1)){c.push(pol);sum.push(0)}
  if(c.length>1)while(n<o.worlds&&(!o.ms||n<6||Date.now()-t0<o.ms*(n<20?3:1))){ // aparelho lento: pensa um pouco mais, até ter 20 simulações
    const w=sampleWorld(g,me,rnd);c.forEach((a,i)=>{const x=clone(w);act(x,a);sum[i]+=rollout(x,P,o.turns||10,me&1)});n++}
  const pi=c.findIndex(x=>same(x,pol)),k=o.prior??8;
  return{n,list:c.map((a,i)=>({a,mean:n?sum[i]/n:0,pol:i===pi,adj:(n?sum[i]/n:0)+(i===pi?k:0)})).sort((a,b)=>b.adj-a.adj)}}
return{finish,guarda,estraga,completa,setLam:v=>{LAM=v},cegas,precisa,somaP,pistas,PISTAS,S,R,PT,canLixo,canDisc,build,meldCards,deal,clone,act,score,tryPlay,canBat,hasClean,plays,policy,rankDisc,bestPlay,segura,espera,chega,goOut,drawPick,think,sampleWorld,rng,shuffle,P0,NAMES,stage,without,candidates};
}
