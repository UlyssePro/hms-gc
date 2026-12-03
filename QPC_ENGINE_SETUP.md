# Questions pour un champion — moteur de jeu

## Ce qui est intégré

- Partie créée avec exactement quatre candidats de la classe choisie.
- Questions enregistrées côté serveur. Les intitulés et réponses sont relus depuis la base, pas acceptés tels quels depuis le navigateur.
- Répartition obligatoire des questions entre les manches 1, 2 et 3 (minimums contrôlés côté serveur : 9 / 4 / 12).
- Manche 1 : les trois premiers candidats à atteindre 9 points sont qualifiés ; les questions valent de 1 à 3 points selon la préparation.
- Manche 2 : les trois qualifiés jouent chacun leur tour ; le chrono de 40 secondes démarre à la première question et se termine automatiquement côté serveur. Les bonnes réponses consécutives sont suivies avec `current` et `best` ; une erreur remet la série à zéro, et quatre bonnes réponses consécutives terminent le tour.
- Manche 3 : face-à-face entre les deux finalistes ; chaque question comporte quatre indices saisis pendant la préparation. Le candidat désigné choisit de prendre ou de passer la main ; les indices et les points (4, 3, 2, 1) progressent automatiquement sur 20 secondes. Une mauvaise réponse transfère la main à l'adversaire ; le premier à 12 points gagne.
- Une réponse au buzzer doit être validée dans les 5 secondes ; passé ce délai, elle est comptée comme incorrecte et la question reprend pour les autres candidats admissibles.
- Le serveur contrôle le candidat autorisé à buzzer pendant les manches 2 et 3.
- La banque contenant les réponses attendues n'est pas envoyée aux élèves via l'API élève ni via les événements Socket.IO publics. La validation exige aussi que le candidat ait effectivement gagné le buzzer enregistré côté serveur.
- L'état des manches, les questions, les qualifications, les séries et le gagnant sont conservés dans `ChampionPartie`.

## Mise à jour de la base

Depuis la racine du projet :

```bash
npx prisma db push
npx prisma generate
```

Ne lance pas ensuite `prisma/sql/qpc_engine_migration.sql` : `db push` a déjà ajouté les colonnes.

Alternative manuelle : sauvegarde d'abord le fichier SQLite, puis exécute une seule fois `prisma/sql/qpc_engine_migration.sql`, puis lance `npx prisma generate`. Ne fais pas les deux méthodes.

## Indices réutilisables par question

Les quatre indices de chaque question source sont conservés dans le champ
`championIndicesJson` des tables `Exercice` et `Quiz`. Le catalogue éditable et
versionné est `prisma/data/champion-indices.json` : il contient les 120 exercices
et les 40 quiz de la banque QPC. Après la mise à jour du schéma, charge les
indices manquants dans la base locale avec :

```bash
npx tsx scripts/seed-champion-indices.ts
```

Le script vérifie que les 160 questions sources existent, ne remplace pas les
indices déjà enregistrés et peut être relancé sans écraser les modifications
faites par un enseignant.

## Préparation d'une partie

1. Choisir une classe.
2. Sélectionner exactement quatre candidats.
3. Sélectionner les questions.
4. Dans « Répartir les manches », attribuer au moins 9 questions à la manche 1, 4 à la manche 2 et 12 à la manche 3 (25 questions au total).
5. Dans « Répartir les manches », filtrer sur « Face-à-face », puis saisir les quatre indices progressifs de chaque question.
6. Ouvrir le plateau.

## Limites à connaître avant production

- Les quatre indices du Face-à-face sont obligatoires pour chaque question de la manche 3. Les élèves ne reçoivent que l'indice courant et la réponse reste masquée jusqu'à la révélation.
- Si les scores de la manche 2 créent une égalité pour la dernière place, la régie demande à l'enseignant de choisir le ou les finalistes parmi les candidats ex æquo. Cette résolution manuelle est un compromis pédagogique, pas un départage télévisé automatisé.
- Le chrono de 40 secondes est affiché sur le plateau et dans la régie. Il est arrêté automatiquement côté serveur ; un arrêt anticipé reste possible depuis la régie.
- La partie est persistée en SQLite, tandis que la diffusion Socket.IO reste en mémoire. La régie réémet automatiquement l'état à la reconnexion du socket ; si le navigateur enseignant a aussi été fermé, rouvrir le module restaure la partie depuis la base puis la rediffuse.
- Un build Next.js complet et un test navigateur n'ont pas été exécutés dans cet environnement, car les dépendances du projet ne sont pas installées ici.
