# Kik vs Grip : le show de drapeaux du jour

Brief de départ pour Claude Code. Rédigé le 23 déc. 2026 avec Zak (propriétaire).
Lis ce fichier en entier avant d'écrire du code.

## 1. L'idée

Un jeu web gratuit, sans compte et sans app, inspiré de Ballandia (https://playballandia.com/).
Chaque jour, un nouveau « show » de 3 manches de drapeaux, animé par Kik (un ballon de soccer) et Grip (un gant de gardien).
Le jeu sert aussi à amener le public des vidéos (YouTube @kikvsgrip, TikTok @kik.vs.grip, page Facebook « Kik vs Grip ») vers le jeu, et le jeu renvoie vers la chaîne YouTube.

Langue du jeu : anglais (le public des vidéos est anglophone). Prévoir les textes dans un seul fichier pour traduire plus tard (français, arabe).

## 2. Le show du jour

- 3 manches par jour, tirées dans les 4 familles ci-dessous, une famille différente par manche.
- Le show est le même pour tout le monde le même jour : le choix des manches et des drapeaux vient d'une graine tirée de la date (UTC).
- Note sur 1000 : chaque manche vaut environ 333 points, selon la justesse et la rapidité.
- Écran de fin : la note, un bouton Partager (texte avec emojis du résultat, comme Wordle, sans dévoiler les réponses), un lien vers https://www.youtube.com/@kikvsgrip?sub_confirmation=1 et le compte à rebours jusqu'au prochain show.
- Classement de la semaine : pour l'étape 1, seulement local (le navigateur garde tes notes de la semaine et ta série de jours). Un vrai classement en ligne viendra plus tard.
- Grip présente chaque manche, Kik réagit (bonne ou mauvaise réponse). Bulles de texte courtes.

## 3. Les 4 familles de jeux

1. Drapeaux : drapeau caché qui se révèle petit à petit, carte à gratter, puzzle de drapeau, couleurs manquantes à remettre.
2. Maths + drapeaux : additionner les étoiles de deux drapeaux ; équation de drapeaux où chaque drapeau vaut son nombre de couleurs ; lequel des deux pays est le plus grand ou le plus peuplé.
3. Alphabet + drapeaux : trouver le drapeau d'un pays qui commence par une lettre ; mot caché formé par les initiales des drapeaux (Canada + Austria + Togo = CAT) ; classer 4 drapeaux en ordre alphabétique ; lettres manquantes du nom (_ R A Z _ L).
4. Cartes + drapeaux : placer le drapeau sur la carte ; trouver le pays voisin ; reconnaître un pays à sa forme.

## 4. Étape 1 (à construire maintenant)

Un show jouable avec UNE manche par famille, choisies pour être simples à bien faire :
- Drapeaux : drapeau caché qui se révèle par tuiles, réponse tapée avec auto-complétion.
- Maths : équation de drapeaux (nombre de couleurs), 4 choix.
- Alphabet : lettres manquantes du nom, sous un drapeau.
- Cartes : lequel est le plus grand en superficie, 2 drapeaux.
Le show du jour en prend 3 sur 4 selon la date.

Le tout doit marcher parfaitement sur cellulaire (vertical) d'abord, puis sur ordi.

## 5. Technique

- Site statique : HTML, CSS et JavaScript, sans serveur. Pas de framework lourd. Vite est accepté si utile.
- Hébergement : GitHub Pages depuis ce dépôt (public).
- Drapeaux : SVG exacts de la librairie flag-icons (licence MIT, https://github.com/lipis/flag-icons), copiés dans le dépôt. Jamais de drapeau dessiné à la main.
- Données pays (nom anglais, code, superficie, population, voisins, nombre de couleurs, nombre d'étoiles) : un fichier JSON dans le dépôt. Tout chiffre doit être vérifié dans 2 sources (par exemple CIA World Factbook et Wikipédia) ; noter les sources dans le fichier.
- Nombre de couleurs et d'étoiles : les compter à partir des SVG quand c'est possible, sinon à la main avec vérification.
- Kik et Grip : leur dessin de référence est dans le dépôt public zakariajouahi02-tech/kikvsgrip-robots, fichier kikgrip.py (fonctions kik_sprite et grip_sprite). Les recréer en SVG fidèles à ce style (contours épais, couleurs plates, expressions : happy, shocked, cheer, determined pour Kik ; smug, grumpy, panicked pour Grip).
- Police : Nunito (licence OFL), avec 3 thèmes au choix du joueur : Day, Night et Street (décision de Zak, décembre 2026).
- Tester dans un navigateur (cellulaire et ordi) avant chaque livraison.

## 6. Règles non négociables

- Pays exclus, jamais montrés ni nommés dans le jeu, ni comme bonne réponse, ni comme mauvais choix, ni comme voisin : Iran, Iraq, Syria, Afghanistan, Russia, Belarus, Ukraine, North Korea, China, Taiwan, Cuba, Venezuela, Israel, Palestine, Serbia, Kosovo, Turkey, Pakistan. Une vérification automatique doit refuser tout show qui en contient un.
- Pas d'écusson de club, pas de visage d'une vraie personne.
- Aucune clé, aucun mot de passe dans le dépôt. Pour les comptes, on garde le courriel, les scores, les réglages et la date de l'accord, avec l'accord du joueur. Rien d'autre. Jamais vendu, effacé sur demande. Aucun pisteur publicitaire. (Règle changée par Zak le 26 décembre 2026. Tant qu'il n'y a pas de serveur, rien n'est collecté.)
- Ne pas toucher aux autres dépôts de Zak (kikvsgrip, kikvsgrip-robots) : lecture seulement.
- Ne rien publier sur les réseaux, ne rien acheter, ne créer aucun compte.

## 7. Plus tard (pas à l'étape 1)

Les autres jeux de chaque famille, le classement en ligne, l'album à collectionner, les versions française et arabe, et un lien « le jeu du jour » dans chaque Short.
