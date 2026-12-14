// Télécharge les bougies 4 h de Binance (data.binance.vision) pour les backtests, dans ./data
const fs=require('fs'),path=require('path'),{execSync}=require('child_process');
const dir=path.join(__dirname,'data');fs.mkdirSync(dir,{recursive:true});
const coins='BTC ETH BNB XRP ADA SOL LTC LINK DOT AVAX TRX ATOM XLM BCH ETC UNI FIL NEAR ALGO VET'.split(' ');
const end=new Date();const B='https://data.binance.vision/data/spot/monthly/klines';
(async()=>{for(const c of coins)for(let y=2020;y<=end.getUTCFullYear();y++)for(let m=1;m<=12;m++){
  if(y===end.getUTCFullYear()&&m>=end.getUTCMonth()+1)break;const mm=String(m).padStart(2,'0'),f=`${c}USDT-4h-${y}-${mm}`;
  if(fs.existsSync(path.join(dir,f+'.csv')))continue;
  const r=await fetch(`${B}/${c}USDT/4h/${f}.zip`);if(!r.ok)continue;const z=path.join(dir,f+'.zip');fs.writeFileSync(z,Buffer.from(await r.arrayBuffer()));
  try{execSync(`tar -xf "${z}" -C "${dir}"`)}catch(e){try{execSync(`unzip -oq "${z}" -d "${dir}"`)}catch(e2){console.log('Impossible de dézipper',f)}}fs.unlinkSync(z);process.stdout.write('.')}
 console.log('\nTerminé.')})();
