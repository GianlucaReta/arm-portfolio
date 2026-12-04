# ARM Portfolio, version web

Version web de l'outil Excel/VBA du projet Advanced Risk Management (ESSCA, M2 Banque et Risque). Projet personnel, l'Excel n'est pas modifié.

- Site statique publié par GitHub Pages, aucune installation pour les lecteurs.
- Données dans Supabase (schéma `arm`). Lecture ouverte à tous, écriture réservée aux membres du groupe (table `arm.members`).
- Cours mis à jour toutes les 15 minutes en séance par la tâche `.github/workflows/prices.yml` (Yahoo Finance, environ 15 minutes de retard).
- Tous les calculs (valorisation, Black-Scholes, VaR paramétrique, historique et Monte Carlo, Expected Shortfall, stress tests, couverture, mandat) sont faits dans `calc.js`, partagé par le site et la tâche planifiée.

| Fichier | Rôle |
|---|---|
| `index.html`, `app.js`, `style.css` | Interface |
| `calc.js` | Moteur de calcul |
| `data.js`, `config.js` | Accès à Supabase |
| `update_prices.py` | Mise à jour des cours |
| `snapshot.mjs` | Photo quotidienne du portefeuille |

Secrets GitHub nécessaires : `SUPABASE_URL` et `SUPABASE_SERVICE_KEY` (clé secrète Supabase, jamais dans le code).

Si un cours ne remonte pas, corriger le symbole Yahoo du titre dans la table `arm.instruments` (`.PA` Paris, `.DE` Xetra, `.AS` Amsterdam, `.MI` Milan).
