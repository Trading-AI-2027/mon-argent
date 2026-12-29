// La partie : deux caisses séparées (crypto et bourse), des prix réels, de l'argent fictif.
import { VALEURS, REGLE, FRAIS, decide, canal } from "./regles.js";
export const MISE = 500, VILLES = ["c", "b"];
const J = 864e5, num = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null), r2 = (v) => Math.round(v * 100) / 100, sig = (v) => +(+v).toPrecision(7);
const jour = (t) => new Date(t).toISOString().slice(0, 10);
export const px = (p) => p.toLocaleString("fr-FR", { maximumFractionDigits: p >= 1000 ? 0 : p >= 1 ? 2 : p >= 0.01 ? 4 : 8 }) + "\u00a0$";
const lire = async (u) => { const r = await fetch(u, { headers: { "user-agent": "levier-capital" } }); if (!r.ok) throw Error(r.status + " " + new URL(u).pathname); return r.json(); };

// noms des cryptos chez Kraken
const paire = (s) => ({ BTC: "XBT", DOGE: "XDG" }[s] || s) + "USD";
const devine = (k) => VALEURS.c.map((v) => v[0]).find((s) => { const p = paire(s); return k === p || k === "X" + p.slice(0, -3) + "ZUSD"; });
export function neuf(total = MISE, dep = 0, t0 = Date.now(), hs = []) {
  const tr = {}; for (const v of VILLES) for (const [s] of VALEURS[v]) tr[s] = { q: 0, m: 0, en: 0, pic: 0, blk: false, g: 0, n: 0, w: 0, ot: 0, why: "Première analyse en cours.", r: "attend" };
  return { v: 3, t0, dep, villes: { c: { cash: total / 2, mise: total / 2, fait: "" }, b: { cash: total / 2, mise: total / 2, fait: "" } }, tr, px: {}, mv: [], hs, neufLe: Date.now() };
}
export async function prix(g) {
  const n = Date.now(), pose = (s, p, d) => { if (!num(p)) return; const o = g.px[s]; if (o && n - o.t < 36e5 && (p / o.p > 1.5 || p / o.p < 0.66)) return; g.px[s] = { p: sig(p), d: Number.isFinite(d) ? +d.toFixed(2) : o?.d || 0, t: n }; };
  const C = VALEURS.c.map((v) => v[0]), B = VALEURS.b.map((v) => v[0]);
  const hier = (s, p) => { const h = g.clot?.[s]?.at(-1); return h ? (p / h - 1) * 100 : 0; };
  const a = lire("https://api.kraken.com/0/public/Ticker?pair=" + C.map(paire).join(",")).then((o) => { for (const [k, t] of Object.entries(o.result || {})) { const s = devine(k); if (s) pose(s, +t.c[0], hier(s, +t.c[0])); } });
  const b = lire("https://api.kraken.com/0/public/Ticker?asset_class=tokenized_asset&pair=" + B.map((s) => s + "xUSD").join(",")).then((o) => { for (const [k, t] of Object.entries(o.result || {})) { const s = k.slice(0, -4); pose(s, +t.c[0], hier(s, +t.c[0])); } });
  const R = await Promise.allSettled([a, b]); return R.map((x) => (x.status === "fulfilled" ? "ok" : String(x.reason).slice(0, 80)));
}
// clôtures journalières terminées ; pour la bourse, jours de semaine seulement
export async function clotures(g, v) {
  const n = Date.now(), out = {};
  for (const [s] of VALEURS[v]) {
    const u = v === "c" ? paire(s) : `${s}xUSD&asset_class=tokenized_asset`;
    let L = (Object.entries((await lire(`https://api.kraken.com/0/public/OHLC?interval=1440&pair=${u}`)).result || {}).find((e) => e[0] !== "last")?.[1] || []).map((k) => [k[0] * 1e3, +k[4]]).filter((k) => k[0] + J <= n && (v === "c" || ![0, 6].includes(new Date(k[0]).getUTCDay())));
    L = L.filter((k) => num(k[1])); if (L.length < 130 || n - L.at(-1)[0] > 6 * J) throw Error("clôtures " + s + " " + L.length); out[s] = L.slice(-420).map((k) => sig(k[1]));
  }
  g.clot = { ...g.clot, ...out };
}
export const val = (g, s) => { const x = g.tr[s]; return x.q ? x.q * (g.px[s]?.p || x.en) : 0; };
export const caisse = (g, v) => g.villes[v].cash + VALEURS[v].reduce((t, [s]) => t + val(g, s), 0);
export const total = (g) => caisse(g, "c") + caisse(g, "b");
const qui = {}; for (const v of VILLES) for (const [s, , n] of VALEURS[v]) qui[s] = [n, v];
function ordre(g, s, euros, r) { // euros > 0 : achat, < 0 : vente
  const x = g.tr[s], V = g.villes[qui[s][1]], p = g.px[s].p, h = Date.now(); let gain = null;
  if (euros > 0) { const e = Math.min(euros, V.cash / (1 + FRAIS)); if (e < 1) return; if (!x.q) { x.en = p; x.pic = p; x.ot = h; } x.m += e * (1 + FRAIS); x.q += e / p; V.cash -= e * (1 + FRAIS); x.en = x.m / x.q; g.mv.push({ s, n: qui[s][0], v: qui[s][1], b: 1, e: r2(e), p, h, r }); return; }
  const tout = val(g, s), e = Math.min(tout, -euros), f = tout - e < 1 ? 1 : e / tout, rec = tout * f * (1 - FRAIS); gain = rec - x.m * f; V.cash += rec; x.g += gain; x.m *= 1 - f; x.q *= 1 - f;
  if (f === 1) { x.q = 0; x.m = 0; x.n++; if (gain > 0) x.w++; } g.mv.push({ s, n: qui[s][0], v: qui[s][1], b: 0, e: r2(rec), p, h, r, g: r2(gain), fin: f === 1 });
}
export function seance(g, v) {
  const L = VALEURS[v].map((k) => k[0]), n = Date.now(); if (L.some((s) => !g.px[s] || n - g.px[s].t > 9e5) || L.some((s) => !(g.clot?.[s]?.length > 130))) return false;
  const E = caisse(g, v), parts = Object.fromEntries(L.map((s) => [s, val(g, s) / E])), clot = Object.fromEntries(L.map((s) => [s, g.clot[s]])), D = decide(v, clot, g.tr, parts);
  const dif = L.map((s) => [s, D.ordres[s].part === parts[s] ? 0 : D.ordres[s].part * E - val(g, s), D.ordres[s]]);
  for (const [s, e, o] of dif) if (e < 0) ordre(g, s, o.part ? e : -1e12, o.part ? "ajuste" : o.r);
  for (const [s, e] of dif) if (e > 0) ordre(g, s, e, g.tr[s].q ? "ajuste" : "hausse");
  for (const s of L) { const o = D.ordres[s], x = g.tr[s]; x.r = o.r; x.haut = o.haut; x.sortie = o.sortie || 0; x.why = o.why.replace("{haut}", px(o.haut)).replace("{sortie}", px(o.sortie || 0)); }
  Object.assign(g.villes[v], { ok: D.ok, moy: D.moy, pilote: D.pilote, quand: n }); return true;
}
// la règle de ce trader seule, rejouée sur un an, contre « acheter et garder »
export function an(C, v) {
  const G = REGLE[v], a = Math.max(130, C.length - G.an); let e = 1, w = 0; const S = G.canaux.map((L) => { const o = []; let d = false, st = 0; for (let t = 0; t < C.length; t++) { if (t < L) { o.push(0); continue; } let h = -1, l = Infinity; for (let k = t - L + 1; k <= t; k++) { if (C[k] > h) h = C[k]; if (C[k] < l) l = C[k]; } const m = (h + l) / 2; if (d) { if (C[t] < st) d = false; else if (m > st) st = m; } if (!d && C[t] >= h) { d = true; st = m; } o.push(d ? 1 : 0); } return o; });
  for (let t = a; t < C.length; t++) { e *= 1 + w * (C[t] / C[t - 1] - 1); const n = S.reduce((x, o) => x + o[t], 0) / S.length; e *= 1 - Math.abs(n - w) * FRAIS * 1.5; w = n; }
  return [+((e - 1) * 100).toFixed(1), +((C.at(-1) / C[a] - 1) * 100).toFixed(1)];
}
export function du(g, v, n = Date.now()) { // une décision par jour : crypto après minuit UTC, bourse après l'ouverture de New York
  const d = new Date(n), m = d.getUTCHours() * 60 + d.getUTCMinutes(), V = g.villes[v]; if (!V.fait) return true;
  if (V.fait === jour(n)) return false; return v === "c" ? m >= 4 : ![0, 6].includes(d.getUTCDay()) && m >= 875;
}
export async function tour(g) {
  const b = { px: await prix(g), fait: [] };
  for (const v of VILLES) if (du(g, v)) try { await clotures(g, v); if (seance(g, v)) { g.villes[v].fait = jour(Date.now()); b.fait.push(v); for (const [s] of VALEURS[v]) g.tr[s].an = an(g.clot[s], v); } } catch (e) { b["err_" + v] = String(e?.message || e).slice(0, 120); }
  if (Object.keys(g.px).length) { g.hs.push([Date.now(), r2(total(g)), r2(caisse(g, "c")), r2(caisse(g, "b"))]); if (g.hs.length > 700) g.hs = g.hs.filter((_, i) => i === 0 || i > 400 || i % 2); }
  return b;
}
export function commande(g, c) {
  if (c.c === "cap" && VILLES.includes(c.ville)) {
    let v = r2(Math.abs(+c.v || 0)); const V = g.villes[c.ville], nom = c.ville === "c" ? "crypto" : "bourse"; if (!(v > 0) || v > 1e6) return "Montant impossible.";
    if (c.v > 0) { V.cash += v; V.mise += v; g.dep += v; V.fait = ""; return `${v.toLocaleString("fr-FR")} € ajoutés à la caisse ${nom}.`; }
    if (V.cash < v) { const inv = caisse(g, c.ville) - V.cash, f = Math.min(1, ((v - V.cash) / (1 - FRAIS) / (inv || 1)) * 1.0005); for (const [s] of VALEURS[c.ville]) if (g.tr[s].q) ordre(g, s, -val(g, s) * f, "retrait"); }
    v = Math.min(v, Math.floor(V.cash * 100) / 100); if (v < 0.01) return "La caisse est vide."; V.cash -= v; V.mise -= v; g.dep -= v; return `${v.toLocaleString("fr-FR")} € retirés de la caisse ${nom}.`;
  }
  if (c.c === "reset") { const o = neuf(); Object.assign(o, { px: g.px, clot: g.clot }); for (const k of Object.keys(g)) delete g[k]; Object.assign(g, o); return "C’est reparti avec 500 €."; }
  return "Commande inconnue.";
}
export function vue(g) {
  const v = []; for (const k of VILLES) for (const [s, nom, n] of VALEURS[k]) { const { blk, ...x } = g.tr[s]; v.push({ s, nom, v: k, ...x, nb: x.n, n, p: g.px[s]?.p || 0, d: g.px[s]?.d || 0, sp: (g.clot?.[s] || []).slice(-90) }); }
  const pas = Math.max(1, Math.ceil(g.hs.length / 160));
  return { v3: 1, h: Date.now(), t0: g.t0, dep: g.dep, base: MISE, neufLe: g.neufLe, villes: g.villes, tr: v, mv: g.mv.slice(-40), hs: g.hs.filter((_, i) => i % pas === 0 || i === g.hs.length - 1) };
}
