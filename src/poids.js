// Partie 8 de la notice : les poids du modèle, en matrices et en figures.
// Les nombres viennent des tables, de la liste des CMA, des rapports de tarifs et, pour la matrice
// des actes, du groupeur lui-même. Deux règles du groupeur sont réécrites ici et doivent le suivre :
// l'appartenance d'un code à une famille (8.2 et 8.3) et l'amortissement par rang (8.5 et 8.6).

import { grouper, normaliserCode } from "./groupeur.js";
import { barres, courbes, histogrammes } from "./graphiques.js";
import { $, dec, el, fr, milliers, poser, somme, tableau } from "./page.js";

// Teinte d'une cellule selon son poids : cinq classes égales de 0 au poids le plus fort.
const teinte = (poids, maximum) => `teinte-${Math.min(5, Math.floor((poids / maximum) * 5) + 1)}`;
const niveauxDe = (tables) => Object.entries(tables.niveaux.poids).map(([niveau, poids]) => ({ niveau, poids }));
const poidsMax = (tables) => Math.max(...Object.values(tables.niveaux.poids));
// Les codes de la liste des CMA qu'une famille couvre : ceux qui commencent par un de ses préfixes.
const codesCma = (tables, famille) =>
  tables.referentielCma.cma.filter(([code]) => famille.cim10.some((prefixe) => normaliserCode(code).startsWith(prefixe)));

// 8.1 Pour chaque couple de jeux d'actes classants, le problème que le groupeur retient.
function matriceActes(tables) {
  const jeux = [
    ["Aucun", {}],
    ["1 non opératoire", { acte_interventionnel: 1 }],
    ["1 opératoire", { acte_operatoire: 1 }],
    ["2 non opératoires", { acte_interventionnel: 2 }],
    ["3 non opératoires", { acte_interventionnel: 3 }],
  ];
  const poids = (actes) => somme(Object.entries(actes).map(([categorie, quantite]) => tables.ressources[categorie].poids * quantite));
  const ressources = (actes, probleme) => Object.entries(actes).map(([categorie, quantite]) => ({ categorie, quantite, probleme }));
  const retenu = (surMotif, surAutre) => {
    const probleme = (id, cim10, motif) => ({ id, libelle: id, cim10, type: tables.types_probleme[0], motif_admission: motif });
    const sejour = {
      patient: { age: 50, sexe: "F" },
      problemes: [probleme("motif", "A00", true), probleme("autre", "B00", false)],
      ressources: [...ressources(surMotif, "motif"), ...ressources(surAutre, "autre")],
      mesures: [],
    };
    return grouper(sejour, tables).principal.id;
  };
  const titre = ([nom, actes]) => `${nom} (${fr(poids(actes))})`;

  tableau(
    "t-matrice-actes",
    ["Actes du motif", ...jeux.map(titre)],
    jeux.map((ligne) => [
      titre(ligne),
      ...jeux.map((colonne) => (retenu(ligne[1], colonne[1]) === "autre" ? { texte: "autre", classe: "bascule" } : "motif")),
    ]),
  );
}

// 8.2 Les stades de chaque famille, rangés par niveau, et les codes de la famille que la liste des CMA range à ce niveau.
function matriceFamilles(tables) {
  const niveaux = niveauxDe(tables);
  const familles = Object.values(tables.facteurs);
  const stadesDe = (famille, niveau) => famille.stades.filter((s) => String(s.niveau) === niveau).map((s) => s.libelle);
  const codesDe = (famille, niveau) => codesCma(tables, famille).filter(([, n]) => String(n) === niveau).length;
  const codes = (nombre) => `${nombre} code${nombre > 1 ? "s" : ""}`;
  const sansStade = somme(familles.flatMap((f) => niveaux.filter((n) => stadesDe(f, n.niveau).length === 0).map((n) => codesDe(f, n.niveau))));

  poser({ nb_familles_un_stade: familles.filter((f) => f.stades.length === 1).length, nb_codes_sans_stade: sansStade });
  tableau(
    "t-matrice-familles",
    ["Famille", ...niveaux.map((n) => `Niveau ${n.niveau} (poids ${fr(n.poids)})`)],
    [
      ...familles.map((famille) => [
        famille.libelle,
        ...niveaux.map((n) => {
          const stades = stadesDe(famille, n.niveau);
          const nombre = codesDe(famille, n.niveau);
          const details = nombre ? [codes(nombre)] : [];
          if (stades.length) return { texte: stades.join(" ; "), details, classe: teinte(n.poids, poidsMax(tables)) };
          return nombre ? { texte: "aucun stade", details } : "";
        }),
      ]),
      ["Nombre de stades", ...niveaux.map((n) => somme(familles.map((f) => stadesDe(f, n.niveau).length)))],
      ["Codes de la liste", ...niveaux.map((n) => somme(familles.map((f) => codesDe(f, n.niveau))))],
    ],
  );
}

// 8.3 Les codes de la liste des CMA, par niveau, et ceux qu'une famille à critère couvre.
function listeCma(tables) {
  const aCritere = new Set(Object.values(tables.facteurs).flatMap((famille) => codesCma(tables, famille).map(([code]) => code)));
  const part = (nombre, codes) => `${dec((nombre / codes) * 100, 1)} %`;
  const lignes = niveauxDe(tables).map(({ niveau }) => {
    const codes = tables.referentielCma.cma.filter(([, n]) => String(n) === niveau).map(([code]) => code);
    return { niveau, codes: codes.length, critere: codes.filter((code) => aCritere.has(code)).length };
  });
  const total = { codes: somme(lignes.map((l) => l.codes)), critere: somme(lignes.map((l) => l.critere)) };
  const defaut = total.codes - total.critere;

  poser({
    nb_cma_critere: milliers(total.critere),
    part_cma_critere: part(total.critere, total.codes),
    nb_cma_defaut: milliers(defaut),
    part_cma_defaut: part(defaut, total.codes),
  });
  barres($("g-cma"), {
    description: `Liste des CMA : ${lignes.map((l) => `niveau ${l.niveau}, ${milliers(l.codes)} codes dont ${l.critere} dans une famille à critère`).join(" ; ")}.`,
    axe: "Nombre de codes",
    lignes: lignes.flatMap((l) => [
      {
        nom: `Niveau ${l.niveau}`,
        classe: `niveau-${l.niveau}`,
        valeur: l.codes,
        etiquette: milliers(l.codes),
        bulle: `Niveau ${l.niveau} : ${milliers(l.codes)} codes dans la liste des CMA`,
        groupe: true,
      },
      {
        nom: "dont famille à critère",
        classe: `niveau-${l.niveau}`,
        valeur: l.critere,
        etiquette: `${l.critere}, soit ${part(l.critere, l.codes)}`,
        bulle: `Niveau ${l.niveau} : ${l.critere} codes dans une famille à critère, soit ${part(l.critere, l.codes)}`,
      },
    ]),
  });
  tableau(
    "t-cma",
    ["Niveau", "Codes de la liste", "Dans une famille à critère", "Part"],
    [
      ...lignes.map((l) => [l.niveau, milliers(l.codes), l.critere, part(l.critere, l.codes)]),
      ["Total", milliers(total.codes), total.critere, part(total.critere, total.codes)],
    ],
  );
}

// Quantile par interpolation linéaire, sur des valeurs déjà triées.
function quantile(triees, p) {
  const position = (triees.length - 1) * p;
  const bas = Math.floor(position);
  return triees[bas] + (triees[Math.ceil(position)] - triees[bas]) * (position - bas);
}

// 8.4 Les rapports de tarifs des racines officielles, d'où viennent les poids des niveaux.
function rapportsTarifs(tables, tarifs) {
  const MIN = 1;
  const PAS = 0.25;
  const MAX = 10;
  const fois = (rapport) => `× ${dec(rapport, 2)}`;
  const enPoids = (rapport) => dec((rapport - 1) * 10, 1);
  const racines = (nombre) => `${nombre} racine${nombre > 1 ? "s" : ""}`;
  const classes = Array.from({ length: (MAX - MIN) / PAS }, (_, i) => MIN + i * PAS);

  const niveaux = niveauxDe(tables).map(({ niveau, poids }) => {
    const colonne = tarifs.colonnes.indexOf(`niveau ${niveau}`);
    const triees = tarifs.rapports.map((r) => r[colonne]).sort((a, b) => a - b);
    return {
      niveau,
      poids,
      triees,
      mediane: quantile(triees, 0.5),
      effectifs: classes.map((debut) => triees.filter((r) => r >= debut && r < debut + PAS).length),
      auDela: triees.filter((r) => r >= MAX).length,
    };
  });

  histogrammes($("g-tarifs"), {
    description: `Distribution des rapports de tarifs sur ${tarifs.rapports.length} racines : ${niveaux.map((n) => `niveau ${n.niveau}, médiane ${fois(n.mediane)}`).join(" ; ")}.`,
    min: MIN,
    pas: PAS,
    graduations: Array.from({ length: MAX - MIN + 1 }, (_, i) => ({ valeur: MIN + i, texte: `× ${MIN + i}` })),
    axe: "Tarif du niveau, rapporté au tarif du niveau 1 de la même racine",
    panneaux: niveaux.map((n) => ({
      titre: `Niveau ${n.niveau}`,
      classe: `niveau-${n.niveau}`,
      effectifs: n.effectifs,
      repere: { valeur: n.mediane, texte: `médiane ${fois(n.mediane)} : poids ${fr(n.poids)}` },
      note: n.auDela
        ? `${racines(n.auDela)} au-delà de × ${MAX}, jusqu'à ${fois(n.triees.at(-1))}`
        : `Aucune racine au-delà de × ${MAX} : maximum ${fois(n.triees.at(-1))}`,
      bulles: classes.map((debut, i) => `Niveau ${n.niveau}, de ${fois(debut)} à ${fois(debut + PAS)} : ${racines(n.effectifs[i])}`),
    })),
  });

  const etendue = (n, de, a) => ({
    texte: `${fois(quantile(n.triees, de))} à ${fois(quantile(n.triees, a))}`,
    details: [`poids ${enPoids(quantile(n.triees, de))} à ${enPoids(quantile(n.triees, a))}`],
  });
  tableau(
    "t-tarifs",
    ["Niveau", "Poids du modèle", "Médiane", "La moitié des racines", "Neuf racines sur dix", "Toutes les racines"],
    niveaux.map((n) => [
      n.niveau,
      fr(n.poids),
      { texte: fois(n.mediane), details: [`poids ${enPoids(n.mediane)}`] },
      etendue(n, 0.25, 0.75),
      etendue(n, 0.05, 0.95),
      etendue(n, 0, 1),
    ]),
  );
  tableau(
    "t-tarifs-classes",
    ["Rapport", ...niveaux.map((n) => `Niveau ${n.niveau}`)],
    [
      ...classes.map((debut, i) => [`${fois(debut)} à ${fois(debut + PAS)}`, ...niveaux.map((n) => n.effectifs[i])]),
      [`× ${MAX} et plus`, ...niveaux.map((n) => n.auDela)],
    ],
  );

  // Chevauchement : les racines où un niveau vaut plus que la médiane du niveau suivant.
  const [bas, milieu, haut] = niveaux;
  const auDessus = (n, seuil) => n.triees.filter((r) => r > seuil).length;
  poser({
    nb_racines: tarifs.rapports.length,
    campagne: tarifs.campagne,
    chevauchement_bas: auDessus(bas, milieu.mediane),
    chevauchement_haut: auDessus(milieu, haut.mediane),
    mediane_milieu: fois(milieu.mediane),
    mediane_haut: fois(haut.mediane),
    niveau_bas: bas.niveau,
    niveau_milieu: milieu.niveau,
    niveau_haut: haut.niveau,
  });
}

// 8.5 Ce que compte un facteur selon son niveau et son rang.
function matriceRangs(tables) {
  const RANGS = 10;
  const rangs = Array.from({ length: RANGS }, (_, i) => i);
  const coefficient = (rang) => tables.amortissement ** rang;

  tableau(
    "t-matrice-rangs",
    ["Rang du facteur", ...rangs.map((rang) => rang + 1)],
    [
      ["Coefficient", ...rangs.map((rang) => dec(coefficient(rang), 2))],
      ...niveauxDe(tables).map(({ niveau, poids }) => [
        `Niveau ${niveau}`,
        ...rangs.map((rang) => ({ texte: dec(poids * coefficient(rang), 2), classe: teinte(poids * coefficient(rang), poidsMax(tables)) })),
      ]),
    ],
  );
}

// 8.6 Le score de plusieurs facteurs d'un même niveau, puis ce score face aux tarifs de 8.4.
function cumul(tables, tarifs) {
  const FACTEURS = 12;
  const nombres = Array.from({ length: FACTEURS }, (_, i) => i + 1);
  const score = (poids, nombre) => somme(Array.from({ length: nombre }, (_, rang) => poids * tables.amortissement ** rang));
  const niveaux = niveauxDe(tables);
  const plafond = (poids) => poids / (1 - tables.amortissement);

  courbes($("g-cumul"), {
    description: `Score de 1 à ${FACTEURS} facteurs d'un même niveau : ${niveaux.map((n) => `niveau ${n.niveau}, de ${fr(n.poids)} à ${dec(score(n.poids, FACTEURS), 1)}`).join(" ; ")}.`,
    abscisses: nombres,
    axe: "Nombre de facteurs du même niveau",
    series: niveaux.map((n) => ({ nom: `Niveau ${n.niveau}`, classe: `niveau-${n.niveau}`, valeurs: nombres.map((nombre) => score(n.poids, nombre)) })).reverse(),
    reperes: niveaux.slice(1).map((n) => ({ valeur: n.poids, texte: `1 facteur de niveau ${n.niveau} : ${fr(n.poids)}` })),
    bulles: nombres.map((nombre) =>
      [`${nombre} facteur${nombre > 1 ? "s" : ""}`, ...niveaux.map((n) => `Niveau ${n.niveau} : ${dec(score(n.poids, nombre), 2)}`).reverse()].join("\n"),
    ),
  });
  tableau(
    "t-cumul",
    ["Nombre de facteurs", ...niveaux.map((n) => `Niveau ${n.niveau}`)],
    [
      ...nombres.map((nombre) => [nombre, ...niveaux.map((n) => dec(score(n.poids, nombre), 2))]),
      ["Plafond", ...niveaux.map((n) => dec(plafond(n.poids), 2))],
    ],
  );

  // Les racines où le tarif du niveau donne un poids plus faible que le score de 1 à 4 facteurs de ce niveau.
  const FACE = [1, 2, 3, 4];
  const racinesSous = (niveau, seuil) => {
    const colonne = tarifs.colonnes.indexOf(`niveau ${niveau}`);
    return tarifs.rapports.filter((r) => (r[colonne] - 1) * 10 < seuil).length;
  };
  tableau(
    "t-cumul-tarifs",
    ["Facteurs du même niveau", ...FACE],
    niveaux.map((n) => [
      `Niveau ${n.niveau}`,
      ...FACE.map((nombre) => ({ texte: `${racinesSous(n.niveau, score(n.poids, nombre))} racines`, details: [`score ${dec(score(n.poids, nombre), 2)}`] })),
    ]),
  );

  // Les cumuls d'un niveau qui dépassent un seul facteur d'un niveau plus élevé.
  const liste = $("l-cumul");
  niveaux.forEach((bas, i) => {
    for (const haut of niveaux.slice(i + 1)) {
      const nombre = nombres.find((n) => score(bas.poids, n) > haut.poids);
      if (!nombre) continue;
      liste.append(
        el("li", `${nombre} facteurs de niveau ${bas.niveau} donnent ${dec(score(bas.poids, nombre), 2)} : plus qu'un seul facteur de niveau ${haut.niveau}, qui donne ${fr(haut.poids)}.`),
      );
    }
  });
  poser({ plafonds: niveaux.map((n) => `${dec(plafond(n.poids), 2)} pour le niveau ${n.niveau}`).join(", ") });
}

export function remplirPoids(tables, tarifs) {
  matriceActes(tables);
  matriceFamilles(tables);
  listeCma(tables);
  rapportsTarifs(tables, tarifs);
  matriceRangs(tables);
  cumul(tables, tarifs);
}
