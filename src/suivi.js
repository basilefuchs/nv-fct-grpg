// Suivi du relevé : étapes, barre d'avancement, temps écoulé, jetons et texte reçu.
// Il n'invente rien : chaque mise à jour vient d'un événement de l'appel (voir extraireFaits).

import { avancementJson } from "./extraction.js";

// Chaque étape ouvre la barre à un pourcentage fixe. Pendant la réception, la barre avance
// avec les parties du JSON reçues, de "flux" jusqu'à "validation".
const ETAPES = [
  { nom: "initialisation", libelle: "Initialisation de la requête", depart: 0 },
  { nom: "contexte", libelle: "Préparation du contexte", depart: 5 },
  { nom: "connexion", libelle: "Connexion à l'API Mistral", depart: 10 },
  { nom: "generation", libelle: "Génération de la réponse", depart: 15 },
  { nom: "flux", libelle: "Réception des jetons", depart: 20 },
  { nom: "validation", libelle: "Validation de la réponse", depart: 95 },
  { nom: "termine", libelle: "Terminé", depart: 100 },
];
const rang = (nom) => ETAPES.findIndex((e) => e.nom === nom);
const secondes = (ms) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

export function creerSuivi(zone) {
  const barre = zone.querySelector(".barre");
  const remplissage = zone.querySelector(".barre-remplie");
  const pourcent = zone.querySelector(".suivi-pourcent");
  const temps = zone.querySelector(".suivi-temps");
  const jetons = zone.querySelector(".suivi-jetons");
  const liste = zone.querySelector(".suivi-etapes");
  const texte = zone.querySelector(".suivi-texte");

  let debut = 0;
  let minuteur = null;
  let courante = -1;
  const atteintes = new Map(); // nom de l'étape -> temps écoulé quand elle a commencé

  const ecoule = () => performance.now() - debut;

  function dessinerEtapes(echec = false) {
    liste.replaceChildren(
      ...ETAPES.map((etape, i) => {
        const li = document.createElement("li");
        const finie = i < courante || (i === courante && etape.nom === "termine");
        const etat = finie ? "fait" : i === courante ? (echec ? "echec" : "en-cours") : "a-venir";
        li.className = etat;
        li.textContent = etape.libelle;
        if (atteintes.has(etape.nom)) {
          const heure = document.createElement("span");
          heure.className = "heure";
          heure.textContent = secondes(atteintes.get(etape.nom));
          li.append(heure);
        }
        return li;
      }),
    );
  }

  function avancer(valeur) {
    const arrondi = Math.round(valeur);
    remplissage.style.transform = `scaleX(${arrondi / 100})`;
    barre.setAttribute("aria-valuenow", arrondi);
    pourcent.textContent = `${arrondi} % (estimation)`;
  }

  function arreterMinuteur() {
    clearInterval(minuteur);
    temps.textContent = secondes(ecoule());
  }

  return {
    demarrer() {
      debut = performance.now();
      courante = -1;
      atteintes.clear();
      zone.hidden = false;
      zone.classList.remove("echoue");
      texte.textContent = "";
      jetons.textContent = "";
      clearInterval(minuteur);
      minuteur = setInterval(() => (temps.textContent = secondes(ecoule())), 100);
      this.etape("initialisation");
    },

    etape(nom) {
      if (rang(nom) === courante) return;
      courante = rang(nom);
      atteintes.set(nom, ecoule());
      avancer(ETAPES[courante].depart);
      dessinerEtapes();
      if (nom === "termine") arreterMinuteur();
    },

    // Texte reçu jusqu'ici : la barre avance entre le départ de "flux" et celui de "validation".
    flux(recu, morceaux) {
      this.etape("flux");
      const [de, a] = [ETAPES[rang("flux")].depart, ETAPES[rang("validation")].depart];
      avancer(de + (a - de) * avancementJson(recu));
      texte.textContent = recu;
      texte.scrollTop = texte.scrollHeight;
      jetons.textContent = `${morceaux} morceau${morceaux > 1 ? "x" : ""} reçu${morceaux > 1 ? "s" : ""}`;
    },

    usage({ prompt_tokens, completion_tokens }) {
      jetons.textContent = `${prompt_tokens} jetons envoyés, ${completion_tokens} jetons reçus`;
    },

    echouer() {
      arreterMinuteur();
      zone.classList.add("echoue");
      dessinerEtapes(true);
    },
  };
}
