import { test } from "node:test";
import assert from "node:assert/strict";
import { couvre, elementExcluant, indexerCma } from "../src/cma.js";
import { tables } from "./tables.js";

const referentiel = tables.referentielCma;

test("la liste des CMA est indexée par code sans point", () => {
  const cma = indexerCma(referentiel);
  assert.equal(cma.size, referentiel.cma.length);
  assert.deepEqual(cma.get("I269"), { code: "I26.9", niveau: 3, listeDp: 436 });
  assert.equal(cma.get("I10"), undefined);
});

test("un code couvre ses extensions", () => {
  assert.ok(couvre("A00", "A00"));
  assert.ok(couvre("A00", "A00.1"));
  assert.ok(!couvre("A00", "A01.0"));
  assert.ok(couvre("Q", "Q21.0"));
  assert.ok(couvre("R68.8", "r688")); // casse et point indifférents
});

test("une plage couvre tous les codes entre ses bornes, extensions de la borne haute comprises", () => {
  for (const code of ["R05", "R06.8", "R07", "R07.4"]) assert.ok(couvre("R05-R07", code), code);
  for (const code of ["R04.0", "R08", "R10.0"]) assert.ok(!couvre("R05-R07", code), code);
  // Bornes de longueurs différentes.
  for (const code of ["Z55", "Z59.1", "Z60", "Z65.3"]) assert.ok(couvre("Z55-Z6", code), code);
  for (const code of ["Z54.0", "Z70"]) assert.ok(!couvre("Z55-Z6", code), code);
});

test("l'étoile écarte l'extension 0", () => {
  assert.ok(couvre("M62.89*", "M62.89"));
  assert.ok(couvre("M62.89*", "M62.891"));
  assert.ok(!couvre("M62.89*", "M62.890"));
  assert.ok(couvre("M0-M62.89*", "M00.0"));
  assert.ok(couvre("M0-M62.89*", "M62.89"));
  assert.ok(!couvre("M0-M62.89*", "M62.890"));
  assert.ok(!couvre("M0-M62.89*", "M62.9"));
});

test("exclusion par le DP : l'élément de la liste qui couvre le DP, sinon rien", () => {
  // Liste 732, celle du delirium F05.0.
  assert.equal(elementExcluant(referentiel, 732, "S72.0"), "S72");
  assert.equal(elementExcluant(referentiel, 732, "J18.9"), null);
  assert.equal(elementExcluant(referentiel, null, "S72.0"), null);
});

test("chaque liste d'exclusion citée par une CMA existe", () => {
  for (const [code, , listeDp] of referentiel.cma) {
    if (listeDp != null) assert.ok(Array.isArray(referentiel.dp[listeDp]), code);
  }
});
