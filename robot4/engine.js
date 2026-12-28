/*
 * Moteur du Robot 4 « Multi-sources » (argent fictif uniquement, aucun ordre réel).
 * Le même code sert dans GitHub Actions (scripts/robot4.mjs) et dans l'onglet Test de l'appli.
 *
 *  - Achat : dernière clôture au-dessus de la moyenne 50 jours ET prix vérifié ET aucune donnée manquante.
 *  - Montant : 1 % du capital risqué au maximum, frais et écart de prix compris. Divisé par deux si le sentiment
 *    est en avidité extrême ou si la bourse américaine (SPY) est sous sa moyenne 50 jours.
 *  - Vente : clôture sous la moyenne 50 jours, ou stop-loss touché.
 *  - Chaque trade a un numéro unique (jour + crypto + type) : une relance ne peut pas le créer deux fois.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Robot4 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 864e5;
  const CFG = {
    cap: 500, coins: ['BTC', 'ETH'],
    riskPct: 1, maxPos: 3,
    feePct: 0.40, slipPct: 0.05,
    smaLen: 50, atrLen: 14,
    stopAtr: 2, stopMin: 3, stopMax: 6, // stop = 2 × l'agitation moyenne, entre 3 et 6 %
    coolDays: 3,                        // pas de rachat pendant 3 jours après un stop
    maxGapPct: 1                        // écart de prix maximum entre les sources
  };
  const NAME = { BTC: 'Bitcoin', ETH: 'Ethereum' };
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const f = (v, d) => Number(v).toFixed(d == null ? 1 : d).replace('.', ',');
  const pc = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + f(Math.abs(v)) + ' %';

  const sma = (closes, n) => (closes.length >= n ? mean(closes.slice(-n)) : null);
  function atr(bars, n) {
    if (bars.length < n + 1) return null;
    const out = [];
    for (let i = bars.length - n; i < bars.length; i++) { const b = bars[i], p = bars[i - 1].c; out.push(Math.max(b.h - b.l, Math.abs(b.h - p), Math.abs(b.l - p))); }
    return mean(out);
  }
  // bars : journées TERMINÉES seulement, de la plus ancienne à la plus récente
  function signal(bars, cfg) {
    cfg = cfg || CFG;
    const ma = sma(bars.map((b) => b.c), cfg.smaLen), a = atr(bars, cfg.atrLen);
    if (ma == null || a == null) return null;
    const close = bars[bars.length - 1].c;
    return { close, ma, stopPct: Math.min(cfg.stopMax, Math.max(cfg.stopMin, cfg.stopAtr * a / close * 100)) };
  }

  const create = (t, cfg) => ({ v: 1, start: t, cap: (cfg || CFG).cap, cash: (cfg || CFG).cap, pos: {}, trades: [], decisions: [], curve: [], cool: {} });
  const equity = (st, px) => st.cash + Object.keys(st.pos).reduce((s, k) => s + st.pos[k].q * (px[k] > 0 ? px[k] : st.pos[k].last), 0);

  // part du montant perdue si le stop est touché, frais et écart de prix compris
  const lossFrac = (stopPct, cfg) => 1 - (1 - cfg.feePct / 100) ** 2 * (1 - stopPct / 100) * (1 - cfg.slipPct / 100);
  function size(eq, cash, stopPct, half, cfg) {
    const s = eq * cfg.riskPct / 100 / lossFrac(stopPct, cfg) * (half ? 0.5 : 1);
    return Math.max(0, Math.min(s, cash));
  }

  function buy(st, o, cfg) { // o : { day, t, coin, px, stopPct, half, eq, why }
    const id = o.day + '-' + o.coin + '-achat';
    if (st.trades.some((x) => x.id === id) || st.pos[o.coin] || Object.keys(st.pos).length >= cfg.maxPos) return null;
    const eur = size(o.eq, st.cash, o.stopPct, o.half, cfg);
    if (!(eur >= 5)) return null;
    const price = o.px * (1 + cfg.slipPct / 100), fee = eur * cfg.feePct / 100, q = (eur - fee) / price, stop = price * (1 - o.stopPct / 100);
    st.cash -= eur;
    st.pos[o.coin] = { t: o.t, px: price, q, cost: eur, stop, last: o.px };
    const tr = { id, t: o.t, type: 'achat', coin: o.coin, price, eur, q, fee, stop, why: o.why };
    st.trades.push(tr); return tr;
  }
  function sell(st, o, cfg) { // o : { day, t, coin, px, why, stop }
    const id = o.day + '-' + o.coin + '-vente', p = st.pos[o.coin];
    if (!p || st.trades.some((x) => x.id === id)) return null;
    const price = o.px * (1 - cfg.slipPct / 100), gross = p.q * price, fee = gross * cfg.feePct / 100, eur = gross - fee;
    st.cash += eur; delete st.pos[o.coin];
    if (o.stop) st.cool[o.coin] = o.t + cfg.coolDays * DAY;
    const tr = { id, t: o.t, type: 'vente', coin: o.coin, price, eur, q: p.q, fee, res: eur - p.cost, cost: p.cost, why: o.why };
    st.trades.push(tr); return tr;
  }
  const stopWhy = (coin, stop) => `Le prix de ${NAME[coin] || coin} a touché le stop-loss : il vend pour limiter la perte.`;

  /*
   * La décision du jour. ctx : { day, t, sig:{BTC:{close,ma,stopPct}|null}, px:{BTC:prix}, block:[raisons qui interdisent tout achat],
   *   blockCoin:{BTC:raison}, greed:bool|null, spyBelow:bool|null }
   */
  function decide(st, ctx, cfg) {
    cfg = cfg || CFG;
    if (st.lastDecision === ctx.day) return [];
    const out = [], note = (coin, act, why) => { const d = { id: ctx.day + '-' + coin, day: ctx.day, t: ctx.t, coin, act, why }; out.push(d); st.decisions.push(d); };
    const gap = (s) => (s.close / s.ma - 1) * 100;
    const held = cfg.coins.filter((k) => st.pos[k]), free = cfg.coins.filter((k) => !st.pos[k]);
    for (const k of held) {
      const s = ctx.sig[k], n = NAME[k] || k;
      if (!s || !(ctx.px[k] > 0)) { note(k, 'garde', `Prix de ${n} indisponible ce soir : il garde sa position, le stop-loss reste actif.`); continue; }
      if (s.close < s.ma) {
        const why = `${n} a clôturé sous sa moyenne 50 jours (${pc(gap(s))}) : il vend.`;
        if (sell(st, { day: ctx.day, t: ctx.t, coin: k, px: ctx.px[k], why }, cfg)) note(k, 'vente', why);
      } else note(k, 'garde', `${n} reste au-dessus de sa moyenne 50 jours (${pc(gap(s))}) : il garde.`);
    }
    for (const k of free) {
      const s = ctx.sig[k], n = NAME[k] || k;
      if (!s || !(ctx.px[k] > 0)) { note(k, 'rien', `Prix de ${n} indisponible : pas d’achat.`); continue; }
      if (s.close <= s.ma) { note(k, 'rien', `${n} est sous sa moyenne 50 jours (${pc(gap(s))}) : pas d’achat.`); continue; }
      if (st.cool[k] > ctx.t) { note(k, 'rien', `${n} vient de toucher son stop-loss : il attend 3 jours avant de racheter.`); continue; }
      if (ctx.block && ctx.block.length) { note(k, 'rien', `${n} est au-dessus de sa moyenne 50 jours, mais ${ctx.block[0]} : pas d’achat.`); continue; }
      if (ctx.blockCoin && ctx.blockCoin[k]) { note(k, 'rien', `${n} est au-dessus de sa moyenne 50 jours, mais ${ctx.blockCoin[k]} : pas d’achat.`); continue; }
      const half = !!(ctx.greed || ctx.spyBelow);
      const cause = [ctx.greed ? 'le marché est en avidité extrême' : '', ctx.spyBelow ? 'la bourse américaine est sous sa moyenne 50 jours' : ''].filter(Boolean).join(' et ');
      const why = `${n} est au-dessus de sa moyenne 50 jours (${pc(gap(s))}) : il achète${half ? `, moitié moins car ${cause}` : ''}.`;
      const tr = buy(st, { day: ctx.day, t: ctx.t, coin: k, px: ctx.px[k], stopPct: s.stopPct, half, eq: equity(st, ctx.px), why }, cfg);
      note(k, tr ? 'achat' : 'rien', tr ? why : `${n} : pas assez d’argent disponible pour acheter.`);
    }
    for (const k of Object.keys(st.pos)) if (ctx.px[k] > 0) st.pos[k].last = ctx.px[k];
    st.lastDecision = ctx.day;
    return out;
  }

  const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
  // Moyenne 50 séances de SPY avec les clôtures connues AVANT le jour donné. null = pas assez d'historique ou trop ancien.
  function spyAt(spy, day, maxAge) {
    const ds = Object.keys(spy || {}).filter((d) => d < day).sort();
    if (ds.length < 50) return null;
    const last = ds[ds.length - 1];
    if ((Date.parse(day) - Date.parse(last)) / DAY > (maxAge || 5)) return null;
    const ma = mean(ds.slice(-50).map((d) => spy[d]));
    return { day: last, close: spy[last], ma, below: spy[last] < ma };
  }

  /*
   * Test sur le passé, sans donnée future : la décision du jour J utilise les clôtures jusqu'à J−1,
   * et l'ordre est compté au prix de fin de journée J. Un stop est vérifié avec le plus bas de chaque journée suivante.
   * data : { BTC:[{t,o,h,l,c}], ETH:[…] } journées terminées. hist : { fg:{jour:'Extreme greed'…}, spy:{jour:clôture} }
   */
  function backtest(data, opts) {
    const cfg = Object.assign({}, CFG, opts.cfg || {}), hist = opts.hist || {}, fg = hist.fg || {};
    const idx = {}; for (const k of cfg.coins) idx[k] = new Map(data[k].map((b, i) => [b.t, i]));
    const days = data.BTC.map((b) => b.t).filter((t) => t >= opts.start && cfg.coins.every((k) => idx[k].has(t) && idx[k].get(t) >= cfg.smaLen));
    if (!days.length) return null;
    const st = create(days[0], cfg); let fgDays = 0, spyDays = 0, peak = cfg.cap, mdd = 0;
    const b0 = data.BTC[idx.BTC.get(days[0])].c, hold = (1 - cfg.feePct / 100) / (b0 * (1 + cfg.slipPct / 100)) * cfg.cap;
    let hp = cfg.cap, hdd = 0;
    for (const t of days) {
      const day = dayKey(t), px = {}, sig = {};
      for (const k of cfg.coins) {
        const i = idx[k].get(t), b = data[k][i]; px[k] = b.c;
        const p = st.pos[k];
        if (p && b.l <= p.stop) sell(st, { day, t, coin: k, px: Math.min(p.stop, b.o), stop: true, why: stopWhy(k) }, cfg);
        sig[k] = signal(data[k].slice(Math.max(0, i - cfg.smaLen - 5), i), cfg);
      }
      const prev = dayKey(t - DAY), g = fg[prev], s = spyAt(hist.spy, day);
      if (g) fgDays++; if (s) spyDays++;
      decide(st, { day, t: t + DAY - 1, sig, px, greed: g ? isGreed(g) : null, spyBelow: s ? s.below : null }, cfg);
      const eq = equity(st, px), h = hold * b_(data, idx, t);
      peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); hp = Math.max(hp, h); hdd = Math.min(hdd, h / hp - 1);
      st.curve.push({ t: t + DAY, eq, btc: h });
    }
    const S = st.trades.filter((x) => x.type === 'vente'), val = st.curve[st.curve.length - 1].eq, hv = st.curve[st.curve.length - 1].btc;
    return { st, cfg, days: days.length, from: days[0], val, ret: (val / cfg.cap - 1) * 100, mdd: mdd * 100, sells: S.length,
      win: S.length ? S.filter((x) => x.res > 0).length / S.length * 100 : null, fees: st.trades.reduce((a, x) => a + x.fee, 0),
      hold: { val: hv, ret: (hv / cfg.cap - 1) * 100, mdd: hdd * 100 }, fgDays, spyDays };
  }
  const b_ = (data, idx, t) => data.BTC[idx.BTC.get(t)].c;
  const isGreed = (label) => /extreme\s+greed/i.test(String(label));

  return { CFG, NAME, DAY, sma, atr, signal, create, equity, lossFrac, size, buy, sell, decide, stopWhy, spyAt, backtest, isGreed, dayKey };
});
