// Tests du Robot 4, sans Internet : node --test scripts/robot4.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { passe } from './robot4.mjs';
const R4 = createRequire(import.meta.url)('../robot4/engine.js');
const DAY = 864e5, MIN = 6e4;
const SECRETS = { COINGECKO_API_KEY: 'CLE-CG-SECRETE', COINMARKETCAP_API_KEY: 'CLE-CMC-SECRETE', ALPHAVANTAGE_API_KEY: 'CLE-AV-SECRETE' };
const T20 = Date.parse('2026-12-28T19:07:00Z'); // 20 h 07 à Bruxelles, en hiver

// journées terminées jusqu'à la veille + journée en cours ; monte (dir=1) ou descend (dir=-1)
function daily(now, px, dir, n = 80) { const t0 = Math.floor(now / DAY) * DAY, a = []; for (let i = n; i >= 0; i--) { const c = px * (1 - dir * i * 0.003); a.push({ t: t0 - i * DAY, o: c, h: c * 1.012, l: c * 0.988, c }); } return a; }
function monde(o = {}) {
  const w = Object.assign({ now: T20, px: { BTC: 50000, ETH: 2000 }, dir: { BTC: 1, ETH: 1 }, cg: 1, bv: 1, label: 'Neutral', spyDir: 1, down: [], low15: null, calls: [] }, o);
  const ok = (j) => ({ ok: true, json: async () => j }), K = { XBTEUR: ['BTC', 'XXBTZEUR'], ETHEUR: ['ETH', 'XETHZEUR'] };
  w.fetch = async (url, opt = {}) => {
    const u = new URL(url); w.calls.push({ url, headers: opt.headers || {} });
    if (w.down.some((d) => url.includes(d))) throw new Error('échec ' + url); // l'erreur contient l'adresse, donc la clé
    if (u.pathname.endsWith('/Ticker')) return ok({ error: [], result: { XXBTZEUR: { c: [String(w.px.BTC)] }, XETHZEUR: { c: [String(w.px.ETH)] } } });
    if (u.pathname.endsWith('/OHLC')) {
      const [k, kk] = K[u.searchParams.get('pair')], q = (b) => [b.t / 1000, String(b.o), String(b.h), String(b.l), String(b.c), '0', '1', 1];
      if (u.searchParams.get('interval') === '1440') return ok({ error: [], result: { [kk]: daily(w.now, w.px[k], w.dir[k]).map(q), last: 0 } });
      const t = Math.floor(w.now / (15 * MIN)) * 15 * MIN, low = (w.low15 && w.low15[k]) || w.px[k];
      return ok({ error: [], result: { [kk]: [{ t: t - 15 * MIN, o: w.px[k], h: w.px[k], l: low, c: w.px[k] }].map(q), last: 0 } });
    }
    if (u.pathname.endsWith('/ticker/price')) return ok({ price: String(w.px[u.searchParams.get('market').slice(0, 3)] * w.bv) });
    if (u.pathname.endsWith('/candles')) { const k = u.pathname.split('/')[2].slice(0, 3); return ok(daily(w.now, w.px[k], w.dir[k]).map((b) => [b.t, b.o, b.h, b.l, b.c, 1]).reverse()); }
    if (u.host === 'api.coingecko.com') { const t = Math.floor((w.cgT || w.now - MIN) / 1000); return ok({ bitcoin: { eur: w.px.BTC * w.cg, last_updated_at: t }, ethereum: { eur: w.px.ETH * w.cg, last_updated_at: t } }); }
    if (u.pathname.endsWith('/fear-and-greed/latest')) return ok({ data: { value: 50, value_classification: w.label, update_time: new Date(w.now - 36e5).toISOString() } });
    if (u.pathname.endsWith('/historical')) return ok({ data: [{ timestamp: String(Math.floor(w.now / DAY) * 86400 - 86400), value: 40, value_classification: 'Fear' }] });
    if (u.pathname.endsWith('/quotes/latest')) return ok({ data: { btc_dominance: 55.3, last_updated: new Date(w.now - 5 * MIN).toISOString() } });
    if (u.host === 'www.alphavantage.co') {
      if (w.avLimit) return ok({ Information: 'We have detected your API key as CLE-AV-SECRETE and our limit is 25 requests per day' });
      const s = {}; for (const b of daily(w.now - DAY, 700, w.spyDir, 99)) s[R4.dayKey(b.t)] = { '4. close': String(b.c) }; return ok({ 'Time Series (Daily)': s });
    }
    throw new Error('adresse inattendue');
  };
  return w;
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'r4-'));
const run = (dir, w, env = SECRETS) => passe({ now: w.now, fetch: w.fetch, env, dir, pause: 0, log: (m) => (w.logs = w.logs || []).push(m) });
const buys = (st) => st.trades.filter((x) => x.type === 'achat'), sells = (st) => st.trades.filter((x) => x.type === 'vente');

test('achète quand tout est vert, et ne risque jamais plus de 1 % frais compris', async () => {
  const st = await run(tmp(), monde());
  assert.equal(buys(st).length, 2);
  for (const b of buys(st)) {
    const atStop = b.q * b.stop * (1 - 0.0005) * (1 - 0.004);
    assert.ok(b.eur - atStop <= 5 + 1e-6, 'perte au stop ' + (b.eur - atStop));
    const d = (1 - b.stop / b.price) * 100; assert.ok(d >= 3 - 1e-9 && d <= 6 + 1e-9);
  }
  assert.ok(st.cash > 0);
});
test('relancer ne crée jamais deux fois le même trade, même si l’état enregistré est perdu', async () => {
  const dir = tmp(), a = await run(dir, monde());
  const b = await run(dir, monde({ now: T20 + 10 * MIN })); assert.deepEqual(b.trades, a.trades);
  const d2 = tmp(), c = await run(d2, monde()); assert.deepEqual(c.trades.map((x) => x.id), a.trades.map((x) => x.id));
  assert.equal(new Set(a.trades.map((x) => x.id)).size, a.trades.length);
  // même en forçant une deuxième décision le même jour
  const f = JSON.parse(fs.readFileSync(path.join(dir, 'robot4.json'))); delete f.lastDecision; f.pos = {}; fs.writeFileSync(path.join(dir, 'robot4.json'), JSON.stringify(f));
  assert.equal(buys(await run(dir, monde({ now: T20 + 20 * MIN }))).length, 2);
});
test('avant 20 h : pas de décision ; 20 h de Bruxelles respecté en été et en hiver', async () => {
  for (const [t, n] of [['2026-12-28T18:59:00Z', 0], ['2026-12-28T19:01:00Z', 2], ['2026-07-15T17:59:00Z', 0], ['2026-07-15T18:01:00Z', 2]])
    assert.equal((await run(tmp(), monde({ now: Date.parse(t) }))).trades.length, n, t);
});
test('sous la moyenne 50 jours : pas d’achat, et vente si la crypto est détenue', async () => {
  const dir = tmp(); assert.equal((await run(tmp(), monde({ dir: { BTC: -1, ETH: -1 } }))).trades.length, 0);
  await run(dir, monde()); const st = await run(dir, monde({ now: T20 + DAY, dir: { BTC: -1, ETH: 1 } }));
  assert.deepEqual(sells(st).map((x) => x.coin), ['BTC']); assert.ok(st.pos.ETH);
});
test('montant divisé par deux (une seule fois) en avidité extrême ou si SPY est sous sa moyenne', async () => {
  const full = buys(await run(tmp(), monde()))[0].eur;
  for (const o of [{ label: 'Extreme greed' }, { spyDir: -1 }, { label: 'Extreme Greed', spyDir: -1 }]) assert.ok(Math.abs(buys(await run(tmp(), monde(o)))[0].eur - full / 2) < 1e-9);
  assert.equal(buys(await run(tmp(), monde({ label: 'Greed' })))[0].eur, full);
});
test('écart de plus de 1 %, source en panne, trop ancienne ou clé absente : aucun achat', async () => {
  for (const o of [{ cg: 1.011 }, { cg: 0.985 }, { bv: 1.02 }, { down: ['coingecko'] }, { down: ['coinmarketcap'] }, { down: ['alphavantage'] }, { down: ['bitvavo'] }, { down: ['kraken'] }, { down: ['interval=1440'] }, { avLimit: true }, { cgT: T20 - 2 * 36e5 }]) {
    const st = await run(tmp(), monde(o)); assert.equal(st.trades.length, 0, JSON.stringify(o)); assert.equal(st.decisions.length, 2);
  }
  assert.equal((await run(tmp(), monde(), {})).trades.length, 0);
  assert.equal(buys(await run(tmp(), monde({ cg: 1.009 }))).length, 2);
});
test('stop-loss : actif même si les autres sources sont en panne, et un creux entre deux passages est vu', async () => {
  const D = ['coingecko', 'coinmarketcap', 'alphavantage'];
  let dir = tmp(); await run(dir, monde());
  let st = await run(dir, monde({ now: T20 + 60 * MIN, px: { BTC: 46000, ETH: 2000 }, down: [...D, 'kraken'] })); // Kraken en panne : prix Bitvavo
  assert.deepEqual(sells(st).map((x) => x.coin), ['BTC']);
  dir = tmp(); const a = await run(dir, monde()), stop = a.pos.BTC.stop;
  st = await run(dir, monde({ now: T20 + 60 * MIN, low15: { BTC: 46000 }, down: D })); // le prix est déjà remonté
  assert.equal(sells(st).length, 1); assert.ok(Math.abs(sells(st)[0].price - stop * 0.9995) < 1e-6);
  st = await run(dir, monde({ now: T20 + DAY })); assert.equal(buys(st).filter((x) => x.coin === 'BTC').length, 1, 'pas de rachat avant 3 jours');
  st = await run(dir, monde({ now: T20 + 4 * DAY })); assert.equal(buys(st).filter((x) => x.coin === 'BTC').length, 2);
});
test('toutes les prix en panne : décision reportée ; vente sous la moyenne possible avec Bitvavo seul', async () => {
  let dir = tmp(); let st = await run(dir, monde({ down: ['kraken', 'bitvavo'] })); assert.equal(st.lastDecision, undefined);
  st = await run(dir, monde({ now: T20 + 10 * MIN })); assert.equal(buys(st).length, 2);
  st = await run(dir, monde({ now: T20 + DAY, dir: { BTC: -1, ETH: -1 }, down: ['kraken', 'coingecko', 'coinmarketcap', 'alphavantage'] })); assert.equal(sells(st).length, 2);
});
test('les clés ne sortent jamais : ni fichiers, ni journaux ; et chacune ne va qu’à sa source', async () => {
  for (const o of [{}, { avLimit: true }, { down: ['alphavantage', 'coingecko', 'coinmarketcap'] }]) {
    const dir = tmp(), w = monde(o); await run(dir, w);
    const all = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('') + (w.logs || []).join('');
    assert.ok(!/SECRETE/.test(all));
    for (const c of w.calls) { const t = c.url + JSON.stringify(c.headers);
      if (/CLE-CG/.test(t)) assert.match(c.url, /^https:\/\/api\.coingecko\.com\//); if (/CLE-CMC/.test(t)) assert.match(c.url, /^https:\/\/pro-api\.coinmarketcap\.com\//); if (/CLE-AV/.test(t)) assert.match(c.url, /^https:\/\/www\.alphavantage\.co\//); }
  }
});
test('Alpha Vantage : jamais plus de 5 requêtes par jour', async () => {
  const dir = tmp(); let n = 0;
  for (let i = 0; i < 12; i++) { const w = monde({ now: T20 + i * 10 * MIN, avLimit: true }); await run(dir, w); n += w.calls.filter((c) => c.url.includes('alphavantage')).length; }
  assert.ok(n >= 1 && n <= 5, 'requêtes : ' + n);
});
test('un fichier abîmé ne fait pas repartir le robot de zéro', async () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'robot4.json'), '{abîmé'); await assert.rejects(run(dir, monde()));
  assert.equal(fs.readFileSync(path.join(dir, 'robot4.json'), 'utf8'), '{abîmé');
});
test('test sur le passé : changer le futur ne change rien au passé, et les comptes tombent juste', () => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, mk = (p) => { const a = []; for (let i = 0; i < 400; i++) { const o = p; p *= 1 + (rnd() - 0.49) * 0.06; a.push({ t: i * DAY + 1.7e12 - (1.7e12 % DAY), o, h: Math.max(o, p) * 1.01, l: Math.min(o, p) * 0.99, c: p }); } return a; };
  const d = { BTC: mk(50000), ETH: mk(2000) }, cut = 250, A = R4.backtest(d, { start: 0 });
  const d2 = Object.fromEntries(Object.entries(d).map(([k, a]) => [k, a.map((b, i) => (i < cut ? b : { ...b, o: b.o * 3, h: b.h * 3, l: b.l * 0.2, c: b.c * 2 }))]));
  const B = R4.backtest(d2, { start: 0 }), lim = d.BTC[cut].t, f = (R) => R.st.trades.filter((x) => x.t < lim);
  assert.ok(f(A).length > 3); assert.deepEqual(f(B), f(A));
  const flow = A.st.trades.reduce((c, x) => c + (x.type === 'achat' ? -x.eur : x.eur), 500); assert.ok(Math.abs(flow - A.st.cash) < 1e-6);
  assert.equal(A.fgDays, 0); assert.equal(A.spyDays, 0);
});
