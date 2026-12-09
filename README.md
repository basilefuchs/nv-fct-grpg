# nv-fct-grpg

Démonstrateur d'une nouvelle fonction de groupage : un compte rendu d'hospitalisation entre, un modèle de langue en relève des faits vérifiables, un groupeur déterministe les classe et dit pourquoi.

> **Données fictives uniquement.** Le texte collé dans la page part chez Mistral : n'y mettez jamais un vrai dossier patient. Les tables et les poids sont fictifs, sans valeur tarifaire ni médicale.

## Essayer

La page est faite pour GitHub Pages. Pour l'activer : Settings → Pages → Deploy from a branch → `main`, dossier `/ (root)`. Elle est alors servie par défaut à `https://basilefuchs.github.io/nv-fct-grpg/`.

- **Sans clé** : « Charger l'exemple intégré » remplit le compte rendu, l'acte et les faits, puis groupe.
- **Avec une clé Mistral** : collez un compte rendu fictif, ou tirez-en un dans PARHAF, saisissez les actes (la recherche CCAM les trouve par code ou par mots du libellé), puis « Relever les faits avec Mistral ».
- Les faits s'affichent en JSON. Modifiez-les et groupez à nouveau pour voir ce que chaque fait change.
- La notice technique, liée depuis la page, décrit les règles.

## Principe

| Étape | Qui | Ce qu'elle fait |
|---|---|---|
| Relevé | Mistral | Relève des faits, chacun avec un extrait du texte à l'appui. Ne classe pas, ne calcule pas, ne produit aucun acte. |
| Relecture | La personne | Corrige les faits dans la page. |
| Groupage | `grouper(sejour, tables)` | Fonction pure : mêmes faits et mêmes tables, même sortie. |

Les actes ne viennent jamais du texte. Ils sont saisis à part, comme le ferait une source structurée, et le modèle se borne à les rattacher à un problème.

## Notice technique

Les règles du groupeur sont décrites dans la notice technique, `notice.html`, servie à `https://basilefuchs.github.io/nv-fct-grpg/notice.html` : les faits en entrée, les six étapes, les critères de sévérité, la règle par défaut, la sortie, un exemple déroulé, les limites et l'historique des versions.

Ses tableaux sont lus dans `tables.json` à l'ouverture de la page et son exemple est calculé par le groupeur. Le texte des règles est écrit à la main : une règle qui change dans `src/` se corrige aussi dans `notice.html`, avec une ligne de plus dans son tableau des versions.

## Sources

La liste des CMA, ses exclusions et les tarifs sont repris du dépôt [CHU-Brest/pmsi-plus](https://github.com/CHU-Brest/pmsi-plus), qui publie les référentiels de l'ATIH en JSON. `referentiels/cma_exclusions.json` en est une copie conforme (commit `f4f5ed6`, millésime 2026-09-23) : pour la mettre à jour, recopier le fichier `docs/assets/data/groupage/cma_exclusions.json` de pmsi-plus.

- `referentiels/ccam.json` est une copie conforme de la liste des actes CCAM de pmsi-plus (même commit, millésime 2026-09-21) : pour la mettre à jour, recopier `docs/assets/data/actes/actes.json`. La page n'en lit que le code et le libellé.
- La lecture des listes d'exclusion (« A00 », « R05-R07 », « M0-M62.89* ») reprend celle de pmsi-plus. Les deux lectures ont été comparées sur les 4 808 CMA et 2 016 DP, soit 9,7 millions de paires, sans écart.
- Les niveaux et les seuils repris de la liste des CMA sont relus par un test dans `tests/cma_extrait.json`, extrait de cette liste.
- Le poids des niveaux vient des tarifs des GHS de la campagne 2026 : `scripts/poids_par_niveau.mjs` refait le calcul. Avec un second chemin, il écrit aussi `referentiels/rapports_tarifs.json`, les rapports de tarifs de chaque racine, dont la notice trace la distribution.

## Fichiers

| Fichier | Rôle |
|---|---|
| `tables.json` | Les données : domaines, catégories de ressources, mesures et unités, familles à critère, poids des niveaux. |
| `src/groupeur.js` | Le groupeur. Ni réseau, ni horloge, ni hasard. |
| `src/criteres.js` | L'évaluateur des critères de la table, et les calculs composites (KDIGO, dénutrition HAS). |
| `src/cma.js` | La lecture de la liste officielle des CMA et de ses exclusions par le DP. |
| `referentiels/cma_exclusions.json` | La liste des CMA de l'ATIH et ses listes d'exclusion, copiées de pmsi-plus. |
| `referentiels/ccam.json` | La liste des actes CCAM, copiée de pmsi-plus. |
| `src/ccam.js` | La recherche d'un acte CCAM par code ou par mots du libellé. |
| `scripts/poids_par_niveau.mjs` | Le calcul du poids des niveaux depuis les tarifs officiels. |
| `referentiels/rapports_tarifs.json` | Les rapports de tarifs de chaque racine officielle à quatre niveaux, écrits par ce script. |
| `src/extraction.js` | L'appel à Mistral, son schéma et sa consigne construits depuis les tables, le contrôle des preuves. |
| `src/suivi.js` | Le suivi du relevé : étapes, barre d'avancement, temps, jetons et texte reçu, mis à jour par les événements de l'appel. |
| `src/parhaf.js` | Le tirage d'un compte rendu dans PARHAF. |
| `src/app.js`, `index.html`, `style.css` | La page. |
| `notice.html`, `src/notice.js` | La notice technique. Le script remplit ses tableaux depuis les tables et déroule l'exemple. |
| `src/poids.js`, `src/graphiques.js`, `src/page.js` | La partie « Poids et distributions » de la notice : ses matrices et ses figures, le tracé SVG, l'écriture dans la page. |
| `exemples/hanche.json` | Un séjour fictif complet, utilisé par la page et par les tests. |
| `tests/` | Tests du groupeur, des critères, de l'extraction et de la recherche CCAM. |

## Clé et données

- L'appel à Mistral se fait en flux (SSE), directement depuis la page : le suivi affiche chaque étape réelle et le texte au fil de sa réception. L'avancement est une estimation, tirée des parties du JSON déjà reçues. Le relevé peut être annulé, et il est abandonné après 3 minutes.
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
