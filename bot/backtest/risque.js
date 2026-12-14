const {E,D,T,f}=require('./run.js');const D1={};for(const k in D)D1[k]=E.group(D[k],24);
const B={bar:24,regimeLen:50,trendLen:50,fastLen:20,breakLen:20,momLen:20,atrLen:14,timeBars:0,coolBars:3,stopMax:15,monthLossPct:0,dayLossPct:0};
const V=[['Prudent (actuel)',{monthLossPct:7.5,dayLossPct:3}],['Risque 2 %',{riskPct:2,monthLossPct:15,dayLossPct:6}],['Risque 3 %',{riskPct:3,monthLossPct:20,dayLossPct:9,maxWeightPct:50}],
['2 %, 5 positions',{riskPct:2,maxPos:5,maxWeightPct:25,monthLossPct:15,dayLossPct:6}],['2 %, 5 pos, cassure 10 j',{riskPct:2,maxPos:5,maxWeightPct:25,breakLen:10,monthLossPct:15,dayLossPct:6}],
['2 %, 5 pos, sans filtre 200 j',{riskPct:2,maxPos:5,maxWeightPct:25,btc200:false,monthLossPct:15,dayLossPct:6}],['3 %, 5 pos, cassure 10 j',{riskPct:3,maxPos:5,maxWeightPct:34,breakLen:10,monthLossPct:20,dayLossPct:9}],
['5 %, 3 pos (très agressif)',{riskPct:5,maxWeightPct:100,monthLossPct:0,dayLossPct:0}]];
const IS=['2020-06-01','2026-12-01'],WF=['2022-04-01','2026-12-01'];
for(const [n,c] of V){const R=E.run(D1,{start:T(IS[0]),end:T(IS[1]),cfg:{...B,...c}}),S=E.stats(R);const R2=E.run(D1,{start:T(WF[0]),end:T(WF[1]),cfg:{...B,...c}}),S2=E.stats(R2);
 const cv=R.curve,w=[];for(let i=7;i<cv.length;i+=7)w.push(200*(cv[i].eq/cv[i-7].eq-1));w.sort((a,b)=>a-b);
 // proba de perdre 15 € (ou 30 €) en partant de 200 € à une date au hasard, sur 1 mois
 let h15=0,h30=0,cnt=0;for(let i=0;i+30<cv.length;i+=3){cnt++;let lo=1;for(let j=i;j<=i+30;j++)lo=Math.min(lo,cv[j].eq/cv[i].eq);if(lo*200<=185)h15++;if(lo*200<=170)h30++}
 const yrs=6.5;console.log(n.padEnd(30),'tot',f(S.ret).padStart(7),'/an',f(S.cagr).padStart(5),'dd',f(S.mdd).padStart(6),'sh',f(S.sharpe,2),'ventes/mois',f(S.trades/78,1),'win',f(S.win,0),'| 2022-26',f(S2.ret).padStart(6),'dd',f(S2.mdd).padStart(6),'| sem moy',f(w.reduce((a,b)=>a+b)/w.length,2),'pire',f(w[0]),'meill',f(w.at(-1)),'| P(-15€ en 1 mois)',f(h15/cnt*100,0)+'%','P(-30€)',f(h30/cnt*100,0)+'%')}
