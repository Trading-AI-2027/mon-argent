const {E,D,T,f}=require('./run.js');const D1={};for(const k in D)D1[k]=E.group(D[k],24);
const B={bar:24,trendLen:50,fastLen:20,momLen:20,atrLen:14,timeBars:0,coolBars:3,stopMax:15,riskPct:2,maxPos:5,maxWeightPct:25,monthLossPct:15,dayLossPct:6,breakLen:10};
const V=[['Prudent',{riskPct:1,maxPos:3,maxWeightPct:34,breakLen:20,monthLossPct:7.5,dayLossPct:3}],['Dynamique',{}],
['Audacieux météo 20 j',{btc200:false,regimeLen:20}],['Audacieux sans météo',{btc200:false,regimeLen:0}],['Audacieux sans météo, cassure 5 j',{btc200:false,regimeLen:0,breakLen:5,fastLen:10,trendLen:20}],['Audacieux météo 20 j, cassure 5 j',{btc200:false,regimeLen:20,breakLen:5,fastLen:10,trendLen:20}]];
for(const [n,c] of V){const R=E.run(D1,{start:T('2020-06-01'),end:T('2026-12-01'),cfg:{...B,...c}}),S=E.stats(R),W=E.run(D1,{start:T('2022-04-01'),end:T('2026-12-01'),cfg:{...B,...c}}),S2=E.stats(W);
 const gain=R.trades.filter(t=>t.res>0).reduce((a,t)=>a+t.res,0),loss=R.trades.filter(t=>t.res<=0).reduce((a,t)=>a+t.res,0);
 const cv=R.curve,w=[];for(let i=7;i<cv.length;i+=7)w.push(200*(cv[i].eq/cv[i-7].eq-1));const act=w.filter(x=>Math.abs(x)>=1).length/w.length*100;
 let y={};for(const t of R.trades){const k=new Date(t.out).getUTCFullYear();y[k]=(y[k]||0)+1}
 console.log(n.padEnd(34),'tot',f(S.ret).padStart(7),'dd',f(S.mdd),'sh',f(S.sharpe,2),'ventes/mois',f(S.trades/78,1),'win',f(S.win,0),'| 22-26',f(S2.ret),'dd',f(S2.mdd),'| sem moy',f(w.reduce((a,b)=>a+b)/w.length,2),'sem actives',f(act,0)+'%','| 2022 trades',y[2022]||0)}
// prudent : gains vs pertes en euros
const R=E.run(D1,{start:T('2020-06-01'),end:T('2026-12-01'),cfg:{...B,...V[0][1],btc200:true,regimeLen:50}});const g=R.trades.filter(t=>t.res>0),l=R.trades.filter(t=>t.res<=0);
console.log('PRUDENT gagnantes',g.length,'total',f(g.reduce((a,t)=>a+t.res,0)),'moy',f(g.reduce((a,t)=>a+t.res,0)/g.length),'| perdantes',l.length,'total',f(l.reduce((a,t)=>a+t.res,0)),'moy',f(l.reduce((a,t)=>a+t.res,0)/l.length));
