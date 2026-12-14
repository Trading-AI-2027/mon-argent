// Vérification complète : walk-forward, robustesse ±20 %, Monte-Carlo, comparaison buy & hold, filtres de régime.
const {E,D,T,f}=require('./run.js');
const D1={};for(const k in D)D1[k]=E.group(D[k],24);
const BASE0={bar:24,btc200:false,regimeLen:50,trendLen:50,fastLen:20,breakLen:20,momLen:20,atrLen:14,timeBars:0,coolBars:3,stopMax:15,stopAtr:2,trailAtr:3};
const BASE={...BASE0,btc200:process.env.AVANT?false:true};
const run=(cfg,s,e,cap)=>{const R=E.run(D1,{start:T(s),end:T(e),cfg:{...cfg,cap:cap||200}});return {R,S:E.stats(R)}};
const out={};
// ---------- 1. walk-forward ----------
const GRID=[];for(const breakLen of [10,20,30])for(const stopAtr of [2,3])for(const trailAtr of [2,3,4])for(const regimeLen of [50,100])GRID.push({breakLen,stopAtr,trailAtr,regimeLen});
const addM=(s,m)=>{const d=new Date(s+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+m);return d.toISOString().slice(0,10)};
function bhStats(coin,s,e){const a=D1[coin].filter(x=>x.t>=T(s)&&x.t<T(e));const curve=a.map(x=>({t:x.t+864e5,eq:200*x.c/a[0].o}));return E.stats({cfg:{cap:200},val:curve.at(-1).eq,curve,trades:[]})}
function walk(extra,label){
  const rows=[];let eqOpt=200,eqFix=200,eqBtc=200;
  for(let ts='2022-04-01';ts<'2026-12-01';ts=addM(ts,6)){
    const te=addM(ts,6)<'2026-12-01'?addM(ts,6):'2026-12-01',tr0=addM(ts,-24);
    let best=null;for(const g of GRID){const {S}=run({...BASE,...extra,...g},tr0,ts);const score=S.sharpe;if(!best||score>best.score)best={g,score}}
    const o=run({...BASE,...extra,...best.g},ts,te),fx=run({...BASE,...extra},ts,te),b=bhStats('BTC',ts,te);
    eqOpt*=1+o.S.ret/100;eqFix*=1+fx.S.ret/100;eqBtc*=1+b.ret/100;
    rows.push({test:ts.slice(0,7)+'→'+te.slice(0,7),params:`cassure ${best.g.breakLen} j, stop ${best.g.stopAtr}×ATR, suiveur ${best.g.trailAtr}×ATR, météo ${best.g.regimeLen} j`,trainSharpe:+best.score.toFixed(2),ret:+o.S.ret.toFixed(1),dd:+o.S.mdd.toFixed(1),n:o.S.trades,win:Math.round(o.S.win),fixRet:+fx.S.ret.toFixed(1),btc:+b.ret.toFixed(1),btcDD:+b.mdd.toFixed(1)});
  }
  return {label,rows,total:{opt:+(eqOpt/2-100).toFixed(1),fix:+(eqFix/2-100).toFixed(1),btc:+(eqBtc/2-100).toFixed(1)}};
}
out.wf=walk({},'sans filtre');
// ---------- 2. robustesse ±20 % ----------
const PER=['2020-06-01','2026-12-01'];
const ref=run(BASE,...PER).S;out.ref=ref;
const P=['regimeLen','trendLen','fastLen','breakLen','momLen','atrLen','stopAtr','trailAtr','stopMax','coolBars'];
out.rob=[];for(const k of P)for(const m of [0.8,1.2]){const v=k==='stopAtr'||k==='trailAtr'?+(BASE[k]*m).toFixed(2):Math.max(1,Math.round(BASE[k]*m));const {S}=run({...BASE,[k]:v},...PER);out.rob.push({k,m,v,ret:+S.ret.toFixed(1),dd:+S.mdd.toFixed(1),sh:+S.sharpe.toFixed(2),n:S.trades})}
// ---------- 3. Monte-Carlo ----------
const {R:RR}=run(BASE,...PER);const rs=RR.trades.map(x=>x.r);
let dds=[],hit=0,hitY=0,streaks=[];const perYear=Math.round(rs.length/6.5);
for(let k=0;k<1000;k++){const a=rs.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  let eq=200,pk=200,m=0,low=200,st=0,ms=0,lowY=200;a.forEach((r,i)=>{eq+=eq*0.01*r;pk=Math.max(pk,eq);m=Math.min(m,eq/pk-1);low=Math.min(low,eq);if(i<perYear)lowY=Math.min(lowY,eq);st=r<0?st+1:0;ms=Math.max(ms,st)});
  dds.push(m);if(low<=185)hit++;if(lowY<=185)hitY++;streaks.push(ms)}
dds.sort((a,b)=>a-b);streaks.sort((a,b)=>a-b);
out.mc={n:rs.length,dd50:+(dds[500]*100).toFixed(1),dd95:+(dds[50]*100).toFixed(1),pHit15:+(hit/10).toFixed(1),pHit15Year:+(hitY/10).toFixed(1),perYear,streak50:streaks[500],streak95:streaks[950],winRate:+(rs.filter(r=>r>0).length/rs.length*100).toFixed(1),avgR:+(rs.reduce((a,b)=>a+b,0)/rs.length).toFixed(2)};
// ---------- 5. comparaison honnête ----------
const all=Object.keys(D1).filter(k=>D1[k][0].t<=T('2020-06-01'));
function basket(s,e){const days=D1.BTC.filter(x=>x.t>=T(s)&&x.t<T(e)).map(x=>x.t);const q={};for(const k of all){const a=D1[k].find(x=>x.t>=T(s));q[k]=200/all.length/a.o}
  const curve=days.map(t=>{let v=0;for(const k of all){const x=D1[k].find(y=>y.t===t);if(x)v+=q[k]*x.c;else{const prev=D1[k].filter(y=>y.t<t).at(-1);v+=prev?q[k]*prev.c:0}}return {t:t+864e5,eq:v}});return E.stats({cfg:{cap:200},val:curve.at(-1).eq,curve,trades:[]})}
out.cmp={robot:ref,btc:bhStats('BTC',...PER),eth:bhStats('ETH',...PER),basket:basket(...PER)};
// ---------- 6. filtres de régime ----------
out.filters=[];for(const [label,extra] of [['sans filtre 200 j',{btc200:false}],['BTC > moyenne 200 j',{btc200:true}],['agitation BTC < 5 %',{volMax:5}],['agitation BTC < 4 %',{volMax:4}],['les deux (200 j + 5 %)',{btc200:true,volMax:5}]]){
  const w=walk(extra,label);const {S}=run({...BASE,...extra},...PER);out.filters.push({label,full:{ret:+S.ret.toFixed(1),dd:+S.mdd.toFixed(1),sh:+S.sharpe.toFixed(2),n:S.trades},wf:w.total,wfRows:w.rows.map(r=>r.ret)})}
require('fs').writeFileSync(process.env.AVANT?__dirname+'/verif_avant.json':__dirname+'/verif.json',JSON.stringify(out,null,1));
console.log(JSON.stringify(out.wf,null,0));console.log('ref',JSON.stringify(ref));console.log('rob');for(const r of out.rob)console.log(r.k,r.m,r.v,r.ret,r.dd,r.sh,r.n);
console.log('mc',out.mc);for(const k in out.cmp){const s=out.cmp[k];console.log(k,f(s.ret),'cagr',f(s.cagr),'dd',f(s.mdd),'sh',f(s.sharpe,2),'so',f(s.sortino,2),'under10',f(s.underPct),'longest',s.longestDays,'n',s.trades,'win',f(s.win),'pf',f(s.pf,2))}
for(const x of out.filters)console.log(x.label,JSON.stringify(x.full),JSON.stringify(x.wf),x.wfRows.join(' '));
