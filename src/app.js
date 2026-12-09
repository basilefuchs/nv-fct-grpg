// Page de test : relie les champs de la page à l'extraction, au groupeur et à PARHAF.
// Aucune règle de groupage ici. Tout texte reçu (compte rendu, réponse du modèle, corpus)
// est posé avec textContent : il n'est jamais interprété comme du HTML.

import { grouper } from "./groupeur.js";
import {
  SEUIL_CONFIANCE,
  assemblerSejour,
  extraireFaits,
  preuvesIntrouvables,
  problemesPeuSurs,
} from "./extraction.js";
import { tirerCrhParhaf } from "./parhaf.js";
import { chercherActes, indexerCcam } from "./ccam.js";
import { creerSuivi } from "./suivi.js";

const $ = (id) => document.getElementById(id);
// Au-delà, le relevé est abandonné.
const DELAI_RELEVE_MS = 180_000;
const fr = (nombre) => String(nombre).replace(".", ",");
// Les tables du groupeur : celles du démonstrateur et le référentiel officiel des CMA.
const tables = await (await fetch("tables.json")).json();
tables.referentielCma = await (await fetch("referentiels/cma_exclusions.json")).json();

function el(balise, texte = "", classe = "") {
  const noeud = document.createElement(balise);
  noeud.textContent = texte;
  if (classe) noeud.className = classe;
  return noeud;
}

// niveau : "" (information), "alerte" ou "erreur".
function dire(id, message, niveau = "") {
  $(id).textContent = message;
  $(id).className = `etat ${niveau}`.trim();
}

// ---------- Actes ----------

function ajouterActe({ ccam = "", libelle = "", nature = "" } = {}) {
  const ligne = $("modele-acte").content.firstElementChild.cloneNode(true);
  ligne.querySelector(".acte-ccam").value = ccam;
  ligne.querySelector(".acte-libelle").value = libelle;
  ligne.querySelector(".acte-nature").value = nature;
  ligne.querySelector(".acte-retirer").addEventListener("click", () => ligne.remove());
  $("actes").append(ligne);
}

function remplacerActes(actes) {
  $("actes").replaceChildren();
  actes.forEach(ajouterActe);
}

function lireActes() {
  return [...$("actes").children].map((ligne, i) => ({
    id: `a${i + 1}`,
    ccam: ligne.querySelector(".acte-ccam").value.trim().toUpperCase(),
    libelle: ligne.querySelector(".acte-libelle").value.trim(),
    nature: ligne.querySelector(".acte-nature").value,
  }));
}

// ---------- Actes : recherche dans la CCAM ----------

// La liste des actes est lue au premier usage de la recherche, pas à l'ouverture de la page.
let indexCcam = null;
async function chargerCcam() {
  indexCcam ??= fetch("referentiels/ccam.json")
    .then((reponse) => reponse.json())
    .then(indexerCcam);
  return indexCcam;
}

async function rechercherCcam() {
  const recherche = $("ccam-recherche").value;
  let index;
  try {
    index = await chargerCcam();
  } catch (erreur) {
    indexCcam = null;
    return dire("etat-ccam", `Liste des actes illisible. ${erreur.message}`, "erreur");
  }
  if (recherche !== $("ccam-recherche").value) return; // une frappe plus récente a pris le relais
  const resultats = chercherActes(index, recherche);
  $("ccam-resultats").replaceChildren(
    ...resultats.map(({ code, libelle }) => {
      const option = el("option", `${code} ${libelle}`);
      option.value = code;
      option.dataset.libelle = libelle;
      return option;
    }),
  );
  if (resultats.length) $("ccam-resultats").selectedIndex = 0;
  const plafond = resultats.length === 50 ? " Les 50 premiers : précisez la recherche." : "";
  dire("etat-ccam", recherche.trim() ? `${resultats.length} acte(s).${plafond}` : "");
}

function ajouterActeChoisi() {
  const option = $("ccam-resultats").selectedOptions[0];
  if (!option) return dire("etat-ccam", "Choisissez un acte dans la liste.", "erreur");
  ajouterActe({ ccam: option.value, libelle: option.dataset.libelle });
  dire("etat-ccam", `${option.value} ajouté. Choisissez sa nature.`);
}

// ---------- Étape 2 : charger un séjour ----------

async function chargerExemple() {
  let exemple;
  try {
    exemple = await (await fetch("exemples/hanche.json")).json();
  } catch (erreur) {
    return dire("etat-sejour", `Exemple illisible. ${erreur.message}`, "erreur");
  }
  $("crh").value = exemple.crh;
  remplacerActes(exemple.actes);
  $("faits").value = JSON.stringify(exemple.sejour, null, 2);
  montrerReference(null);
  dire("etat-sejour", `${exemple.titre}. ${exemple.origine}`);
  dire("etat-releve", "");
  lancerGroupage();
}

async function chargerParhaf() {
  dire("etat-sejour", "Tirage dans PARHAF…");
  $("tirer-parhaf").disabled = true;
  try {
    const { id, specialite, crh, scenario } = await tirerCrhParhaf();
    const actes = codesEtLibelles(scenario?.primary_procedure);
    $("crh").value = crh;
    remplacerActes(actes.map(({ code, libelle }) => ({ ccam: code, libelle })));
    $("faits").value = "";
    viderResultat();
    montrerReference(scenario);
    dire("etat-faits", "");
    dire("etat-releve", "");
    dire(
      "etat-sejour",
      `PARHAF ${id}, ${specialite}.${actes.length ? " Choisissez la nature de l'acte avant de relever les faits." : ""}`,
    );
  } catch (erreur) {
    dire("etat-sejour", `Tirage impossible. ${erreur.message}`, "erreur");
  } finally {
    $("tirer-parhaf").disabled = false;
  }
}

// Le scénario PARHAF donne tantôt un code, tantôt une liste de codes.
function codesEtLibelles(champ) {
  const codes = [champ?.code ?? []].flat();
  const libelles = [champ?.description ?? []].flat();
  return codes.map((code, i) => ({ code, libelle: libelles[i] ?? "" }));
}

function montrerReference(scenario) {
  $("reference").hidden = !scenario;
  if (!scenario) return;
  const enClair = (champ) =>
    codesEtLibelles(champ).map(({ code, libelle }) => `${code} ${libelle}`.trim()).join(", ") || "aucun";
  $("reference").textContent =
    `Scénario remis au rédacteur. Diagnostic principal : ${enClair(scenario.primary_diagnosis)}. ` +
    `Acte principal : ${enClair(scenario.primary_procedure)}.`;
}

// ---------- Étape 2, suite : relever les faits ----------

const suivi = creerSuivi($("suivi"));
let releveEnCours = null; // AbortController du relevé en cours

async function relever() {
  const cle = $("cle").value.trim();
  const crh = $("crh").value.trim();
  const actes = lireActes();
  if (!cle) return dire("etat-releve", "Collez d'abord votre clé Mistral à l'étape 1.", "erreur");
  if (!crh) return dire("etat-releve", "Collez un compte rendu, ou chargez-en un.", "erreur");
  if (actes.some((a) => !a.nature || !(a.ccam || a.libelle))) {
    return dire("etat-releve", "Donnez un code ou un libellé et une nature à chaque acte, ou retirez la ligne.", "erreur");
  }

  releveEnCours = new AbortController();
  const signal = AbortSignal.any([releveEnCours.signal, AbortSignal.timeout(DELAI_RELEVE_MS)]);
  suivi.demarrer();
  dire("etat-releve", "Mistral relève les faits…");
  $("relever").disabled = true;
  $("annuler").hidden = false;
  try {
    const faits = await extraireFaits({
      crh,
      actes,
      cle,
      modele: $("modele").value.trim(),
      tables,
      signal,
      suivre: (evenement) => {
        if (evenement.usage) suivi.usage(evenement.usage);
        else if (evenement.etape === "flux") suivi.flux(evenement.texte, evenement.morceaux);
        else suivi.etape(evenement.etape);
      },
    });
    $("faits").value = JSON.stringify(assemblerSejour(faits, actes), null, 2);
    suivi.etape("termine");
    dire("etat-releve", "Faits relevés.");
    lancerGroupage();
  } catch (erreur) {
    suivi.echouer();
    dire("etat-releve", messageEchec(erreur), "erreur");
  } finally {
    releveEnCours = null;
    $("relever").disabled = false;
    $("annuler").hidden = true;
  }
}

function messageEchec(erreur) {
  if (erreur.name === "AbortError") return "Relevé annulé.";
  if (erreur.name === "TimeoutError") {
    return `Relevé abandonné : pas de réponse complète en ${DELAI_RELEVE_MS / 1000} secondes.`;
  }
  // fetch lève TypeError quand la requête n'aboutit pas : réseau coupé ou appel bloqué.
  if (erreur instanceof TypeError) {
    return `L'appel à Mistral n'a pas abouti : réseau coupé ou requête bloquée par le navigateur. ${erreur.message}`;
  }
  return `Relevé impossible. ${erreur.message}`;
}

// ---------- Étape 3 : grouper ----------

function lancerGroupage() {
  let sejour;
  try {
    sejour = JSON.parse($("faits").value);
  } catch (erreur) {
    viderResultat();
    return dire("etat-faits", `Le JSON des faits ne se lit pas. ${erreur.message}`, "erreur");
  }
  const resultat = grouper(sejour, tables);
  afficher(resultat, sejour);
  $("titre-resultat").scrollIntoView();
  if (resultat.erreur) {
    return dire("etat-faits", "Groupage refusé. Corrigez les faits, puis groupez à nouveau.", "erreur");
  }

  const aRelire = [];
  const crh = $("crh").value;
  const sansPreuve = crh.trim() ? preuvesIntrouvables(sejour, crh) : [];
  if (sansPreuve.length) aRelire.push(`Preuve introuvable dans le compte rendu : ${sansPreuve.join(", ")}.`);
  const peuSurs = problemesPeuSurs(sejour);
  if (peuSurs.length) aRelire.push(`Confiance sous ${fr(SEUIL_CONFIANCE)} : ${peuSurs.join(", ")}.`);
  if (aRelire.length) return dire("etat-faits", `Groupé. À relire : ${aRelire.join(" ")}`, "alerte");
  dire("etat-faits", "Groupé.");
}

// ---------- Étape 4 : afficher ----------

function viderResultat() {
  $("resultat").replaceChildren(el("p", "Le résultat s'affichera ici après le groupage.", "aide"));
}

function afficher(resultat, sejour) {
  const zone = $("resultat");
  zone.replaceChildren();

  if (resultat.erreur) {
    zone.append(el("p", `Refus à l'étape « ${resultat.erreur.etape} » : ${resultat.erreur.message}.`, "refus"));
    zone.append(blocTrace(resultat.trace));
    return;
  }

  const { principal, domaine, type, racine, severite, couts } = resultat;
  const probleme = (id) => sejour.problemes.find((p) => p.id === id);

  const verdict = el("div", "", "verdict");
  verdict.append(el("p", racine.code, "tampon"));
  const resume = el("div");
  resume.append(el("p", racine.libelle, "racine-libelle"));
  resume.append(el("p", `Sévérité ${fr(severite.score)}`, "score"));
  resume.append(el("p", `Domaine ${domaine.code}, ${domaine.libelle}. Type ${type.libelle}.`, "aide"));
  verdict.append(resume);
  zone.append(verdict);

  zone.append(el("h3", "Problème principal"));
  zone.append(el("p", `${principal.id} ${principal.libelle}, ${principal.cim10}, ${principal.type}.`));
  zone.append(citation(probleme(principal.id)?.preuve));
  zone.append(el("p", "Poids des actes classants rattachés à chaque problème. Le motif d'admission est retenu, sauf si un autre problème en porte de plus lourds.", "aide"));
  zone.append(
    liste(
      couts.map((c) => ({
        titre: `${c.id} ${c.libelle}`,
        detail: c.id === principal.id ? "retenu comme problème principal" : "",
        valeur: fr(c.cout),
      })),
    ),
  );

  zone.append(el("h3", "Facteurs de sévérité"));
  if (severite.facteurs.length === 0) {
    zone.append(el("p", "Aucun facteur objectivé par les mesures.", "aide"));
  } else {
    zone.append(el("p", "Poids du niveau × coefficient d'amortissement = contribution au score.", "aide"));
    zone.append(
      liste(
        severite.facteurs.map((f) => ({
          titre: f.libelle,
          detail: `${f.detail}. Niveau ${f.niveau} (${f.origine}). Critère : ${f.reference}.`,
          valeur: `${fr(f.poids)} × ${fr(f.coefficient)} = ${fr(f.contribution)}`,
        })),
      ),
    );
  }
  for (const f of severite.exclus) {
    zone.append(el("p", `Non ajouté, car de la même famille que le problème principal : ${f.libelle} (${f.detail}).`, "aide"));
  }

  if (severite.autresProblemes.length > 0) {
    zone.append(el("h3", "Autres problèmes du compte rendu"));
    const lignes = severite.autresProblemes.map((p) => {
      const ligne = el("li");
      ligne.append(el("span", `${p.id} ${p.libelle}, ${p.cim10}`, "titre"));
      const compte = p.statut === "objectivé" || p.statut === "retenu par défaut";
      ligne.append(el("span", p.statut, `statut ${compte ? "oui" : "non"}`));
      if (p.detail) ligne.append(el("span", p.detail, "detail"));
      ligne.append(citation(probleme(p.id)?.preuve));
      return ligne;
    });
    const ul = el("ul", "", "problemes");
    ul.append(...lignes);
    zone.append(ul);
  }

  zone.append(el("h3", "Trace"));
  zone.append(blocTrace(resultat.trace));

  const brut = el("details");
  brut.append(el("summary", "Résultat brut"));
  brut.append(el("pre", JSON.stringify(resultat, null, 2), "code"));
  zone.append(brut);
}

// Extrait du compte rendu, surligné comme le ferait un codeur.
function citation(preuve) {
  if (!preuve) return el("p", "Pas d'extrait à l'appui.", "aide");
  const p = el("p", "", "citation");
  p.append(el("mark", preuve));
  return p;
}

function liste(lignes) {
  const ul = el("ul", "", "lignes");
  for (const { titre, detail, valeur } of lignes) {
    const li = el("li");
    const gauche = el("div");
    gauche.append(el("span", titre, "titre"));
    if (detail) gauche.append(el("span", detail, "detail"));
    li.append(gauche, el("span", valeur, "valeur"));
    ul.append(li);
  }
  return ul;
}

function blocTrace(trace) {
  const ul = el("ul", "", "trace");
  for (const { etape, regle, detail } of trace) {
    const li = el("li");
    li.append(el("span", etape, "titre"), el("span", regle, "regle"), el("span", detail, "detail"));
    ul.append(li);
  }
  return ul;
}

// ---------- Branchements ----------

$("ajouter-acte").addEventListener("click", () => ajouterActe());
$("ccam-recherche").addEventListener("input", rechercherCcam);
$("ccam-ajouter").addEventListener("click", ajouterActeChoisi);
$("ccam-resultats").addEventListener("dblclick", ajouterActeChoisi);
$("charger-exemple").addEventListener("click", chargerExemple);
$("tirer-parhaf").addEventListener("click", chargerParhaf);
$("relever").addEventListener("click", relever);
$("annuler").addEventListener("click", () => releveEnCours?.abort());
$("grouper").addEventListener("click", lancerGroupage);
$("version-tables").textContent =
  `Tables ${tables.version}, liste des CMA du ${tables.referentielCma.millesime}. ${tables.avertissement}`;
