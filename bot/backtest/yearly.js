const {E,D,T,bh,bhDD,f}=require('./run.js');
const D1={};for(const k in D)D1[k]=E.group(D[k],24);
const d={bar:24,regimeLen:50,trendLen:50,fastLen:20,breakLen:20,momLen:20,atrLen:14,timeBars:0,coolBars:3};
const C={A:{...d,stopMax:15},B:{...d,stopAtr:3,stopMax:20,targetR:3},R:{...d},
 A_n1:{...d,stopMax:15,breakLen:15},A_n2:{...d,stopMax:15,breakLen:25},A_n3:{...d,stopMax:15,regimeLen:40},A_n4:{...d,stopMax:15,regimeLen:70},A_n5:{...d,stopMax:15,stopAtr:2.5},A_n6:{...d,stopMax:15,trailAtr:2.5},A_n7:{...d,stopMax:15,trailAtr:3.5},A_n8:{...d,stopMax:15,trendLen:70}};
const yrs=['2020-06-01','2021-01-01','2022-01-01','2023-01-01','2024-01-01','2025-01-01','2026-01-01','2026-12-01'];
let h='        ';for(let i=0;i<yrs.length-1;i++)h+=yrs[i].slice(0,4).padStart(8);console.log(h+'   total    dd   sh');
for(const [n,c] of Object.entries(C)){let s=n.padEnd(8);for(let i=0;i<yrs.length-1;i++){const R=E.run(D1,{start:T(yrs[i]),end:T(yrs[i+1]),cfg:c});s+=f((R.val/R.cfg.cap-1)*100).padStart(8)}
 const R=E.run(D1,{start:T(yrs[0]),end:T(yrs[7]),cfg:c}),S=E.stats(R);console.log(s,f(S.ret).padStart(7),f(S.mdd).padStart(6),f(S.sharpe,2).padStart(5),'n',S.trades,'win',f(S.win,0),'pf',f(S.pf,2))}
let s='BTC     ';for(let i=0;i<yrs.length-1;i++)s+=f(bh(['BTC'],T(yrs[i]),T(yrs[i+1]))).padStart(8);console.log(s,f(bh(['BTC'],T(yrs[0]),T(yrs[7]))).padStart(7),f(bhDD('BTC',T(yrs[0]),T(yrs[7]))).padStart(6));
const all=Object.keys(D);s='Panier  ';for(let i=0;i<yrs.length-1;i++)s+=f(bh(all,T(yrs[i]),T(yrs[i+1]))).padStart(8);console.log(s);
