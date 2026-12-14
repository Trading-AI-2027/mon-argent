const {E,D,T,line,f}=require('./run.js');
const D1={};for(const k in D)D1[k]=E.group(D[k],24);
const IS=['2020-06-01','2023-01-01'],OS=['2023-01-01','2026-12-01'];
function go(name,cfg,daily){const data=daily?D1:D;const out=[];for(const [s,e] of [IS,OS]){const R=E.run(data,{start:T(s),end:T(e),cfg});const S=E.stats(R);out.push(`${f(S.ret).padStart(7)}% dd${f(S.mdd).padStart(6)} sh${f(S.sharpe,2).padStart(5)} n${String(S.trades).padStart(4)} w${f(S.win,0)}`)}console.log(name.padEnd(40),out.join(' | '))}
console.log('                                          IS 2020-06→2022       |  OS 2023→2026-11');
go('4h défaut',{});
go('4h stop 2-12%',{stopMin:2,stopMax:12,stopAtr:3});
go('4h break60 stop<=12',{breakLen:60,stopMax:12,stopAtr:3});
go('4h sans timeStop, stop<=12',{timeBars:0,stopMax:12,stopAtr:3});
const d={bar:24,regimeLen:50,trendLen:50,fastLen:20,breakLen:20,momLen:20,atrLen:14,timeBars:0,coolBars:3};
go('1j stop 3-6 (tes règles)',{...d},1);
go('1j stop ATR×2 ≤15%',{...d,stopMax:15},1);
go('1j stop ATR×3 ≤20%',{...d,stopAtr:3,stopMax:20},1);
go('1j stop ATR×3 ≤20% trail4',{...d,stopAtr:3,stopMax:20,trailAtr:4},1);
go('1j break10',{...d,breakLen:10,stopAtr:3,stopMax:20},1);
go('1j break30 trend100',{...d,breakLen:30,trendLen:100,stopAtr:3,stopMax:20},1);
go('1j regime100',{...d,regimeLen:100,stopAtr:3,stopMax:20},1);
go('1j 5 pos',{...d,stopAtr:3,stopMax:20,maxPos:5,maxWeightPct:25},1);
go('1j target 3R',{...d,stopAtr:3,stopMax:20,targetR:3},1);
