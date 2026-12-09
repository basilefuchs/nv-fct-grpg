// Recherche dans la liste des actes CCAM copiée de pmsi-plus.
// Fonctions pures : la page charge le référentiel et affiche les résultats.

const sansAccent = (texte) =>
  texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Le référentiel est un tableau de lignes : seuls le code et le libellé servent ici.
export function indexerCcam(referentiel) {
  const code = referentiel.colonnes.indexOf("Code acte");
  const libelle = referentiel.colonnes.indexOf("Libellé acte");
  return referentiel.valeurs.map((ligne) => ({
    code: ligne[code],
    libelle: ligne[libelle],
    texte: sansAccent(`${ligne[code]} ${ligne[libelle]}`),
  }));
}

// Un acte est retenu quand chaque mot cherché figure dans son code ou son libellé.
// Casse et accents indifférents. Les codes qui commencent par la recherche passent en tête.
export function chercherActes(index, recherche, max = 50) {
  const mots = sansAccent(recherche).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return [];
  const debut = mots.join("");
  const trouves = index.filter((acte) => mots.every((mot) => acte.texte.includes(mot)));
  const enTete = (acte) => (acte.texte.startsWith(debut) ? 0 : 1);
  return trouves
    .sort((a, b) => enTete(a) - enTete(b))
    .slice(0, max)
    .map(({ code, libelle }) => ({ code, libelle }));
}
