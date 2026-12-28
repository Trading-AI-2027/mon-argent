// Robot 4 « Multi-sources » (argent fictif). Lancé par .github/workflows/rapport.yml, juste avant le rapport.
//  - À chaque passage : vérifie les stop-loss au prix Kraken Pro (prix Bitvavo en secours).
//  - Une fois par jour, au premier passage à partir de 20 h (Bruxelles) : décide pour Bitcoin et Ethereum.
// Résultat public dans robot4/robot4.json : argent fictif seulement, aucune clé, aucune donnée perso.
// Les clés viennent des secrets GitHub. Aucune adresse ni aucun message d'erreur d'une source n'est affiché ou
// enregistré, car ils peuvent contenir la clé.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const R4 = createRequire(import.meta.url)('../robot4/engine.js');

const TZ = 'Europe/Brussels', MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const KR = { BTC: 'XBTEUR', ETH: 'ETHEUR' }, KRK = { BTC: 'XXBTZEUR', ETH: 'XETHZEUR' }, CG = { BTC: 'bitcoin', ETH: 'ethereum' };
const AV_MAX = 5; // requêtes Alpha Vantage par jour
const brDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
const brHour = (t) => +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(t);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => { const n = v == null || v === '' ? NaN : +v; return Number.isFinite(n) ? n : null; };
const fr = (v, d = 1) => v.toFixed(d).replace('.', ',');

export async function passe({ now = Date.now(), fetch: F = fetch, env = process.env, dir = 'robot4', pause = 2000, log = console.log } = {}) {
  const file = path.join(dir, 'robot4.json'), hfile = path.join(dir, 'historique.json');
  // Un fichier illisible arrête tout : on ne repart jamais de zéro par erreur.
  const isNew = !fs.existsSync(file);
  const st = isNew ? R4.create(now) : JSON.parse(fs.readFileSync(file, 'utf8'));
  st.sources = st.sources || {};
  const day = brDay(now), hour = brHour(now), before = JSON.stringify([st.trades.length, st.lastDecision, Object.values(st.sources).map((s) => s.etat)]);
  const src = (k, etat, msg, t) => { st.sources[k] = { etat, msg, t: t || null, vu: now }; return etat === 'ok'; };

  const get = async (url, headers = {}, tries = 3) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await F(url, { headers, signal: AbortSignal.timeout(15000) }); if (r.ok) return await r.json(); } catch (e) { /* jamais affiché : peut contenir la clé */ }
      if (i < tries - 1) await wait(pause * (i + 1));
    }
    return null;
  };

  // ---------- Kraken Pro ----------
  const ohlc = async (k, interval, since) => {
    const j = await get(`https://api.kraken.com/0/public/OHLC?pair=${KR[k]}&interval=${interval}${since ? '&since=' + since : ''}`);
    const a = j && !(j.error || []).length && j.result && j.result[KRK[k]];
    return Array.isArray(a) ? a.map((x) => ({ t: x[0] * 1000, o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).filter((x) => x.c > 0).sort((x, y) => x.t - y.t) : null;
  };
  const coins = R4.CFG.coins, px = {}, bv = {};
  {
    const j = await get(`https://api.kraken.com/0/public/Ticker?pair=${coins.map((k) => KR[k]).join(',')}`);
    for (const k of coins) { const v = num(j && !(j.error || []).length && j.result && j.result[KRK[k]] && j.result[KRK[k]].c[0]); if (v > 0) px[k] = v; }
    src('kraken', coins.every((k) => px[k]) ? 'ok' : 'panne', coins.every((k) => px[k]) ? 'Prix des achats et des ventes' : 'Prix indisponible', now);
  }
  const krOk = st.sources.kraken.etat === 'ok';
  const evening = hour >= 20 && st.lastDecision !== day;
  if (!krOk || evening) {
    for (const k of coins) { const j = await get(`https://api.bitvavo.com/v2/ticker/price?market=${k}-EUR`); const v = num(j && j.price); if (v > 0) bv[k] = v; }
    const ok = coins.every((k) => bv[k]); src('bitvavo', ok ? 'ok' : 'panne', ok ? 'Deuxième contrôle du prix' : 'Prix indisponible', now);
  }
  const live = Object.fromEntries(coins.map((k) => [k, px[k] || bv[k]]).filter(([, v]) => v > 0));

  // ---------- 1. ventes de protection, à chaque passage ----------
  for (const k of Object.keys(st.pos)) {
    const p = st.pos[k], from = Math.max(p.t, (st.lastCheck || p.t) - 30 * MIN);
    // bougies de 15 min depuis le dernier passage : un stop touché entre deux passages n'est pas raté
    const bars = krOk ? await ohlc(k, 15, Math.floor(from / 1000) - 900) : null;
    const hit = (bars || []).find((b) => b.t >= from && b.t >= p.t && b.l <= p.stop);
    let at = null, price = null;
    if (hit) { at = Math.min(now, hit.t + 15 * MIN); price = Math.min(p.stop, hit.o); }
    else if (live[k] && live[k] <= p.stop) { at = now; price = live[k]; }
    if (price) {
      const tr = R4.sell(st, { day: brDay(at), t: at, coin: k, px: price, stop: true, why: R4.stopWhy(k) }, R4.CFG);
      if (tr) { st.decisions.push({ id: tr.id + '-stop', day: brDay(at), t: at, coin: k, act: 'vente', why: tr.why }); log(`Robot 4 : stop-loss ${k}.`); }
    } else if (live[k]) p.last = live[k];
  }
  st.lastCheck = krOk || Object.keys(st.pos).every((k) => live[k]) ? now : st.lastCheck;

  // ---------- 2. décision du jour ----------
  if (evening) {
    const today = Math.floor(now / DAY) * DAY, sig = {}, block = [], blockCoin = {}; let candlesOk = true;
    for (const k of coins) {
      const done = (a) => { const d = (a || []).filter((b) => b.t < today); return d.length && d[d.length - 1].t === today - DAY ? d : null; };
      let d = done(await ohlc(k, 1440));
      if (!d) { // clôtures Bitvavo en secours : seulement pour pouvoir vendre
        candlesOk = false;
        const a = await get(`https://api.bitvavo.com/v2/${k}-EUR/candles?interval=1d&limit=80`);
        d = done(Array.isArray(a) ? a.map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).sort((x, y) => x.t - y.t) : null);
      }
      sig[k] = d ? R4.signal(d) : null;
    }
    if (!krOk || !candlesOk) { block.push('les prix Kraken Pro ne sont pas complets'); src('kraken', 'panne', 'Prix ou clôtures incomplets', now); }

    if (coins.some((k) => sig[k] && live[k])) {
      const hist = fs.existsSync(hfile) ? JSON.parse(fs.readFileSync(hfile, 'utf8')) : { fg: {}, spy: {} };
      // CoinGecko : prix directement en euros
      {
        const key = (env.COINGECKO_API_KEY || '').trim();
        const j = await get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=eur&include_last_updated_at=true', key ? { 'x-cg-demo-api-key': key } : {});
        const p = {}, ts = []; for (const k of coins) { const o = j && j[CG[k]]; const v = num(o && o.eur), u = num(o && o.last_updated_at); if (v > 0 && u > 0) { p[k] = v; ts.push(u * 1000); } }
        const t = ts.length ? Math.min(...ts) : null;
        if (ts.length < coins.length) { src('coingecko', 'panne', 'Prix indisponible', t); block.push('CoinGecko ne répond pas'); }
        else if (now - t > 30 * MIN) { src('coingecko', 'ancien', 'Prix trop ancien', t); block.push('le prix CoinGecko est trop ancien'); }
        else {
          const g = {}; for (const k of coins) if (px[k]) g[k] = (px[k] / p[k] - 1) * 100;
          const bad = Object.keys(g).filter((k) => Math.abs(g[k]) > R4.CFG.maxGapPct);
          for (const k of bad) blockCoin[k] = `son prix n’est pas confirmé par CoinGecko (écart de ${fr(Math.abs(g[k]))} %)`;
          src('coingecko', bad.length ? 'ecart' : 'ok', bad.length ? `Écart de plus de 1 % : ${bad.join(', ')}` : 'Prix confirmé (écart de moins de 1 %)', t);
        }
      }
      // Bitvavo : deuxième contrôle
      if (st.sources.bitvavo.etat !== 'ok') block.push('Bitvavo ne répond pas');
      else {
        const bad = coins.filter((k) => px[k] && Math.abs(px[k] / bv[k] - 1) * 100 > R4.CFG.maxGapPct);
        for (const k of bad) blockCoin[k] = blockCoin[k] || `son prix n’est pas confirmé par Bitvavo (écart de ${fr(Math.abs(px[k] / bv[k] - 1) * 100)} %)`;
        src('bitvavo', bad.length ? 'ecart' : 'ok', bad.length ? `Écart de plus de 1 % : ${bad.join(', ')}` : 'Prix confirmé (écart de moins de 1 %)', now);
      }
      // CoinMarketCap : sentiment et dominance du Bitcoin
      let greed = null;
      {
        const key = (env.COINMARKETCAP_API_KEY || '').trim(), base = 'https://pro-api.coinmarketcap.com' + (key ? '' : '/public-api'), h = key ? { 'X-CMC_PRO_API_KEY': key } : {};
        const a = await get(base + '/v3/fear-and-greed/latest', h), b = await get(base + '/v1/global-metrics/quotes/latest', h);
        const val = num(a && a.data && a.data.value), label = a && a.data && a.data.value_classification, t1 = Date.parse(a && a.data && a.data.update_time), dom = num(b && b.data && b.data.btc_dominance), t2 = Date.parse(b && b.data && b.data.last_updated);
        const t = Math.min(t1, t2) || null;
        if (val == null || !label || dom == null || !t) { src('coinmarketcap', 'panne', 'Sentiment ou dominance indisponible', t); block.push('CoinMarketCap ne répond pas'); }
        else if (now - t1 > 48 * HOUR || now - t2 > 24 * HOUR) { src('coinmarketcap', 'ancien', 'Données trop anciennes', t); block.push('les données CoinMarketCap sont trop anciennes'); }
        else { greed = R4.isGreed(label); st.marche = { sentiment: Math.round(val), label: String(label).slice(0, 20), dominance: dom, t }; src('coinmarketcap', 'ok', 'Sentiment et dominance du Bitcoin', t); }
        // historique du sentiment, pour l'onglet Test
        const H = await get(base + '/v3/fear-and-greed/historical?limit=500', h, 1);
        for (const x of (H && Array.isArray(H.data) && H.data) || []) { const ts = num(x.timestamp) ? +x.timestamp * 1000 : Date.parse(x.timestamp); if (ts > 0 && x.value_classification) hist.fg[R4.dayKey(ts)] = String(x.value_classification).slice(0, 20); }
      }
      // Alpha Vantage : ETF SPY (la clé est dans l'adresse : ne jamais l'afficher)
      let spyBelow = null;
      {
        const key = (env.ALPHAVANTAGE_API_KEY || '').trim();
        if (!st.av || st.av.day !== day) st.av = { day, n: 0 };
        let j = null;
        for (let i = 0; key && i < 2 && !j && st.av.n < AV_MAX; i++) {
          if (i) await wait(pause);
          st.av.n++; const r = await get(`https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=SPY&outputsize=compact&apikey=${encodeURIComponent(key)}`, {}, 1);
          j = r && r['Time Series (Daily)'] ? r['Time Series (Daily)'] : null;
        }
        // la séance américaine du jour n'est pas finie à 20 h : on ne garde que les jours d'avant
        for (const d of Object.keys(j || {})) { const c = num(j[d]['4. close']); if (/^\d{4}-\d\d-\d\d$/.test(d) && d < day && c > 0) hist.spy[d] = c; }
        const s = j ? R4.spyAt(hist.spy, day) : null;
        if (!key) { src('alphavantage', 'cle', 'Clé absente dans GitHub Secrets'); block.push('la clé Alpha Vantage n’est pas encore ajoutée'); }
        else if (!j) { src('alphavantage', 'panne', 'Pas de réponse ou limite atteinte'); block.push('Alpha Vantage ne répond pas'); }
        else if (!s) { src('alphavantage', 'ancien', 'Données trop anciennes'); block.push('les données de la bourse américaine sont trop anciennes'); }
        else { spyBelow = s.below; st.spy = { day: s.day, close: s.close, ma: s.ma }; src('alphavantage', 'ok', `SPY ${s.below ? 'sous' : 'au-dessus de'} sa moyenne 50 jours`, Date.parse(s.day + 'T21:00:00Z')); }
      }
      const out = R4.decide(st, { day, t: now, sig, px: live, block, blockCoin, greed, spyBelow });
      if (px.BTC && !st.btc0) st.btc0 = { t: now, px: px.BTC }; // point de départ du « Bitcoin gardé »
      st.curve.push({ t: now, eq: R4.equity(st, live), btc: live.BTC || null });
      fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(hfile, JSON.stringify(hist) + '\n');
      log('Robot 4, décision : ' + out.map((d) => d.coin + ' ' + d.act).join(', '));
    } else log('Robot 4 : aucun prix disponible, décision reportée au prochain passage.');
  }

  // ---------- enregistrer (seulement s'il y a du nouveau, ou toutes les 2 h environ) ----------
  if (Object.keys(live).length === coins.length) { st.px = live; st.val = R4.equity(st, live); }
  st.decisions = st.decisions.slice(-400); st.curve = st.curve.slice(-1500);
  const after = JSON.stringify([st.trades.length, st.lastDecision, Object.values(st.sources).map((s) => s.etat)]);
  if (isNew || before !== after || now - (st.at || 0) > 110 * MIN) {
    st.at = now; fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(st, null, 1) + '\n'); fs.renameSync(file + '.tmp', file);
    log('Robot 4 enregistré.');
  } else log('Robot 4 : rien de nouveau.');
  return st;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  passe().catch((e) => { console.log('Robot 4 : passage impossible (' + (e && e.name) + ').'); process.exitCode = 1; });
