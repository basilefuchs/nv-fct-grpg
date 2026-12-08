// Critères : mesures objectives -> stade de chaque famille de facteurs.
// Le stade 0 veut dire « non objectivé » ; `detail` dit sur quelles valeurs, dans les deux cas.
//
// tables.json déclare le critère de chaque famille, sous l'une de trois formes :
//   - des paliers sur une mesure : des données, lues par `paliers` ;
//   - un fait affirmé (mesure oui/non) : des données, lues par `affirme` ;
//   - un calcul composite (KDIGO, dénutrition HAS) : une fonction de ce fichier, nommée par la table.
// Ajouter un seuil simple, c'est donc ajouter une ligne à la table, pas du code ici.
//
// Fonctions pures. Les mesures arrivent converties dans leur unité de référence.
// Une mesure absente vaut `undefined` : toute comparaison avec elle est fausse.

const dire = (x, decimales = 1) => String(Number(x.toFixed(decimales))).replace(".", ",");

// Efface le bruit de virgule flottante d'une valeur calculée, pour qu'une perte de
// 10 % exactement ne devienne pas 9,999999999999998 % juste sous le seuil.
const net = (x) => Number(x.toFixed(6));

const COMPARER = {
  "<": (valeur, seuil) => valeur < seuil,
  "<=": (valeur, seuil) => valeur <= seuil,
  ">": (valeur, seuil) => valeur > seuil,
  ">=": (valeur, seuil) => valeur >= seuil,
};

export const CALCULS = { kdigo, denutrition_has };

// Valeurs que les critères peuvent lire en plus des mesures : l'âge et deux valeurs calculées.
export const VALEURS_DERIVEES = ["age", "imc", "perte_poids"];

export function evaluerCriteres(mesures, age, tables) {
  const valeurs = deriver(mesures, age);
  const stades = {};
  for (const [famille, { critere }] of Object.entries(tables.facteurs)) {
    if (critere.calcul) stades[famille] = CALCULS[critere.calcul](valeurs);
    else if (critere.affirme) stades[famille] = affirme(valeurs[critere.mesure], critere);
    else stades[famille] = paliers(valeurs[critere.mesure], critere);
  }
  return stades;
}

// Calculées une fois, en amont des critères. Une valeur écrite dans le texte prime sur le calcul.
function deriver(m, age) {
  return {
    ...m,
    age,
    imc: m.imc ?? (m.poids > 0 && m.taille > 0 ? net(m.poids / (m.taille / 100) ** 2) : undefined),
    perte_poids:
      m.perte_poids ??
      (m.poids > 0 && m.poids_habituel > 0 ? net((1 - m.poids / m.poids_habituel) * 100) : undefined),
  };
}

// Le stade est le nombre de paliers franchis ; la table les range du moins au plus sévère.
function paliers(valeur, critere) {
  if (valeur === undefined) return { stade: 0, detail: `${critere.intitule} : pas de valeur` };
  const stade = critere.paliers.filter((seuil) => COMPARER[critere.sens](valeur, seuil)).length;
  return { stade, detail: `${critere.intitule} : ${dire(valeur)} ${critere.unite}`.trim() };
}

function affirme(valeur, critere) {
  return { stade: valeur === 1 ? 1 : 0, detail: `${critere.intitule} : ${valeur === 1 ? "oui" : "non relevé"}` };
}

// KDIGO 2012, critère de créatinine.
// Non repris en v0 : la hausse de 26,5 µmol/L en 48 h et le critère de diurèse.
function kdigo(v) {
  if (v.epuration_aigue === 1) return { stade: 3, detail: "épuration extra-rénale débutée" };
  const { creatinine_base: base, creatinine_max: max } = v;
  if (!(base > 0) || max === undefined) {
    return { stade: 0, detail: "créatinine de base ou créatinine maximale absente" };
  }
  const rapport = net(max / base);
  const detail = `créatinine ${dire(max)} µmol/L pour une base de ${dire(base)}, rapport ${dire(rapport, 2)}`;
  // Le seuil absolu de 353,6 µmol/L ne vaut que si l'épisode aigu est lui-même établi.
  if (rapport >= 3 || (rapport >= 1.5 && max >= 353.6)) return { stade: 3, detail };
  if (rapport >= 2) return { stade: 2, detail };
  if (rapport >= 1.5) return { stade: 1, detail };
  return { stade: 0, detail };
}

// HAS 2019 (18 à 69 ans) et HAS 2021 (70 ans et plus).
// Seuls les critères phénotypiques chiffrés sont vérifiés : ni critère étiologique,
// ni masse musculaire. L'albumine grade la sévérité, elle ne pose pas le diagnostic.
function denutrition_has(v) {
  if (v.age < 18) return { stade: 0, detail: "critères de l'enfant non repris" };
  const agee = v.age >= 70;
  // Perte sur un mois au plus : seuils de 5 % et 10 %. Au-delà ou sans durée : 10 % et 15 %.
  const [seuilPerte, seuilPerteSevere] = v.duree_perte_poids <= 1 ? [5, 10] : [10, 15];

  const constats = [];
  if (v.imc !== undefined) constats.push(`IMC ${dire(v.imc)}`);
  if (v.perte_poids !== undefined) {
    const duree = v.duree_perte_poids === undefined ? "" : ` en ${dire(v.duree_perte_poids)} mois`;
    constats.push(`perte de poids ${dire(v.perte_poids)} %${duree}`);
  }
  if (v.albumine !== undefined) constats.push(`albumine ${dire(v.albumine)} g/L`);
  const detail = constats.join(", ") || "ni IMC, ni perte de poids chiffrée";

  const denutri = v.imc < (agee ? 22 : 18.5) || v.perte_poids >= seuilPerte;
  if (!denutri) return { stade: 0, detail };
  const severe =
    (agee ? v.imc < 20 : v.imc <= 17) ||
    v.perte_poids >= seuilPerteSevere ||
    (agee ? v.albumine < 30 : v.albumine <= 30);
  return { stade: severe ? 2 : 1, detail };
}
