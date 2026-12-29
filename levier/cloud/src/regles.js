// Levier Capital : les règles, les mêmes pour le serveur et pour les tests.
export const FRAIS = 0.001;
export const VALEURS = {
  c: [["BTC","Bitcoin","Mila"],["ETH","Ethereum","Hugo"],["SOL","Solana","Lina"],["ZEC","Zcash","Orso"],["XRP","XRP","Nour"],["BNB","BNB","Karim"],["NEAR","NEAR","Eva"],["DOGE","Dogecoin","Marco"],["PEPE","Pepe","Jade"],["ENA","Ethena","Omar"]],
  b: [["SPY","S&P 500","Céleste"],["QQQ","Nasdaq 100","Denis"],["GLD","Or","Paula"],["AAPL","Apple","Bruna"],["MSFT","Microsoft","Serge"],["NVDA","Nvidia","Vadim"],["TSLA","Tesla","Inès"],["AMZN","Amazon","Igor"],["META","Meta","Tessa"],["GOOGL","Alphabet","Emil"],["AMD","AMD","Flora"]],
};
export const REGLE = {
  c: { canaux: [20, 60, 120], pilote: "BTC", moy: 50, places: 0, vol: 0.5, an: 365 },
  b: { canaux: [55], pilote: "SPY", moy: 100, places: 5, vol: 0, an: 252 },
};
const STOP = 0.15, PLAFOND = 0.34, BANDE = 0.2;
// Canal : achète un plus haut de L jours, sort sous le milieu du canal, qui ne redescend jamais
export function canal(C, L) {
  let dans = false, st = 0;
  for (let t = L; t < C.length; t++) {
    let h = -1, l = Infinity; for (let k = t - L + 1; k <= t; k++) { if (C[k] > h) h = C[k]; if (C[k] < l) l = C[k]; }
    const m = (h + l) / 2;
    if (dans) { if (C[t] < st) dans = false; else if (m > st) st = m; }
    if (!dans && C[t] >= h) { dans = true; st = m; }
  }
  return { dans, sortie: st };
}
export function meteo(C, n) { // le marché va-t-il bien ? marge de 1 % pour ne pas changer d'avis sans arrêt
  let ok = false, moy = 0;
  for (let t = n; t < C.length; t++) { moy = 0; for (let k = t - n + 1; k <= t; k++) moy += C[k]; moy /= n; if (C[t] > moy * 1.01) ok = true; else if (C[t] < moy * 0.99) ok = false; }
  return { ok, moy };
}
export function volat(C, an) {
  const R = []; for (let k = Math.max(1, C.length - 60); k < C.length; k++) R.push(C[k] / C[k - 1] - 1);
  const m = R.reduce((a, b) => a + b, 0) / R.length; return Math.sqrt(R.reduce((a, b) => a + (b - m) ** 2, 0) / R.length) * Math.sqrt(an);
}
const p100 = (v) => (Math.abs(v) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " %";
// tr : { s: { q, pic, blk } } état des placements ; clot : { s: [clôtures] } ; total : valeur de la caisse
// rend la part visée de la caisse pour chaque valeur, et la raison en clair
export function decide(ville, clot, tr, parts) {
  const G = REGLE[ville], L = VALEURS[ville].map((v) => v[0]), nom = Object.fromEntries(VALEURS[ville].map((v) => [v[0], v[1]]));
  const M = meteo(clot[G.pilote], G.moy), mom = {}, out = {};
  for (const s of L) { const C = clot[s]; mom[s] = C.length > 90 ? C.at(-1) / C.at(-91) - 1 : -9; }
  const rang = Object.fromEntries([...L].sort((a, b) => mom[b] - mom[a]).map((s, i) => [s, i]));
  const den = G.places || L.length; let somme = 0;
  for (const s of L) {
    const C = clot[s], c = C.at(-1), x = tr[s], K = G.canaux.map((n) => canal(C, n)), sig = K.filter((k) => k.dans).length / K.length, dedans = x.q > 0;
    let part = 0, why, r = "attend";
    if (x.blk && sig <= 0) x.blk = false;
    if (dedans) x.pic = Math.max(x.pic || 0, c);
    const haut = Math.max(...C.slice(-G.canaux[0]));
    if (!M.ok) { why = `${nom[G.pilote]} est sous sa moyenne de ${G.moy} jours. On garde l’argent à l’abri.`; r = "marche"; }
    else if (G.places && rang[s] >= G.places * (dedans ? 1.6 : 1)) { why = `${nom[s]} n’est que n° ${rang[s] + 1} en force sur 3 mois. On garde les ${G.places} plus fortes.`; r = "rang"; }
    else if (x.blk) { why = "Vendu après une chute de 15 %. Attend que la tendance reparte de zéro."; r = "chute"; }
    else if (dedans && c < x.pic * (1 - STOP)) { x.blk = true; why = "Le prix a perdu 15 % depuis son plus haut. On sort."; r = "chute"; }
    else if (sig <= 0) { why = `Pas de tendance. Il achètera au-dessus de ${"{haut}"}, à ${p100(haut / c - 1)} d’ici.`; r = "tendance"; }
    else {
      part = sig / den; if (G.vol) part *= Math.min(1.5, G.vol / Math.max(volat(C, G.an), 0.05)); part = Math.min(PLAFOND, part);
      const so = Math.max(...K.filter((k) => k.dans).map((k) => k.sortie), dedans ? x.pic * (1 - STOP) : 0);
      why = `En tendance de hausse${K.length > 1 ? ` (${K.filter((k) => k.dans).length} signaux sur ${K.length})` : ""}. Il ${K.length > 1 ? "réduit ou vend" : "vend"} sous {sortie}.`; r = "hausse"; out[s] = { sortie: so };
    }
    out[s] = { ...out[s], part, why, r, haut }; somme += part;
  }
  for (const s of L) { if (somme > 1) out[s].part /= somme; const w = parts[s] || 0, g = out[s].part; if (g > 0 && w > 0 && Math.abs(g - w) < BANDE * w) out[s].part = w; }
  return { ok: M.ok, moy: M.moy, pilote: clot[G.pilote].at(-1), ordres: out };
}
