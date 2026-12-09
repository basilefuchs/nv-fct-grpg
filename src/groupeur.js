// Groupeur : faits validés -> racine, score de sévérité, trace.
// Fonction pure : ni réseau, ni horloge, ni hasard. Mêmes faits et mêmes tables, même sortie.
// Le séjour reçu n'est jamais modifié.

import { elementExcluant, indexerCma } from "./cma.js";
import { evaluerCriteres } from "./criteres.js";

const FORMAT_CIM10 = /^[A-Z][0-9]{2}[0-9A-Z+]{0,4}$/;
export const ACTES_CLASSANTS = ["acte_operatoire", "acte_interventionnel"];

// Un refus est un résultat prévu du groupeur (« groupe erreur »), pas une panne.
class Refus extends Error {
  constructor(etape, message) {
    super(message);
    this.etape = etape;
  }
}

const somme = (nombres) => nombres.reduce((total, n) => total + n, 0);
const arrondir = (x) => Math.round(x * 100) / 100;
const possede = (table, cle) => typeof cle === "string" && Object.hasOwn(table, cle);
const fr = (nombre) => String(nombre).replace(".", ","); // pour le texte de la trace

export const normaliserCode = (code) => String(code).toUpperCase().replace(/[.\s]/g, "");

export function grouper(sejour, tables) {
  const trace = [];
  const noter = (etape, regle, detail) => trace.push({ etape, regle, detail });
  try {
    const mesures = controler(sejour, tables);
    noter(
      "1. Contrôle",
      "faits conformes aux tables",
      `${sejour.problemes.length} problème(s), ${sejour.ressources.length} ressource(s), ${sejour.mesures.length} mesure(s)`,
    );

    const { principal, couts, regle } = problemePrincipal(sejour, tables);
    noter("2. Problème principal", regle, couts.map((c) => `${c.id} = ${fr(c.cout)}`).join(" ; "));

    const domaine = trouverDomaine(principal, tables);
    noter("3. Domaine", "chapitre CIM-10 du problème principal", `${principal.cim10} → ${domaine.code} ${domaine.libelle}`);

    const type = typePriseEnCharge(principal, sejour);
    noter("4. Type", type.regle, type.libelle);

    const racine = {
      code: `${domaine.code}${type.code}-${normaliserCode(principal.cim10).slice(0, 3)}`,
      libelle: `${principal.libelle} (${type.libelle})`,
    };
    noter("5. Racine", "domaine + type + catégorie CIM-10 du problème principal", racine.code);

    const severite = scoreSeverite(sejour, mesures, principal, tables);
    noter(
      "6. Sévérité",
      `poids triés par ordre décroissant, amortis de ${fr(tables.amortissement)} par rang`,
      severite.facteurs.length === 0
        ? "aucun facteur retenu : 0"
        : `${severite.facteurs.map((f) => fr(f.contribution)).join(" + ")} = ${fr(severite.score)}`,
    );

    return {
      version: tables.version,
      principal: {
        id: principal.id,
        libelle: principal.libelle,
        cim10: principal.cim10,
        type: principal.type,
      },
      couts,
      domaine: { code: domaine.code, libelle: domaine.libelle },
      type: { code: type.code, libelle: type.libelle },
      racine,
      severite,
      trace,
    };
  } catch (refus) {
    if (!(refus instanceof Refus)) throw refus;
    noter(refus.etape, "refus", refus.message);
    return { version: tables.version, erreur: { etape: refus.etape, message: refus.message }, trace };
  }
}

// Étape 1. Vérifie les faits et renvoie les mesures converties dans leur unité de référence.
function controler(sejour, tables) {
  const refuser = (message) => {
    throw new Refus("1. Contrôle", message);
  };
  const { patient, problemes, ressources, mesures } = sejour ?? {};
  if (!patient || !Array.isArray(problemes) || !Array.isArray(ressources) || !Array.isArray(mesures)) {
    refuser("structure attendue : patient, problemes, ressources, mesures");
  }
  if (!Number.isInteger(patient.age) || patient.age < 0 || patient.age > 120) {
    refuser(`âge invalide : ${patient.age}`);
  }
  if (patient.sexe !== "M" && patient.sexe !== "F") refuser(`sexe invalide : ${patient.sexe}`);

  if (problemes.length === 0) refuser("aucun problème pris en charge");
  const ids = new Set();
  for (const p of problemes) {
    if (typeof p.id !== "string" || p.id === "" || ids.has(p.id)) {
      refuser(`identifiant de problème absent ou en double : ${p.id}`);
    }
    ids.add(p.id);
    const code = normaliserCode(p.cim10);
    if (!FORMAT_CIM10.test(code)) refuser(`code CIM-10 mal formé pour ${p.id} : ${p.cim10}`);
    if (!tables.types_probleme.includes(p.type)) refuser(`type inconnu pour ${p.id} : ${p.type}`);
    if (code.startsWith("O") && patient.sexe !== "F") {
      refuser(`code obstétrical ${p.cim10} incompatible avec le sexe ${patient.sexe}`);
    }
  }
  const motifs = problemes.filter((p) => p.motif_admission === true).length;
  if (motifs !== 1) refuser(`il faut un motif d'admission et un seul, trouvé : ${motifs}`);

  for (const r of ressources) {
    if (!possede(tables.ressources, r.categorie)) refuser(`catégorie de ressource inconnue : ${r.categorie}`);
    if (typeof r.quantite !== "number" || !(r.quantite > 0)) {
      refuser(`quantité invalide pour ${r.categorie} : ${r.quantite}`);
    }
    if (!ids.has(r.probleme)) refuser(`ressource ${r.categorie} rattachée à un problème inconnu : ${r.probleme}`);
  }

  const valeurs = {};
  for (const m of mesures) {
    if (!possede(tables.mesures, m.nom)) refuser(`mesure inconnue : ${m.nom}`);
    const unites = tables.mesures[m.nom].unites;
    if (!possede(unites, m.unite)) refuser(`unité « ${m.unite} » non prévue pour ${m.nom}`);
    if (typeof m.valeur !== "number" || !Number.isFinite(m.valeur)) {
      refuser(`valeur invalide pour ${m.nom} : ${m.valeur}`);
    }
    if (Object.hasOwn(valeurs, m.nom)) refuser(`mesure en double : ${m.nom}`);
    valeurs[m.nom] = m.valeur * unites[m.unite];
  }
  return valeurs;
}

// Étape 2. Le problème principal est le motif d'admission,
// sauf si un autre problème porte des actes classants plus lourds.
function problemePrincipal(sejour, tables) {
  const couts = sejour.problemes.map((p) => ({
    id: p.id,
    libelle: p.libelle,
    cout: arrondir(
      somme(
        sejour.ressources
          .filter((r) => r.probleme === p.id && ACTES_CLASSANTS.includes(r.categorie))
          .map((r) => tables.ressources[r.categorie].poids * r.quantite),
      ),
    ),
  }));
  const maximum = Math.max(...couts.map((c) => c.cout));
  const premiers = sejour.problemes.filter((p, i) => couts[i].cout === maximum);
  const motif = premiers.find((p) => p.motif_admission === true);
  if (motif) {
    return { principal: motif, couts, regle: "motif d'admission : aucun autre problème ne porte d'actes classants plus lourds" };
  }
  const regle =
    premiers.length === 1
      ? "actes classants plus lourds que ceux du motif d'admission"
      : "actes classants plus lourds que ceux du motif d'admission ; à égalité, premier problème listé";
  return { principal: premiers[0], couts, regle };
}

// Étape 3. En v0 le domaine est le chapitre CIM-10 ; aucune règle prioritaire.
function trouverDomaine(principal, tables) {
  const categorie = normaliserCode(principal.cim10).slice(0, 3);
  const domaine = tables.domaines.find((d) => d.de <= categorie && categorie <= d.a);
  if (!domaine) {
    throw new Refus("3. Domaine", `aucun domaine pour ${principal.cim10} : cause externe ou code hors table`);
  }
  return domaine;
}

// Étape 4. Seuls les actes de la source structurée, rattachés au problème principal, comptent.
function typePriseEnCharge(principal, sejour) {
  const categories = sejour.ressources.filter((r) => r.probleme === principal.id).map((r) => r.categorie);
  if (categories.includes("acte_operatoire")) {
    return { code: "C", libelle: "chirurgical", regle: "acte classant opératoire rattaché au problème principal" };
  }
  if (categories.includes("acte_interventionnel")) {
    return { code: "K", libelle: "interventionnel", regle: "acte classant non opératoire rattaché au problème principal" };
  }
  return { code: "M", libelle: "médical", regle: "aucun acte classant rattaché au problème principal" };
}

// Étape 6. Deux voies pour qu'un problème pèse sur la sévérité.
//   - Sa famille a un critère : les mesures doivent l'objectiver, la mention ne suffit pas.
//   - Aucune famille ne le couvre : règle par défaut, celle de la liste officielle des CMA.
//     Le problème relevé compte au niveau de son code, sauf si le problème principal l'exclut.
function scoreSeverite(sejour, mesures, principal, tables) {
  const criteres = evaluerCriteres(mesures, sejour.patient.age, tables);
  const dansFamille = (probleme, famille) =>
    tables.facteurs[famille].cim10.some((prefixe) => normaliserCode(probleme.cim10).startsWith(prefixe));
  const autres = sejour.problemes.filter((p) => p.id !== principal.id);

  const objectives = facteursObjectives(criteres, tables);
  // Exclusion : un facteur de la même famille que le problème principal ne s'ajoute pas à lui.
  const exclus = objectives.filter((f) => dansFamille(principal, f.famille));

  // Les problèmes d'une famille à critère suivent ce critère ; les autres, la règle par défaut.
  const familleDe = (p) => Object.keys(tables.facteurs).find((f) => dansFamille(p, f));
  const parDefaut = regleParDefaut(autres.filter((p) => !familleDe(p)), principal, tables);
  const devenir = (p) => {
    const famille = familleDe(p);
    if (!famille) return parDefaut.devenir.get(p.id);
    return { statut: criteres[famille].stade > 0 ? "objectivé" : "non objectivé", detail: criteres[famille].detail };
  };

  const facteurs = [...objectives.filter((f) => !exclus.includes(f)), ...parDefaut.facteurs]
    .sort((a, b) => b.poids - a.poids || (a.famille < b.famille ? -1 : 1))
    .map((f, rang) => {
      const coefficient = tables.amortissement ** rang;
      return { ...f, coefficient: arrondir(coefficient), contribution: arrondir(f.poids * coefficient) };
    });
  const score = arrondir(somme(facteurs.map((f, rang) => f.poids * tables.amortissement ** rang)));

  const autresProblemes = autres.map((p) => ({ id: p.id, libelle: p.libelle, cim10: p.cim10, ...devenir(p) }));
  return { score, facteurs, exclus, autresProblemes };
}

// Un facteur par famille dont le critère est rempli, au niveau de son stade.
function facteursObjectives(criteres, tables) {
  return Object.keys(tables.facteurs)
    .filter((famille) => criteres[famille].stade > 0)
    .map((famille) => {
      const definition = tables.facteurs[famille];
      const stade = definition.stades[criteres[famille].stade - 1];
      return {
        famille,
        libelle: `${definition.libelle} : ${stade.libelle}`,
        niveau: stade.niveau,
        origine: stade.origine,
        poids: tables.niveaux.poids[stade.niveau],
        detail: criteres[famille].detail,
        reference: definition.critere.reference,
      };
    });
}

// Règle par défaut. Renvoie les facteurs retenus et le devenir de chaque problème : { statut, detail }.
// Les exclusions par la racine de GHM ne sont pas appliquées : le groupeur ne calcule pas la racine officielle.
function regleParDefaut(problemes, principal, tables) {
  const cma = indexerCma(tables.referentielCma);
  const devenir = new Map();
  const candidats = [];
  for (const p of problemes) {
    const ligne = cma.get(normaliserCode(p.cim10));
    if (!ligne) {
      devenir.set(p.id, { statut: "hors liste des CMA", detail: "" });
      continue;
    }
    const element = elementExcluant(tables.referentielCma, ligne.listeDp, principal.cim10);
    if (element) {
      devenir.set(p.id, {
        statut: "exclu par le problème principal",
        detail: `liste d'exclusion ${ligne.listeDp} de la CMA ${ligne.code}, élément ${element}`,
      });
      continue;
    }
    candidats.push({ probleme: p, ligne, categorie: normaliserCode(p.cim10).slice(0, 3) });
  }

  // Un seul facteur par catégorie CIM-10 : le niveau le plus élevé, le premier listé à égalité.
  const facteurs = [];
  for (const c of candidats) {
    const retenu = candidats
      .filter((autre) => autre.categorie === c.categorie)
      .reduce((a, b) => (b.ligne.niveau > a.ligne.niveau ? b : a));
    if (retenu !== c) {
      devenir.set(c.probleme.id, { statut: "déjà compté", detail: `même catégorie ${c.categorie} que ${retenu.probleme.id}` });
      continue;
    }
    devenir.set(c.probleme.id, { statut: "retenu par défaut", detail: `CMA de niveau ${c.ligne.niveau}, sans critère objectif dans les tables` });
    facteurs.push({
      famille: `cma:${c.categorie}`,
      libelle: `${c.probleme.libelle} : CMA par défaut`,
      niveau: c.ligne.niveau,
      origine: `CMA ${c.ligne.code}`,
      poids: tables.niveaux.poids[c.ligne.niveau],
      detail: "problème relevé dans le compte rendu",
      reference: "liste des CMA, la mention suffit",
    });
  }
  return { facteurs, devenir };
}
