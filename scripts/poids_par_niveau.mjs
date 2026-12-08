// Recalcule l'échelle de poids des niveaux de sévérité depuis les tarifs officiels des GHS.
// Entrée : le fichier tarifs.json de pmsi-plus (docs/assets/data/groupage/tarifs.json).
//   node scripts/poids_par_niveau.mjs chemin/vers/tarifs.json
// Pour chaque racine à quatre niveaux, on rapporte le tarif des niveaux 2, 3 et 4 à celui du
// niveau 1, puis on prend la médiane des racines. Poids = (rapport médian − 1) × 10, arrondi.

import { readFileSync } from "node:fs";

const { campagne, colonnes, valeurs } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const iGhs = colonnes.indexOf("GHS");
const iGhm = colonnes.indexOf("GHM");
const iTarif = colonnes.indexOf("Tarif");

// Un GHM a souvent plusieurs GHS. Le GHS de base est celui de plus petit numéro parmi ceux
// qui lui sont propres : on écarte les GHS communs à plusieurs GHM, dont le tarif ne dépend
// pas du niveau. Les GHS majorés, propres au GHM eux aussi, portent un numéro plus grand.
const ghmParGhs = new Map();
for (const ligne of valeurs) {
  ghmParGhs.set(ligne[iGhs], (ghmParGhs.get(ligne[iGhs]) ?? new Set()).add(ligne[iGhm]));
}
const base = new Map(); // GHM -> { ghs, tarif }
for (const ligne of valeurs) {
  const ghm = ligne[iGhm];
  if (!/^\d\d[CKM]\d\d[1-4]$/.test(ghm) || ghmParGhs.get(ligne[iGhs]).size > 1) continue;
  if (!base.has(ghm) || ligne[iGhs] < base.get(ghm).ghs) base.set(ghm, { ghs: ligne[iGhs], tarif: ligne[iTarif] });
}

const racines = new Map(); // racine -> { 1: tarif, 2: tarif, 3: tarif, 4: tarif }
for (const [ghm, { tarif }] of base) {
  const racine = ghm.slice(0, 5);
  racines.set(racine, { ...racines.get(racine), [ghm[5]]: tarif });
}
const completes = [...racines.values()].filter((t) => t[1] > 0 && t[2] && t[3] && t[4]);

const mediane = (nombres) => {
  const tri = [...nombres].sort((a, b) => a - b);
  const milieu = Math.floor(tri.length / 2);
  return tri.length % 2 ? tri[milieu] : (tri[milieu - 1] + tri[milieu]) / 2;
};

console.log(`Campagne ${campagne}, ${completes.length} racines à quatre niveaux sur ${racines.size}`);
for (const niveau of [2, 3, 4]) {
  const rapport = mediane(completes.map((t) => t[niveau] / t[1]));
  console.log(`niveau ${niveau} : rapport médian ${rapport.toFixed(3)}, poids ${Math.round((rapport - 1) * 10)}`);
}
