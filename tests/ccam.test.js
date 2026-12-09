import { test } from "node:test";
import assert from "node:assert/strict";
import { chercherActes, indexerCcam } from "../src/ccam.js";
import { lire } from "./tables.js";

const index = indexerCcam(lire("../referentiels/ccam.json"));

test("la liste des actes est indexée par code et libellé", () => {
  assert.equal(index.length, 8314);
  const acte = index.find((a) => a.code === "NEKA020");
  assert.equal(acte.libelle, "Remplacement de l'articulation coxofémorale par prothèse totale");
});

test("une recherche vide ne rend rien", () => {
  assert.deepEqual(chercherActes(index, "  "), []);
});

test("chaque mot doit figurer, casse et accents indifférents", () => {
  const resultats = chercherActes(index, "PROTHESE totale hanche");
  assert.ok(resultats.length > 0);
  for (const { libelle } of resultats) {
    const texte = libelle.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (const mot of ["prothese", "totale", "hanche"]) assert.ok(texte.includes(mot), libelle);
  }
});

test("un code se trouve par son début, en tête des résultats", () => {
  const [premier] = chercherActes(index, "neka02");
  assert.equal(premier.code.slice(0, 6), "NEKA02");
  assert.deepEqual(Object.keys(premier), ["code", "libelle"]);
});

test("le nombre de résultats est borné", () => {
  assert.equal(chercherActes(index, "a", 10).length, 10);
});
