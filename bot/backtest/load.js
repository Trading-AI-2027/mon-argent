const fs=require('fs'),path=require('path');
module.exports=function(dir){const D={};
 for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.csv')).sort()){const coin=f.split('USDT')[0];
  for(const line of fs.readFileSync(path.join(dir,f),'utf8').split('\n')){if(!line)continue;const x=line.split(',');let t=+x[0];if(t>1e14)t=Math.floor(t/1000);
   (D[coin]=D[coin]||[]).push({t,o:+x[1],h:+x[2],l:+x[3],c:+x[4]})}}
 for(const k in D)D[k].sort((a,b)=>a.t-b.t);return D};
