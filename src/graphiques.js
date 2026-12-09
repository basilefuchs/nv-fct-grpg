// Graphiques de la notice : trois tracés SVG, sans bibliothèque.
// Rien du groupeur ici : chaque fonction reçoit ses nombres et ses textes déjà prêts.
// Les couleurs viennent de style.css, par classe : la politique de sécurité interdit le style en ligne.

const LARGEUR = 640;

function svg(balise, attributs = {}, texte = "") {
  const noeud = document.createElementNS("http://www.w3.org/2000/svg", balise);
  for (const [nom, valeur] of Object.entries(attributs)) noeud.setAttribute(nom, valeur);
  noeud.textContent = texte;
  return noeud;
}

// Pose le dessin dans la figure, dans un cadre qui défile s'il est plus large que la page.
function dessin(figure, hauteur, description) {
  const racine = svg("svg", { class: "graphe", viewBox: `0 0 ${LARGEUR} ${hauteur}`, role: "img", "aria-label": description });
  const cadre = document.createElement("div");
  cadre.className = "defilant";
  cadre.append(racine);
  figure.append(cadre);
  return racine;
}

// Bulle d'une figure. Renvoie de quoi attacher un texte à une cible : il s'affiche près du pointeur.
function bulle(figure) {
  const boite = document.createElement("div");
  boite.className = "bulle";
  boite.hidden = true;
  figure.append(boite);
  return (cible, texte) => {
    const montrer = (evenement) => {
      boite.textContent = texte;
      boite.hidden = false;
      const cadre = figure.getBoundingClientRect();
      const demi = boite.offsetWidth / 2;
      const x = Math.min(Math.max(evenement.clientX - cadre.left, demi), cadre.width - demi);
      boite.style.left = `${x}px`;
      boite.style.top = `${evenement.clientY - cadre.top}px`;
    };
    cible.addEventListener("pointermove", montrer);
    cible.addEventListener("pointerdown", montrer);
    // Au toucher, pointerleave suit aussitôt le contact : la bulle reste jusqu'au toucher suivant.
    cible.addEventListener("pointerleave", (evenement) => {
      if (evenement.pointerType === "mouse") boite.hidden = true;
    });
  };
}

// Plus petit pas rond qui gradue l'axe en `nombre` intervalles au plus.
const pasRond = (maximum, nombre) => [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((p) => maximum / p <= nombre);
const graduer = (maximum, nombre) => {
  const pas = pasRond(maximum, nombre);
  return Array.from({ length: Math.ceil(maximum / pas) + 1 }, (_, i) => i * pas);
};

// Barre verticale posée sur la ligne de base, arrondie à son sommet seulement.
function colonne(x, base, largeur, hauteur) {
  const r = Math.min(4, hauteur, largeur / 2);
  const haut = base - hauteur;
  return `M${x},${base}V${haut + r}Q${x},${haut} ${x + r},${haut}H${x + largeur - r}Q${x + largeur},${haut} ${x + largeur},${haut + r}V${base}Z`;
}

// Barre horizontale partant de la gauche, arrondie à son extrémité seulement.
function bande(gauche, y, longueur, epaisseur) {
  const r = Math.min(4, longueur, epaisseur / 2);
  const bout = gauche + longueur;
  return `M${gauche},${y}H${bout - r}Q${bout},${y} ${bout},${y + r}V${y + epaisseur - r}Q${bout},${y + epaisseur} ${bout - r},${y + epaisseur}H${gauche}Z`;
}

// Histogrammes empilés : même axe horizontal, même échelle verticale.
// Les classes partent de `min` et ont toutes la largeur `pas`.
// panneaux : [{ titre, classe, effectifs, repere: { valeur, texte }, note, bulles }], une bulle par classe.
export function histogrammes(figure, { description, min, pas, graduations, axe, panneaux }) {
  const gauche = 40;
  const droite = 20;
  const entete = 24;
  const haut = 96;
  const ecart = 14;
  const bas = 44;
  const racine = dessin(figure, panneaux.length * (entete + haut + ecart) + bas, description);
  const attacher = bulle(figure);

  const max = min + pas * panneaux[0].effectifs.length;
  const x = (valeur) => gauche + ((valeur - min) / (max - min)) * (LARGEUR - gauche - droite);
  const lignes = graduer(Math.max(...panneaux.flatMap((p) => p.effectifs)), 3);
  const hauteurDe = (effectif) => (effectif / lignes.at(-1)) * haut;
  const largeur = x(min + pas) - x(min);

  panneaux.forEach((panneau, rang) => {
    const sommet = rang * (entete + haut + ecart) + entete;
    const base = sommet + haut;
    racine.append(svg("text", { x: 0, y: sommet - 9, class: "fort" }, panneau.titre));

    for (const effectif of lignes) {
      const y = base - hauteurDe(effectif);
      racine.append(svg("line", { x1: gauche, x2: LARGEUR - droite, y1: y, y2: y, class: effectif === 0 ? "base" : "grille" }));
      racine.append(svg("text", { x: gauche - 6, y: y + 4, "text-anchor": "end" }, effectif));
    }

    panneau.effectifs.forEach((effectif, i) => {
      const bord = x(min + i * pas);
      if (effectif > 0) {
        racine.append(svg("path", { d: colonne(bord + 1, base, largeur - 2, hauteurDe(effectif)), class: `barre ${panneau.classe}` }));
      }
    });

    const xRepere = x(panneau.repere.valeur);
    racine.append(svg("line", { x1: xRepere, x2: xRepere, y1: sommet - 6, y2: base, class: "repere" }));
    racine.append(svg("text", { x: xRepere + 6, y: sommet - 9, class: "encre" }, panneau.repere.texte));
    racine.append(svg("text", { x: LARGEUR - droite, y: sommet + 12, "text-anchor": "end", class: "sur" }, panneau.note));

    // Les cibles couvrent toute la hauteur du panneau : une barre basse reste facile à survoler.
    panneau.effectifs.forEach((_, i) => {
      const cible = svg("rect", { x: x(min + i * pas), y: sommet, width: largeur, height: haut, class: "cible" });
      attacher(cible, panneau.bulles[i]);
      racine.append(cible);
    });
  });

  const pied = panneaux.length * (entete + haut + ecart) - ecart;
  for (const { valeur, texte } of graduations) {
    racine.append(svg("text", { x: x(valeur), y: pied + 16, "text-anchor": "middle" }, texte));
  }
  racine.append(svg("text", { x: (gauche + LARGEUR - droite) / 2, y: pied + 36, "text-anchor": "middle" }, axe));
}

// Courbes sur un axe commun, nommées à leur extrémité.
// series : [{ nom, classe, valeurs }], une valeur par abscisse.
// reperes : [{ valeur, texte }], des lignes horizontales nommées dans la marge de droite.
// bulles : un texte par abscisse.
export function courbes(figure, { description, abscisses, axe, series, reperes, bulles }) {
  const gauche = 40;
  const droite = 160;
  const haut = 14;
  const hauteur = 250;
  const racine = dessin(figure, haut + hauteur + 44, description);
  const attacher = bulle(figure);

  const base = haut + hauteur;
  const pas = (LARGEUR - gauche - droite) / abscisses.length;
  const x = (i) => gauche + (i + 0.5) * pas;
  const lignes = graduer(Math.max(...series.flatMap((s) => s.valeurs)), 5);
  const y = (valeur) => base - (valeur / lignes.at(-1)) * hauteur;

  for (const valeur of lignes) {
    racine.append(svg("line", { x1: gauche, x2: LARGEUR - droite, y1: y(valeur), y2: y(valeur), class: valeur === 0 ? "base" : "grille" }));
    racine.append(svg("text", { x: gauche - 6, y: y(valeur) + 4, "text-anchor": "end" }, valeur));
  }
  abscisses.forEach((abscisse, i) => {
    racine.append(svg("text", { x: x(i), y: base + 16, "text-anchor": "middle" }, abscisse));
  });
  racine.append(svg("text", { x: (gauche + LARGEUR - droite) / 2, y: base + 36, "text-anchor": "middle" }, axe));

  for (const repere of reperes) {
    racine.append(svg("line", { x1: gauche, x2: LARGEUR - droite, y1: y(repere.valeur), y2: y(repere.valeur), class: "repere fin" }));
    racine.append(svg("text", { x: LARGEUR - droite + 6, y: y(repere.valeur) + 4 }, repere.texte));
  }

  for (const serie of series) {
    const trace = serie.valeurs.map((valeur, i) => `${i ? "L" : "M"}${x(i)},${y(valeur)}`).join("");
    racine.append(svg("path", { d: trace, class: `trait ${serie.classe}` }));
    serie.valeurs.forEach((valeur, i) => {
      racine.append(svg("circle", { cx: x(i), cy: y(valeur), r: 4, class: `point ${serie.classe}` }));
    });
    racine.append(svg("text", { x: LARGEUR - droite + 6, y: y(serie.valeurs.at(-1)) + 4, class: "fort" }, serie.nom));
  }

  // Une cible par abscisse, sur toute la hauteur : elle porte le trait vertical du survol.
  abscisses.forEach((_, i) => {
    const groupe = svg("g", { class: "tranche" });
    groupe.append(svg("line", { x1: x(i), x2: x(i), y1: haut, y2: base, class: "reticule" }));
    const cible = svg("rect", { x: x(i) - pas / 2, y: haut, width: pas, height: hauteur, class: "cible" });
    attacher(cible, bulles[i]);
    groupe.append(cible);
    racine.append(groupe);
  });
}

// Barres horizontales, une par ligne, sur un axe commun.
// lignes : [{ nom, classe, valeur, etiquette, bulle, groupe }]. `groupe` ouvre un nouveau groupe, avec un écart au-dessus.
export function barres(figure, { description, axe, lignes }) {
  const gauche = 150;
  const droite = 110;
  const rangee = 24;
  const epaisseur = 14;
  const ecart = 10;
  const sommets = [];
  let curseur = 4;
  for (const ligne of lignes) {
    if (ligne.groupe && sommets.length) curseur += ecart;
    sommets.push(curseur);
    curseur += rangee;
  }
  const racine = dessin(figure, curseur + 44, description);
  const attacher = bulle(figure);

  const graduations = graduer(Math.max(...lignes.map((l) => l.valeur)), 4);
  const x = (valeur) => gauche + (valeur / graduations.at(-1)) * (LARGEUR - gauche - droite);

  for (const valeur of graduations) {
    racine.append(svg("line", { x1: x(valeur), x2: x(valeur), y1: 0, y2: curseur, class: valeur === 0 ? "base" : "grille" }));
    racine.append(svg("text", { x: x(valeur), y: curseur + 16, "text-anchor": "middle" }, valeur.toLocaleString("fr-FR")));
  }
  racine.append(svg("text", { x: (gauche + x(graduations.at(-1))) / 2, y: curseur + 36, "text-anchor": "middle" }, axe));

  lignes.forEach((ligne, i) => {
    const y = sommets[i] + (rangee - epaisseur) / 2;
    racine.append(svg("text", { x: gauche - 8, y: y + 11, "text-anchor": "end", class: ligne.groupe ? "fort" : "" }, ligne.nom));
    racine.append(svg("path", { d: bande(gauche, y, x(ligne.valeur) - gauche, epaisseur), class: `barre ${ligne.classe}` }));
    racine.append(svg("text", { x: x(ligne.valeur) + 6, y: y + 11, class: "encre sur" }, ligne.etiquette));
    const cible = svg("rect", { x: 0, y: sommets[i], width: LARGEUR, height: rangee, class: "cible" });
    attacher(cible, ligne.bulle);
    racine.append(cible);
  });
}
