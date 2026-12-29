/*
 * Moteur du robot « Vague » (simulation uniquement, aucun ordre réel).
 * Même code dans l'appli (navigateur), dans le service d'alertes (GitHub Actions) et dans les backtests (Node).
 *
 * Stratégie : suivi de tendance + rotation vers les cryptos les plus fortes, au comptant, sans levier.
 *  1. Météo du marché : on n'achète que si le Bitcoin est au-dessus de sa moyenne sur 30 jours.
 *  2. Tendance de la crypto : prix au-dessus de sa moyenne 20 jours, et moyenne courte au-dessus de la longue.
 *  3. Déclencheur : clôture au-dessus du plus haut des N dernières bougies (cassure).
 *  4. Classement : parmi les candidates, on prend celles qui ont le plus monté sur 7 jours.
 *  5. Taille : on risque 1 % du capital par position (stop entre 3 et 6 %), 3 positions maximum.
 *  6. Sortie : stop initial (2 × ATR, borné 3–6 %), stop à prix d'achat dès +1R, puis stop suiveur (ATR),
 *     sortie si rien ne bouge, objectif optionnel. Pause si la perte du mois dépasse la limite.
 * Les signaux sont calculés à la clôture d'une bougie et exécutés à l'ouverture de la suivante (pas de triche).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BotEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const H = 36e5;
  const NEWS_FROM = Date.UTC(2026, 11, 19, 15); // filtre des mauvaises nouvelles actif à partir du 19/12/2026
  const LOCK_FROM = Date.UTC(2026, 11, 29, 13); // robot 2 : vendre à 10 % sous le plus haut, à partir du 29/12/2026 à 14 h (Bruxelles)
  // les 43 cryptos surveillées le 29/12/2026 : point de départ de la liste datée
  const UNI0 = Object.fromEntries('BTC ETH XRP HYPE SOL ADA ICNT TAO HOME ONDO NEAR FRAX SUI UNI BANANA LINK VVV WLFI FET ALGO ZEC HBAR EDEN BEL ENA QNT CC AAVE LTC XLM O CAP MON STRK RAY DIA RENDER KMNO BNB ACH HUMA WLD AEVO'.split(' ').map(k => [k, [[0, 0]]]));
  // met la liste datée à jour avec la liste du moment (l'appelant l'enregistre)
  function uniNext(uni, list, now) {
    const u = {}; for (const k in uni) u[k] = uni[k].map(x => x.slice());
    const S = new Set(list); for (const k of S) { const a = u[k] || (u[k] = []); if (!a.length || a[a.length - 1][1]) a.push([now, 0]); }
    for (const k in u) { const x = u[k][u[k].length - 1]; if (!S.has(k) && !x[1]) x[1] = now; }
    return u;
  }
  const DEFAULTS = {
    cap: 200,            // argent fictif de départ (€)
    riskPct: 1,          // % du capital risqué par position
    maxPos: 3,           // positions ouvertes en même temps
    maxWeightPct: 34,    // part maximale du capital dans une seule crypto
    feePct: 0.25,        // frais par ordre (Bitvavo)
    slipPct: 0.05,       // glissement de prix supposé par ordre
    bar: 4,              // taille des bougies en heures
    regimeLen: 180,      // moyenne du Bitcoin (180 × 4 h = 30 jours)
    trendLen: 120,       // moyenne de la crypto (20 jours)
    fastLen: 42,         // moyenne courte (7 jours)
    breakLen: 30,        // cassure du plus haut des 5 derniers jours
    momLen: 42,          // force sur 7 jours, pour classer
    atrLen: 14,
    stopAtr: 2,          // stop initial = 2 × ATR…
    stopMin: 3, stopMax: 6, // …borné entre 3 % et 6 % (tes règles)
    trailAtr: 3,         // stop suiveur = plus haut − 3 × ATR, après +1R
    targetR: 0,          // objectif en multiple du risque (0 = laisser courir)
    timeBars: 36,        // 6 jours sans atteindre +0,5R → sortie
    coolBars: 6,         // 24 h de pause sur une crypto après une perte
    monthLossPct: 7.5,   // pause jusqu'au mois suivant si le mois perd plus (15 € sur 200 €)
    dayLossPct: 3,       // perte max sur une journée : pas de nouvel achat le lendemain
    btc200: true,        // filtre : pas d'achat si le Bitcoin est sous sa moyenne 200 jours (bougies 1 j)
    newsBlockDays: 7,    // pas d'achat si une mauvaise nouvelle grave (piratage, fraude, retrait de plateforme…) cite la crypto ces N derniers jours (en direct seulement)
    newsBoost: 0,        // bonus de classement par titre d'actu récent (max 3 titres)
    volMax: 0,           // filtre : pas d'achat si l'agitation du Bitcoin (ATR %) dépasse ce seuil (0 = sans)
    dayGoalEur: 0,       // si > 0 : objectif de gain PAR JOUR en € : dès qu'il est atteint, il vend tout et n'achète plus ce jour-là
    dayLossEur: 0,       // si > 0 : perte max PAR JOUR en € : les achats sont réduits pour que, même si tous les stops sont touchés, la journée ne perde pas plus ; il vend tout si la journée perd ce montant
    lockTrail: 0,        // si > 0 : vend dès que le prix passe ce % sous son plus haut depuis l'achat (10 : monté à 160 → vendu à 144)
    lockGain: false,     // true : seulement quand cette vente garde un gain, frais compris ; avant, le stop habituel reste seul
    lockCool: false,     // true : après cette vente, il attend coolBars bougies avant de racheter la même crypto (il en prend une autre)
    lockFrom: 0,         // heure d'effet de cette règle : avant, rien ne change (les trades déjà faits restent les mêmes)
    maxLossEur: 0        // si > 0 : arrêt définitif après cette perte réalisée (mode « mois fictif »)
  };
  const NAMES = {
    regime: 'Bitcoin au-dessus de sa moyenne 30 jours',
    trend: 'tendance haussière',
    breakout: 'cassure du plus haut 5 jours'
  };

  function sma(a, i, n) { if (i - n + 1 < 0) return null; let s = 0; for (let k = i - n + 1; k <= i; k++) s += a[k].c; return s / n; }
  function atr(a, i, n) {
    if (i - n < 0) return null; let s = 0;
    for (let k = i - n + 1; k <= i; k++) { const p = a[k - 1].c; s += Math.max(a[k].h - a[k].l, Math.abs(a[k].h - p), Math.abs(a[k].l - p)); }
    return s / n;
  }
  function monthKey(t) { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }

  /**
   * data : { COIN: [{t,o,h,l,c}] } bougies triées, de taille cfg.bar heures (t = ouverture, ms)
   * opts : { start, end, cfg, live:{COIN:prix}, h1:{COIN:[bougies 1 h]} }
   * h1 : prix par heure depuis cfg.lockFrom, pour savoir si le plus haut est venu avant ou après le plus bas d'une journée.
   *      Sans eux, la règle « vendre à 10 % sous le plus haut » utilise les bougies de BAR heures, avec prudence.
   */
  function run(data, opts) {
    const cfg = Object.assign({}, DEFAULTS, opts.cfg || {});
    const start = opts.start || 0, end = opts.end || Infinity, BAR = cfg.bar * H, NOW = opts.now || Infinity;
    const coins = Object.keys(data).filter(k => data[k] && data[k].length);
    const idx = {}; for (const k of coins) { idx[k] = new Map(); data[k].forEach((x, i) => idx[k].set(x.t, i)); }
    const times = [...new Set(coins.flatMap(k => data[k].map(x => x.t)))].filter(t => t >= start - BAR && t < end).sort((a, b) => a - b);
    const btc = data.BTC, bIdx = idx.BTC;
    const slip = cfg.slipPct / 100, fee = cfg.feePct / 100;
    let cash = cfg.cap, realized = 0, halted = false, dayDone = null, dayEq0 = cfg.cap, pauseMonth = null, monthStartEq = cfg.cap, curMonth = null;
    const pos = {}, ops = [], trades = [], curve = [], cool = {}, events = [], blocked = [];
    const h1i = {}; if (cfg.lockTrail > 0 && opts.h1) for (const k in opts.h1) { const m = h1i[k] = new Map(); for (const x of opts.h1[k] || []) { const d = Math.floor(x.t / BAR) * BAR; if (!m.has(d)) m.set(d, []); m.get(d).push(x); } }
    // liste datée : { COIN: [[début, fin ou 0], …] }. Une crypto n'est achetée que si elle était dans la liste au moment de la décision,
    // pour que les trades déjà faits ne changent plus quand la liste des plus échangées change.
    const inUni = (k, T) => !opts.uni || (opts.uni[k] || []).some(x => T >= x[0] && (!x[1] || T < x[1]));
    const stopOf = p => Math.max(p.stop, p.lock || 0);
    // vendre à lockTrail % sous le plus haut : renvoie { t, px } si la position est vendue par cette règle pendant la bougie t
    const lockStep = (k, p, t, b) => {
      if (!(cfg.lockTrail > 0)) return null;
      // avant l'heure d'effet : on retient le plus haut depuis l'achat (le jour de l'achat : la clôture, car on ne sait pas ce qui a précédé l'achat), sans rien vendre
      if (t + BAR <= cfg.lockFrom) { p.pk = Math.max(p.pk || p.px, p.t === t && p.intra ? b.c : b.h); return null; }
      const H1 = h1i[k] && h1i[k].get(t), fine = !!(H1 && H1.length), L = fine ? H1 : [b], D = fine ? H : BAR;
      let inside = !(p.intra && p.t === t); // jour de l'achat : on ne regarde qu'après l'heure de l'achat
      for (const x of L) {
        if (!inside) {
          if (x.t >= (fine ? p.from : 0) && (p.mkt || x.h >= p.px / (1 + slip) * (1 - 1e-9))) inside = true; if (!inside) continue;
          if (!(fine && p.mkt)) { if (!fine && x.t >= cfg.lockFrom && x.t + D <= NOW + 1) { p.pk = Math.max(p.pk || p.px, x.c); raise(p); } continue; } } // acheté au prix du lancement : cette heure compte déjà en entier
        if (x.t < cfg.lockFrom) { p.pk = Math.max(p.pk || p.px, x.h); if (x.l <= p.stop) return null; continue; }
        if (p.pk) raise(p); // plus haut déjà atteint avant l'heure d'effet : la règle s'applique tout de suite
        const s = stopOf(p);
        if (x.l <= s) return p.lock > p.stop ? { t: x.t + D - 1, px: Math.min(p.lock, x.o) } : null; // stop habituel : traité plus bas, comme avant
        if (p.tgt && x.h >= p.tgt) return null; // objectif du jour : idem
        if (x.t + D > NOW + 1) continue; // heure pas terminée : son plus haut comptera à la fin de l'heure
        p.pk = Math.max(p.pk || p.px, x.h); raise(p);
        if (p.lock > p.stop && x.c <= p.lock) return { t: x.t + D - 1, px: p.lock };
      }
      return null;
    };
    const raise = p => { if (cfg.lockGain ? p.pk * (1 - cfg.lockTrail / 100) >= p.px * (1 + 2 * fee + slip) : p.pk > p.px) p.lock = Math.max(p.lock || 0, p.pk * (1 - cfg.lockTrail / 100)); };
    let pending = []; // ordres d'achat décidés à la clôture, exécutés à l'ouverture suivante
    let prevEq = null, dayBlock = false;

    const equityAt = (t, useClose) => {
      let v = cash;
      for (const k in pos) { const i = idx[k].get(t); const px = i != null ? (useClose ? data[k][i].c : data[k][i].o) : pos[k].last; v += pos[k].q * px; }
      return v;
    };
    const sell = (k, t, px, why) => {
      const p = pos[k], fill = px * (1 - slip), val = p.q * fill * (1 - fee), res = val - p.cost;
      cash += val; realized += res;
      ops.push({ t: Math.min(t, NOW), type: 'vente', coin: k, price: fill, eur: val, res, why });
      trades.push({ coin: k, in: p.t, out: Math.min(t, NOW), pxIn: p.px, pxOut: fill, cost: p.cost, res, r: res / p.risk, why, bars: Math.round((t - p.t) / BAR) });
      if (res < 0) cool[k] = t + cfg.coolBars * BAR;
      delete pos[k];
      if (cfg.maxLossEur > 0 && realized <= -cfg.maxLossEur && !halted) { halted = true; events.push({ t, type: 'arret', msg: 'Perte de ' + cfg.maxLossEur + ' € atteinte : plus de nouveaux achats.' }); }
    };

    for (const t of times) {
      const live = t + BAR <= NOW + 1; // bougie terminée
      // 0. nouveau mois
      const mk = monthKey(t);
      // nouvelle journée : objectif et perte max du jour repartent de zéro
      dayDone = null; dayEq0 = equityAt(t, false);
      if (mk !== curMonth) { curMonth = mk; monthStartEq = equityAt(t, false); }
      // 1. exécuter les achats décidés à la bougie précédente (prix d'ouverture)
      for (const o of pending) {
        const i = idx[o.coin].get(t); if (dayDone || i == null || pos[o.coin] || Object.keys(pos).length >= cfg.maxPos) continue;
        const k = data[o.coin][i];
        // achat dans la journée : ordre déclenché dès que le prix dépasse le seuil (comme un ordre « stop » d'achat)
        if (o.trig && !(k.h >= o.trig)) continue;
        let f0 = o.trig ? Math.max(k.o, o.trig) : k.o;
        // jour du lancement : le plus haut a pu être atteint AVANT le lancement. On part du prix au moment du lancement (px0) :
        // s'il était déjà au-dessus du seuil, il achète à ce prix-là ; sinon au seuil. Sans prix de lancement, pas d'achat ce jour-là.
        const SX = opts.startExact || 0, launchBar = SX && t <= SX && SX < t + BAR;
        if (launchBar) { const p0 = opts.px0 && opts.px0[o.coin]; if (!(p0 > 0)) continue; f0 = o.trig ? Math.max(o.trig, p0) : p0; } // jamais le prix d'ouverture : il date d'avant le lancement
        const fill = f0 * (1 + slip);
        const eq = equityAt(t, false);
        const stopDist = o.stopPct / 100;
        // à partir de sizeFrom : taille fixe (chaque achat = maxWeight2 % du robot), sans toucher aux achats déjà faits
        const big = cfg.sizeFrom != null && t >= cfg.sizeFrom, rp = big ? cfg.riskPct2 : cfg.riskPct, mw = big ? cfg.maxWeight2 : cfg.maxWeightPct;
        let size = Math.min(eq * rp / 100 / stopDist, eq * mw / 100, cash);
        if (cfg.dayLossEur > 0) { // perte du jour si tous les stops sont touchés : valeur au début du jour − (argent + positions vendues à leur stop)
          let floor = cash; for (const k2 in pos) floor += pos[k2].q * stopOf(pos[k2]) * (1 - fee);
          size = Math.min(size, Math.max(0, cfg.dayLossEur - (dayEq0 - floor)) / (stopDist + 2 * fee + slip)); }
        if (size < 5) continue;
        const q = size * (1 - fee) / fill, stop = fill * (1 - stopDist);
        cash -= size;
        pos[o.coin] = { t, intra: !!o.trig || !!launchBar, from: launchBar ? SX : 0, mkt: !!launchBar && f0 === opts.px0[o.coin], px: fill, q, cost: size, stop, stop0: stop, risk: size * stopDist + size * fee * 2, hi: fill, last: fill, atr: o.atr, R: fill - stop,
          tgt: cfg.dayGoalEur > 0 ? fill + cfg.dayGoalEur / (q * (1 - fee)) : cfg.targetR > 0 ? fill + cfg.targetR * (fill - stop) : null, why: o.why };
        ops.push({ t: o.trig ? Math.min(NOW, Math.max(t + 12 * H, SX)) : launchBar ? SX : t, type: 'achat', coin: o.coin, price: fill, eur: size, why: o.why, stop, tgt: pos[o.coin].tgt });
      }
      pending = [];
      if (t + BAR < start) continue; // la bougie qui se termine au départ compte : sa clôture peut décider un achat à l’ouverture suivante
      // 2. gérer les positions ouvertes sur cette bougie
      for (const k of Object.keys(pos)) {
        const i = idx[k].get(t); if (i == null) continue;
        const b = data[k][i], p = pos[k];
        if (dayDone) { if (t + BAR <= NOW + 1) sell(k, t + BAR - 1, b.c, dayDone); else p.last = b.c; continue; }
        // objectif du jour : prix où cette crypto, à elle seule, gagne l'objectif depuis le début de la journée
        if (cfg.dayGoalEur > 0) p.tgt = (p.t === t ? p.px : b.o) + cfg.dayGoalEur / (p.q * (1 - fee));
        const lk = lockStep(k, p, t, b);
        if (lk) { sell(k, lk.t, lk.px, 'le prix a perdu ' + cfg.lockTrail + ' % depuis son plus haut (' + (p.pk >= p.px ? '+' : '') + ((p.pk / p.px - 1) * 100).toFixed(1).replace('.', ',') + ' % depuis l’achat)'); if (cfg.lockCool) cool[k] = t + cfg.coolBars * BAR; continue; }
        // jour de l'achat dans la journée : on ne sait pas si le plus bas est venu avant ou après l'achat → on regarde la clôture
        if (p.intra && p.t === t) { if (b.c <= p.stop && t + BAR <= NOW + 1) { sell(k, t + BAR - 1, b.c, 'stop de protection'); continue; } p.last = b.c; p.hi = Math.max(p.hi, b.c); continue; }
        if (b.l <= p.stop) { sell(k, t + BAR - 1, Math.min(p.stop, b.o), p.stop >= p.px ? 'stop suiveur (gain protégé)' : 'stop de protection'); continue; }
        if (p.tgt && b.h >= p.tgt) { sell(k, t + BAR - 1, Math.max(p.tgt, b.o), cfg.dayGoalEur > 0 ? 'objectif du jour (+' + cfg.dayGoalEur + ' €) atteint' : 'objectif atteint');
          if (cfg.dayGoalEur > 0) { dayDone = 'objectif du jour atteint : il vend tout'; events.push({ t: Math.min(t + BAR - 1, NOW), type: 'objectif', msg: 'Objectif du jour (+' + cfg.dayGoalEur + ' €) atteint : il vend tout et reprend demain.' }); }
          continue; }
        if (!live) { p.last = b.c; continue; }
        p.last = b.c; p.hi = Math.max(p.hi, b.c);
        const a = atr(data[k], i, cfg.atrLen) || p.atr;
        if (p.hi >= p.px + p.R) p.stop = Math.max(p.stop, p.px * (1 + 2 * fee + slip), p.hi - cfg.trailAtr * a);
        const age = Math.round((t + BAR - p.t) / BAR);
        if (cfg.timeBars > 0 && age >= cfg.timeBars && p.hi < p.px + 0.5 * p.R) { sell(k, t + BAR, b.c, 'rien ne bouge depuis ' + Math.round(age * cfg.bar / 24) + ' jours'); continue; }
        // météo du marché qui tourne au mauvais : on resserre le stop au prix d'achat si on est en gain
        const bi = bIdx && bIdx.get(t);
        if (bi != null) { const m = sma(btc, bi, cfg.regimeLen); if (m && btc[bi].c < m * 0.97 && b.c > p.px) p.stop = Math.max(p.stop, p.px * (1 + 2 * fee + slip)); }
      }
      if (!live) continue;
      // 3. pause du mois
      const eqNow = equityAt(t, true);
      // fin de journée : objectif ou perte max du jour atteint avec toutes les positions ensemble → il vend tout
      if (!dayDone && Object.keys(pos).length && ((cfg.dayGoalEur > 0 && eqNow - dayEq0 >= cfg.dayGoalEur) || (cfg.dayLossEur > 0 && eqNow - dayEq0 <= -cfg.dayLossEur))) {
        const win = eqNow - dayEq0 > 0, why = win ? 'objectif du jour (+' + cfg.dayGoalEur + ' €) atteint : il vend tout' : 'perte max du jour (' + cfg.dayLossEur + ' €) atteinte : il vend tout';
        events.push({ t: t + BAR, type: win ? 'objectif' : 'jour', msg: why + ', il reprend demain.' });
        for (const k of Object.keys(pos)) { const i = idx[k].get(t); sell(k, t + BAR - 1, i != null ? data[k][i].c : pos[k].last, why); }
      }
      if (cfg.monthLossPct > 0 && pauseMonth !== mk && (eqNow - monthStartEq) / monthStartEq * 100 <= -cfg.monthLossPct) {
        pauseMonth = mk; events.push({ t: t + BAR, type: 'pause', msg: 'Le mois perd plus de ' + cfg.monthLossPct + ' % : pause des achats jusqu’au mois prochain.' });
      }
      curve.push({ t: t + BAR, eq: eqNow });
      // perte max par jour : si la journée perd trop, pas de nouvel achat décidé ce jour-là
      const dayLoss = prevEq ? (eqNow / prevEq - 1) * 100 : 0; prevEq = eqNow;
      if (cfg.dayLossPct > 0 && dayLoss <= -cfg.dayLossPct) { if (!dayBlock) events.push({ t: t + BAR, type: 'jour', msg: 'La journée perd ' + Math.abs(dayLoss).toFixed(1).replace('.', ',') + ' % : pas de nouvel achat demain.' }); dayBlock = true; continue; }
      dayBlock = false;
      if (halted || pauseMonth === mk || t + BAR < start) continue;
      // pause manuelle : pas de nouvel achat pendant une pause (les positions restent protégées par leur stop)
      if ((opts.pauses || []).some(p => t + BAR >= p[0] && t + BAR < (p[1] || Infinity))) continue;
      const free = cfg.maxPos - Object.keys(pos).length; if (free <= 0) continue;
      // 4. météo du marché
      const bi = bIdx && bIdx.get(t); if (bi == null) continue;
      if (cfg.regimeLen > 0) { const bm = sma(btc, bi, cfg.regimeLen); if (!bm || btc[bi].c <= bm) continue; }
      if (cfg.btc200) { const b2 = sma(btc, bi, Math.round(200 * 24 / cfg.bar)); if (!b2 || btc[bi].c <= b2) continue; }
      if (cfg.volMax > 0) { const ba = atr(btc, bi, cfg.atrLen); if (ba && ba / btc[bi].c * 100 > cfg.volMax) continue; }
      // 5. chercher les cassures en tendance
      const cand = [];
      for (const k of coins) {
        if (pos[k] || (cool[k] && t < cool[k]) || !inUni(k, t + BAR)) continue;
        const A = data[k], i = idx[k].get(t); if (i == null || i < Math.max(cfg.trendLen, cfg.breakLen, cfg.momLen, cfg.atrLen) + 1) continue;
        const c = A[i].c, mT = sma(A, i, cfg.trendLen), mF = sma(A, i, cfg.fastLen);
        if (!(c > mT && mF > mT)) continue;
        let hi = 0; for (let q = i - cfg.breakLen; q < i; q++) hi = Math.max(hi, A[q].h);
        let trig = 0;
        if (cfg.intraEntry) { trig = Math.max(hi, A[i].h); } else if (c <= hi) continue;
        const mom = (c / A[i - cfg.momLen].c - 1) * 100; if (mom <= 0) continue;
        const a = atr(A, i, cfg.atrLen); if (!a) continue;
        const stopPct = Math.min(cfg.stopMax, Math.max(cfg.stopMin, cfg.stopAtr * a / c * 100));
        // actu : mauvaise nouvelle grave sur cette crypto → on n'achète pas (BTC et ETH sont cités dans trop de titres qui ne parlent pas d'eux)
        // (seulement pour les décisions prises après la mise en route de ce filtre, et avec les titres déjà connus à ce moment-là : l'historique ne change pas)
        if (cfg.newsBlockDays > 0 && opts.news && k !== 'BTC' && k !== 'ETH' && t + BAR >= NEWS_FROM) {
          const bad = opts.news.find(n => n.bad && n.coins && n.coins.includes(k) && Math.max(n.t, n.seen || 0) <= t + BAR && n.t > t + BAR - cfg.newsBlockDays * 864e5);
          if (bad) { blocked.push({ t: t + BAR, coin: k, title: bad.title, link: bad.link, src: bad.src }); continue; }
        }
        // actus : nombre de titres citant la crypto dans les 48 h avant la décision (seulement en direct, pas d'historique d'actus pour les backtests)
        let buzz = 0; if (cfg.newsBoost > 0 && opts.news) for (const n of opts.news) if (n.t <= t + BAR && n.t > t + BAR - 48 * H && n.coins && n.coins.includes(k)) buzz++;
        cand.push({ coin: k, mom, buzz, trig: trig || undefined, score: mom + cfg.newsBoost * Math.min(buzz, 3), atr: a, stopPct, why: (buzz ? 'citée ' + buzz + ' fois dans les actus, ' : '') + (trig ? 'le prix a dépassé son plus haut de ' + Math.round(cfg.breakLen * cfg.bar / 24) + ' jours dans la journée,' : 'cassure du plus haut ' + Math.round(cfg.breakLen * cfg.bar / 24) + ' jours,') + ' tendance haussière, +' + mom.toFixed(1).replace('.', ',') + ' % sur ' + Math.round(cfg.momLen * cfg.bar / 24) + ' jours' });
      }
      cand.sort((x, y) => (y.score ?? y.mom) - (x.score ?? x.mom));
      pending = cfg.intraEntry ? cand : cand.slice(0, free);
      // rotation : une crypto détenue qui n'est plus parmi les rankExit plus fortes hausses (sur momLen jours) est vendue à la clôture, pour racheter plus fort
      if (cfg.rankExit > 0 && Object.keys(pos).length) {
        const rk = coins.map(k => { const A = data[k], i = idx[k].get(t); return i != null && i > cfg.momLen ? [k, A[i].c / A[i - cfg.momLen].c - 1] : null; }).filter(Boolean).sort((x, y) => y[1] - x[1]).slice(0, cfg.rankExit).map(x => x[0]);
        for (const k of Object.keys(pos)) { const i = idx[k].get(t); if (i == null || rk.includes(k) || Math.round((t + BAR - pos[k].t) / BAR) < (cfg.rankMinBars || 3)) continue;
          sell(k, t + BAR - 1, data[k][i].c, 'plus parmi les ' + cfg.rankExit + ' plus fortes hausses : il la remplace par une plus forte'); }
      }
      // minimum de positions : s'il en a moins que minPos, il achète à l'ouverture suivante les meilleures cryptos du moment
      // (d'abord celles en tendance haussière, puis la plus forte hausse sur 20 jours), même sans cassure
      const need = cfg.minPos - Object.keys(pos).length;
      if (need > 0) {
        const all = [];
        for (const k of coins) {
          if (pos[k] || (cool[k] && t < cool[k]) || !inUni(k, t + BAR)) continue;
          const A = data[k], i = idx[k].get(t); if (i == null || i < Math.max(cfg.trendLen, cfg.momLen, cfg.atrLen) + 1) continue;
          const c = A[i].c, mT = sma(A, i, cfg.trendLen), mom = (c / A[i - cfg.momLen].c - 1) * 100, a = atr(A, i, cfg.atrLen); if (!a || !mT) continue;
          if (cfg.newsBlockDays > 0 && opts.news && k !== 'BTC' && k !== 'ETH' && t + BAR >= NEWS_FROM &&
            opts.news.some(n => n.bad && n.coins && n.coins.includes(k) && Math.max(n.t, n.seen || 0) <= t + BAR && n.t > t + BAR - cfg.newsBlockDays * 864e5)) continue;
          const up = c > mT;
          all.push({ coin: k, mom, up, atr: a, stopPct: Math.min(cfg.stopMax, Math.max(cfg.stopMin, cfg.stopAtr * a / c * 100)),
            why: 'il garde au moins ' + cfg.minPos + ' positions : une des plus fortes du moment (' + (mom >= 0 ? '+' : '') + mom.toFixed(1).replace('.', ',') + ' % sur ' + Math.round(cfg.momLen * cfg.bar / 24) + ' jours' + (up ? ', tendance haussière' : '') + ')' });
        }
        all.sort((x, y) => (y.up - x.up) || (y.mom - x.mom));
        pending = all.slice(0, need).concat(pending);
      }
    }
    // valeur actuelle (prix en direct si fourni)
    let inCrypto = 0;
    const open = Object.entries(pos).map(([coin, p]) => {
      const lp = opts.live && opts.live[coin], px = lp && Math.abs(lp / p.last - 1) < 0.3 ? lp : p.last, v = p.q * px; inCrypto += v;
      return { coin, t: p.t, px: p.px, q: p.q, cost: p.cost, stop: stopOf(p), lock: p.lock > p.stop, pk: p.pk, tgt: p.tgt, cur: px, val: v, gain: v - p.cost, why: p.why };
    });
    return { cfg, cash, open, inCrypto, val: cash + inCrypto, realized, halted, paused: pauseMonth != null && pauseMonth === curMonth, ops, trades, curve, events, blocked, signals: pending };
  }

  function stats(R, days) {
    const c = R.curve; if (!c.length) return null;
    const first = R.cfg.cap, last = R.val;
    let peak = first, mdd = 0; for (const p of c) { peak = Math.max(peak, p.eq); mdd = Math.min(mdd, p.eq / peak - 1); }
    // rendements journaliers
    const daily = []; let prev = first, lastDay = null;
    for (const p of c) { const d = Math.floor(p.t / 864e5); if (d !== lastDay && lastDay !== null) { daily.push(prevEq / prev - 1); prev = prevEq; } lastDay = d; var prevEq = p.eq; }
    const mean = daily.reduce((s, x) => s + x, 0) / (daily.length || 1);
    const sd = Math.sqrt(daily.reduce((s, x) => s + (x - mean) ** 2, 0) / (daily.length || 1));
    const neg = daily.filter(x => x < 0), dsd = Math.sqrt(daily.reduce((s, x) => s + Math.min(0, x) ** 2, 0) / (daily.length || 1));
    // temps passé à plus de 10 % sous un ancien sommet, et plus longue période sans nouveau sommet (jours)
    let under = 0, longest = 0; { let pk2 = first, since = c[0].t; for (const p of c) { if (p.eq >= pk2) { pk2 = p.eq; since = p.t; } else longest = Math.max(longest, (p.t - since) / 864e5); if (p.eq < pk2 * 0.9) under++; } }
    const T = R.trades, wins = T.filter(x => x.res > 0), loss = T.filter(x => x.res <= 0);
    const gw = wins.reduce((s, x) => s + x.res, 0), gl = -loss.reduce((s, x) => s + x.res, 0);
    const yrs = (days || (c[c.length - 1].t - c[0].t) / 864e5) / 365;
    return {
      ret: (last / first - 1) * 100,
      cagr: yrs > 0.2 ? (Math.pow(last / first, 1 / yrs) - 1) * 100 : null,
      mdd: mdd * 100,
      sharpe: sd ? mean / sd * Math.sqrt(365) : 0,
      sortino: dsd ? mean / dsd * Math.sqrt(365) : 0,
      underPct: c.length ? under / c.length * 100 : 0,
      longestDays: Math.round(longest),
      trades: T.length,
      win: T.length ? wins.length / T.length * 100 : 0,
      pf: gl ? gw / gl : null,
      avgR: T.length ? T.reduce((s, x) => s + x.r, 0) / T.length : 0,
      bestR: T.length ? Math.max(...T.map(x => x.r)) : 0,
      worstR: T.length ? Math.min(...T.map(x => x.r)) : 0
    };
  }

  // prix par heure des cryptos que le robot a détenues depuis l'heure d'effet de la règle. get(coin, from, to) → bougies 1 h (ou [] si la crypto n'en a pas).
  // Rejoue le robot jusqu'à avoir les prix de toutes les cryptos concernées (une vente peut amener un nouvel achat).
  async function needH1(play, cfg, get, old, now) {
    const h1 = {}; if (!(cfg.lockTrail > 0) || now <= cfg.lockFrom) return h1;
    const S = Math.floor(cfg.lockFrom / (24 * H)) * 24 * H, STEP = 1000 * H;
    for (let n = 0; n < 60; n++) {
      const R = play(h1), todo = [...new Set([...R.open.map(o => o.coin), ...R.trades.filter(x => x.out >= S).map(x => x.coin)])].filter(k => !h1[k]);
      if (!todo.length) return h1;
      for (const k of todo) {
        const prev = (old && old[k]) || [], a = prev.slice(0, -2); let from = a.length ? a[a.length - 1].t + H : S;
        for (; from <= now; from += STEP) { const L = await get(k, from, Math.min(now, from + STEP - 1)); for (const x of L) if (!a.length || x.t > a[a.length - 1].t) a.push(x); }
        h1[k] = a;
      }
    }
    throw new Error('Prix par heure incomplets');
  }

  // regroupe des bougies 1 h en bougies de n heures (alignées sur UTC)
  function group(c1h, n) {
    const out = [], B = n * H; let cur = null;
    for (const x of c1h) {
      const t = Math.floor(x.t / B) * B;
      if (!cur || cur.t !== t) { cur = { t, o: x.o, h: x.h, l: x.l, c: x.c, n: 1 }; out.push(cur); }
      else { cur.h = Math.max(cur.h, x.h); cur.l = Math.min(cur.l, x.l); cur.c = x.c; cur.n++; }
    }
    return out;
  }

  // état du marché à la dernière bougie terminée : météo + cryptos proches d'un signal
  function scan(data, opts) {
    const cfg = Object.assign({}, DEFAULTS, opts.cfg || {}), BAR = cfg.bar * H, NOW = opts.now || Date.now();
    const lastDone = a => { let i = a.length - 1; while (i >= 0 && a[i].t + BAR > NOW + 1) i--; return i; };
    let weather = null;
    if (data.BTC) { const i = lastDone(data.BTC), m = sma(data.BTC, i, cfg.regimeLen), m2 = cfg.btc200 ? sma(data.BTC, i, Math.round(200 * 24 / cfg.bar)) : null, px = data.BTC[i].c; if (m) weather = { ok: px > m && (!cfg.btc200 || (m2 && px > m2)), px, avg: m, gap: (px / m - 1) * 100, avg200: m2, gap200: m2 ? (px / m2 - 1) * 100 : null }; }
    const list = [];
    for (const k of Object.keys(data)) {
      const A = data[k], i = lastDone(A); if (i < Math.max(cfg.trendLen, cfg.breakLen, cfg.momLen) + 1) continue;
      const c = A[i].c, mT = sma(A, i, cfg.trendLen), mF = sma(A, i, cfg.fastLen);
      let hi = 0; for (let q = i - cfg.breakLen; q < i; q++) hi = Math.max(hi, A[q].h);
      const mom = (c / A[i - cfg.momLen].c - 1) * 100;
      list.push({ coin: k, trend: c > mT && mF > mT, toBreak: (hi / c - 1) * 100, mom, px: c });
    }
    return { weather, list };
  }

  // Deux profils (bougies 1 jour), tous deux à 1 % de risque par achat et 3 positions max.
  // agressif : stop 2 × ATR, on laisse courir les gains (stop suiveur). calme : stop 4 × ATR (max 25 %), vente à 1,5 × le risque.
  const BASE_DAY = { bar: 24, regimeLen: 50, trendLen: 50, fastLen: 20, breakLen: 20, momLen: 20, atrLen: 14, timeBars: 0, coolBars: 3, btc200: true };
  const PROFILES = {
    agressif: { riskPct: 1, maxPos: 3, maxWeightPct: 34, monthLossPct: 7.5, dayLossPct: 3, stopLossTotalPct: 7.5 },
    calme: { riskPct: 1, maxPos: 3, maxWeightPct: 34, monthLossPct: 7.5, dayLossPct: 3, stopLossTotalPct: 7.5, stopAtr: 4, stopMax: 25, targetR: 1.5 },
    // Risqué : regarde toutes les cryptos sans attendre le Bitcoin, 2 % de risque par achat, 5 positions
    risque: { riskPct: 2, maxPos: 5, maxWeightPct: 25, monthLossPct: 7.5, dayLossPct: 3, stopLossTotalPct: 25, regimeLen: 0, btc200: false, stopMax: 10,
      sizeFrom: Date.UTC(2026, 11, 21, 14), riskPct2: 100, maxWeight2: 20 } // depuis le 21/12/2026 : chaque achat = 20 % du robot (5 positions = tout investi) // vend au plus tard à −10 %
  };
  const profKey = p => p === 'calme' || p === 'risque' ? p : 'agressif'; // anciens profils (prudent, dynamique, audacieux) → agressif
  // s = réglages de l'utilisateur {profile, cap, riskPct?, maxPos?, stopMode, targetR}; backtest = true → pas d'arrêt définitif
  function profileCfg(s, backtest) {
    const k = profKey(s.profile), P = PROFILES[k], cap = +s.cap || 200;
    const c = Object.assign({}, BASE_DAY, P, { cap, stopMax: P.stopMax || (s.stopMode === 'regles' ? 6 : 15), targetR: P.targetR != null ? P.targetR : (+s.targetR || 0) });
    if (k === 'agressif') { if (s.riskPct) c.riskPct = Math.min(1, +s.riskPct); if (s.maxPos) c.maxPos = Math.min(3, +s.maxPos); }
    // robot 2 : achète dans la journée dès que le prix dépasse le seuil, et regarde chaque crypto pour elle-même (n'attend pas le Bitcoin)
    // + tout son argent investi, réparti sur 3 cryptos (34 % chacune), sans pause du mois ni du jour (demande de l'utilisateur, argent fictif)
    if (s.intra) Object.assign(c, { intraEntry: true, regimeLen: 0, momLen: 7, btc200: false, stopMax: 10, minPos: 3, maxPos: 5, maxWeightPct: 20, riskPct: 100, monthLossPct: 0, dayLossPct: 0 });
    if (backtest && c.sizeFrom != null) c.sizeFrom = 0; // le test utilise la règle actuelle sur tout l'historique
    if (s.intra) delete c.sizeFrom;
    if (+s.feePct > 0) c.feePct = +s.feePct; // frais de la plateforme (Kraken Pro 0,40 %)
    c.maxLossEur = backtest ? 0 : Math.round(cap * P.stopLossTotalPct) / 100;
    if (s.intra) { c.dayGoalEur = +s.dayGoalEur || 100; c.dayLossEur = +s.dayLossEur || 50; c.maxLossEur = 0;
    } // robot 2 : +100 € / −50 € par jour, recommence chaque jour
    // robot 3 « Fusée » : tout son argent sur UNE crypto, la plus forte hausse sur 7 jours, sans attendre le Bitcoin ; vend dès −8 %
    if (s.rocket) Object.assign(c, { intraEntry: true, regimeLen: 0, momLen: 7, btc200: false, minPos: 1, maxPos: 1, maxWeightPct: 100, riskPct: 100, stopMin: 8, stopMax: 8, monthLossPct: 0, dayLossPct: 0, dayGoalEur: 0, dayLossEur: 0, maxLossEur: 0,
    });
    // les 3 robots (demande de l'utilisateur, 29/12/2026) : une fois en gain, vend dès que le prix perd 5 % depuis son plus haut, puis prend une autre crypto
    Object.assign(c, { lockTrail: 5, lockGain: true, lockCool: true, lockFrom: backtest ? 0 : LOCK_FROM });
    delete c.stopLossTotalPct; return c;
  }

  return { DEFAULTS, NAMES, PROFILES, LOCK_FROM, UNI0, uniNext, needH1, profKey, profileCfg, run, stats, scan, group, sma, atr };
});
