import { DurableObject } from "cloudflare:workers";
import { moteur } from "./moteur.js";
const SITE = "https://trading-ai-2027.github.io", MAX = 5, MIN = 60e3, ABSENT = 14 * 864e5;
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
    super(ctx, env); this.m = null; this.file = Promise.resolve();
    for (const s of ["CREATE TABLE IF NOT EXISTS etat(k TEXT PRIMARY KEY, v TEXT)", "CREATE TABLE IF NOT EXISTS ordres(id INTEGER PRIMARY KEY AUTOINCREMENT, h INTEGER, trader TEXT, valeur TEXT, achat INTEGER, montant REAL, gain REAL, raison TEXT)", "CREATE TABLE IF NOT EXISTS caisse(h INTEGER PRIMARY KEY, total REAL)"]) ctx.storage.sql.exec(s);
  }
  lit(k) { const r = this.ctx.storage.sql.exec("SELECT v FROM etat WHERE k = ?", k).toArray()[0]; return r ? JSON.parse(r.v) : null; }
  ecrit(k, v) { this.ctx.storage.sql.exec("INSERT INTO etat VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, typeof v === "string" ? v : JSON.stringify(v)); }
  // une chose à la fois : un ordre du téléphone n'arrive jamais au milieu d'un tour
  seul(f) { const p = this.file.then(f, f); this.file = p.catch(() => {}); return p; }
  ouvre() { if (this.m) return this.m; const s = this.lit("partie"); if (!s) return null; const m = moteur(); m.charge(s, this.lit("bougies")); return this.m = m; }
  garde(m) {
    const q = this.ctx.storage.sql, d = this.lit("dernier") || 0, N = m.mv().filter((o) => o.h > d);
    for (const o of N) q.exec("INSERT INTO ordres(h, trader, valeur, achat, montant, gain, raison) VALUES(?, ?, ?, ?, ?, ?, ?)", o.h, o.n, o.s, o.b ? 1 : 0, o.v || 0, o.g || 0, o.w || "");
    if (N.length) this.ecrit("dernier", Math.max(...N.map((o) => o.h)));
    const r = Date.now(); this.ecrit("partie", m.plain()); this.ecrit("vue", { r, d: m.etat() });
    return r;
  }
  rep(r, extra) {
    const v = this.lit("vue"); if (!v) return { neuf: true };
    const n = this.ctx.storage.sql.exec("SELECT max(id) AS c FROM ordres").one().c || 0;
    return { r: v.r, h: v.d.h, n, ...(r === v.r ? {} : { d: v.d }), ...extra };
  }
  async vu() { const n = Date.now(); if (n - (this.lit("vu") || 0) > 36e5) this.ecrit("vu", n); if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(n + 2e3); }
  async etat(r) { if (this.lit("vue")) await this.vu(); return this.rep(r); }
  async creer(d) {
    return this.seul(async () => {
      if (!this.lit("vue")) { const m = moteur(); m.charge(d); this.ecrit("dernier", Math.max(0, ...m.mv().map((o) => o.h))); this.m = m; this.garde(m); }
      await this.vu(); return this.rep(0);
    });
  }
  async cmd(c) { return this.seul(async () => { const m = this.ouvre(); if (!m) return { neuf: true }; const msg = await m.cmd(c); this.garde(m); return this.rep(0, { msg }); }); }
  async fin() { return this.seul(async () => { this.m = null; await this.ctx.storage.deleteAlarm(); for (const t of ["etat", "ordres", "caisse"]) this.ctx.storage.sql.exec(`DELETE FROM ${t}`); return { fini: true }; }); }
  async bilan() { return this.lit("bilan"); }
  async alarm() {
    const n = Date.now(); if (n - (this.lit("vu") || n) > ABSENT) return;
    await this.ctx.storage.setAlarm(n + MIN);
    await this.seul(async () => {
      const m = this.ouvre(); if (!m) return; const b = this.lit("bilan") || { t: 0 }; b.t++;
      try {
        Object.assign(b, await m.tour()); b.hist = await m.hist1();
        this.garde(m); if (b.t % 10 === 0) this.ecrit("bougies", m.mo());
        if (b.t % 5 === 0) this.ctx.storage.sql.exec("INSERT OR REPLACE INTO caisse VALUES(?, ?)", n, m.total());
        b.ok = n; b.err = null;
      } catch (e) { b.err = String(e?.stack || e).slice(0, 400); this.m = null; }
      b.ms = Date.now() - n; this.ecrit("bilan", b); console.log("bilan " + JSON.stringify({ ...b, total: this.m?.total(), ordres: this.m?.mv().length }));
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
      if (q.op === "creer" && typeof q.d === "string") { if (!(await env.REGISTRE.getByName("liste").place(q.id))) return json({ plein: true }); return json(await c.creer(q.d)); }
    } catch (e) { console.error(e?.stack || e); return json({ err: "interne" }, 500); }
    return json({ err: "demande" }, 400);
  },
};
