import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluerCriteres } from "../src/criteres.js";

const tables = JSON.parse(readFileSync(new URL("../tables.json", import.meta.url), "utf8"));
const stade = (famille, mesures, age = 50) => evaluerCriteres(mesures, age)[famille].stade;

test("les familles des critères et celles des tables sont les mêmes", () => {
  const criteres = evaluerCriteres({}, 50);
  assert.deepEqual(Object.keys(criteres).sort(), Object.keys(tables.facteurs).sort());
  // Aucun critère ne renvoie un stade au-delà de ce que la table sait pondérer.
  const maximum = { ira: 3, denutrition: 2, escarre: 2, age: 2 };
  for (const [famille, definition] of Object.entries(tables.facteurs)) {
    assert.equal(definition.stades.length, maximum[famille] ?? 1, famille);
  }
});

test("sans mesure, rien n'est objectivé", () => {
  const criteres = evaluerCriteres({}, 50);
  for (const famille of Object.keys(criteres)) assert.equal(criteres[famille].stade, 0, famille);
});

test("IRA : paliers KDIGO sur le rapport de créatinine", () => {
  const ira = (base, max) => stade("ira", { creatinine_base: base, creatinine_max: max });
  assert.equal(ira(100, 149), 0);
  assert.equal(ira(100, 150), 1);
  assert.equal(ira(100, 199), 1);
  assert.equal(ira(100, 200), 2);
  assert.equal(ira(100, 299), 2);
  assert.equal(ira(100, 300), 3);
});

test("IRA : le seuil de 353,6 µmol/L exige un épisode aigu établi", () => {
  assert.equal(stade("ira", { creatinine_base: 200, creatinine_max: 360 }), 3); // rapport 1,8
  assert.equal(stade("ira", { creatinine_base: 380, creatinine_max: 400 }), 0); // maladie chronique stable
  assert.equal(stade("ira", { creatinine_max: 400 }), 0); // pas de base
});

test("IRA : l'épuration débutée suffit au stade 3", () => {
  assert.equal(stade("ira", { epuration_aigue: 1 }), 3);
  assert.equal(stade("ira", { epuration_aigue: 0 }), 0);
});

test("dénutrition avant 70 ans : seuils d'IMC 18,5 et 17", () => {
  assert.equal(stade("denutrition", { imc: 18.5 }, 50), 0);
  assert.equal(stade("denutrition", { imc: 18.4 }, 50), 1);
  assert.equal(stade("denutrition", { imc: 17.1 }, 50), 1);
  assert.equal(stade("denutrition", { imc: 17 }, 50), 2);
});

test("dénutrition à 70 ans et plus : seuils d'IMC 22 et 20", () => {
  assert.equal(stade("denutrition", { imc: 22 }, 70), 0);
  assert.equal(stade("denutrition", { imc: 21.9 }, 70), 1);
  assert.equal(stade("denutrition", { imc: 20 }, 70), 1);
  assert.equal(stade("denutrition", { imc: 19.9 }, 70), 2);
});

test("dénutrition : les seuils de perte de poids dépendent de la durée", () => {
  const perte = (pourcent, mois) => stade("denutrition", { perte_poids: pourcent, duree_perte_poids: mois });
  assert.equal(perte(5, 1), 1);
  assert.equal(perte(10, 1), 2);
  assert.equal(perte(5, 6), 0);
  assert.equal(perte(10, 6), 1);
  assert.equal(perte(15, 6), 2);
  assert.equal(perte(12, undefined), 1); // sans durée : par rapport au poids habituel
});

test("dénutrition : la perte se calcule depuis les poids, l'IMC depuis poids et taille", () => {
  assert.equal(stade("denutrition", { poids: 54, poids_habituel: 60 }), 1); // 10 %
  assert.equal(stade("denutrition", { poids: 45, taille: 165 }), 2); // IMC 16,5
});

test("dénutrition : l'albumine grade la sévérité mais ne pose pas le diagnostic", () => {
  assert.equal(stade("denutrition", { albumine: 25 }, 50), 0);
  assert.equal(stade("denutrition", { imc: 18, albumine: 30 }, 50), 2); // ≤ 30 avant 70 ans
  assert.equal(stade("denutrition", { imc: 21, albumine: 30 }, 75), 1); // < 30 à 70 ans et plus
  assert.equal(stade("denutrition", { imc: 21, albumine: 29 }, 75), 2);
});

test("dénutrition : les critères de l'enfant ne sont pas repris", () => {
  assert.equal(stade("denutrition", { imc: 14 }, 10), 0);
});

test("seuils simples", () => {
  assert.equal(stade("anemie", { hemoglobine_min: 8 }), 0);
  assert.equal(stade("anemie", { hemoglobine_min: 7.9 }), 1);
  assert.equal(stade("hyponatremie", { natremie_min: 125 }), 0);
  assert.equal(stade("hyponatremie", { natremie_min: 124 }), 1);
  assert.equal(stade("obesite", { imc: 39.9 }), 0);
  assert.equal(stade("obesite", { imc: 40 }), 1);
  assert.equal(stade("escarre", { escarre_stade: 2 }), 0);
  assert.equal(stade("escarre", { escarre_stade: 3 }), 1);
  assert.equal(stade("escarre", { escarre_stade: 4 }), 2);
  assert.equal(stade("choc", { vasopresseurs: 1 }), 1);
  assert.equal(stade("ventilation", { ventilation_invasive: 1 }), 1);
});

test("âge : paliers à 70 et 80 ans", () => {
  assert.equal(stade("age", {}, 69), 0);
  assert.equal(stade("age", {}, 70), 1);
  assert.equal(stade("age", {}, 80), 2);
});
