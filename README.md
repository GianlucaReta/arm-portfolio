# ARM Portfolio, version web

Version web de l'outil Excel/VBA du projet Advanced Risk Management (ESSCA, M2 Banque et Risque).

## Deux portefeuilles

- **Projet rendu** (vue par défaut) : le portefeuille figé au 18/12/2026, identique au fichier Excel remis. Tout est dans `final.json` : positions, transactions, historique et cours. Cette vue ne dépend d'aucun service.
- **En direct** : le suivi personnel, prolongé après le rendu. Données dans Supabase (schéma `arm`), lecture ouverte à tous, écriture réservée aux membres du groupe (table `arm.members`).

Adresse directe : `?vue=final` ou `?vue=direct`, et `?lang=fr` ou `?lang=en`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `style.css` | Page et mise en forme |
| `app.js` | Navigation, recherche, réglages, connexion |
| `views1.js` | Tableau de bord, Rejouer, Positions, Fiche titre |
| `views2.js` | Risque, Stress tests, Options, Historique, Mandat |
| `views3.js` | Passer un ordre, Hypothèses, contrôle contre l'Excel |
| `charts.js` | Graphiques SVG, sans bibliothèque externe |
| `ui.js` | Formats, état calculé, petits composants |
| `calc.js` | Moteur de calcul, partagé par le site et la tâche planifiée |
| `i18n.js`, `en.js` | Traduction anglaise |
| `data.js`, `config.js` | Chargement de `final.json` et accès à Supabase |
| `final.json` | Portefeuille rendu au 18/12/2026 |
| `update_prices.py`, `snapshot.mjs` | Mise à jour des cours et photo quotidienne (vue En direct) |
| `tests/` | Tests du moteur, dont la comparaison avec l'Excel |

Quand un fichier change, augmenter le numéro `?v=` dans tous les imports : les navigateurs gardent sinon l'ancienne version.

## Tests

`node --test tests/*.test.mjs` : Black-Scholes, grecques, VaR, mandat, et contrôle du portefeuille rendu contre les chiffres de l'Excel.

## Cours de la vue En direct

- En semaine, de 8h à 18h45 (heure de Paris), la tâche `.github/workflows/prices.yml` les met à jour (Yahoo Finance, environ 15 minutes de retard).
- Pour lancer la mise à jour à la main : GitHub, onglet Actions, « Mise à jour des cours », bouton Run workflow.
- Si un cours ne remonte pas, corriger le symbole Yahoo du titre dans la table `arm.instruments` (`.PA` Paris, `.DE` Xetra, `.AS` Amsterdam, `.MI` Milan).

Secrets GitHub nécessaires : `SUPABASE_URL` et `SUPABASE_SERVICE_KEY` (clé secrète Supabase, jamais dans le code).
