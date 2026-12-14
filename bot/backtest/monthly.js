const {E,D,T,f}=require('./run.js');
const D1={};for(const k in D)D1[k]=E.group(D[k],24);
const d={bar:24,regimeLen:50,trendLen:50,fastLen:20,breakLen:20,momLen:20,atrLen:14,timeBars:0,coolBars:3,stopMax:15};
const R=E.run(D1,{start:T('2020-06-01'),end:T('2026-12-01'),cfg:d});
const M={};const mk=t=>new Date(t).toISOString().slice(0,7);
for(const p of R.curve){const k=mk(p.t-1);(M[k]=M[k]||{end:0,buys:0,sells:0,win:0,res:0}).end=p.eq}
for(const o of R.ops){const k=mk(o.t);if(!M[k])continue;if(o.type==='achat')M[k].buys++;else{M[k].sells++;M[k].res+=o.res;if(o.res>0)M[k].win++}}
let prev=200;const rows=[];
for(const k of Object.keys(M).sort()){const m=M[k];rows.push({k,start:prev,end:m.end,g:m.end-prev,p:(m.end/prev-1)*100,buys:m.buys,sells:m.sells,win:m.win,res:m.res});prev=m.end}
const csv=['mois,valeur_debut_eur,valeur_fin_eur,gain_eur,gain_pct,achats,ventes,ventes_gagnantes,resultat_ventes_eur',...rows.map(r=>[r.k,r.start.toFixed(2),r.end.toFixed(2),r.g.toFixed(2),r.p.toFixed(1),r.buys,r.sells,r.win,r.res.toFixed(2)].join(','))].join('\n');
require('fs').writeFileSync(__dirname+'/mois.csv',csv+'\n');
const Y={};for(const r of rows){const y=r.k.slice(0,4);const o=Y[y]=Y[y]||{s:r.start,e:0,b:0,v:0,w:0,pos:0,neg:0,best:r,worst:r};o.e=r.end;o.b+=r.buys;o.v+=r.sells;o.w+=r.win;r.g>=0?o.pos++:o.neg++;if(r.g>o.best.g)o.best=r;if(r.g<o.worst.g)o.worst=r}
for(const [y,o] of Object.entries(Y))console.log(y,f(o.s),'→',f(o.e),'gain',f(o.e-o.s),f((o.e/o.s-1)*100),'% achats',o.b,'ventes',o.v,'gagn',o.w,'mois+',o.pos,'mois-',o.neg,'best',o.best.k,f(o.best.g),'worst',o.worst.k,f(o.worst.g));
const last=rows.slice(-12);for(const r of last)console.log(r.k,f(r.start),f(r.end),f(r.g),f(r.p),r.buys,r.sells,r.win);
const g=rows.map(r=>r.g);console.log('avg month €',f(g.reduce((a,b)=>a+b)/g.length),'median %',f(rows.map(r=>r.p).sort((a,b)=>a-b)[Math.floor(rows.length/2)]));
