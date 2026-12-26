# Kik vs Grip : le show de drapeaux du jour

Jeu web gratuit : 3 manches par jour, les mêmes pour tout le monde (date UTC). Le plan complet est dans `BRIEF.md`.

En plus du show, « Pick your game » laisse choisir parmi les 5 jeux : une partie par jeu et par jour, avec d'autres réponses que celles du show. Ensuite, le jeu invite à regarder les vidéos longues. C'est une invitation, jamais une condition : les règles de YouTube interdisent de récompenser une vue.

Site statique, sans compilation : `npm start`, puis http://localhost:8080. En local seulement, `?date=2027-01-05` joue un autre jour.

| Quoi | Où |
| --- | --- |
| Tous les textes (à traduire plus tard) | `js/text.js` |
| Les 3 thèmes au choix (Day, Night, Street) | couleurs en haut de `css/style.css`, décors dans `assets/themes/`, liste dans `js/config.js` et `js/theme.js` |
| Page du joueur « My locker » (chiffres, thème, effacer) | `locker()` dans `js/main.js`, totaux dans `js/storage.js`. Tout reste dans le navigateur |
| Défi à un ami (`#vs=...` dans le lien : show, score, bonnes et mauvaises réponses, aucun nom) | `js/challenge.js`. Valide 7 jours (`challengeDays`) |
| Réglages : durées, essais, points | `js/config.js` |
| Tirage du show du jour | `js/show.js` |
| Les 5 jeux | `js/rounds.js` |
| Joueurs de « Guess the player » | `tools/players.txt` (la liste), `data/players.json` (créé par `tools/build_players.py`, qui vérifie chaque club dans 2 sources) |
| Kik et Grip en SVG | `js/characters.js` |
| Pays exclus et leur vérification | `data/excluded.json`, `js/guard.js` |
| Données des pays, avec les 2 sources | `data/countries.json` (créé par `tools/build_countries.py`) |

Comptes (éteints pour l'instant) : serveur dans `server/` (voir `server/README.md`), écrans et synchro dans `js/main.js`, `js/account.js` et `js/sync.js`. Ils s'allument avec `accounts` et `privacy` dans `js/config.js`.

Tests : `npm test` (règles, 10 ans de shows, serveur des comptes) et `npm run test:browser` (parties complètes sur cellulaire, tablette et ordi, demande Playwright).

Licences : drapeaux flag-icons (MIT), police Nunito (OFL). Les textes des licences sont à côté des fichiers.
