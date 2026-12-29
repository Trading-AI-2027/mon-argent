import { DurableObject } from "cloudflare:workers";
import { neuf, tour, commande, vue, total, MISE, VILLES } from "./jeu.js";
const SITE = "https://trading-ai-2027.github.io", MAX = 5, MIN = 3e5, ABSENT = 14 * 864e5;
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": SITE, vary: "origin", "cache-control": "no-store" } });

// Liste des parties : cinq au maximum, pour rester dans le plan gratuit
export class Registre extends DurableObject {
  constructor(ctx, env) { super(ctx, env); ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS parties(cle TEXT PRIMARY KEY, vu INTEGER)"); }
  retire(cle) { this.ctx.storage.sql.exec("DELETE FROM parties WHERE cle = ?", cle); }
  place(cle) {
    const q = this.ctx.storage.sql, n = Date.now();
    q.exec("DELETE FROM parties WHERE vu < ?", n - ABSENT);
    if (!q.exec("SELECT 1 FROM parties WHERE cle = ?", cle).toArray().length && q.exec("SELECT count(*) AS c FROM parties").one().c >= MAX) return false;
    q.exec("INSERT INTO parties VALUES(?, ?) ON CONFLICT(cle) DO UPDATE SET vu = excluded.vu", cle, n);
    return true;
  }
}

// Une partie : sa base de données et ses traders
export class Caisse extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.g = null; this.file = Promise.resolve();
    for (const s of ["CREATE TABLE IF NOT EXISTS etat(k TEXT PRIMARY KEY, v TEXT)", "CREATE TABLE IF NOT EXISTS ordres(id INTEGER PRIMARY KEY AUTOINCREMENT, h INTEGER, trader TEXT, valeur TEXT, achat INTEGER, montant REAL, gain REAL, raison TEXT)", "CREATE TABLE IF NOT EXISTS caisse(h INTEGER PRIMARY KEY, total REAL)"]) ctx.storage.sql.exec(s);
  }
  lit(k) { const r = this.ctx.storage.sql.exec("SELECT v FROM etat WHERE k = ?", k).toArray()[0]; return r ? JSON.parse(r.v) : null; }
  ecrit(k, v) { this.ctx.storage.sql.exec("INSERT INTO etat VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v)); }
  // une chose à la fois : un ordre du téléphone n'arrive jamais au milieu d'un tour
  seul(f) { const p = this.file.then(f, f); this.file = p.catch(() => {}); return p; }
  ouvre() {
    if (this.g) return this.g; let g = this.lit("jeu");
    if (!g) { // reprise de l'ancienne version : même mise, même total, tout est vendu puis partagé entre les deux villes
      const q = this.ctx.storage.sql, v = this.lit("vue"); if (!v?.d?.ag) return null;
      const H = q.exec("SELECT h, total FROM caisse ORDER BY h").toArray(), t = H.length ? H.at(-1).total * 0.999 : MISE + (v.d.dep || 0), pas = Math.max(1, Math.ceil(H.length / 200));
      g = neuf(t, v.d.dep || 0, v.d.t0 || Date.now(), H.filter((_, i) => i % pas === 0).map((x) => [x.h, x.total])); g.avant = { total: t, mise: MISE + (v.d.dep || 0) };
      this.g = g; this.garde(g); this.ecrit('avant_v3', v); q.exec("DELETE FROM etat WHERE k IN ('partie', 'bougies', 'vue', 'dernier')");
    }
    return this.g = g;
  }
  garde(g) {
    const q = this.ctx.storage.sql, d = g.ecrit || 0;
    for (const o of g.mv) if (o.h > d) q.exec("INSERT INTO ordres(h, trader, valeur, achat, montant, gain, raison) VALUES(?, ?, ?, ?, ?, ?, ?)", o.h, o.n, o.s, o.b, o.e, o.g ?? 0, o.r);
    if (g.mv.length) g.ecrit = g.mv.at(-1).h; g.mv = g.mv.slice(-60); g.r = Date.now(); this.ecrit("jeu", g);
  }
  rep(g, r, extra) { return { r: g.r, h: g.r, ...(r === g.r ? {} : { d: vue(g) }), ...extra }; }
  async vu() { const n = Date.now(); if (n - (this.lit("vu") || 0) > 36e5) this.ecrit("vu", n); if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(n + 1e3); }
  async etat(r) { return this.seul(async () => { const g = this.ouvre(); if (!g) return { neuf: true }; await this.vu(); return this.rep(g, r); }); }
  async creer() { return this.seul(async () => { let g = this.ouvre(); if (!g) { g = this.g = neuf(); await tour(g); this.garde(g); } await this.vu(); return this.rep(g, 0); }); }
  async cmd(c) { return this.seul(async () => { const g = this.ouvre(); if (!g) return { neuf: true }; const msg = commande(g, c); if (VILLES.some((v) => !g.villes[v].fait)) await tour(g); this.garde(g); return this.rep(g, 0, { msg }); }); }
  async bilan() { return this.lit("bilan"); }
  async fin() { return this.seul(async () => { this.g = null; await this.ctx.storage.deleteAlarm(); for (const t of ["etat", "ordres", "caisse"]) this.ctx.storage.sql.exec(`DELETE FROM ${t}`); return { fini: true }; }); }
  async alarm() {
    const n = Date.now(); if (n - (this.lit("vu") || n) > ABSENT) return;
    await this.ctx.storage.setAlarm(n + MIN);
    await this.seul(async () => {
      let b = {}; try { const g = this.ouvre(); if (!g) return; b = await tour(g); this.garde(g); b.total = Math.round(total(g) * 100) / 100; b.n = g.mv.length; } catch (e) { b.err = String(e?.stack || e).slice(0, 400); this.g = null; }
      b.t = n; b.ms = Date.now() - n; this.ecrit("bilan", b); console.log("bilan " + JSON.stringify(b));
    });
  }
}

export default {
  async fetch(req, env) {
    if (req.method !== "POST") return json({ ok: true, app: "Levier Capital, argent fictif" });
    if (req.headers.get("origin") !== SITE) return json({ err: "origine" }, 403);
    if (+req.headers.get("content-length") > 3e6) return json({ err: "taille" }, 413);
    let q; try { q = await req.json(); } catch { return json({ err: "format" }, 400); }
    if (!/^[0-9a-f]{32}$/.test(q?.id || "")) return json({ err: "cle" }, 400);
    const c = env.CAISSE.getByName(q.id);
    try {
      if (q.op === "etat") return json(await c.etat(+q.r || 0));
      if (q.op === "fin") { await env.REGISTRE.getByName("liste").retire(q.id); return json(await c.fin()); }
      if (q.op === "bilan") return json(await c.bilan());
      if (q.op === "cmd" && q.cmd && typeof q.cmd === "object") return json(await c.cmd(q.cmd));
      if (q.op === "creer") { if (!(await env.REGISTRE.getByName("liste").place(q.id))) return json({ plein: true }); return json(await c.creer()); }
    } catch (e) { console.error(e?.stack || e); return json({ err: "interne" }, 500); }
    return json({ err: "demande" }, 400);
  },
};
