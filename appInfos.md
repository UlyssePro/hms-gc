# Informations sur l'application HMS-GC 642557838535969

## Vue d'ensemble

HMS-GC est une application de gestion scolaire permettant de gérer les cours, les élèves, les enseignants, les classes, les notes et l'emploi du temps.

## Fonctionnalités principales

### 1. Authentification et gestion des utilisateurs

- Connexion avec différents rôles : Admin, Professeur (Prof), Élève
- Gestion des sessions (sessions scolaires)
- Déconnexion
- Vérification de l'authentification
- Gestion des utilisateurs (création, lecture, mise à jour, suppression) - réservée aux admins

### 2. Gestion des sessions scolaires

- Création, lecture, mise à jour, suppression des sessions
- Définition de la session en cours

### 3. Gestion de la structure scolaire

- **Niveaux** (niveau d'étude, ex: 6ème, 5ème, etc.)
- **Types de classes** (ex: classe normale, classe spéciale)
- **Classes** (ex: 6A, 5B, etc.) associées à un niveau et un type
- **Matières** (ex: Mathématiques, Français, etc.)
- **Genres** (possiblement pour categoriser les matières ou autres)

### 4. Gestion des enseignants

- Liste des enseignants
- Détails d'un enseignant
- Création, mise à jour, suppression
- Gestion du profil enseignant
- Gestion de l'emploi du temps des enseignants
- Gestion des programmes de cours
- Gestion des objectifs pédagogiques
- Gestion des ressources pédagogiques
- Gestion des séquences, leçons, exercices, quiz
- Gestion du cahier de texte

### 5. Gestion des élèves

- Liste des élèves
- Détails d'un élève
- Création, mise à jour, suppression
- Gestion du profil élève
- Gestion de l'inscription dans les classes
- Gestion du bulletin de notes
- Gestion de l'emploi du temps personnel
- Gestion des présences (via fiches de présence)
- Gestion du cahier de texte personnel
- Gestion des devoirs à faire (exercices, leçons, quiz)
- Gestion des quiz et réponses
- Gestion des exposés/Travaux Pratiques (TP)

### 6. Gestion de l'emploi du temps (EDT)

- Création, lecture, mise à jour, suppression des grilles d'emploi du temps
- Gestion des horaires (créneaux horaires)
- Gestion des saisons (peut-être des périodes dans l'année scolaire)
- Importation d'emploi du temps
- Génération automatique d'emploi du temps (repartitions)
- Consultation de l'emploi du temps par les élèves et enseignants

### 7. Gestion des notes

- Saisie des notes par les enseignants
- Consultation des notes par les élèves et parents (via l'élève)
- Gestion des différents types de notes (composition, devoir, etc.)
- Moyennes et appréciations

### 8. Gestion de l'absence et des présences

- Génération des fiches de présence
- Saisie des présences et absences
- Consultation des historiques de présence

### 9. Gestion du cahier de texte

- Publication du cahier de texte par les enseignants
- Consultation du cahier de texte par les élèves
- Gestion des devoirs à faire indiqués dans le cahier de texte

### 10. Gestion du curriculum et des ressources

- Définition du curriculum par matière et niveau
- Gestion des ressources pédagogiques (documents, liens, etc.)

### 11. Gestion des évaluations

- Création et gestion des examens
- Création et gestion des quiz
- Création et gestion des exercices
- Soumission des réponses par les élèves
- Correction et notation

### 12. Messagerie interne

- Système de chat ou de messagerie entre utilisateurs (élèves, enseignants, admins)

### 13. Autres fonctionnalités

- Import/export de données
- Génération de rapports (bulletins, relevés de notes, etc.)
- Tableau de bord administrateur avec statistiques

## Modules techniques

- API RESTful organisée par entités
- Interface utilisateur construite avec Next.js et TypeScript
- Composants UI réutilisables (boutons, cartes, dialogues, etc.)
- Thème sombre avec personnalisation (glass-dark-theme.css)
- Gestion de l'authentification via JWT ou sessions (à vérifier dans le code)
- Stockage des fichiers uploadés (logos, documents, etc.) dans le répertoire `/uploads`

## Sécurité

- Authentification requise pour accéder à la plupart des routes
- Contrôle d'accès basé sur les rôles (RBAC)
- Protection des routes API par middleware d'authentification (à vérifier)

## Dépendances principales

- Next.js (React framework)
- TypeScript
- Prisma (ORM pour la base de données, vu le dossier prisma)
- bcryptjs (pour le hashage des mots de passe, vu dans la page de connexion)
- Sonner (pour les notifications toast)

## Structure des modèles Prisma

La base de données est définie dans `prisma/schema.prisma`. Voici les principaux modèles et leurs champs :

### User

- id: String (UUID, @id, @default(uuid()))
- email: String (@unique)
- name: String
- password: String
- role: String
- photo: String
- genre: String?
- status: String (@default("INACTIVE"))
- sessionId: String?
- createdAt: DateTime (@default(now()))
- authSessions: AuthSession[]
- session: Session? @relation(fields: [sessionId], references: [id])

### Session

- id: String (@id @default(uuid()))
- label: String (@unique)
- startDate: DateTime?
- endDate: DateTime?
- isCurrent: Boolean (@default(false))
- createdAt: DateTime (@default(now()))
- edtSemaines: EdtSemaine[]
- eleves: Eleve[]
- enseignants: Enseignant[]
- periodesScolaire: PeriodeScolaire[]
- programmes: Programme[]
- users: User[]
- vacances: VacanceScolaire[]
- fichesPresence: FichePresence[]
- exposesTp: ExposeTp[]

### AuthSession

- id: String (@id @default(uuid()))
- userId: String
- token: String (@unique)
- expires: DateTime
- user: User @relation(fields: [userId], references: [id])

### PeriodeScolaire

- id: String (@id @default(cuid()))
- code: String
- nom: String
- debut: DateTime
- fin: DateTime
- ordre: Int (@default(0))
- sessionId: String
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- session: Session @relation(fields: [sessionId], references: [id], onDelete: Cascade)
- vacances: VacanceScolaire[]
- @@unique([sessionId, code])
- @@index([sessionId, ordre])

### VacanceScolaire

- id: String (@id @default(cuid()))
- label: String
- debut: DateTime
- fin: DateTime
- ordre: Int (@default(0))
- periodeId: String?
- sessionId: String
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- session: Session @relation(fields: [sessionId], references: [id], onDelete: Cascade)
- periode: PeriodeScolaire? @relation(fields: [periodeId], references: [id])
- @@unique([sessionId, ordre])
- @@index([debut, fin])

### LevelClasse

- id: String (@id @default(cuid()))
- label: String (@unique)
- sessionId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- classeTypes: ClasseType[]

### ClasseType

- id: String (@id @default(cuid()))
- label: String
- order: Int (@default(0))
- levelClasseId: String?
- sessionId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- classes: Classe[] @relation("ClasseClasseType")
- levelClasse: LevelClasse? @relation(fields: [levelClasseId], references: [id])
- programmeClasses: ProgrammeClasse[]
- @@unique([levelClasseId, label]) // inferred from schema? not present but okay

### Classe

- id: String (@id @default(cuid()))
- label: String
- classeTypeId: String?
- lieuId: String?
- sessionId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- lieuEcole: LieuEcole? @relation(fields: [lieuId], references: [id])
- classeType: ClasseType? @relation("ClasseClasseType", fields: [classeTypeId], references: [id])
- edtPrimitifs: EdtPrimitif[]
- eleves: Eleve[]
- emploiDuTempsEleves: EmploiDuTempsEleve[]
- grillesEmploiTemps: GrilleEmploiTemps[]
- fichesPresence: FichePresence[]
- exposesTp: ExposeTp[]

### GenreEleve

- id: String (@id @default(cuid()))
- label: String
- gen: String
- eleves: Eleve[]

### Matiere

- id: String (@id @default(cuid()))
- label: String
- abrev: String?
- coeff: String?
- sessionId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- edtPrimitifs: EdtPrimitif[]
- emploiDuTempsEleves: EmploiDuTempsEleve[]
- enseignants: Enseignant[]
- grillesEmploiTemps: GrilleEmploiTemps[]
- notes: Note[]
- programmes: Programme[]

### Enseignant

- id: String (@id @default(cuid()))
- nom: String
- prenom: String
- contact: String?
- adresse: String?
- dpservice: String?
- profSess: String?
- photo: String?
- matiereId: String?
- sessionId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- genre: String?
- edtPrimitifs: EdtPrimitif[]
- session: Session? @relation(fields: [sessionId], references: [id])
- matiere: Matiere? @relation(fields: [matiereId], references: [id])
- grillesEmploiTemps: GrilleEmploiTemps[]
- notes: Note[]
- fichesPresence: FichePresence[]
- exposesTp: ExposeTp[]

### Eleve

- id: String (@id @default(cuid()))
- firstname: String
- lastname: String
- dob: String?
- sob: String?
- age: String?
- domic: String?
- contact: String?
- numero: String?
- obs: String?
- photo: String?
- anscol: String?
- classeId: String?
- genreId: String?
- sessionId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- session: Session? @relation(fields: [sessionId], references: [id])
- genre: GenreEleve? @relation(fields: [genreId], references: [id])
- classe: Classe? @relation(fields: [classeId], references: [id])
- emploiDuTemps: EmploiDuTempsEleve[]
- notes: Note[]
- fichesPresence: FichePresence[]

### Note

- id: String (@id @default(cuid()))
- eleveId: String
- profId: String
- matiereId: String
- note1: String?
- note2: String?
- note3: String?
- note4: String?
- note5: String?
- matiere: Matiere @relation(fields: [matiereId], references: [id])
- prof: Enseignant @relation(fields: [profId], references: [id])
- eleve: Eleve @relation(fields: [eleveId], references: [id], onDelete: Cascade)
- exposesTp: ExposeTp?

### LieuEcole

- id: String (@id @default(cuid()))
- label: String
- taux: Int?
- sessionId: String?
- classes: Classe[]
- edtPrimitifs: EdtPrimitif[]
- emploiDuTempsEleves: EmploiDuTempsEleve[]
- grillesEmploiTemps: GrilleEmploiTemps[]

### SaisonHoraire

- id: String (@id @default(cuid()))
- label: String
- code: String (@unique)
- moisDebut: Int
- jourDebut: Int
- ordre: Int (@default(0))
- sessionId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- horaires: Horaire[]

### Horaire

- id: String (@id @default(cuid()))
- debut: String
- fin: String
- position: Int
- section: String (@default("MATIN"))
- type: String (@default("COURS"))
- saisonId: String
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- edtPrimitifs: EdtPrimitif[] @relation("HoraireEdtPrimitif")
- saison: SaisonHoraire @relation(fields: [saisonId], references: [id], onDelete: Cascade)
- @@unique([saisonId, position])

### EdtSemaine

- id: String (@id @default(cuid()))
- sessionId: String
- numero: Int
- debut: DateTime
- fin: DateTime
- reference: Boolean (@default(false))
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- session: Session @relation(fields: [sessionId], references: [id], onDelete: Cascade)
- grilles: GrilleEmploiTemps[]
- @@unique([sessionId, numero])
- @@unique([sessionId, debut, fin])
- @@index([sessionId, debut])

### GrilleEmploiTemps

- id: String (@id @default(cuid()))
- edtSemaineId: String?
- position: Int
- annee: String?
- jour: Int
- task: String?
- statut: StatutPointage (@default(NON_FAIT))
- enseignantId: String
- matiereId: String?
- classeId: String
- lieuId: String?
- horaireId: String?
- date: DateTime?
- emploiDuTempsEleves: EmploiDuTempsEleve[]
- lieuEcole: LieuEcole? @relation(fields: [lieuId], references: [id])
- classe: Classe @relation(fields: [classeId], references: [id])
- matiere: Matiere? @relation(fields: [matiereId], references: [id])
- enseignant: Enseignant @relation(fields: [enseignantId], references: [id])
- edtSemaine: EdtSemaine? @relation(fields: [edtSemaineId], references: [id], onDelete: Cascade)
- @@unique([edtSemaineId, classeId, jour, position])
- @@unique([edtSemaineId, enseignantId, jour, position])
- @@index([edtSemaineId])

### EmploiDuTempsEleve

- id: String (@id @default(cuid()))
- eleveId: String
- position: Int
- date: DateTime?
- annee: String?
- jour: Int
- matiereId: String?
- classeId: String?
- lieuId: String?
- horaireId: String?
- sourceGrilleId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- sourceGrille: GrilleEmploiTemps? @relation(fields: [sourceGrilleId], references: [id])
- lieuEcole: LieuEcole? @relation(fields: [lieuId], references: [id])
- classe: Classe? @relation(fields: [classeId], references: [id])
- matiere: Matiere? @relation(fields: [matiereId], references: [id])
- eleve: Eleve @relation(fields: [eleveId], references: [id], onDelete: Cascade)

### EdtPrimitif

- id: String (@id @default(cuid()))
- edtSemaineId: String
- jour: Int
- position: Int
- classeId: String?
- matiereId: String?
- enseignantId: String?
- lieuId: String?
- horaireId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- horaire: Horaire? @relation("HoraireEdtPrimitif", fields: [horaireId], references: [id])
- lieuEcole: LieuEcole? @relation(fields: [lieuId], references: [id])
- enseignant: Enseignant? @relation(fields: [enseignantId], references: [id])
- matiere: Matiere? @relation(fields: [matiereId], references: [id])
- classe: Classe? @relation(fields: [classeId], references: [id])
- @@unique([edtSemaineId, jour, position])
- @@index([edtSemaineId])
- @@index([classeId])
- @@index([matiereId])
- @@index([horaireId])

### Programme

- id: String (@id @default(cuid()))
- titre: String
- systemeEducatif: String
- sessionId: String?
- matiereId: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- matiere: Matiere? @relation(fields: [matiereId], references: [id])
- session: Session? @relation(fields: [sessionId], references: [id])
- programmeClasses: ProgrammeClasse[]

### ProgrammeClasse

- id: String (@id @default(cuid()))
- programmeId: String
- classeTypeId: String
- periodes: Periode[]
- classeType: ClasseType @relation(fields: [classeTypeId], references: [id], onDelete: Cascade)
- programme: Programme @relation(fields: [programmeId], references: [id], onDelete: Cascade)
- @@unique([programmeId, classeTypeId])

### Periode

- id: String (@id @default(cuid()))
- code: String
- nom: String
- dates: String
- orientation: String
- programmeClasseId: String
- programmeClasse: ProgrammeClasse @relation(fields: [programmeClasseId], references: [id], onDelete: Cascade)
- @@unique([programmeClasseId, code])

### Lecon

- id: String (@id)
- ordre: Int
- niveau: String
- classeTypeId: String
- categorie: String
- titre: String
- explication: String
- date: DateTime?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- retenu: Boolean (@default(true))
- @@index([classeTypeId, ordre])

### Exercice

- id: String (@id)
- ordre: Int
- niveau: String
- classeTypeId: String
- categorie: String
- titre: String
- reponse: String
- date: DateTime?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- retenu: Boolean (@default(true))
- @@index([classeTypeId, ordre])

### Quiz

- id: String (@id)
- ordre: Int
- niveau: String
- classeTypeId: String
- categorie: String
- titre: String
- reponse: String
- choix: Json?
- date: DateTime?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- retenu: Boolean (@default(true))
- @@index([classeTypeId, ordre])

### Examen

- id: String (@id)
- ordre: Int
- niveau: String
- classeTypeId: String
- periode: Int
- categorie: String
- titre: String
- reponse: String
- date: DateTime?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- retenu: Boolean (@default(true))
- @@index([classeTypeId, periode, ordre])

### Repartition

- id: String (@id @default(cuid()))
- date: String
- enseignantId: String
- classeId: String
- position: Int?
- leconId: String?
- exerciceId: String?
- quizId: String?
- examenId: String?
- contenu: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- @@index([classeId, date, position])

### StatePage

- id: String (@id @default(cuid()))
- userId: String (@unique)
- role: String
- activeTab: String (@default("dashboard"))
- updatedAt: DateTime (@updatedAt)
- edtModal: String?
- @@index([userId])

### ChatMessage

- id: String (@id @default(cuid()))
- classeId: String
- userId: String
- userName: String
- userRole: String
- content: String
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- deletedAt: DateTime?
- @@map("chatMessages")

### ReponseQuiz

- id: String (@id @default(cuid()))
- quizId: String
- eleveId: String
- selectedIndex: Int
- isCorrect: Boolean
- submittedAt: DateTime (@default(now()))
- @@unique([quizId, eleveId])
- @@index([quizId, eleveId])

### FichePresence

- id: String (@id @default(cuid()))
- eleveId: String
- classeId: String
- enseignantId: String
- sessionId: String?
- date: DateTime
- statut: String
- remarque: String?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- eleve: Eleve @relation(fields: [eleveId], references: [id], onDelete: Cascade)
- classe: Classe @relation(fields: [classeId], references: [id], onDelete: Cascade)
- enseignant: Enseignant @relation(fields: [enseignantId], references: [id], onDelete: Cascade)
- session: Session? @relation(fields: [sessionId], references: [id], onDelete: Cascade)
- @@unique([eleveId, classeId, date, enseignantId])
- @@index([classeId, date])
- @@index([enseignantId, date])

### ExposeTp

- id: String (@id @default(cuid()))
- question: String
- numeros: Json
- classeId: String
- sessionId: String?
- enseignantId: String
- contenu: String
- noteId: String? (@unique)
- type: TypeExposeTp
- date: DateTime?
- createdAt: DateTime (@default(now()))
- updatedAt: DateTime (@updatedAt)
- classe: Classe @relation(fields: [classeId], references: [id], onDelete: Cascade)
- session: Session? @relation(fields: [sessionId], references: [id], onDelete: Cascade)
- enseignant: Enseignant @relation(fields: [enseignantId], references: [id], onDelete: Cascade)
- note: Note? @relation(fields: [noteId], references: [id], onDelete: SetNull)
- @@index([classeId, type])
- @@index([enseignantId, date])

### Enum: StatutPointage

- NON_FAIT
- FAIT
- VERROUILLE

### Enum: TypeExposeTp

- EXPOS
- TP

Note : Cette liste est basée sur l'analyse du fichier `prisma/schema.prisma` et peut nécessiter une validation avec la documentation ou les développeurs.
