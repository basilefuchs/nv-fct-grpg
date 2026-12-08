// PARHAF : tire au hasard un compte rendu d'hospitalisation fictif du corpus publié par le
// projet PARTAGES (HealthDataHub/PARHAF sur Hugging Face, licences CC BY 4.0 et Etalab 2.0).
// Rien n'est copié dans ce dépôt : le texte est lu à la demande par l'API publique du corpus.

const URL_LIGNES =
  "https://datasets-server.huggingface.co/rows?dataset=HealthDataHub%2FPARHAF&config=default&split=train";
const TIRAGES = 5;
const LIGNES_PAR_TIRAGE = 5;

// Renvoie { id, specialite, crh, scenario }. Le scénario est la consigne remise au rédacteur :
// il porte le diagnostic principal et l'acte principal attendus, utiles comme référence.
export async function tirerCrhParhaf() {
  let total = 4254; // taille publiée du corpus, corrigée par la première réponse
  for (let tirage = 0; tirage < TIRAGES; tirage++) {
    const debut = Math.floor(Math.random() * total);
    const reponse = await fetch(`${URL_LIGNES}&offset=${debut}&length=${LIGNES_PAR_TIRAGE}`);
    if (!reponse.ok) throw new Error(`PARHAF a répondu ${reponse.status}`);
    const page = await reponse.json();
    total = page.num_rows_total ?? total;

    // Un patient a plusieurs documents, rangés en colonnes : documents.type[i] va avec documents.text[i].
    for (const { row } of page.rows) {
      const i = row.documents.type.indexOf("CRH");
      if (i !== -1) {
        return { id: row.id, specialite: row.specialty, crh: row.documents.text[i], scenario: row.suggested_scenario };
      }
    }
  }
  throw new Error(`Aucun compte rendu d'hospitalisation trouvé en ${TIRAGES} tirages`);
}
