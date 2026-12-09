// Recalcule l'échelle de poids des niveaux de sévérité depuis les tarifs officiels des GHS.
// Entrée : le fichier tarifs.json de pmsi-plus (docs/assets/data/groupage/tarifs.json).
//   node scripts/poids_par_niveau.mjs chemin/vers/tarifs.json [referentiels/rapports_tarifs.json]
// Pour chaque racine à quatre niveaux, on rapporte le tarif des niveaux 2, 3 et 4 à celui du
// niveau 1, puis on prend la médiane des racines. Poids = (rapport médian − 1) × 10, arrondi.
// Avec un second chemin, les rapports de chaque racine y sont écrits : la notice en trace la distribution.

import { readFileSync, writeFileSync } from "node:fs";

const { campagne, colonnes, valeurs } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const iGhs = colonnes.indexOf("GHS");
const iGhm = colonnes.indexOf("GHM");
const iTarif = colonnes.indexOf("Tarif");

// Un GHM a souvent plusieurs GHS : son GHS de base, un GHS majoré, le GHS d'un séjour de moins
// d'une journée, un GHS commun à toute la racine. Le tableau des tarifs ne dit pas lequel est lequel.
// Les GHS de base des quatre niveaux d'une racine portent quatre numéros qui se suivent : on retient
// cette suite, et celle de plus petit numéro quand la racine en a plusieurs (GHS majorés).
// Le plus petit GHS du niveau 1 ne suffit pas : dans dix racines (17M05, 18M06, 21M13…), c'est le GHS
// du séjour de moins d'une journée, et le rapport des autres niveaux à ce tarif n'a pas de sens.
const tarifDe = new Map(valeurs.map((ligne) => [`${ligne[iGhm]} ${ligne[iGhs]}`, ligne[iTarif]]));
const racines = new Map(); // racine -> { ghs: GHS du niveau 1, tarifs: ceux des niveaux 1 à 4 }
for (const ligne of valeurs) {
  if (!/^\d\d[A-Z]\d\d1$/.test(ligne[iGhm])) continue;
  const racine = ligne[iGhm].slice(0, 5);
  const tarifs = [1, 2, 3, 4].map((niveau) => tarifDe.get(`${racine}${niveau} ${ligne[iGhs] + niveau - 1}`));
  if (!tarifs.every((tarif) => tarif > 0) || racines.get(racine)?.ghs < ligne[iGhs]) continue;
  racines.set(racine, { ghs: ligne[iGhs], tarifs });
}
// Les rapports de chaque racine : tarif des niveaux 2, 3 et 4 rapporté à celui du niveau 1.
const rapports = [...racines.entries()]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([racine, { tarifs }]) => [racine, ...tarifs.slice(1).map((tarif) => tarif / tarifs[0])]);

const mediane = (nombres) => {
  const tri = [...nombres].sort((a, b) => a - b);
  const milieu = Math.floor(tri.length / 2);
  return tri.length % 2 ? tri[milieu] : (tri[milieu - 1] + tri[milieu]) / 2;
};

console.log(`Campagne ${campagne}, ${rapports.length} racines à quatre niveaux`);
for (const niveau of [2, 3, 4]) {
  const rapport = mediane(rapports.map((r) => r[niveau - 1]));
  console.log(`niveau ${niveau} : rapport médian ${rapport.toFixed(3)}, poids ${Math.round((rapport - 1) * 10)}`);
}

if (process.argv[3]) {
  const lignes = rapports.map(([racine, ...trois]) => JSON.stringify([racine, ...trois.map((r) => Number(r.toFixed(6)))]));
  const entete = `"campagne": ${campagne},\n  "colonnes": ["racine", "niveau 2", "niveau 3", "niveau 4"]`;
  writeFileSync(process.argv[3], `{\n  ${entete},\n  "rapports": [\n    ${lignes.join(",\n    ")}\n  ]\n}\n`);
  console.log(`${lignes.length} racines écrites dans ${process.argv[3]}`);
}
