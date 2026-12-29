// Lancé chaque heure par .github/workflows/rapport.yml. Vrais prix Bitvavo, aucun prix inventé.
// 1) Vers 20 h (Bruxelles) : rapport du marché, enregistré dans rapports/ (public, sans donnée perso).
// 2) Chaque heure : alertes privées par notification (gains/pertes, stop, objectif, crypto intéressante).
// Rien de personnel n'est écrit dans les journaux ni dans le dépôt : seulement dans la notification.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const BotEngine = createRequire(import.meta.url)('../bot/engine.js');

const API = 'https://api.bitvavo.com/v2';
const TZ = 'Europe/Brussels';
const TOPIC = process.env.NTFY_TOPIC || '';
const APP = 'https://trading-ai-2027.github.io/mon-argent/';
const FORCE = process.env.FORCE === '1';
const STATE = 'etat/etat.json'; // gardé dans le cache GitHub, pas dans le dépôt
const STABLE = new Set(['USDC','USDT','EURC','EUROC','DAI','EURT','PYUSD','USDE','FDUSD','TUSD','USDS','RLUSD','USD1','EURQ','EURR','USDQ','USDR']);
const MEME = new Set(['DOGE','SHIB','PEPE','BONK','WIF','FLOKI','TRUMP','MELANIA','MOG','USELESS','POPCAT','PENGU','FARTCOIN','SPX','BRETT','TURBO','NEIRO','MEW','BOME','PNUT','GOAT','MOODENG','DOGS','WEN','MYRO','SLERF','BABYDOGE','LADYS','ELON','CAT','MAGA','PEOPLE','MEME','SNEK','TOSHI','GIGA','AI16Z','CHILLGUY','BAN','PONKE','MICHI','SUNDOG','APU','BOBO','WOJAK','COQ','KEKIUS','PUMP','DEGEN','HIPPO','SATS','ORDI','1000SATS','LUCE','ACT','VINE','JELLYJELLY','PIPPIN']);

const now = new Date();
const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const hour = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now);
const file = `rapports/${day}.json`;
const already = fs.existsSync(file) && !JSON.parse(fs.readFileSync(file, 'utf8')).test;
const evening = FORCE || (hour >= 20 && hour <= 22 && !already);

let st = {};
try { st = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch (e) {}
st.sent = st.sent || {};
for (const k of Object.keys(st.sent)) if (Date.now() - st.sent[k] > 8 * 864e5) delete st.sent[k];
const once = (k) => { if (st.sent[k]) return false; st.sent[k] = Date.now(); return true; };

const get = async (path) => {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(API + path); if (r.ok) return r.json(); console.log('HTTP', r.status, path); }
    catch (e) { console.log('Erreur', e.message, path); }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('Bitvavo ne répond pas pour ' + path);
};
const fr = (v, d = 2) => v.toLocaleString('fr-BE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = (v) => (v < 0 ? '−' : '') + (Math.abs(v) >= 1 || v === 0 ? fr(Math.abs(v)) : Math.abs(v).toLocaleString('fr-BE', { maximumSignificantDigits: 4 })) + ' €';
const money = (v) => (v < 0 ? '−' : '') + fr(Math.abs(v)) + ' €';
const sgn = (v) => (v > 0 ? '+' : '') + money(v);
const pct = (v) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + fr(Math.abs(v), 1) + ' %');

async function notify(title, message, tags) {
  if (!TOPIC) return;
  try {
    const r = await fetch('https://ntfy.sh/', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: TOPIC, title, message, click: APP, tags }) });
    console.log('Notification envoyée :', r.status);
  } catch (e) { console.log('Notification impossible'); }
}

// Même logique que la fiche de l'appli
function analyse(c, cl, o) {
  const n = cl.length; if (n < 2) return { v: 'À vérifier', k: 'mid', P: [], N: [], sc: -9, top: false };
  const last = o.p;
  const chg = (k) => (n > k ? ((last - cl[n - 1 - k]) / cl[n - 1 - k]) * 100 : null);
  const ma = (k) => (n >= k ? cl.slice(-k).reduce((a, b) => a + b, 0) / k : null);
  const m50 = ma(50), m200 = ma(200), c30 = chg(30);
  const rets = []; for (let i = Math.max(1, n - 30); i < n; i++) rets.push(cl[i] / cl[i - 1] - 1);
  const vol = rets.length >= 10 ? Math.sqrt(rets.reduce((a, r) => a + r * r, 0) / rets.length) * 100 : null;
  const P = [], N = []; let sc = 0;
  if (m50 && m200) {
    if (last > m50 && m50 > m200) { sc += 2; P.push('tendance à la hausse'); }
    else if (last < m50 && m50 < m200) { sc -= 2; N.push('tendance à la baisse'); }
    else N.push('tendance pas claire');
  } else if (m50) { sc -= 1; N.push('crypto récente'); if (last > m50) { sc += 1; P.push('monte depuis quelques semaines'); } else { sc -= 1; N.push('baisse depuis quelques semaines'); } }
  else { sc -= 2; N.push('trop récente pour juger'); }
  const hot = (m50 && last > m50 * 1.25) || (c30 != null && c30 > 50);
  if (hot) { sc -= 1; N.push('déjà beaucoup montée'); }
  if (vol != null) { if (vol > 6) { sc -= 1; N.push('très agitée'); } else if (vol < 3.5) P.push('prix plutôt calme'); }
  if (o.vq < 200000) { sc -= 1; N.push('peu échangée'); } else if (o.vq > 5e6) P.push('très échangée');
  const [k, v] = MEME.has(c) ? ['down', 'Exclu par tes règles'] : sc >= 2 ? ['up', 'Plutôt bon signal'] : sc <= -2 ? ['down', 'Plutôt mauvais signal'] : ['mid', 'À vérifier'];
  // « intéressante » : bon signal net, pas surchauffée, pas trop agitée, bien échangée, et monte cette semaine
  const top = k === 'up' && !hot && vol != null && vol < 6 && o.vq > 1e6 && (chg(7) ?? 0) > 0 && m200 != null;
  return { v, k, P, N, sc, c7: chg(7), c30, top };
}

// ---------- marché ----------
const names = {};
try { for (const a of await get('/assets')) if (a.symbol && a.name) names[a.symbol] = a.name; } catch (e) {}
const L = [];
for (const o of await get('/ticker/24h')) {
  const m = /^([A-Z0-9]+)-EUR$/.exec(o.market); if (!m) continue;
  const p = +o.last, open = +o.open; if (!(p > 0)) continue;
  L.push({ c: m[1], n: names[m[1]] || m[1], p, open: open > 0 ? open : null, ch: open > 0 ? ((p - open) / open) * 100 : null, vq: +o.volumeQuote || 0 });
}
const price = Object.fromEntries(L.map((x) => [x.c, x]));
const top50 = L.filter((x) => !STABLE.has(x.c)).sort((a, b) => b.vq - a.vq).slice(0, 50);
if (top50.length < 10) throw new Error('Trop peu de cryptos reçues de Bitvavo');
const res = [], daily = {};
for (const o of top50) {
  try {
    const raw = (await get(`/${o.c}-EUR/candles?interval=1d&limit=1000`)).map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).sort((a, b) => a.t - b.t).filter((x) => x.c > 0);
    daily[o.c] = raw;
    const d = raw.slice(-210).map((x) => x.c);
    res.push({ ...o, ...analyse(o.c, d, o) });
  } catch (e) { res.push({ ...o, v: 'Indisponible', k: 'mid', P: [], N: [], top: false }); }
  await new Promise((r) => setTimeout(r, 100));
}

// ---------- alerte « crypto intéressante » (max 2 par passage, 1 fois par semaine par crypto) ----------
const prevUp = new Set(st.up || []);
const firstRun = !st.up;
let nTop = 0;
for (const x of res.filter((x) => x.top && !MEME.has(x.c)).sort((a, b) => b.vq - a.vq)) {
  if (nTop >= 2) break;
  if (firstRun || prevUp.has(x.c)) continue; // seulement quand le bon signal vient d'apparaître
  if (!once('top:' + x.c)) continue;
  nTop++;
  await notify(`À regarder : ${x.n} (${x.c})`,
    `Signal plutôt bon qui vient d'apparaître : ${x.P.join(', ')}.\nPrix ${eur(x.p)}, ${pct(x.c7)} sur 7 jours.\nCe n'est pas une garantie : vérifie la fiche, stop entre −3 et −6 %, 1 % de risque max.`, ['eyes']);
}
st.up = res.filter((x) => x.top).map((x) => x.c);

// ---------- portefeuille perso (secret GitHub, jamais affiché) ----------
let S = null, source = 'aucune';
// 1) d'abord la sauvegarde automatique (dépôt privé), lue avec la clé SAUVEGARDE_CLE
const cle = (process.env.SAUVEGARDE_CLE || '').trim();
if (cle) {
  try {
    const r = await fetch('https://api.github.com/repos/Trading-AI-2027/mon-argent-sauvegarde/contents/sauvegarde.json', {
      headers: { Authorization: 'Bearer ' + cle, Accept: 'application/vnd.github.raw+json', 'User-Agent': 'mon-argent-alertes' },
    });
    if (r.ok) { const j = await r.json(); if (j && j.data) { S = j.data; source = 'sauvegarde auto'; } }
    else console.log('Sauvegarde auto illisible (HTTP ' + r.status + ') : clé expirée ou mauvaise ?');
  } catch (e) { console.log('Sauvegarde auto injoignable.'); }
}
// 2) sinon l'ancien secret PORTEFEUILLE copié à la main
if (!S) try {
  const raw = (process.env.PORTEFEUILLE || '').trim().replace(/^MONARGENT1:/, '');
  if (raw.length > 20) { S = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')); source = 'PORTEFEUILLE'; }
} catch (e) { console.log('Portefeuille illisible : recopie-le depuis l’appli.'); }
let perso = null;
if (S && Array.isArray(S.tx) && S.tx.length) {
  const q = {}, qp = { DCA: {}, Trading: {} }, buy = {};
  let inv = 0, trBuy = 0, trSell = 0;
  for (const x of S.tx) {
    const s = x.type === 'achat' ? 1 : -1;
    q[x.coin] = (q[x.coin] || 0) + s * x.qty;
    qp[x.pocket][x.coin] = (qp[x.pocket][x.coin] || 0) + s * x.qty;
    inv += s * x.eur;
    if (x.pocket === 'Trading') {
      if (s > 0) { trBuy += x.eur; const b = buy[x.coin] || (buy[x.coin] = { eur: 0, qty: 0, stop: null, target: null }); b.eur += x.eur; b.qty += x.qty; if (x.stop) b.stop = x.stop; if (x.target) b.target = x.target; }
      else trSell += x.eur;
    }
  }
  const val = (qq) => Object.keys(qq).reduce((a, c) => a + (qq[c] > 1e-12 && price[c] ? qq[c] * price[c].p : 0), 0);
  const v = val(q), gain = v - inv, gp = inv > 0 ? (gain / inv) * 100 : 0;
  const dayGain = Object.keys(q).reduce((a, c) => a + (q[c] > 1e-12 && price[c] && price[c].open ? q[c] * (price[c].p - price[c].open) : 0), 0);
  const trRes = val(qp.Trading) + trSell - trBuy;
  perso = { v, inv, gain, gp, dayGain, trRes };

  // Stop et objectif des positions de trading ouvertes
  for (const c of Object.keys(qp.Trading)) {
    if (!(qp.Trading[c] > 1e-12) || !price[c] || !buy[c]) continue;
    const avg = buy[c].eur / buy[c].qty, p = price[c].p, move = ((p - avg) / avg) * 100;
    const stop = buy[c].stop || 5, target = buy[c].target || 2 * stop;
    if (move <= -stop && once(`stop:${c}:${day}`))
      await notify(`Stop touché sur ${c}`, `${c} est à ${eur(p)}, soit ${pct(move)} depuis ton achat (stop prévu à −${fr(stop, 1)} %).\nTa règle : on vend, sans espérer que ça remonte.`, ['rotating_light']);
    else if (move >= target && once(`obj:${c}:${day}`))
      await notify(`Objectif atteint sur ${c}`, `${c} est à ${eur(p)}, soit ${pct(move)} depuis ton achat (objectif +${fr(target, 1)} %).\nTu peux encaisser ton gain selon ton plan.`, ['tada']);
  }
  // Limite de perte du trading (15 €)
  if (trRes <= -15 && once('limite15'))
    await notify('Trading : limite de 15 € atteinte', `Ton trading a perdu ${money(-trRes)}. Ta règle : on arrête le trading et on prépare le rapport par e-mail dans l'appli.`, ['no_entry']);
  if (trRes > -10) delete st.sent.limite15;
  // Gros changement du portefeuille : une alerte à chaque palier de 5 %
  const lvl = Math.trunc(gp / 5);
  if (st.lvl === undefined) st.lvl = lvl;
  else if (lvl !== st.lvl) {
    const up = lvl > st.lvl; st.lvl = lvl;
    await notify(up ? 'Ton portefeuille monte' : 'Ton portefeuille baisse',
      `Valeur : ${money(v)} pour ${money(inv)} investis.\nGain ou perte : ${sgn(gain)} (${pct(gp)}).`, [up ? 'green_circle' : 'red_circle']);
  }
}

// ---------- robot « Vague » (argent fictif) : notification à chaque achat, vente, pause ou arrêt ----------
let bot = null, bot2 = null, bot3 = null;
// deux robots : « bot » (achète à 1 h) et « bot2 » (achète dans la journée, dès que le prix passe son seuil)
for (const [BKEY, LBL] of [['bot', '🤖 Robot'], ['bot2', '⚡ Robot 2'], ['bot3', '🚀 Robot 3']]) {
  if (!(S && S[BKEY] && S[BKEY].on && S[BKEY].start)) continue;
  if (BKEY !== 'bot') S[BKEY].intra = true;
  if (BKEY === 'bot3') S.bot3.rocket = true;
  try {
    const b = S[BKEY], cap = +b.cap || 200;
    const uni = b.all !== false ? S.uni || BotEngine.UNI0 : undefined; // liste datée, la même que dans l'appli
    let list = uni ? Object.keys(uni) : ['BTC', ...(b.coins || [])];
    const data = {};
    for (const k of list) {
      if (!daily[k]) try { daily[k] = (await get(`/${k}-EUR/candles?interval=1d&limit=1000`)).map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).sort((a, b) => a.t - b.t); } catch (e) {}
      if (daily[k]) data[k] = daily[k];
    }
    const cfg = BotEngine.profileCfg({ ...b, cap }, false);
    const live = Object.fromEntries(Object.keys(data).filter((k) => price[k]).map((k) => [k, price[k].p]));
    let news = []; try { news = JSON.parse(fs.readFileSync('actus/actus.json', 'utf8')).items || []; } catch (e) {}
    const st0 = b.fresh && !b.intra ? Math.ceil(b.start / 864e5) * 864e5 : Math.floor(b.start / 864e5) * 864e5;
    const T = Date.now(), play = (h1) => BotEngine.run(data, { start: st0, now: T, cfg, live, pauses: b.pauses || [], news, startExact: b.intra && b.fresh ? b.start : 0, px0: b.px0, h1, uni });
    // prix par heure des cryptos détenues (règle « vendre à 5 % sous le plus haut »). S'ils manquent, pas de calcul : jamais de fausse alerte de vente.
    const R = play(await BotEngine.needH1(play, cfg, async (k, from, to) => (await get(`/${k}-EUR/candles?interval=1h&start=${from}&end=${to}&limit=1440`)).map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).sort((x, y) => x.t - y.t), null, T));
    const sum = { val: R.val, cap, open: R.open.length }; if (BKEY === 'bot') bot = sum; else if (BKEY === 'bot2') bot2 = sum; else bot3 = sum;
    const IK = BKEY + 'Init', K2 = BKEY === 'bot' ? 'botK2' : BKEY === 'bot2' ? 'bot2K5' : 'bot3K2'; // K5 et K2 : vrai prix de départ, l'historique recalculé n'est pas notifié ; K3 : règle « sans attendre le Bitcoin » du robot 2, pas de notifications pour les achats rejoués
    const first = !st[IK] || st[IK] !== String(b.start) || !st[K2];
    const recalc = first && st[IK] === String(b.start); // même robot, historique recalculé
    st[IK] = String(b.start); st[K2] = 1;
    const nm = (k) => (price[k] && price[k].n) || k;
    for (const o of R.ops.filter((o) => o.t >= st0)) {
      // une vente pendant la journée en cours a l'heure « maintenant », qui change à chaque passage : on compte par jour
      const key = `${BKEY}:${o.type}:${o.coin}:${Math.floor(o.t / 864e5)}`;
      // premier passage après un (re)lancement : on ne notifie pas ce qui a eu lieu avant le lancement, mais bien ce qui a eu lieu après
      if ((recalc && o.t < BotEngine.LOCK_FROM) || (first && o.t < b.start)) { st.sent[key] = Date.now(); continue; }
      if (!once(key)) continue;
      if (Date.now() - o.t > 2 * 864e5) continue;
      if (o.type === 'achat')
        await notify(`${LBL} : achat ${nm(o.coin)} (fictif)`, `Il a acheté pour ${money(o.eur)} à ${eur(o.price)}.\nPourquoi : ${o.why}.\nStop à ${eur(o.stop)}${o.tgt ? ', objectif ' + eur(o.tgt) : ', il laisse courir le gain'}.\nSimulation : ce n'est pas un conseil.`, ['robot']);
      else
        await notify(`${LBL} : vente ${nm(o.coin)} (fictif)`, `Vendu ${money(o.eur)} à ${eur(o.price)} : ${sgn(o.res)}.\nPourquoi : ${o.why}.\nValeur du robot : ${money(R.val)} (${pct((R.val / cap - 1) * 100)}).`, [o.res >= 0 ? 'green_circle' : 'red_circle']);
    }
    // écart avec le grand test (mêmes seuils que l'écran « Réel vs test » de l'appli)
    {
      const T = R.trades, S2 = BotEngine.stats(R) || { mdd: 0 }; let st = 0; for (const t of T) st = t.res < 0 ? st + 1 : 0;
      const avgR = T.length ? T.reduce((a, t) => a + t.r, 0) / T.length : 0, why = [];
      const ddMax = b.profile === 'calme' ? -10.9 : b.profile === 'risque' ? -62.8 : -26.2;
      if (S2.mdd < ddMax) why.push(`pire baisse ${pct(S2.mdd)} (le test : ${pct(ddMax)} au pire)`);
      if (st > 12) why.push(`${st} pertes d'affilée (le test : 12 au plus, 95 fois sur 100)`);
      if (T.length >= 20 && avgR < 0) why.push(`gain moyen négatif après ${T.length} ventes`);
      if (why.length && !first && once(`${BKEY}ecart:${b.start}:${why.length}:${Math.floor(Date.now() / (7 * 864e5))}`))
        await notify(`${LBL} : écart avec le test`, `Le robot ne se comporte plus comme prévu : ${why.join(' ; ')}.\nMets-le en pause et regarde l'écran « Réel vs test » dans l'appli.`, ['warning']);
    }
    for (const e of R.events) {
      const key = `${BKEY}ev:${e.type}:${Math.round(e.t / 6e4)}`;
      if (first) { st.sent[key] = Date.now(); continue; }
      if (once(key)) await notify(e.type === 'objectif' ? `${LBL} : objectif atteint 🎯` : e.type === 'arret' ? `${LBL} arrêté` : `${LBL} en pause`, e.msg + `\nValeur : ${money(R.val)}.`, [e.type === 'objectif' ? 'dart' : 'no_entry']);
    }
  } catch (e) { console.log(LBL, ': calcul impossible.'); }
}

// ---------- alertes de prix réglées dans l'appli (une seule notification par alerte) ----------
st.pa = st.pa || {};
if (S && Array.isArray(S.palerts)) {
  for (const a of S.palerts) {
    if (!a || !a.id || a.on === false || st.pa[a.id]) continue;
    const x = price[a.coin]; if (!x || !(a.price > 0)) continue;
    const hit = a.dir === 'down' ? x.p <= a.price : x.p >= a.price;
    if (!hit) continue;
    st.pa[a.id] = Date.now();
    await notify(`Alerte prix : ${x.n} (${a.coin})`,
      `${x.n} est ${a.dir === 'down' ? 'passé sous' : 'passé au-dessus de'} ${eur(a.price)} : il est à ${eur(x.p)} (prix Bitvavo).\nCe n'est pas un conseil : vérifie la fiche dans l'appli.`, ['bell']);
  }
}

// ---------- Robot 4 « Multi-sources » : déjà calculé par scripts/robot4.mjs, on lit seulement son résultat ----------
let robot4 = null;
try {
  const r = JSON.parse(fs.readFileSync('robot4/robot4.json', 'utf8'));
  const dec = r.decisions.filter((d) => d.day === day).map((d) => d.why);
  const list = Object.keys(r.pos);
  robot4 = `${money(r.val)} (${pct((r.val / r.cap - 1) * 100)}), ${list.length ? 'il détient ' + list.join(' et ') : 'aucune crypto'}. ${dec.length ? dec.join(' ') : 'Pas de décision ce soir.'}`;
} catch (e) { console.log('Robot 4 : pas encore de résultat.'); }

// ---------- rapport du soir ----------
if (evening) {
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
  const line = (x) => (x ? `${x.c} ${eur(x.p)} (${pct(x.ch)} sur 24 h) : ${x.v}` : '');
  const market = [line(btc), line(eth), `Marché : ${ups} en hausse, ${downs} en baisse sur 24 h.`,
    best && worst ? `Plus forte hausse : ${best.c} ${pct(best.ch)}. Plus forte baisse : ${worst.c} ${pct(worst.ch)}.` : '', conseil].filter(Boolean).join('\n');
  report.text = market;
  if (robot4) report.robot4 = robot4;
  fs.mkdirSync('rapports', { recursive: true });
  fs.writeFileSync(file, JSON.stringify(report, null, 1) + '\n');
  let idx = [];
  try { idx = JSON.parse(fs.readFileSync('rapports/index.json', 'utf8')); } catch (e) {}
  idx = [day, ...idx.filter((d) => d !== day)].sort().reverse().slice(0, 90);
  fs.writeFileSync('rapports/index.json', JSON.stringify(idx) + '\n');
  console.log(market);
  const me = perso
    ? `Toi : valeur ${money(perso.v)}, aujourd'hui ${sgn(perso.dayGain)}, au total ${sgn(perso.gain)} (${pct(perso.gp)}). Trading : ${sgn(perso.trRes)}.\n\n`
    : '';
  const meBot = (bot ? `🤖 Robot (fictif) : ${money(bot.val)} (${pct((bot.val / bot.cap - 1) * 100)}), ${bot.open} position(s) ouverte(s).\n` : '') + (bot2 ? `⚡ Robot 2 (fictif) : ${money(bot2.val)} (${pct((bot2.val / bot2.cap - 1) * 100)}), ${bot2.open} position(s) ouverte(s).\n` : '') + (bot || bot2 ? '\n' : '');
  const dateFr = new Intl.DateTimeFormat('fr-BE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  await notify(`Rapport du ${dateFr}`, me + meBot + (robot4 ? `🌐 Robot 4 (fictif) : ${robot4}\n\n` : '') + market, ['chart_with_upwards_trend']);
}

fs.mkdirSync('etat', { recursive: true });
fs.writeFileSync(STATE, JSON.stringify(st));
console.log(`Passage terminé (${hour} h à Bruxelles). Alertes marché : ${nTop}. Portefeuille : ${perso ? 'oui' : 'non'} (source : ${source}). Robot : ${bot ? 'oui' : 'non'}. Robot 2 : ${bot2 ? 'oui' : 'non'}.`);
