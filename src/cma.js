// Liste officielle des CMA et exclusions par le DP (Manuel des GHM, volume 1, annexes 4 et 5).
// Le référentiel est celui que publie CHU-Brest/pmsi-plus, sous la forme du manuel :
//   cma : [code, niveau, n° de liste d'exclusion par le DP, n° de liste d'exclusion par la racine]
//   dp  : n° de liste -> éléments (« A00 », « R05-R07 », « M0-M62.89* »)
// La lecture d'un élément de liste reprend celle de pmsi-plus (docs/assets/js/groupage_mco.js).

const cle = (code) => String(code).toUpperCase().replace(/[.\s]/g, "");

// Code sans point -> { code, niveau, listeDp } pour chaque CMA de la liste.
export function indexerCma(referentiel) {
  return new Map(referentiel.cma.map(([code, niveau, listeDp]) => [cle(code), { code, niveau, listeDp }]));
}

// Un élément de liste couvre-t-il ce code ?
//   « A00 »      : A00 et toutes ses extensions ;
//   « R05-R07 »  : tous les codes compris entre les deux, extensions de R07 comprises ;
//   « M62.89* »  : l'étoile écarte l'extension 0.
export function couvre(element, code) {
  const c = cle(code);
  const dansBorne = (borne) => {
    const b = cle(borne.replace("*", ""));
    return c.startsWith(b) && !(borne.endsWith("*") && c === `${b}0`);
  };
  if (!element.includes("-")) return dansBorne(element);
  const [debut, fin] = element.split("-");
  return c >= cle(debut.replace("*", "")) && (c <= cle(fin.replace("*", "")) || dansBorne(fin));
}

// L'élément de la liste qui exclut la CMA quand `dp` est le diagnostic principal, sinon null.
// Une CMA sans liste (listeDp absent) n'est exclue par aucun DP.
export function elementExcluant(referentiel, listeDp, dp) {
  if (listeDp == null) return null;
  return referentiel.dp[listeDp].find((element) => couvre(element, dp)) ?? null;
}
