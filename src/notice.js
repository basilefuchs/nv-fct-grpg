// Notice technique : remplit les tableaux depuis les tables du dépôt, déroule l'exemple intégré
// et fait tracer les figures des poids.
// Aucune règle ici. Les tableaux lisent tables.json, l'exemple est groupé par grouper().

import { ACTES_CLASSANTS, grouper } from "./groupeur.js";
import { SEUIL_CONFIANCE } from "./extraction.js";
import { $, fr, lire, milliers, poser, tableau } from "./page.js";
import { remplirPoids } from "./poids.js";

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
    Object.entries(tables.facteurs).flatMap(([nom, famille]) =>
      famille.stades.map((stade, i) => {
        const cellules = [stade.libelle, stade.niveau, fr(tables.niveaux.poids[stade.niveau]), stade.origine];
        if (i > 0) return cellules;
        const codes = famille.cim10.length ? `Codes : ${famille.cim10.map(avecPoint).join(", ")}` : "Aucun code";
        const tete = { texte: famille.libelle, details: [nom, codes, `Critère : ${famille.critere.reference}`], lignes: famille.stades.length };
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
    ["Problème", "Code", "Type de problème", "Motif d'admission"],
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
  remplirPoids(tables, await lire("referentiels/rapports_tarifs.json"));
} catch (erreur) {
  $("etat-notice").textContent = `Une partie de la page n'a pas pu être remplie : des tableaux, l'exemple ou des figures peuvent manquer. ${erreur.message}`;
  $("etat-notice").hidden = false;
}

// Les tableaux et les figures allongent la page après son ouverture : un lien direct vers une partie
// y retourne une fois la page remplie. Pas au rechargement ni au retour arrière : le navigateur s'en charge.
if (performance.getEntriesByType("navigation")[0]?.type === "navigate" && location.hash) $(location.hash.slice(1))?.scrollIntoView();
