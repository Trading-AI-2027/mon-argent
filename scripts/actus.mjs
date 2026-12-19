// Récupère les titres d'actualité crypto (flux RSS publics) et les relie aux cryptos citées.
// Écrit actus/actus.json (public : titres, liens, sources, dates. Aucune donnée personnelle, pas le texte des articles).
import fs from 'node:fs';
const FEEDS = [
  ['Cryptoast', 'https://cryptoast.fr/feed/'],
  ['Journal du Coin', 'https://journalducoin.com/feed/'],
  ['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'],
  ['Cointelegraph', 'https://cointelegraph.com/rss'],
  ['Decrypt', 'https://decrypt.co/feed'],
  // Google Actualités : recherches publiques (titres seulement)
  ['Google Actualités', 'https://news.google.com/rss/search?q=crypto+OR+bitcoin+when:2d&hl=fr&gl=BE&ceid=BE:fr'],
  ['Google News', 'https://news.google.com/rss/search?q=crypto+(hack+OR+exploit+OR+delisting+OR+lawsuit+OR+SEC+OR+bankruptcy+OR+depeg)+when:7d&hl=en-US&gl=US&ceid=US:en'],
];
// mauvaise nouvelle grave : piratage, retrait d'une plateforme, fraude, procès, faillite, perte de parité, retraits bloqués…
// (pas les simples baisses de prix, qui sont déjà dans le prix)
const BAD = /\b(hack(?:ed|s|er|ers)?|exploit(?:ed|s)?|drain(?:ed|s)?|stolen|heist|pirat(?:age|é|ée|és)|rug ?pull|delist(?:s|ed|ing)?|retir(?:é|ée|és|ées) de la cote|fraud|fraude|scam|arnaque|ponzi|bankrupt(?:cy)?|faillite|insolven\w*|lawsuit|sues|sued|poursuites?|plainte|arrest(?:ed)?|depeg(?:ged|s)?|perd sa parité|halt(?:s|ed)? withdrawals|suspend(?:s|ed)? withdrawals|retraits (?:bloqués|suspendus|gelés)|vulnerabilit(?:y|ies)|faille|token unlock|déblocage de jetons)\b/i;
const FILE = 'actus/actus.json';
let old = { at: 0, items: [] };
try { old = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
if (process.env.FORCE !== '1' && old.bourse && Date.now() - (old.at || 0) < 2 * 36e5) { console.log('Actus : à jour.'); process.exit(0); }

const dec = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
const tag = (x, t) => { const m = new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(x); return m ? dec(m[1]) : ''; };

// cryptos connues de Bitvavo, pour relier un titre à une crypto
let assets = [];
try { assets = await (await fetch('https://api.bitvavo.com/v2/assets')).json(); } catch (e) {}
const COMMON = new Set(['ONE', 'SUN', 'GAS', 'KEY', 'MASK', 'ACT', 'CAT', 'BAT', 'DAO', 'FUN', 'GO', 'ID', 'OM', 'OP', 'S', 'T', 'X', 'AI', 'ME', 'IO', 'MOVE', 'TRUMP', 'NOT', 'PEOPLE', 'MEME', 'DOGS', 'ZRO', 'BIG', 'FLOW', 'RUNE', 'SAFE', 'WAVES', 'CORE', 'ALPHA', 'UNI', 'NEAR', 'EDGE', 'BLUR', 'HIGH', 'LINK', 'BEAM', 'PORTAL', 'CELO', 'EUR', 'USD', 'SOON', 'BABY', 'HOME', 'LIVE', 'GOOD', 'OPEN', 'SAGA', 'STORY', 'PRIME', 'MAGIC', 'TRUE', 'ZERO', 'LAYER', 'WALLET', 'POWER', 'STAR', 'TOWN', 'BOUNTY', 'MORE', 'NEXT', 'STRK', 'HYPE', 'SPELL', 'PUMP', 'MINT', 'TREE']);
const matchers = [];
for (const a of assets) {
  const sym = a.symbol, nm = (a.name || '').trim();
  if (!sym) continue;
  const pats = [];
  if (sym.length >= 3 && !COMMON.has(sym)) pats.push(new RegExp(`(^|[^A-Za-z0-9$])\\$?${sym}([^A-Za-z0-9]|$)`));
  if (nm.length >= 4 && !COMMON.has(nm.toUpperCase()) && !COMMON.has(sym)) pats.push(new RegExp(`(^|[^A-Za-zÀ-ÿ])${nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-zÀ-ÿ]|$)`, 'i'));
  if (pats.length) matchers.push([sym, pats]);
}
// quelques noms courants
const ALIAS = { BTC: [/bitcoin/i], ETH: [/\bethereum\b|\bether\b/i], XRP: [/\bripple\b|\bXRP\b/], SOL: [/\bsolana\b/i], ADA: [/\bcardano\b/i], LINK: [/\bchainlink\b/i], UNI: [/\buniswap\b/i], NEAR: [/\bnear protocol\b/i] };
for (const [k, r] of Object.entries(ALIAS)) matchers.push([k, r]);

const items = [];
for (const [src, url] of FEEDS) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'mon-argent-actus/1.0' } });
    if (!r.ok) { console.log(src, 'HTTP', r.status); continue; }
    const xml = await r.text();
    const parts = xml.split(/<item[\s>]/i).slice(1);
    let n = 0;
    for (const p of parts) {
      const title = tag(p, 'title'), link = tag(p, 'link') || (/<link[^>]*href="([^"]+)"/i.exec(p) || [])[1] || '', d = Date.parse(tag(p, 'pubDate') || tag(p, 'dc:date') || tag(p, 'published'));
      if (!title || !/^https:\/\//.test(link) || !d || Date.now() - d > 7 * 864e5) continue;
      const coins = [...new Set(matchers.filter(([, ps]) => ps.some((re) => re.test(title))).map(([s]) => s))].slice(0, 6);
      let tl = title, s2 = src;
      // Google : « Titre - Journal »
      if (/google/i.test(src)) { const m = / - ([^-]{2,60})$/.exec(title); if (m) { tl = title.slice(0, m.index); s2 = m[1].trim(); } }
      const coins2 = [...new Set(matchers.filter(([, ps]) => ps.some((re) => re.test(tl))).map(([s]) => s))].slice(0, 6);
      items.push({ t: d, title: tl.slice(0, 220), link, src: s2, lang: /cryptoast|journal du coin|actualités/i.test(src) ? 'fr' : 'en', coins: coins2, bad: BAD.test(tl) ? 1 : 0 });
      n++;
    }
    console.log(src, ':', n, 'titres');
  } catch (e) { console.log(src, 'injoignable'); }
}
// météo de la Bourse américaine (le Bitcoin la suit souvent) : Nasdaq 100, S&P 500, Nvidia, Apple
const BOURSE = [['NDX', 'Nasdaq 100', '^NDX', '^ndx'], ['SPX', 'S&P 500', '^GSPC', '^spx'], ['NVDA', 'Nvidia', 'NVDA', 'nvda.us'], ['AAPL', 'Apple', 'AAPL', 'aapl.us']];
const bourse = [];
for (const [k, n, ysym, ssym] of BOURSE) {
  let cl = [];
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ysym)}?range=1y&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.ok) { const j = await r.json(), q = j.chart.result[0]; cl = q.timestamp.map((t, i) => [t * 1000, q.indicators.quote[0].close[i]]).filter((x) => x[1] > 0); }
    else console.log('Bourse', k, 'Yahoo HTTP', r.status);
  } catch (e) { console.log('Bourse', k, 'Yahoo injoignable'); }
  if (cl.length < 60) try {
    const r = await fetch(`https://stooq.com/q/d/l/?s=${ssym}&i=d`);
    if (r.ok) { const L = (await r.text()).trim().split('\n').slice(1).map((l) => l.split(',')).filter((x) => +x[4] > 0); cl = L.slice(-260).map((x) => [Date.parse(x[0]), +x[4]]); }
  } catch (e) { console.log('Bourse', k, 'Stooq injoignable'); }
  if (cl.length < 60) continue;
  const last = cl[cl.length - 1], prev = cl[cl.length - 2], avg = (m) => cl.slice(-m).reduce((a, x) => a + x[1], 0) / m;
  bourse.push({ k, n, t: last[0], p: last[1], d1: (last[1] / prev[1] - 1) * 100, m30: (last[1] / cl[Math.max(0, cl.length - 22)][1] - 1) * 100, a50: avg(50), a200: cl.length >= 200 ? avg(200) : null });
}
console.log('Bourse :', bourse.map((b) => b.k).join(', ') || 'rien');
if (!items.length && !bourse.length) { console.log('Actus : aucun flux lisible, fichier inchangé.'); process.exit(0); }
if (!items.length) items.push(...(old.items || []));
// date à laquelle chaque titre a été vu pour la première fois (le robot ne peut pas tenir compte d'un titre avant de l'avoir vu)
const firstSeen = new Map((old.items || []).map((x) => [x.link, x.seen || x.t]));
for (const x of items) x.seen = firstSeen.get(x.link) || Date.now();
const seen = new Set();
const out = items.sort((a, b) => b.t - a.t).filter((x) => { const k = x.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 400);
fs.mkdirSync('actus', { recursive: true });
fs.writeFileSync(FILE, JSON.stringify({ at: Date.now(), items: out, bourse: bourse.length ? bourse : (old.bourse || []) }) + '\n');
console.log('Actus :', out.length, 'titres enregistrés.');
