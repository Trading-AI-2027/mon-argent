// Rapport du soir (20 h, heure de Bruxelles) : vrais prix Bitvavo, aucun prix inventé.
// Lancé par .github/workflows/rapport.yml. Écrit rapports/AAAA-MM-JJ.json et envoie une notification ntfy.
import fs from 'node:fs';

const API = 'https://api.bitvavo.com/v2';
const TZ = 'Europe/Brussels';
const TOPIC = process.env.NTFY_TOPIC || '';
const APP = 'https://trading-ai-2027.github.io/mon-argent/';
const FORCE = process.env.FORCE === '1';
const STABLE = new Set(['USDC','USDT','EURC','EUROC','DAI','EURT','PYUSD','USDE','FDUSD','TUSD','USDS','RLUSD','USD1','EURQ','EURR','USDQ','USDR']);
const MEME = new Set(['DOGE','SHIB','PEPE','BONK','WIF','FLOKI','TRUMP','MELANIA','MOG','USELESS','POPCAT','PENGU','FARTCOIN','SPX','BRETT','TURBO','NEIRO','MEW','BOME','PNUT','GOAT','MOODENG','DOGS','WEN','MYRO','SLERF','BABYDOGE','LADYS','ELON','CAT','MAGA','PEOPLE','MEME','SNEK','TOSHI','GIGA','AI16Z','CHILLGUY','BAN','PONKE','MICHI','SUNDOG','APU','BOBO','WOJAK','COQ','KEKIUS','PUMP','DEGEN','HIPPO','SATS','ORDI','1000SATS','LUCE','ACT','VINE','JELLYJELLY','PIPPIN']);

const now = new Date();
const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const hour = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now);
const file = `rapports/${day}.json`;

// GitHub lance le travail à 18 h et 19 h UTC : on ne garde que celui qui tombe vers 20 h à Bruxelles (hiver comme été).
if (!FORCE && (hour < 20 || hour > 22)) { console.log(`Il est ${hour} h à Bruxelles : pas encore l'heure.`); process.exit(0); }
if (!FORCE && fs.existsSync(file) && !JSON.parse(fs.readFileSync(file, 'utf8')).test) { console.log('Rapport déjà fait aujourd’hui.'); process.exit(0); }

const get = async (path) => {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(API + path); if (r.ok) return r.json(); console.log('HTTP', r.status, path); }
    catch (e) { console.log('Erreur', e.message, path); }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('Bitvavo ne répond pas pour ' + path);
};

const fr = (v, d = 2) => v.toLocaleString('fr-BE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (v) => (v >= 1 ? fr(v) : v.toLocaleString('fr-BE', { maximumSignificantDigits: 4 })) + ' €';
const pct = (v) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + fr(Math.abs(v), 1) + ' %');

// Même logique que la fiche de l'appli (tendance, hausse récente, agitation, volume)
function analyse(c, cl, o) {
  const n = cl.length; if (n < 2) return { v: 'À vérifier', k: 'mid', P: [], N: ['Pas assez d’historique'] };
  const last = o.p;
  const chg = (k) => (n > k ? ((last - cl[n - 1 - k]) / cl[n - 1 - k]) * 100 : null);
  const ma = (k) => (n >= k ? cl.slice(-k).reduce((a, b) => a + b, 0) / k : null);
  const m50 = ma(50), m200 = ma(200), c30 = chg(30);
  const rets = []; for (let i = Math.max(1, n - 30); i < n; i++) rets.push(cl[i] / cl[i - 1] - 1);
  const vol = rets.length >= 10 ? Math.sqrt(rets.reduce((a, r) => a + r * r, 0) / rets.length) * 100 : null;
  const P = [], N = []; let sc = 0;
  if (m50 && m200) {
    if (last > m50 && m50 > m200) { sc += 2; P.push('Tendance à la hausse'); }
    else if (last < m50 && m50 < m200) { sc -= 2; N.push('Tendance à la baisse'); }
    else N.push('Tendance pas claire');
  } else if (m50) { sc -= 1; N.push('Crypto récente'); if (last > m50) { sc += 1; P.push('Monte depuis quelques semaines'); } else { sc -= 1; N.push('Baisse depuis quelques semaines'); } }
  else { sc -= 2; N.push('Trop récente pour juger'); }
  if ((m50 && last > m50 * 1.25) || (c30 != null && c30 > 50)) { sc -= 1; N.push('Déjà beaucoup montée'); }
  if (vol != null) { if (vol > 6) { sc -= 1; N.push('Très agitée'); } else if (vol < 3.5) P.push('Prix plutôt calme'); }
  if (o.vq < 200000) { sc -= 1; N.push('Peu échangée'); } else if (o.vq > 5e6) P.push('Très échangée');
  const [k, v] = MEME.has(c) ? ['down', 'Exclu par tes règles'] : sc >= 2 ? ['up', 'Plutôt bon signal'] : sc <= -2 ? ['down', 'Plutôt mauvais signal'] : ['mid', 'À vérifier'];
  return { v, k, P, N, c7: chg(7), c30 };
}

const names = {};
try { for (const a of await get('/assets')) if (a.symbol && a.name) names[a.symbol] = a.name; } catch (e) { console.log('Noms indisponibles'); }
const L = [];
for (const o of await get('/ticker/24h')) {
  const m = /^([A-Z0-9]+)-EUR$/.exec(o.market); if (!m || STABLE.has(m[1])) continue;
  const p = +o.last, open = +o.open; if (!(p > 0)) continue;
  L.push({ c: m[1], n: names[m[1]] || m[1], p, ch: open > 0 ? ((p - open) / open) * 100 : null, vq: +o.volumeQuote || 0 });
}
L.sort((a, b) => b.vq - a.vq);
const top = L.slice(0, 50);
if (top.length < 10) throw new Error('Trop peu de cryptos reçues de Bitvavo');

const res = [];
for (const o of top) {
  try {
    const d = (await get(`/${o.c}-EUR/candles?interval=1d&limit=210`)).map((x) => [+x[0], +x[4]]).sort((a, b) => a[0] - b[0]).map((x) => x[1]).filter((v) => v > 0);
    res.push({ ...o, ...analyse(o.c, d, o) });
  } catch (e) { res.push({ ...o, v: 'Indisponible', k: 'mid', P: [], N: [] }); }
  await new Promise((r) => setTimeout(r, 120));
}

const by = (c) => res.find((x) => x.c === c);
const btc = by('BTC'), eth = by('ETH');
const ok = res.filter((x) => !MEME.has(x.c) && x.ch != null);
const ups = ok.filter((x) => x.ch > 0).length, downs = ok.filter((x) => x.ch < 0).length;
const best = [...ok].sort((a, b) => b.ch - a.ch)[0], worst = [...ok].sort((a, b) => a.ch - b.ch)[0];
const good = res.filter((x) => x.k === 'up' && !MEME.has(x.c)).map((x) => x.c);
const conseil = good.length
  ? `Signal plutôt bon pour : ${good.slice(0, 5).join(', ')}. À vérifier avant tout trade : stop entre −3 et −6 %, objectif au moins 2× le risque, 3 positions max.`
  : 'Aucun signal clairement bon ce soir. « Aucun trade aujourd’hui » est un bon choix.';

const report = {
  date: day, at: now.toISOString(), source: 'Bitvavo', test: FORCE && hour < 20,
  btc: btc && { p: btc.p, ch: btc.ch, v: btc.v, c7: btc.c7, c30: btc.c30 },
  eth: eth && { p: eth.p, ch: eth.ch, v: eth.v, c7: eth.c7, c30: eth.c30 },
  ups, downs, best: best && { c: best.c, n: best.n, ch: best.ch }, worst: worst && { c: worst.c, n: worst.n, ch: worst.ch },
  good, conseil,
  list: res.map((x) => ({ c: x.c, n: x.n, p: x.p, ch: x.ch, v: x.v, k: x.k })),
};

const dateFr = new Intl.DateTimeFormat('fr-BE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
const line = (x) => x ? `${x.c} ${eur(x.p)} (${pct(x.ch)} sur 24 h) : ${x.v}` : '';
const text = [
  line(btc), line(eth),
  `Marché : ${ups} en hausse, ${downs} en baisse sur 24 h.`,
  best && worst ? `Plus forte hausse : ${best.c} ${pct(best.ch)}. Plus forte baisse : ${worst.c} ${pct(worst.ch)}.` : '',
  conseil,
  'Ton rapport perso (tes gains et pertes) est dans l’appli.',
].filter(Boolean).join('\n');
report.text = text;

fs.mkdirSync('rapports', { recursive: true });
fs.writeFileSync(file, JSON.stringify(report, null, 1) + '\n');
let idx = [];
try { idx = JSON.parse(fs.readFileSync('rapports/index.json', 'utf8')); } catch (e) {}
idx = [day, ...idx.filter((d) => d !== day)].sort().reverse().slice(0, 90);
fs.writeFileSync('rapports/index.json', JSON.stringify(idx) + '\n');
console.log(text);

if (TOPIC) {
  const r = await fetch('https://ntfy.sh/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: TOPIC, title: `Rapport du ${dateFr}`, message: text, click: APP, tags: ['chart_with_upwards_trend'] }),
  });
  console.log('Notification :', r.status);
}
