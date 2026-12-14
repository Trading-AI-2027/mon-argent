// Récupère les titres d'actualité crypto (flux RSS publics) et les relie aux cryptos citées.
// Écrit actus/actus.json (public : titres, liens, sources, dates. Aucune donnée personnelle, pas le texte des articles).
import fs from 'node:fs';
const FEEDS = [
  ['Cryptoast', 'https://cryptoast.fr/feed/'],
  ['Journal du Coin', 'https://journalducoin.com/feed/'],
  ['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'],
  ['Cointelegraph', 'https://cointelegraph.com/rss'],
  ['Decrypt', 'https://decrypt.co/feed'],
];
const FILE = 'actus/actus.json';
let old = { at: 0, items: [] };
try { old = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
if (process.env.FORCE !== '1' && Date.now() - (old.at || 0) < 2 * 36e5) { console.log('Actus : à jour.'); process.exit(0); }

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
      items.push({ t: d, title: title.slice(0, 220), link, src, lang: /cryptoast|journal du coin/i.test(src) ? 'fr' : 'en', coins });
      n++;
    }
    console.log(src, ':', n, 'titres');
  } catch (e) { console.log(src, 'injoignable'); }
}
if (!items.length) { console.log('Actus : aucun flux lisible, fichier inchangé.'); process.exit(0); }
const seen = new Set();
const out = items.sort((a, b) => b.t - a.t).filter((x) => { const k = x.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 400);
fs.mkdirSync('actus', { recursive: true });
fs.writeFileSync(FILE, JSON.stringify({ at: Date.now(), items: out }) + '\n');
console.log('Actus :', out.length, 'titres enregistrés.');
