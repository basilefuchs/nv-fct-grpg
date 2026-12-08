// Définitions cliniques : mesures objectives -> stade de chaque famille de facteurs.
// Le stade 0 veut dire « non objectivé » ; `detail` dit sur quelles valeurs, dans les deux cas.
// Fonctions pures. Les mesures arrivent déjà converties dans leur unité de référence.
// Une mesure absente vaut `undefined` : toute comparaison avec elle est fausse.

const dire = (x, decimales = 1) => String(Number(x.toFixed(decimales))).replace(".", ",");

// Efface le bruit de virgule flottante d'une valeur calculée, pour qu'une perte de
// 10 % exactement ne devienne pas 9,999999999999998 % juste sous le seuil.
const net = (x) => Number(x.toFixed(6));

const calculerImc = (m) =>
  m.imc ?? (m.poids > 0 && m.taille > 0 ? net(m.poids / (m.taille / 100) ** 2) : undefined);

export function evaluerCriteres(m, age) {
  return {
    ira: ira(m),
    denutrition: denutrition(m, age),
    anemie: seuil(m.hemoglobine_min, "hémoglobine minimale", "g/dL", (v) => v < 8),
    hyponatremie: seuil(m.natremie_min, "natrémie minimale", "mmol/L", (v) => v < 125),
    escarre: escarre(m),
    obesite: seuil(calculerImc(m), "IMC", "kg/m²", (v) => v >= 40),
    choc: ouiNon(m.vasopresseurs, "amines vasopressives"),
    ventilation: ouiNon(m.ventilation_invasive, "ventilation invasive"),
    age: { stade: age >= 80 ? 2 : age >= 70 ? 1 : 0, detail: `${age} ans` },
  };
}

// KDIGO 2012, critère de créatinine.
// Non repris en v0 : la hausse de 26,5 µmol/L en 48 h et le critère de diurèse.
function ira(m) {
  if (m.epuration_aigue === 1) return { stade: 3, detail: "épuration extra-rénale débutée" };
  const { creatinine_base: base, creatinine_max: max } = m;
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
function denutrition(m, age) {
  if (age < 18) return { stade: 0, detail: "critères de l'enfant non repris" };
  const agee = age >= 70;
  const imc = calculerImc(m);
  const perte =
    m.perte_poids ??
    (m.poids > 0 && m.poids_habituel > 0 ? net((1 - m.poids / m.poids_habituel) * 100) : undefined);
  // Perte sur un mois au plus : seuils de 5 % et 10 %. Au-delà ou sans durée : 10 % et 15 %.
  const [seuilPerte, seuilPerteSevere] = m.duree_perte_poids <= 1 ? [5, 10] : [10, 15];

  const constats = [];
  if (imc !== undefined) constats.push(`IMC ${dire(imc)}`);
  if (perte !== undefined) {
    const duree = m.duree_perte_poids === undefined ? "" : ` en ${dire(m.duree_perte_poids)} mois`;
    constats.push(`perte de poids ${dire(perte)} %${duree}`);
  }
  if (m.albumine !== undefined) constats.push(`albumine ${dire(m.albumine)} g/L`);
  const detail = constats.join(", ") || "ni IMC, ni perte de poids chiffrée";

  const denutri = imc < (agee ? 22 : 18.5) || perte >= seuilPerte;
  if (!denutri) return { stade: 0, detail };
  const severe =
    (agee ? imc < 20 : imc <= 17) ||
    perte >= seuilPerteSevere ||
    (agee ? m.albumine < 30 : m.albumine <= 30);
  return { stade: severe ? 2 : 1, detail };
}

function escarre(m) {
  const stade = m.escarre_stade;
  if (stade === undefined) return { stade: 0, detail: "escarre : pas de stade" };
  return { stade: stade >= 4 ? 2 : stade >= 3 ? 1 : 0, detail: `escarre de stade ${dire(stade)}` };
}

function seuil(valeur, libelle, unite, atteint) {
  if (valeur === undefined) return { stade: 0, detail: `${libelle} : pas de valeur` };
  return { stade: atteint(valeur) ? 1 : 0, detail: `${libelle} : ${dire(valeur)} ${unite}` };
}

function ouiNon(valeur, libelle) {
  return { stade: valeur === 1 ? 1 : 0, detail: `${libelle} : ${valeur === 1 ? "oui" : "non relevé"}` };
}
