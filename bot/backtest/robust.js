const {E,D,T,f}=require('./run.js');
const D1={};for(const k in D)D1[k]=E.group(D[k],24);
const d={bar:24,regimeLen:50,trendLen:50,fastLen:20,breakLen:20,momLen:20,atrLen:14,timeBars:0,coolBars:3,stopMax:15};
const s=T('2020-06-01'),e=T('2026-12-01');
const P=(n,data,c)=>{const R=E.run(data,{start:s,end:e,cfg:c}),S=E.stats(R);console.log(n.padEnd(34),'ret',f(S.ret),'cagr',f(S.cagr),'dd',f(S.mdd),'sh',f(S.sharpe,2),'n',S.trades,'win',f(S.win,0),'pf',f(S.pf,2),'avgR',f(S.avgR,2),'best',f(S.bestR,1),'worst',f(S.worstR,1));return R};
const R=P('A (référence)',D1,d);
const old={};for(const k of ['BTC','ETH','BNB','XRP','ADA','LTC','LINK','TRX','ATOM','XLM','BCH','ETC','ALGO','VET'])old[k]=D1[k];
P('A sans SOL/AVAX/NEAR/DOT/UNI/FIL',old,d);
P('A frais 0,5 % + glissement 0,2 %',D1,{...d,feePct:0.5,slipPct:0.2});
P('A sans pause mensuelle',D1,{...d,monthLossPct:0});
P('A BTC+ETH seulement',{BTC:D1.BTC,ETH:D1.ETH},d);
// Monte-Carlo : ordre des trades mélangé, risque 1 % composé
const rs=R.trades.map(x=>x.r);const dds=[],ends=[];
for(let k=0;k<5000;k++){const a=rs.slice().sort(()=>Math.random()-0.5);let eq=1,pk=1,m=0,streak=0,ms=0;for(const r of a){eq*=1+0.01*r;pk=Math.max(pk,eq);m=Math.min(m,eq/pk-1);streak=r<0?streak+1:0;ms=Math.max(ms,streak)}dds.push(m);ends.push(ms)}
dds.sort((a,b)=>a-b);ends.sort((a,b)=>a-b);
console.log('Monte-Carlo trades (risque 1 %/trade, séquentiel) : perte max médiane',f(dds[2500]*100),'% ; pire 5 %',f(dds[250]*100),'% ; série de pertes médiane',ends[2500],'pire 5 %',ends[4750]);
// répartition des sorties
const by={};for(const t of R.trades){const k=t.why.replace(/\d+/g,'N');by[k]=by[k]||{n:0,res:0};by[k].n++;by[k].res+=t.res}console.log(by);
console.log('durée moyenne (jours)',f(R.trades.reduce((s,x)=>s+x.bars,0)/R.trades.length));
// pire mois
const m={};let prev=200;for(const p of R.curve){const k=new Date(p.t).toISOString().slice(0,7);m[k]=p.eq}let pm=200,worst=[0,''],pos=0,neg=0;for(const [k,v] of Object.entries(m)){const r=v/pm-1;if(r<worst[0])worst=[r,k];r>=0?pos++:neg++;pm=v}console.log('pire mois',worst[1],f(worst[0]*100),'% ; mois positifs',pos,'négatifs',neg);
