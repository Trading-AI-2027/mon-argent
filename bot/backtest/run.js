const E=require('../engine.js'),D=require('./load.js')(process.env.DATA||__dirname+'/data');
const T=s=>Date.parse(s+'T00:00:00Z');
function bh(coins,s,e){const r=coins.map(k=>{const a=D[k].filter(x=>x.t>=s&&x.t<e);return a.length?a[a.length-1].c/a[0].o:1});return (r.reduce((x,y)=>x+y,0)/r.length-1)*100}
function bhDD(k,s,e){const a=D[k].filter(x=>x.t>=s&&x.t<e);let pk=0,m=0;for(const x of a){pk=Math.max(pk,x.c);m=Math.min(m,x.c/pk-1)}return m*100}
const f=(x,d=1)=>x==null?'-':x.toFixed(d);
function line(name,cfg,s,e){const R=E.run(D,{start:T(s),end:T(e),cfg});const S=E.stats(R);
 console.log([name.padEnd(26),s.slice(0,7)+'→'+e.slice(0,7),'ret',f(S.ret).padStart(7),'cagr',f(S.cagr).padStart(6),'mdd',f(S.mdd).padStart(6),'sh',f(S.sharpe,2),'n',S.trades,'win',f(S.win,0),'pf',f(S.pf,2),'avgR',f(S.avgR,2)].join(' '));return {R,S}}
module.exports={E,D,T,bh,bhDD,line,f};
if(require.main===module){
 const per=[['2020-06-01','2023-01-01'],['2023-01-01','2026-12-01'],['2020-06-01','2026-12-01']];
 for(const [s,e] of per){line('Vague (défaut)',{},s,e);console.log('   BTC achat-conservation',f(bh(['BTC'],T(s),T(e))),'dd',f(bhDD('BTC',T(s),T(e))))}
}
