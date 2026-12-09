// Extraction : compte rendu -> faits, par un appel à l'API Mistral.
// Le modèle relève ce qui est écrit. Il ne classe pas, ne calcule pas et ne produit aucun acte :
// les actes viennent du formulaire (source structurée), le modèle se borne à les rattacher.
// Le schéma et la consigne sont construits depuis les tables, seule liste des catégories et des mesures.

const URL_MISTRAL = "https://api.mistral.ai/v1/chat/completions";
export const SEUIL_CONFIANCE = 0.7;

// Le mode strict de l'API veut, à chaque niveau, tous les champs requis et aucun champ en plus.
const objet = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const liste = (items) => ({ type: "array", items });
const choix = (valeurs) => ({ type: "string", enum: valeurs });
const texte = { type: "string" };
const nombre = { type: "number" };

const categoriesDuTexte = (tables) =>
  Object.keys(tables.ressources).filter((c) => tables.ressources[c].source === "texte");

export function schemaFaits(tables) {
  const unites = [...new Set(Object.values(tables.mesures).flatMap((m) => Object.keys(m.unites)))];
  return objet({
    patient: objet({ age: { type: "integer" }, sexe: choix(["M", "F"]), preuve: texte }),
    problemes: liste(
      objet({
        id: texte,
        libelle: texte,
        cim10: texte,
        type: choix(tables.types_probleme),
        motif_admission: { type: "boolean" },
        preuve: texte,
        confiance: nombre,
      }),
    ),
    ressources: liste(
      objet({ categorie: choix(categoriesDuTexte(tables)), quantite: nombre, probleme: texte, preuve: texte }),
    ),
    mesures: liste(
      objet({ nom: choix(Object.keys(tables.mesures)), valeur: nombre, unite: choix(unites), preuve: texte }),
    ),
    liens_actes: liste(objet({ acte: texte, probleme: texte })),
  });
}

export function consigne(tables) {
  const ressources = categoriesDuTexte(tables)
    .map((c) => `- ${c} : ${tables.ressources[c].libelle}, quantité en ${tables.ressources[c].unite}s`)
    .join("\n");
  const mesures = Object.entries(tables.mesures)
    .map(([nom, m]) => `- ${nom} : ${m.libelle}. Unités admises : ${Object.keys(m.unites).join(", ")}`)
    .join("\n");

  return `Tu relèves des faits dans un compte rendu d'hospitalisation rédigé en français.
Tu ne classes pas le séjour, tu ne calcules rien, tu n'interprètes pas : tu relèves ce qui est écrit.

PATIENT
- age : en années révolues, 0 avant un an. sexe : M ou F.

PROBLEMES
- Un élément par problème de santé pris en charge pendant le séjour, c'est-à-dire diagnostiqué, traité ou surveillé.
- Un antécédent sans prise en charge pendant le séjour n'est pas un problème.
- id : p1, p2, p3, dans l'ordre du texte.
- cim10 : le code CIM-10 le plus précis que le texte permet, au format A00.0. Code la maladie elle-même plutôt qu'un code Z quand elle est connue.
- type : "diagnostic" si le séjour a servi à établir le diagnostic, "traitement" si l'affection a été traitée, "surveillance" si elle a seulement été suivie.
- motif_admission : true pour un problème et un seul, celui qui a motivé l'entrée. Quand le séjour a trouvé la cause du symptôme d'entrée, c'est la cause qui porte le motif, pas le symptôme.
- confiance : entre 0 et 1.

RESSOURCES
- Uniquement les catégories ci-dessous. Chacune est rattachée par "probleme" à l'id du problème qu'elle sert.
${ressources}
- Ne relève aucun acte (chirurgie, endoscopie, imagerie, anesthésie) : les actes sont fournis à part.

MESURES
- Uniquement les noms ci-dessous, et seulement si la valeur est écrite en chiffres dans le texte.
- N'estime rien et ne convertis rien : recopie la valeur et choisis l'unité écrite dans le texte.
- Une mesure au plus par nom.
- Pour une mesure « 1 = oui » : valeur 1 et unité oui_non, seulement si le fait est affirmé dans le texte.
${mesures}

LIENS_ACTES
- Pour chaque acte de la liste ACTES, l'id du problème qu'il traite ou explore. N'ajoute aucun acte.

PREUVE
- Chaque preuve est un extrait recopié mot pour mot du compte rendu, de 200 caractères au plus, sans points de suspension.`;
}

function messageSejour(crh, actes) {
  const lignes = actes.map((a) => `- ${a.id} : ${a.ccam} ${a.libelle}`.trimEnd());
  return `ACTES (source structurée)\n${lignes.join("\n") || "aucun"}\n\nCOMPTE RENDU\n${crh}`;
}

// Les cinq parties de la réponse, dans l'ordre du schéma : le mode strict les écrit dans cet ordre.
const PARTIES = ["patient", "problemes", "ressources", "mesures", "liens_actes"];

// Part de la réponse déjà reçue, entre 0 et 1, d'après les parties du JSON ouvertes jusqu'ici.
// Une partie compte quand la suivante a commencé : la dernière ouverte est encore en cours.
export function avancementJson(texte) {
  const ouvertes = PARTIES.filter((partie) => texte.includes(`"${partie}"`)).length;
  return Math.max(0, ouvertes - 1) / PARTIES.length;
}

// Découpe le flux SSE reçu jusqu'ici en données d'événements. La fin du tampon,
// peut-être incomplète, est rendue dans "reste" pour être complétée au morceau suivant.
export function decouperSse(tampon) {
  const blocs = tampon.replace(/\r\n/g, "\n").split("\n\n");
  const reste = blocs.pop();
  const donnees = blocs
    .map((bloc) =>
      bloc
        .split("\n")
        .filter((ligne) => ligne.startsWith("data:"))
        .map((ligne) => ligne.slice(5).trimStart())
        .join("\n"),
    )
    .filter(Boolean);
  return { donnees, reste };
}

// Selon le modèle, le contenu est une chaîne ou une liste de morceaux dont certains sont du texte.
const texteDe = (contenu) =>
  typeof contenu === "string" ? contenu : (contenu ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");

// Appelle Mistral en flux et renvoie les faits tels que le modèle les a relevés.
// suivre(evenement) reçoit les étapes réelles de l'appel :
//   { etape: "contexte" | "connexion" | "generation" | "validation" }
//   { etape: "flux", texte, morceaux } à chaque morceau de texte reçu
//   { usage } quand l'API donne le compte des jetons
// signal interrompt l'appel : annulation ou délai dépassé.
export async function extraireFaits({ crh, actes, cle, modele, tables, signal, suivre = () => {} }) {
  suivre({ etape: "contexte" });
  const corps = JSON.stringify({
    model: modele,
    temperature: 0,
    stream: true,
    messages: [
      { role: "system", content: consigne(tables) },
      { role: "user", content: messageSejour(crh, actes) },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "faits", strict: true, schema: schemaFaits(tables) },
    },
  });

  suivre({ etape: "connexion" });
  const reponse = await fetch(URL_MISTRAL, {
    method: "POST",
    // Ces deux en-têtes seulement : en appel direct depuis un navigateur, l'API refuse tout autre en-tête.
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: corps,
    signal,
  });
  if (!reponse.ok) {
    const erreur = (await reponse.text()).slice(0, 300);
    throw new Error(`Mistral a répondu ${reponse.status}. ${erreur}`);
  }

  suivre({ etape: "generation" });
  const lecteur = reponse.body.pipeThrough(new TextDecoderStream()).getReader();
  let tampon = "";
  let texte = "";
  let morceaux = 0;
  let fin = null;
  for (;;) {
    const { value, done } = await lecteur.read();
    if (done) break;
    const { donnees, reste } = decouperSse(tampon + value);
    tampon = reste;
    for (const donnee of donnees) {
      if (donnee === "[DONE]") continue;
      const evenement = JSON.parse(donnee);
      if (evenement.usage) suivre({ usage: evenement.usage });
      const choix = evenement.choices?.[0];
      if (!choix) continue;
      fin = choix.finish_reason ?? fin;
      const morceau = texteDe(choix.delta?.content);
      if (!morceau) continue;
      texte += morceau;
      morceaux += 1;
      suivre({ etape: "flux", texte, morceaux });
    }
  }

  suivre({ etape: "validation" });
  if (fin === "length") throw new Error("Réponse tronquée : le modèle a atteint sa limite de longueur.");
  if (!texte) throw new Error("Réponse vide.");
  try {
    return JSON.parse(texte);
  } catch (erreur) {
    throw new Error(`La réponse n'est pas un JSON lisible. ${erreur.message}`);
  }
}

// Réunit les faits du modèle et les actes du formulaire en un séjour, l'entrée du groupeur.
export function assemblerSejour(faits, actes) {
  const lien = new Map(faits.liens_actes.map((l) => [l.acte, l.probleme]));
  const ressourcesActes = actes.map((a) => ({
    categorie: a.nature,
    quantite: 1,
    probleme: lien.get(a.id) ?? null,
    libelle: `${a.ccam} ${a.libelle}`.trim(),
    source: "structurée",
  }));
  return {
    patient: faits.patient,
    problemes: faits.problemes,
    ressources: [...ressourcesActes, ...faits.ressources.map((r) => ({ ...r, source: "texte" }))],
    mesures: faits.mesures,
  };
}

// Compare à la casse, aux espaces, aux apostrophes et aux variantes Unicode près (µ et μ, ² et 2).
const aplatir = (t) => t.normalize("NFKC").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();

// Noms des faits dont la preuve ne se retrouve pas mot pour mot dans le compte rendu.
export function preuvesIntrouvables(sejour, crh) {
  const source = aplatir(crh);
  const faits = [
    { nom: "patient", preuve: sejour.patient.preuve },
    ...sejour.problemes.map((p) => ({ nom: `${p.id} ${p.libelle}`, preuve: p.preuve })),
    ...sejour.ressources.filter((r) => r.source === "texte").map((r) => ({ nom: r.categorie, preuve: r.preuve })),
    ...sejour.mesures.map((m) => ({ nom: m.nom, preuve: m.preuve })),
  ];
  const retrouvee = (preuve) =>
    typeof preuve === "string" && aplatir(preuve) !== "" && source.includes(aplatir(preuve));
  return faits.filter((f) => !retrouvee(f.preuve)).map((f) => f.nom);
}

// Problèmes que le modèle a relevés avec une confiance sous le seuil : à relire avant de grouper.
export function problemesPeuSurs(sejour) {
  return sejour.problemes.filter((p) => p.confiance < SEUIL_CONFIANCE).map((p) => `${p.id} ${p.libelle}`);
}
