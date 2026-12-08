import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assemblerSejour,
  consigne,
  preuvesIntrouvables,
  problemesPeuSurs,
  schemaFaits,
} from "../src/extraction.js";
import { grouper } from "../src/groupeur.js";

const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), "utf8"));
const tables = lire("../tables.json");
const exemple = lire("../exemples/hanche.json");

test("le schéma ne laisse au modèle ni les actes, ni d'autres noms que ceux des tables", () => {
  const schema = schemaFaits(tables);
  const categories = schema.properties.ressources.items.properties.categorie.enum;
  assert.ok(categories.length > 0);
  assert.ok(categories.every((c) => !c.startsWith("acte_")));
  assert.deepEqual(schema.properties.mesures.items.properties.nom.enum, Object.keys(tables.mesures));
  assert.deepEqual(schema.properties.problemes.items.properties.type.enum, tables.types_probleme);
});

test("le schéma est strict à chaque niveau", () => {
  const verifier = (noeud) => {
    if (noeud.type === "object") {
      assert.equal(noeud.additionalProperties, false);
      assert.deepEqual(noeud.required, Object.keys(noeud.properties));
      Object.values(noeud.properties).forEach(verifier);
    }
    if (noeud.type === "array") verifier(noeud.items);
  };
  verifier(schemaFaits(tables));
});

test("la consigne nomme chaque mesure et chaque ressource que le modèle peut relever", () => {
  const texte = consigne(tables);
  for (const nom of Object.keys(tables.mesures)) assert.ok(texte.includes(`- ${nom} :`), nom);
  assert.ok(texte.includes("- transfusion_cgr :"));
  assert.ok(!texte.includes("- acte_operatoire :"));
});

test("assembler : les actes du formulaire deviennent des ressources rattachées par le modèle", () => {
  const faits = {
    patient: { age: 60, sexe: "M", preuve: "homme de 60 ans" },
    problemes: [{ id: "p1", libelle: "Cholécystite", cim10: "K81.0", type: "traitement", motif_admission: true }],
    ressources: [{ categorie: "jour_antibiotherapie_iv", quantite: 3, probleme: "p1", preuve: "3 jours" }],
    mesures: [],
    liens_actes: [{ acte: "a1", probleme: "p1" }],
  };
  const actes = [
    { id: "a1", ccam: "HMFC004", libelle: "Cholécystectomie", nature: "acte_operatoire" },
    { id: "a2", ccam: "XXXX000", libelle: "", nature: "acte_autre" },
  ];
  const sejour = assemblerSejour(faits, actes);
  assert.deepEqual(sejour.ressources[0], {
    categorie: "acte_operatoire",
    quantite: 1,
    probleme: "p1",
    libelle: "HMFC004 Cholécystectomie",
    source: "structurée",
  });
  assert.equal(sejour.ressources[1].probleme, null); // acte que le modèle n'a pas rattaché
  assert.equal(sejour.ressources[2].source, "texte");
  // Un acte non rattaché est refusé par le groupeur plutôt qu'attribué d'office.
  assert.match(grouper(sejour, tables).erreur.message, /problème inconnu/);
});

test("exemple intégré : toutes les preuves se retrouvent dans le compte rendu", () => {
  assert.deepEqual(preuvesIntrouvables(exemple.sejour, exemple.crh), []);
  assert.deepEqual(problemesPeuSurs(exemple.sejour), []);
});

test("une preuve inventée ou vide est signalée, à l'espace et à l'apostrophe près", () => {
  const sejour = structuredClone(exemple.sejour);
  sejour.problemes[0].preuve = "une   fracture du col\ndu fémur droit"; // mêmes mots, autres espaces
  sejour.problemes[1].preuve = "insuffisance rénale chronique terminale"; // absent du texte
  sejour.mesures[0].preuve = "";
  assert.deepEqual(preuvesIntrouvables(sejour, exemple.crh), [
    "p2 Insuffisance rénale aiguë fonctionnelle",
    "creatinine_max",
  ]);
  assert.deepEqual(preuvesIntrouvables(exemple.sejour, exemple.crh.replaceAll("'", "’")), []);
  assert.deepEqual(preuvesIntrouvables(exemple.sejour, exemple.crh.replaceAll("µ", "μ")), []); // µ et μ
});

test("un problème sous le seuil de confiance est signalé", () => {
  const sejour = structuredClone(exemple.sejour);
  sejour.problemes[4].confiance = 0.5;
  assert.deepEqual(problemesPeuSurs(sejour), ["p5 Hypertension artérielle"]);
});
