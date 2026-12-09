// Notice technique : remplit les tableaux depuis les tables du dépôt et déroule l'exemple intégré.
// Aucune règle ici. Les tableaux lisent tables.json, l'exemple est groupé par grouper().
// Tout texte est posé avec textContent : rien n'est interprété comme du HTML.

import { ACTES_CLASSANTS, grouper } from "./groupeur.js";
import { SEUIL_CONFIANCE } from "./extraction.js";

const $ = (id) => document.getElementById(id);
const fr = (nombre) => String(nombre).replace(".", ",");
const milliers = (nombre) => nombre.toLocaleString("fr-FR");
const lire = async (chemin) => {
  const reponse = await fetch(chemin);
  if (!reponse.ok) throw new Error(`${chemin} : ${reponse.status}`);
  return reponse.json();
};

function el(balise, texte = "", classe = "") {
  const noeud = document.createElement(balise);
  noeud.textContent = texte;
  if (classe) noeud.className = classe;
  return noeud;
}

// Ajoute en-têtes et lignes au tableau `id`. Une cellule est un texte, ou un objet
// { texte, details, lignes } : des lignes de détail sous le texte, et le nombre de lignes couvertes.
function tableau(id, entetes, lignes) {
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
      const { texte, details = [], lignes: hauteur = 1 } = typeof cellule === "object" ? cellule : { texte: cellule };
      const td = el("td", String(texte));
      td.rowSpan = hauteur;
      for (const detail of details) td.append(el("span", detail, "detail"));
      rangee.append(td);
    }
    tbody.append(rangee);
  }
  $(id).append(thead, tbody);
}

// Écrit chaque valeur dans les éléments de la page qui la demandent par data-valeur.
function poser(valeurs) {
  for (const [nom, valeur] of Object.entries(valeurs)) {
    for (const noeud of document.querySelectorAll(`[data-valeur="${nom}"]`)) noeud.textContent = valeur;
  }
}

// « E871 » -> « E87.1 » : les tables écrivent les codes sans point.
const avecPoint = (code) => (code.length > 3 ? `${code.slice(0, 3)}.${code.slice(3)}` : code);

function remplirTables(tables) {
  const classant = (categorie) => ACTES_CLASSANTS.includes(categorie);
  const valeurs = {
    version: tables.version,
    avertissement: tables.avertissement,
    amortissement: fr(tables.amortissement),
    seuil_confiance: fr(SEUIL_CONFIANCE),
    nb_familles: Object.keys(tables.facteurs).length,
    nb_cma: milliers(tables.referentielCma.cma.length),
    nb_listes: milliers(Object.keys(tables.referentielCma.dp).length),
    millesime: new Date(tables.referentielCma.millesime).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "UTC" }),
    source_niveaux: tables.niveaux.source,
    actes_classants: ACTES_CLASSANTS.map((c) => `${tables.ressources[c].libelle.toLowerCase()}, poids ${fr(tables.ressources[c].poids)}`).join(" ; "),
  };
  poser(valeurs);

  tableau(
    "t-ressources",
    ["Catégorie", "Unité", "Vient de", "Rôle dans le classement"],
    Object.entries(tables.ressources).map(([categorie, r]) => [
      { texte: r.libelle, details: [categorie] },
      r.unite,
      r.source === "structuree" ? "la saisie des actes" : "le compte rendu",
      classant(categorie) ? `acte classant, poids ${fr(r.poids)}` : "aucun",
    ]),
  );

  tableau(
    "t-mesures",
    ["Mesure", "Unités admises"],
    Object.entries(tables.mesures).map(([nom, m]) => [
      { texte: m.libelle, details: [nom] },
      Object.entries(m.unites)
        .map(([unite, facteur]) => (facteur === 1 ? unite : `${unite} (× ${fr(facteur)})`))
        .join(" ; "),
    ]),
  );

  tableau(
    "t-domaines",
    ["Code", "Catégories CIM-10", "Domaine"],
    tables.domaines.map((d) => [d.code, `${d.de} à ${d.a}`, d.libelle]),
  );

  tableau(
    "t-niveaux",
    ["Niveau", "Poids"],
    Object.entries(tables.niveaux.poids).map(([niveau, poids]) => [niveau, fr(poids)]),
  );

  tableau(
    "t-familles",
    ["Famille", "Stade", "Niveau", "Poids", "Origine du niveau"],
    Object.values(tables.facteurs).flatMap((famille) =>
      famille.stades.map((stade, i) => {
        const cellules = [stade.libelle, stade.niveau, fr(tables.niveaux.poids[stade.niveau]), stade.origine];
        if (i > 0) return cellules;
        const codes = famille.cim10.length ? `Codes : ${famille.cim10.map(avecPoint).join(", ")}` : "Aucun code";
        const tete = { texte: famille.libelle, details: [codes, `Critère : ${famille.critere.reference}`], lignes: famille.stades.length };
        return [tete, ...cellules];
      }),
    ),
  );
}

function deroulerExemple(exemple, tables) {
  const { sejour } = exemple;
  const resultat = grouper(sejour, tables);
  if (resultat.erreur) throw new Error(`exemple refusé à l'étape ${resultat.erreur.etape} : ${resultat.erreur.message}`);

  poser({ exemple_titre: exemple.titre, exemple_origine: exemple.origine });
  $("exemple-crh").textContent = exemple.crh;
  $("exemple-patient").textContent = `Patient : ${sejour.patient.age} ans, sexe ${sejour.patient.sexe}.`;

  tableau(
    "t-exemple-problemes",
    ["Problème", "Code", "Type", "Motif d'admission"],
    sejour.problemes.map((p) => [`${p.id} ${p.libelle}`, p.cim10, p.type, p.motif_admission ? "oui" : ""]),
  );
  tableau(
    "t-exemple-ressources",
    ["Ressource", "Quantité", "Rattachée à"],
    sejour.ressources.map((r) => [
      { texte: tables.ressources[r.categorie].libelle, details: r.libelle ? [r.libelle] : [] },
      fr(r.quantite),
      r.probleme,
    ]),
  );
  tableau(
    "t-exemple-mesures",
    ["Mesure", "Valeur"],
    sejour.mesures.map((m) => [tables.mesures[m.nom].libelle, `${fr(m.valeur)} ${m.unite}`]),
  );

  $("exemple-json").textContent = JSON.stringify(sejour, null, 2);

  tableau(
    "t-exemple-trace",
    ["Étape", "Règle appliquée", "Faits utilisés"],
    resultat.trace.map((t) => [t.etape, t.regle, t.detail]),
  );
  tableau(
    "t-exemple-facteurs",
    ["Facteur", "Niveau", "Poids × coefficient = contribution"],
    resultat.severite.facteurs.map((f) => [
      { texte: f.libelle, details: [f.detail] },
      `${f.niveau} (${f.origine})`,
      `${fr(f.poids)} × ${fr(f.coefficient)} = ${fr(f.contribution)}`,
    ]),
  );
  tableau(
    "t-exemple-devenir",
    ["Problème", "Code", "Devenir"],
    resultat.severite.autresProblemes.map((p) => [
      `${p.id} ${p.libelle}`,
      p.cim10,
      { texte: p.statut, details: p.detail ? [p.detail] : [] },
    ]),
  );

  $("exemple-racine").textContent = resultat.racine.code;
  $("exemple-libelle").textContent = resultat.racine.libelle;
  $("exemple-score").textContent = `Sévérité ${fr(resultat.severite.score)}`;
}

try {
  const tables = await lire("tables.json");
  tables.referentielCma = await lire("referentiels/cma_exclusions.json");
  remplirTables(tables);
  deroulerExemple(await lire("exemples/hanche.json"), tables);
} catch (erreur) {
  $("etat-notice").textContent = `Les tableaux n'ont pas pu être remplis. ${erreur.message}`;
  $("etat-notice").hidden = false;
}
