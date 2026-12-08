import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { grouper } from "../src/groupeur.js";

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), "utf8"));
const tables = lire("../tables.json");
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
  // Dénutrition sévère et KDIGO 2 : niveau 3, poids 21. Âge : niveau 2, poids 10.
  // 21 + 21 × 0,86 + 10 × 0,86² ; à poids égal, l'ordre des familles est alphabétique.
  assert.equal(r.severite.score, 46.46);
  assert.deepEqual(r.severite.facteurs.map((f) => f.famille), ["denutrition", "ira", "age"]);
  assert.deepEqual(r.severite.facteurs.map((f) => f.niveau), [3, 3, 2]);
  assert.deepEqual(r.severite.facteurs.map((f) => f.origine), ["CMA E43", "choix v0", "choix v0"]);
  assert.deepEqual(r.severite.facteurs.map((f) => f.contribution), [21, 18.06, 7.4]);
  assert.deepEqual(
    r.severite.autresProblemes.map((p) => [p.id, p.statut]),
    [
      ["p2", "objectivé"],
      ["p3", "objectivé"],
      ["p4", "non objectivé"],
      ["p5", "sans critère dans les tables"],
    ],
  );
  assert.equal(r.trace.length, 6);
});

test("même entrée, même sortie, et le séjour n'est pas modifié", () => {
  const avant = JSON.stringify(hanche);
  assert.deepEqual(grouper(hanche, tables), grouper(hanche, tables));
  assert.equal(JSON.stringify(hanche), avant);
});

test("le problème principal est celui qui mobilise le plus de ressources, pas le motif d'admission", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Malaise", cim10: "R55", type: "diagnostic", motif_admission: true },
        { id: "p2", libelle: "Choc septique", cim10: "A41.9", type: "traitement", motif_admission: false },
      ],
      ressources: [{ categorie: "jour_reanimation", quantite: 3, probleme: "p2" }],
    }),
    tables,
  );
  assert.equal(r.principal.id, "p2");
  assert.equal(r.domaine.code, "01");
  assert.equal(r.type.code, "M");
});

test("à égalité de coût, le motif d'admission l'emporte", () => {
  const r = grouper(
    sejour({
      problemes: [
        { id: "p1", libelle: "Diabète", cim10: "E11.9", type: "surveillance", motif_admission: false },
        { id: "p2", libelle: "Pneumonie", cim10: "J18.9", type: "traitement", motif_admission: true },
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

test("un acte rattaché à un autre problème ne change pas le type du principal", () => {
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
  assert.equal(r.principal.id, "p1");
  assert.equal(r.type.code, "M");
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
  assert.equal(r.severite.score, 0);
  assert.equal(r.severite.autresProblemes[0].statut, "non objectivé");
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
