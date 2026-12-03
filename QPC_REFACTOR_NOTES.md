# QPC — première étape de refonte

## Conservé
- Routes et navigation de l'application existante.
- Connexion / sessions, structure Prisma et base SQLite.
- Pages enseignant et élève existantes.
- Transport Socket.IO et noms d'événements existants.

## Modifications apportées
- Refonte de l'écran élève en plateau bleu nuit et or : identité d'émission, question centrale, buzzer tactile, état du signal, tableau des candidats et podium.
- Refonte du pupitre enseignant : régie, préparation de la compétition, plateau en direct et affichage plus lisible de la question et du candidat ayant buzzé.
- Ajout de l'identifiant de profil élève distinct de l'identifiant de compte, afin que le buzzer utilise le véritable `Eleve.id`.
- Ajout d'une demande de resynchronisation Socket.IO quand l'élève ouvre le module pendant une partie déjà en cours.
- Vérification serveur de la classe attribuée à l'enseignant et de l'appartenance des participants à cette classe lors de la création d'une partie.
- Validation des réponses dans une transaction : partie en cours, question actuellement active, joueur inscrit, question de la bonne classe, prévention des réponses dupliquées et attribution des points côté serveur.
- Contrôle des transitions de statut de partie et enregistrement de l'abandon.
- Filtrage de base des événements QPC Socket.IO selon le rôle identifié.
- Suppression de la fuite des réponses : les élèves ne reçoivent plus les réponses attendues ni la banque de questions complète par Socket.IO.

## À terminer pour obtenir les règles complètes du jeu télévisé
La première étape améliore l'expérience et corrige plusieurs défauts de flux, mais ne prétend pas encore implémenter le moteur complet des trois manches. Les règles de qualification, séries de bonnes réponses, pénalités, alternance de parole, chronométrage, élimination et finale doivent être centralisées dans un moteur serveur persistant. Le jeu Socket.IO actuel garde encore une partie de son état en mémoire.

## Vérification
- Vérification syntaxique TypeScript/TSX des fichiers modifiés via `transpileModule` : réussie.
- Le contrôle complet `tsc --noEmit` n'a pas pu aboutir : le compilateur global a levé `RangeError: Maximum call stack size exceeded` pendant la résolution des types générés Prisma.
- Les dépendances du projet ne sont pas installées dans cet environnement ; aucun build Next.js ni test navigateur n'a donc été exécuté.
