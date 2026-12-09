// Écrire dans la page de la notice : lire un fichier du dépôt, poser un texte, remplir un tableau.
// Tout texte est posé avec textContent : rien n'est interprété comme du HTML.

export const $ = (id) => document.getElementById(id);
export const fr = (nombre) => String(nombre).replace(".", ",");
export const dec = (nombre, chiffres) => nombre.toFixed(chiffres).replace(".", ",");
export const milliers = (nombre) => nombre.toLocaleString("fr-FR");
export const somme = (nombres) => nombres.reduce((total, n) => total + n, 0);
export const lire = async (chemin) => {
  const reponse = await fetch(chemin);
  if (!reponse.ok) throw new Error(`${chemin} : ${reponse.status}`);
  return reponse.json();
};

export function el(balise, texte = "", classe = "") {
  const noeud = document.createElement(balise);
  noeud.textContent = texte;
  if (classe) noeud.className = classe;
  return noeud;
}

// Ajoute en-têtes et lignes au tableau `id`. Une cellule est un texte, ou un objet
// { texte, details, lignes, classe } : des lignes de détail sous le texte, le nombre de lignes couvertes, une classe.
export function tableau(id, entetes, lignes) {
  const thead = el("thead");
  const tr = el("tr");
  for (const entete of entetes) {
    const th = el("th", entete);
    th.scope = "col";
    tr.append(th);
  }
  thead.append(tr);

  const tbody = el("tbody");
  for (const ligne of lignes) {
    const rangee = el("tr");
    for (const cellule of ligne) {
      const { texte, details = [], lignes: hauteur = 1, classe = "" } = typeof cellule === "object" ? cellule : { texte: cellule };
      const td = el("td", String(texte), classe);
      td.rowSpan = hauteur;
      for (const detail of details) td.append(el("span", detail, "detail"));
      rangee.append(td);
    }
    tbody.append(rangee);
  }
  $(id).append(thead, tbody);
}

// Écrit chaque valeur dans les éléments de la page qui la demandent par data-valeur.
export function poser(valeurs) {
  for (const [nom, valeur] of Object.entries(valeurs)) {
    for (const noeud of document.querySelectorAll(`[data-valeur="${nom}"]`)) noeud.textContent = valeur;
  }
}
