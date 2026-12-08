import { test } from "node:test";
import assert from "node:assert/strict";
import { CALCULS, VALEURS_DERIVEES, evaluerCriteres } from "../src/criteres.js";
import { indexerCma } from "../src/cma.js";
import { lire, tables } from "./tables.js";

const cma = lire("./cma_extrait.json").codes;
const stade = (famille, mesures, age = 50) => evaluerCriteres(mesures, age, tables)[famille].stade;
const fr = (nombre) => String(nombre).replace(".", ",");

test("chaque critère de la table a une forme connue et autant de stades que de paliers", () => {
  for (const [famille, { critere, stades }] of Object.entries(tables.facteurs)) {
    if (critere.calcul) {
      assert.ok(Object.hasOwn(CALCULS, critere.calcul), `${famille} : calcul inconnu`);
      continue;
    }
    const connue = Object.hasOwn(tables.mesures, critere.mesure) || VALEURS_DERIVEES.includes(critere.mesure);
    assert.ok(connue, `${famille} : mesure inconnue ${critere.mesure}`);
    if (critere.affirme) {
      assert.equal(stades.length, 1, famille);
    } else {
      assert.ok(["<", "<=", ">", ">="].includes(critere.sens), `${famille} : sens ${critere.sens}`);
      assert.equal(stades.length, critere.paliers.length, famille);
    }
  }
});

test("chaque stade a un niveau pondéré, et un calcul ne renvoie pas plus de stades que la table", () => {
  for (const [famille, { stades }] of Object.entries(tables.facteurs)) {
    for (const s of stades) assert.ok(tables.niveaux.poids[s.niveau] > 0, `${famille} : niveau ${s.niveau}`);
  }
  assert.equal(tables.facteurs.ira.stades.length, 3);
  assert.equal(tables.facteurs.denutrition.stades.length, 2);
});

test("un stade d'origine CMA reprend le niveau de la liste officielle, et son seuil se lit dans le libellé du code", () => {
  const liste = indexerCma(tables.referentielCma);
  let controles = 0;
  for (const [famille, { critere, stades }] of Object.entries(tables.facteurs)) {
    stades.forEach((s, i) => {
      if (!s.origine.startsWith("CMA ")) return;
      const officiel = cma[s.origine.slice(4)];
      assert.ok(officiel, `${famille} : ${s.origine} absent de l'extrait`);
      assert.equal(s.niveau, officiel.niveau, `${famille} : niveau de ${s.origine}`);
      assert.equal(officiel.niveau, liste.get(s.origine.slice(4).replace(".", "")).niveau, `${s.origine} : extrait et liste`);
      // Pour un seuil chiffré, le nombre de la table doit figurer tel quel dans le libellé officiel.
      if (critere.paliers && critere.unite) {
        assert.ok(officiel.libelle.includes(` ${fr(critere.paliers[i])} `), `${famille} : ${critere.paliers[i]} absent de « ${officiel.libelle} »`);
      }
      controles++;
    });
  }
  assert.equal(controles, Object.keys(cma).length);
});

test("sans mesure, rien n'est objectivé", () => {
  const criteres = evaluerCriteres({}, 50, tables);
  assert.deepEqual(Object.keys(criteres), Object.keys(tables.facteurs));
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
  assert.equal(stade("denutrition", { poids: 54, poids_habituel: 60 }), 1); // 10 % exactement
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

test("seuils des libellés officiels : la borne elle-même n'est pas franchie quand le libellé dit « inférieure » ou « supérieure »", () => {
  assert.equal(stade("hyponatremie", { natremie_min: 120 }), 0);
  assert.equal(stade("hyponatremie", { natremie_min: 119 }), 1);
  assert.equal(stade("hypernatremie", { natremie_max: 150 }), 0);
  assert.equal(stade("hypernatremie", { natremie_max: 151 }), 1);
  assert.equal(stade("hyperkaliemie", { kaliemie_max: 6.5 }), 0);
  assert.equal(stade("hyperkaliemie", { kaliemie_max: 6.6 }), 1);
  assert.equal(stade("hypokaliemie", { kaliemie_min: 2.5 }), 0);
  assert.equal(stade("hypokaliemie", { kaliemie_min: 2.4 }), 1);
  assert.equal(stade("hypercalcemie", { calcemie_max: 3 }), 0);
  assert.equal(stade("hypercalcemie", { calcemie_max: 3.1 }), 1);
  assert.equal(stade("hypocalcemie", { calcemie_min: 1.5 }), 0);
  assert.equal(stade("hypocalcemie", { calcemie_min: 1.4 }), 1);
});

test("paliers multiples : le stade est le nombre de paliers franchis", () => {
  assert.equal(stade("obesite", { imc: 39.9 }), 0);
  assert.equal(stade("obesite", { imc: 40 }), 1);
  assert.equal(stade("obesite", { imc: 49.9 }), 1);
  assert.equal(stade("obesite", { imc: 50 }), 2);
  assert.equal(stade("obesite", { poids: 130, taille: 170 }), 1); // IMC 45, calculé
  assert.deepEqual([0, 1, 2, 3, 4].map((s) => stade("escarre", { escarre_stade: s })), [0, 1, 2, 3, 4]);
});

test("autres seuils et faits affirmés", () => {
  assert.equal(stade("anemie", { hemoglobine_min: 8 }), 0);
  assert.equal(stade("anemie", { hemoglobine_min: 7.9 }), 1);
  assert.equal(stade("choc", { vasopresseurs: 1 }), 1);
  assert.equal(stade("choc", { vasopresseurs: 0 }), 0);
  assert.equal(stade("ventilation", { ventilation_invasive: 1 }), 1);
  assert.equal(stade("age", {}, 79), 0);
  assert.equal(stade("age", {}, 80), 1);
});
