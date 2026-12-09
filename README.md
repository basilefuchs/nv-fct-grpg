# nv-fct-grpg

Démonstrateur d'une nouvelle fonction de groupage : un compte rendu d'hospitalisation entre, un modèle de langue en relève des faits vérifiables, un groupeur déterministe les classe et dit pourquoi.

> **Données fictives uniquement.** Le texte collé dans la page part chez Mistral : n'y mettez jamais un vrai dossier patient. Les tables et les poids sont fictifs, sans valeur tarifaire ni médicale.

## Essayer

La page est faite pour GitHub Pages. Pour l'activer : Settings → Pages → Deploy from a branch → `main`, dossier `/ (root)`. Elle est alors servie par défaut à `https://basilefuchs.github.io/nv-fct-grpg/`.

- **Sans clé** : « Charger l'exemple intégré » remplit le compte rendu, l'acte et les faits, puis groupe.
- **Avec une clé Mistral** : collez un compte rendu fictif, ou tirez-en un dans PARHAF, saisissez les actes, puis « Relever les faits avec Mistral ».
- Les faits s'affichent en JSON. Modifiez-les et groupez à nouveau pour voir ce que chaque fait change.

## Principe

| Étape | Qui | Ce qu'elle fait |
|---|---|---|
| Relevé | Mistral | Relève des faits, chacun avec un extrait du texte à l'appui. Ne classe pas, ne calcule pas, ne produit aucun acte. |
| Relecture | La personne | Corrige les faits dans la page. |
| Groupage | `grouper(sejour, tables)` | Fonction pure : mêmes faits et mêmes tables, même sortie. |

Les actes ne viennent jamais du texte. Ils sont saisis à part, comme le ferait une source structurée, et le modèle se borne à les rattacher à un problème.

## Les six étapes du groupeur

1. **Contrôle.** Forme des codes, catégories et unités connues, un motif d'admission et un seul. Sinon, refus motivé.
2. **Problème principal.** C'est le motif d'admission, sauf si un autre problème porte des actes classants plus lourds.
3. **Domaine.** Le chapitre CIM-10 du problème principal.
4. **Type.** Chirurgical, interventionnel ou médical, selon les actes classants rattachés au problème principal.
5. **Racine.** Domaine + type + catégorie CIM-10, par exemple `19C-S72`.
6. **Sévérité.** Deux voies pour qu'un problème pèse. Si sa famille a un critère, les mesures doivent l'objectiver : la mention ne suffit pas. Sinon, la règle par défaut s'applique : le problème compte au niveau de son code dans la liste officielle des CMA, sauf si le problème principal l'exclut. Chaque facteur porte un niveau de 2 à 4, qui donne son poids. Le score est la somme des poids triés par ordre décroissant, chacun amorti de 0,86 par rang.

La sortie porte la trace de chaque étape : règle appliquée et faits utilisés.

## Critères de sévérité

Le critère de chaque famille est déclaré dans `tables.json`, sous l'une de trois formes :

- **des paliers sur une mesure** : une mesure, un sens, des seuils. Le stade est le nombre de paliers franchis ;
- **un fait affirmé** : une mesure oui/non ;
- **un calcul** : une fonction de `src/criteres.js`, pour les scores composites.

Ajouter un seuil simple, c'est ajouter une entrée à la table, sans toucher au code.

| Famille | Critère | Niveau | Origine du niveau |
|---|---|---|---|
| Hyponatrémie | natrémie < 120 mmol/L | 3 | CMA E87.10 |
| Hypernatrémie | natrémie > 150 mmol/L | 3 | CMA E87.00 |
| Hyperkaliémie | kaliémie > 6,5 mmol/L | 2 | CMA E87.50 |
| Hypokaliémie | kaliémie < 2,5 mmol/L | 2 | CMA E87.60 |
| Hypercalcémie | calcémie > 3 mmol/L | 3 | CMA E83.50 |
| Hypocalcémie | calcémie < 1,5 mmol/L | 2 | CMA E83.51 |
| Obésité | IMC ≥ 40, puis ≥ 50 | 2, puis 3 | CMA E66.06 et E66.07 |
| Escarre | stades I à IV | 2, 3, 4, 4 | CMA L89.0 à L89.3 |
| Dénutrition | calcul HAS : modérée, sévère | 3, 3 | CMA E44.0 et E43 |
| Insuffisance rénale aiguë | calcul KDIGO : stades 1 à 3 | 2, 3, 4 | choix v0 |
| Anémie sévère | hémoglobine < 8 g/dL | 2 | choix v0 |
| État de choc | amines vasopressives | 3 | choix v0 |
| Détresse respiratoire | ventilation invasive | 3 | choix v0 |
| Âge | 80 ans et plus | 2 | choix v0 |

**Origine « CMA ».** Le libellé officiel du code porte lui-même le seuil ou le stade, et le niveau est celui de la liste des CMA de l'ATIH (Manuel des GHM, version 2026). Un test relit chaque niveau et chaque seuil dans `tests/cma_extrait.json`, extrait de cette liste.

**Origine « choix v0 ».** Aucun code ne porte le critère : le niveau est un choix de ce démonstrateur, à discuter.

**Poids des niveaux.** Ils viennent des tarifs des GHS de la campagne 2026, secteur public. Sur les 502 racines à quatre niveaux, le tarif du niveau 2 vaut en médiane 1,953 fois celui du niveau 1, celui du niveau 3 vaut 3,107 fois, celui du niveau 4 vaut 4,864 fois. Poids = (rapport − 1) × 10, arrondi : 10, 21 et 39. `scripts/poids_par_niveau.mjs` refait le calcul.

### Règle par défaut

Un problème qui n'appartient à aucune famille du tableau suit la liste officielle des CMA, version 2026 : 4 808 codes, chacun avec son niveau et sa liste d'exclusion par le DP.

- Son code figure dans la liste : il compte à ce niveau. Ici, comme dans la règle officielle, la mention suffit.
- Le problème principal figure dans la liste d'exclusion de ce code : il ne compte pas. Le problème principal tient lieu de DP.
- Deux problèmes de la même catégorie CIM-10 : un seul facteur, au niveau le plus élevé.
- Son code est absent de la liste : il ne pèse rien.

La page dit le devenir de chaque problème : objectivé, non objectivé, retenu par défaut, exclu par le problème principal, déjà compté, hors liste des CMA.

La lecture des listes d'exclusion (« A00 », « R05-R07 », « M0-M62.89* ») reprend celle de pmsi-plus. Les deux lectures ont été comparées sur les 4 808 CMA et 2 016 DP, soit 9,7 millions de paires, sans écart.

### Sources

La liste des CMA, ses exclusions et les tarifs sont repris du dépôt [CHU-Brest/pmsi-plus](https://github.com/CHU-Brest/pmsi-plus), qui publie les référentiels de l'ATIH en JSON. `referentiels/cma_exclusions.json` en est une copie conforme (commit `f4f5ed6`, millésime 2026-09-23) : pour la mettre à jour, recopier le fichier `docs/assets/data/groupage/cma_exclusions.json` de pmsi-plus.

## Fichiers

| Fichier | Rôle |
|---|---|
| `tables.json` | Les données : domaines, poids des ressources, mesures et unités, facteurs de sévérité. |
| `src/groupeur.js` | Le groupeur. Ni réseau, ni horloge, ni hasard. |
| `src/criteres.js` | L'évaluateur des critères de la table, et les calculs composites (KDIGO, dénutrition HAS). |
| `src/cma.js` | La lecture de la liste officielle des CMA et de ses exclusions par le DP. |
| `referentiels/cma_exclusions.json` | La liste des CMA de l'ATIH et ses listes d'exclusion, copiées de pmsi-plus. |
| `scripts/poids_par_niveau.mjs` | Le calcul du poids des niveaux depuis les tarifs officiels. |
| `src/extraction.js` | L'appel à Mistral, son schéma et sa consigne construits depuis les tables, le contrôle des preuves. |
| `src/parhaf.js` | Le tirage d'un compte rendu dans PARHAF. |
| `src/app.js`, `index.html`, `style.css` | La page. |
| `exemples/hanche.json` | Un séjour fictif complet, utilisé par la page et par les tests. |
| `tests/` | Tests du groupeur, des critères et de l'extraction. |

## Format des faits

```json
{
  "patient": { "age": 82, "sexe": "F", "preuve": "Patiente de 82 ans" },
  "problemes": [
    { "id": "p1", "libelle": "Fracture du col du fémur droit", "cim10": "S72.0",
      "type": "traitement", "motif_admission": true,
      "preuve": "une fracture du col du fémur droit", "confiance": 0.97 }
  ],
  "ressources": [
    { "categorie": "acte_operatoire", "quantite": 1, "probleme": "p1", "source": "structurée" },
    { "categorie": "transfusion_cgr", "quantite": 2, "probleme": "p1", "source": "texte",
      "preuve": "la transfusion de 2 concentrés de globules rouges" }
  ],
  "mesures": [
    { "nom": "creatinine_max", "valeur": 168, "unite": "µmol/L", "preuve": "une créatinine à 168 µmol/L" }
  ]
}
```

Les catégories de ressources, les noms de mesures et leurs unités sont ceux de `tables.json`.

## Limites de la v0

- **Score non calibré.** Les poids des niveaux viennent de tarifs faits pour un seul niveau par séjour ; les additionner, même amortis, n'a pas été calibré sur des coûts. Les poids des actes classants restent fictifs. La page montre une mécanique, pas la valeur d'une classification.
- **Ressources sans effet.** Les ressources lues dans le texte (réanimation, transfusions…) et les actes non classants sont relevés et contrôlés, mais ne changent ni la racine ni le score.
- **Quatorze familles à critère.** La liste des CMA compte 4 808 codes dans 739 catégories. Hors des quatorze familles du tableau, la règle par défaut ne demande aucune preuve chiffrée.
- **Code exact.** La règle par défaut cherche le code tel qu'il est relevé. Un code moins précis que celui de la liste, par exemple sans son extension française, ne compte pas.
- **Exclusions par la racine.** 1 000 CMA ont aussi une liste d'exclusion par la racine de GHM. Elle n'est pas appliquée : le groupeur ne calcule pas la racine officielle.
- **Racines génériques.** Le domaine est le chapitre CIM-10 et la racine en découle. Il n'y a pas de table de décision, ni de règle prioritaire (nouveau-né, greffe, polytraumatisme).
- **Codes CIM-10.** Seule leur forme est contrôlée, pas leur existence.
- **Nature des actes.** Elle est saisie à la main, faute de table des actes classants.
- **Critères partiels.** Insuffisance rénale aiguë : rapport de créatinine KDIGO, sans la hausse en 48 h ni la diurèse. Dénutrition : critères phénotypiques chiffrés de la HAS, chez l'adulte, sans critère étiologique.
- **Appels extérieurs.** L'appel à Mistral et le tirage dans PARHAF n'ont été essayés qu'avec des réponses simulées. Le premier essai réel reste à faire.

## Clé et données

- La clé Mistral reste en mémoire dans la page et disparaît à sa fermeture. Elle n'est écrite nulle part.
- La politique de sécurité de la page n'autorise que trois destinations : la page elle-même, `api.mistral.ai` et `datasets-server.huggingface.co`. La page ne charge aucun script tiers.
- Les comptes rendus PARHAF ne sont pas copiés ici : ils sont lus à la demande. Corpus du projet PARTAGES, coordonné par le Health Data Hub, sous licences CC BY 4.0 et Etalab 2.0.

## Développer

```sh
npm test                    # node --test, sans dépendance
python3 -m http.server      # puis http://localhost:8000
```

## Licence

GPL-3.0, voir `LICENSE`.
