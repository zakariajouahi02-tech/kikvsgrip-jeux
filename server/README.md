# Serveur des comptes

Connexion avec un code envoyé par courriel, et une sauvegarde par joueur. Node 22 seulement, rien à installer (`node:sqlite`). Le jeu et `/api/` doivent être à la **même adresse** : Caddy sert le jeu et passe `/api/` à ce serveur, qui n'écoute que sur la machine (port 8090).

**Pas encore en ligne.** Dans le jeu, tout est éteint (`accounts: false` dans `js/config.js`).

## Réglages (variables d'environnement, jamais dans le dépôt)

| Nom | Quoi |
| --- | --- |
| `ORIGIN` | adresse du jeu, sans barre à la fin (`https://...`) |
| `SECRET` | 32 caractères ou plus, au hasard (`openssl rand -hex 32`) |
| `BREVO_API_KEY` | clé Brevo |
| `MAIL_FROM` | adresse d'envoi, validée dans Brevo |
| `DATABASE` | fichier de la base, hors du dossier du jeu |

## Ce qui est gardé

| Quoi | Combien de temps |
| --- | --- |
| Courriel, date de l'accord, chiffres et réglages du jeu | jusqu'à la suppression du compte, ou 2 ans sans ouvrir le jeu |
| Code (haché) | 10 minutes |
| Session (hachée) | 180 jours sans jouer |
| Adresse IP (hachée, en mémoire seulement, contre les abus) | 24 heures au plus |

Limites : 5 essais par code, 1 code par minute, 5 par heure et 10 par jour pour un courriel, 280 courriels par jour en tout (Brevo gratuit : 300).

## Avant d'allumer

1. Serveur, nom de domaine et envoi Brevo (domaine validé, suivi des ouvertures et des clics désactivé).
2. Loi 25 : titre et courriel de la personne responsable dans `privacy` (`js/config.js`), et évaluation écrite des risques, car les données sortent du Québec (serveur et Brevo).
3. Copies de sauvegarde de la base : dire dans le texte « What we keep » combien de temps elles durent.
4. `accounts: true`. L'avis du premier lancement se montre alors une nouvelle fois à tout le monde, avec la phrase sur le cookie de connexion.

Essai en local : `node tests/account.cjs` joue tout le parcours, sans envoyer de vrai courriel.
