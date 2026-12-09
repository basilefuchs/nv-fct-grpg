import { test } from "node:test";
import assert from "node:assert/strict";
import { grouper } from "../src/groupeur.js";
import { lire, tables } from "./tables.js";

const hanche = lire("../exemples/hanche.json").sejour;

// Séjour minimal : un seul problème, aucune ressource, aucune mesure.
const sejour = (surcharge = {}) => ({
  patient: { age: 50, sexe: "F" },
  problemes: [{ id: "p1", libelle: "Pneumonie", cim10: "J18.9", type: "traitement", motif_admission: true }],
  ressources: [],
  mesures: [],
  ...surcharge,
});

test("exemple de la hanche : racine, score et devenir des autres problèmes", () => {
  const r = grouper(hanche, tables);
  assert.equal(r.erreur, undefined);
  assert.equal(r.principal.id, "p1");
  assert.equal(r.domaine.code, "19");
  assert.equal(r.type.code, "C");
  assert.equal(r.racine.code, "19C-S72");
  // Thrombose veineuse (CMA par défaut), dénutrition sévère et KDIGO 2 : niveau 3, poids 21.
  // Âge : niveau 2, poids 10. Score : 21 + 21 × 0,86 + 21 × 0,86² + 10 × 0,86³.
  // À poids égal, l'ordre des familles est alphabétique.
  assert.equal(r.severite.score, 60.95);
  assert.deepEqual(r.severite.facteurs.map((f) => f.famille), ["cma:I80", "denutrition", "ira", "age"]);
  assert.deepEqual(r.severite.facteurs.map((f) => f.niveau), [3, 3, 3, 2]);
  assert.deepEqual(r.severite.facteurs.map((f) => f.origine), ["CMA I80.2", "CMA E43", "choix v0", "choix v0"]);
  assert.deepEqual(r.severite.facteurs.map((f) => f.contribution), [21, 18.06, 15.53, 6.36]);
  assert.deepEqual(
    r.severite.autresProblemes.map((p) => [p.id, p.statut]),
    [
      ["p2", "objectivé"],
      ["p3", "objectivé"],
      ["p4", "non objectivé"],
      ["p5", "hors liste des CMA"],
      ["p6", "exclu par le problème principal"],
      ["p7", "retenu par défaut"],
    ],
  );
  // Le delirium est une CMA de niveau 3, mais sa liste d'exclusion contient S72, le problème principal.
  assert.match(r.severite.autresProblemes[4].detail, /élément S72$/);
  assert.equal(r.trace.length, 6);
});

test("même entrée, même sortie, et le séjour n'est pas modifié", () => {
  const avant = JSON.stringify(hanche);
  assert.deepEqual(grouper(hanche, tables), grouper(hanche, tables));
  assert.equal(JSON.stringify(hanche), avant);
});

test("sans acte classant, le problème principal est le motif d'admission, quelles que soient les autres ressources", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Choc septique", cim10: "A41.9", type: "traitement", motif_admission: false },
        { id: "p2", libelle: "Malaise", cim10: "R55", type: "diagnostic", motif_admission: true },
      ],
      ressources: [
        { categorie: "jour_reanimation", quantite: 3, probleme: "p1" },
        { categorie: "acte_autre", quantite: 1, probleme: "p1" },
      ],
    }),
    tables,
  );
  assert.equal(r.principal.id, "p2");
  assert.equal(r.racine.code, "18M-R55");
});

test("un acte classant rattaché à un autre problème l'emporte sur un motif d'admission sans acte classant", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Choc septique", cim10: "A41.9", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Lithiase", cim10: "K80.2", type: "traitement", motif_admission: false },
      ],
      ressources: [
        { categorie: "jour_reanimation", quantite: 5, probleme: "p1" },
        { categorie: "acte_operatoire", quantite: 1, probleme: "p2" },
      ],
    }),
    tables,
  );
  assert.equal(r.principal.id, "p2");
  assert.equal(r.racine.code, "11C-K80");
  assert.deepEqual(r.couts.map((c) => c.cout), [0, 20]);
  assert.equal(r.trace[1].regle, "actes classants plus lourds que ceux du motif d'admission");
});

test("un acte opératoire sur un autre problème pèse plus qu'un acte interventionnel sur le motif d'admission", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Infarctus", cim10: "I21.9", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Lithiase", cim10: "K80.2", type: "traitement", motif_admission: false },
      ],
      ressources: [
        { categorie: "acte_interventionnel", quantite: 1, probleme: "p1" },
        { categorie: "acte_operatoire", quantite: 1, probleme: "p2" },
      ],
    }),
    tables,
  );
  assert.equal(r.principal.id, "p2");
});

test("les poids des actes classants d'un même problème s'additionnent", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Fracture du col", cim10: "S72.0", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Lithiase", cim10: "K80.2", type: "traitement", motif_admission: false },
      ],
      ressources: [
        { categorie: "acte_operatoire", quantite: 1, probleme: "p1" },
        { categorie: "acte_operatoire", quantite: 1, probleme: "p2" },
        { categorie: "acte_interventionnel", quantite: 1, probleme: "p2" },
      ],
    }),
    tables,
  );
  assert.equal(r.principal.id, "p2");
});

test("entre deux autres problèmes, les actes classants les plus lourds l'emportent ; à égalité, le premier listé", () => {
  const problemes = [
    { id: "p1", libelle: "Choc septique", cim10: "A41.9", type: "traitement", motif_admission: true },
    { id: "p2", libelle: "Infarctus", cim10: "I21.9", type: "traitement", motif_admission: false },
    { id: "p3", libelle: "Lithiase", cim10: "K80.2", type: "traitement", motif_admission: false },
  ];
  const acte = (categorie, probleme) => ({ categorie, quantite: 1, probleme });
  const principal = (ressources) => grouper(sejour({ problemes, ressources }), tables).principal.id;
  assert.equal(principal([acte("acte_interventionnel", "p2"), acte("acte_operatoire", "p3")]), "p3");
  assert.equal(principal([acte("acte_operatoire", "p2"), acte("acte_operatoire", "p3")]), "p2");
});

test("à égalité d'actes classants, le motif d'admission l'emporte", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Lithiase", cim10: "K80.2", type: "traitement", motif_admission: false },
        { id: "p2", libelle: "Fracture du col", cim10: "S72.0", type: "traitement", motif_admission: true },
      ],
      ressources: [
        { categorie: "acte_operatoire", quantite: 1, probleme: "p1" },
        { categorie: "acte_operatoire", quantite: 1, probleme: "p2" },
      ],
    }),
    tables,
  );
  assert.equal(r.principal.id, "p2");
});

test("un acte classant non opératoire donne le type interventionnel", () => {
  const r = grouper(
    sejour({
      problemes: [{ id: "p1", libelle: "Infarctus", cim10: "I21.9", type: "traitement", motif_admission: true }],
      ressources: [{ categorie: "acte_interventionnel", quantite: 1, probleme: "p1" }],
    }),
    tables,
  );
  assert.equal(r.racine.code, "09K-I21");
});

test("le type vient des seuls actes rattachés au problème principal", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Infarctus", cim10: "I21.9", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Lithiase", cim10: "K80.2", type: "traitement", motif_admission: false },
      ],
      ressources: [
        { categorie: "acte_interventionnel", quantite: 3, probleme: "p1" },
        { categorie: "acte_operatoire", quantite: 1, probleme: "p2" },
      ],
    }),
    tables,
  );
  assert.equal(r.principal.id, "p1");
  assert.equal(r.type.code, "K");
});

test("exclusion : le facteur de la famille du problème principal ne s'ajoute pas", () => {
  const r = grouper(
    sejour({
      problemes: [{ id: "p1", libelle: "Insuffisance rénale aiguë", cim10: "N17.9", type: "traitement", motif_admission: true }],
      mesures: [
        { nom: "creatinine_base", valeur: 80, unite: "µmol/L" },
        { nom: "creatinine_max", valeur: 250, unite: "µmol/L" },
      ],
    }),
    tables,
  );
  assert.equal(r.severite.score, 0);
  assert.deepEqual(r.severite.exclus.map((f) => f.famille), ["ira"]);
});

test("un problème mentionné sans mesure ne pèse rien", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Pneumonie", cim10: "J18.9", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Insuffisance rénale aiguë", cim10: "N17.9", type: "traitement", motif_admission: false },
      ],
    }),
    tables,
  );
  // N17.9 est une CMA de niveau 3, mais une famille à critère ne retombe pas sur la règle par défaut.
  assert.equal(r.severite.score, 0);
  assert.equal(r.severite.autresProblemes[0].statut, "non objectivé");
});

test("règle par défaut : un problème hors famille compte au niveau officiel de son code", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Fracture du col", cim10: "S72.0", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Embolie pulmonaire", cim10: "I26.9", type: "traitement", motif_admission: false },
        { id: "p3", libelle: "Hypertension artérielle", cim10: "I10", type: "surveillance", motif_admission: false },
      ],
    }),
    tables,
  );
  assert.equal(r.severite.score, 21); // I26.9 est une CMA de niveau 3
  assert.equal(r.severite.facteurs[0].origine, "CMA I26.9");
  assert.deepEqual(r.severite.autresProblemes.map((p) => p.statut), ["retenu par défaut", "hors liste des CMA"]);
});

test("règle par défaut : le problème principal exclut la CMA quand la liste officielle le dit", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Embolie pulmonaire avec cœur pulmonaire aigu", cim10: "I26.0", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Embolie pulmonaire", cim10: "I26.9", type: "traitement", motif_admission: false },
      ],
    }),
    tables,
  );
  assert.equal(r.severite.score, 0);
  assert.equal(r.severite.autresProblemes[0].statut, "exclu par le problème principal");
  assert.match(r.severite.autresProblemes[0].detail, /liste d'exclusion 436 de la CMA I26\.9, élément I26-I28/);
});

test("règle par défaut : un seul facteur par catégorie CIM-10", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Fracture du col", cim10: "S72.0", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Embolie pulmonaire", cim10: "I26.9", type: "traitement", motif_admission: false },
        { id: "p3", libelle: "Embolie pulmonaire avec cœur pulmonaire aigu", cim10: "I26.0", type: "traitement", motif_admission: false },
      ],
    }),
    tables,
  );
  assert.equal(r.severite.facteurs.length, 1);
  assert.deepEqual(r.severite.autresProblemes.map((p) => p.statut), ["retenu par défaut", "déjà compté"]);
});

test("règle par défaut : une CMA sans liste d'exclusion n'est exclue par aucun problème principal", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Pneumonie", cim10: "J18.9", type: "traitement", motif_admission: true },
        { id: "p2", libelle: "Résistance", cim10: "U84.1", type: "traitement", motif_admission: false },
      ],
    }),
    tables,
  );
  assert.equal(r.severite.autresProblemes[0].statut, "retenu par défaut");
});

test("une mesure objective compte même si le problème n'est pas mentionné", () => {
  const r = grouper(sejour({ mesures: [{ nom: "natremie_min", valeur: 118, unite: "mmol/L" }] }), tables);
  assert.equal(r.severite.score, 21); // niveau 3 du code E87.10
  assert.equal(r.severite.facteurs[0].origine, "CMA E87.10");
});

test("les unités sont converties avant les critères", () => {
  // 9 mg/L puis 19 mg/L : rapport 2,11, donc KDIGO 2.
  const r = grouper(
    sejour({
      mesures: [
        { nom: "creatinine_base", valeur: 9, unite: "mg/L" },
        { nom: "creatinine_max", valeur: 19, unite: "mg/L" },
      ],
    }),
    tables,
  );
  assert.equal(r.severite.facteurs[0].libelle, "Insuffisance rénale aiguë : KDIGO 2");
});

test("un seuil atteint exactement reste atteint après conversion d'unité", () => {
  // 9 mg/L puis 18 mg/L : un doublement exact, donc KDIGO 2 et non 1.
  const r = grouper(
    sejour({
      mesures: [
        { nom: "creatinine_base", valeur: 9, unite: "mg/L" },
        { nom: "creatinine_max", valeur: 18, unite: "mg/L" },
      ],
    }),
    tables,
  );
  assert.equal(r.severite.facteurs[0].libelle, "Insuffisance rénale aiguë : KDIGO 2");
});

test("refus motivés à l'étape de contrôle", () => {
  const refus = (surcharge) => grouper(sejour(surcharge), tables).erreur?.message ?? "";
  const probleme = { id: "p1", libelle: "x", cim10: "J18.9", type: "traitement", motif_admission: true };

  assert.match(refus({ problemes: [{ ...probleme, cim10: "pneumonie" }] }), /CIM-10 mal formé/);
  assert.match(refus({ problemes: [{ ...probleme, type: "autre" }] }), /type inconnu/);
  assert.match(refus({ problemes: [{ ...probleme, motif_admission: false }] }), /motif d'admission/);
  assert.match(refus({ problemes: [probleme, { ...probleme }] }), /en double/);
  assert.match(refus({ problemes: [] }), /aucun problème/);
  assert.match(refus({ patient: { age: 50, sexe: "M" }, problemes: [{ ...probleme, cim10: "O80.0" }] }), /obstétrical/);
  assert.match(refus({ ressources: [{ categorie: "scanner", quantite: 1, probleme: "p1" }] }), /catégorie de ressource inconnue/);
  assert.match(refus({ ressources: [{ categorie: "constructor", quantite: 1, probleme: "p1" }] }), /catégorie de ressource inconnue/);
  assert.match(refus({ ressources: [{ categorie: "transfusion_cgr", quantite: 2, probleme: "p9" }] }), /problème inconnu/);
  assert.match(refus({ ressources: [{ categorie: "transfusion_cgr", quantite: 0, probleme: "p1" }] }), /quantité invalide/);
  assert.match(refus({ mesures: [{ nom: "glycemie", valeur: 1, unite: "g/L" }] }), /mesure inconnue/);
  assert.match(refus({ mesures: [{ nom: "albumine", valeur: 28, unite: "mg/L" }] }), /non prévue/);
  assert.match(refus({ mesures: [{ nom: "albumine", valeur: "28", unite: "g/L" }] }), /valeur invalide/);
  assert.match(
    refus({ mesures: [{ nom: "albumine", valeur: 28, unite: "g/L" }, { nom: "albumine", valeur: 30, unite: "g/L" }] }),
    /en double/,
  );
  assert.equal(grouper(null, tables).erreur.etape, "1. Contrôle");
});

test("refus quand le problème principal n'a pas de domaine", () => {
  const r = grouper(
    sejour({ problemes: [{ id: "p1", libelle: "Chute", cim10: "W19", type: "diagnostic", motif_admission: true }] }),
    tables,
  );
  assert.equal(r.erreur.etape, "3. Domaine");
});

test("chaque domaine couvre une plage valide et les plages ne se chevauchent pas", () => {
  const plages = [...tables.domaines].sort((a, b) => (a.de < b.de ? -1 : 1));
  plages.forEach((d, i) => {
    assert.ok(d.de <= d.a, d.code);
    if (i > 0) assert.ok(plages[i - 1].a < d.de, `${plages[i - 1].code} et ${d.code} se chevauchent`);
  });
});
