// Robot Vague en ligne de commande (Node 18+) : rejoue le robot sur les vrais prix Bitvavo et affiche l'état.
// Simulation uniquement. Usage : node robot-cli.mjs [capital] [date de départ AAAA-MM-JJ]
//   Option : NTFY_TOPIC=mon-sujet node robot-cli.mjs  → envoie le résumé en notification ntfy.
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('./engine.js');
const API = 'https://api.bitvavo.com/v2';
const STABLE = new Set(['USDC','USDT','EURC','EUROC','DAI','EURT','PYUSD','USDE','FDUSD','TUSD','USDS','RLUSD','USD1']);
const MEME = new Set(['DOGE','SHIB','PEPE','BONK','WIF','FLOKI','TRUMP','MELANIA','PENGU','FARTCOIN','SPX','BRETT','TURBO','NEIRO','BOME','PNUT','GOAT','MOODENG','POPCAT','MEW','DOGS','BABYDOGE']);
const cap = +(process.argv[2] || 200), start = Date.parse((process.argv[3] || new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)) + 'T00:00:00Z');
const get = async (p) => { const r = await fetch(API + p); if (!r.ok) throw new Error('Bitvavo ' + r.status); return r.json(); };
const t24 = await get('/ticker/24h');
const L = t24.map(o => ({ c: (/^([A-Z0-9]+)-EUR$/.exec(o.market) || [])[1], p: +o.last, v: +o.volumeQuote || 0 })).filter(o => o.c && o.p > 0);
const live = Object.fromEntries(L.map(o => [o.c, o.p]));
const list = [...new Set(['BTC', 'ETH', ...L.filter(o => !STABLE.has(o.c) && !MEME.has(o.c)).sort((a, b) => b.v - a.v).map(o => o.c)])].slice(0, 50);
const data = {};
for (const k of list) { try { data[k] = (await get(`/${k}-EUR/candles?interval=1d&start=${start - 230 * 864e5}&limit=1440`)).map(x => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).sort((a, b) => a.t - b.t); } catch (e) {} }
const cfg = { cap, bar: 24, regimeLen: 50, trendLen: 50, fastLen: 20, breakLen: 20, momLen: 20, atrLen: 14, timeBars: 0, coolBars: 3, stopMax: 15, btc200: true, maxLossEur: cap * 0.075 };
const R = E.run(data, { start, now: Date.now(), cfg, live }), S = E.stats(R) || {};
const sc = E.scan(data, { cfg, now: Date.now() });
const lines = [
  `Robot Vague (fictif) depuis le ${new Date(start).toISOString().slice(0, 10)} : ${R.val.toFixed(2)} € (${((R.val / cap - 1) * 100).toFixed(1)} %)`,
  `Ventes : ${S.trades || 0}, gagnantes ${Math.round(S.win || 0)} %, pire baisse ${(S.mdd || 0).toFixed(1)} %, Sharpe ${(S.sharpe || 0).toFixed(2)}`,
  `Météo : ${sc.weather && sc.weather.ok ? 'achats autorisés' : 'achats en pause'}`,
  `Positions : ${R.open.map(o => `${o.coin} ${o.val.toFixed(2)} € (stop ${o.stop.toPrecision(5)})`).join(', ') || 'aucune'}`,
  ...R.ops.slice(-5).map(o => `${new Date(o.t).toISOString().slice(0, 10)} ${o.type} ${o.coin} ${o.eur.toFixed(2)} €${o.res != null ? ' → ' + o.res.toFixed(2) + ' €' : ''} (${o.why})`),
];
console.log(lines.join('\n'));
if (process.env.NTFY_TOPIC) await fetch('https://ntfy.sh/' + process.env.NTFY_TOPIC, { method: 'POST', body: lines.join('\n') });
