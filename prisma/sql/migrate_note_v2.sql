-- Migration : nouveau modèle Note (typeNote + notes par branche + source)
-- 0 note en base : aucune donnée à copier. Backup effectué avant exécution.

CREATE TABLE "Note_new" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "typeNote" TEXT NOT NULL,
    "date" DATETIME,
    "profId" TEXT NOT NULL,
    "matiereId" TEXT NOT NULL,
    "eleveId" TEXT,
    "numeros" TEXT NOT NULL DEFAULT '[]',
    "nExo" REAL,
    "nET" REAL,
    "nQuiz" REAL,
    "nExam" REAL,
    "exerciceId" TEXT,
    "quizId" TEXT,
    "examenId" TEXT,
    "exposeTpId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Note_prof_fkey" FOREIGN KEY ("profId") REFERENCES "Enseignant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Note_matiere_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Note_eleve_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_exercice_fkey" FOREIGN KEY ("exerciceId") REFERENCES "Exercice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_quiz_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_examen_fkey" FOREIGN KEY ("examenId") REFERENCES "Examen" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_exposeTp_fkey" FOREIGN KEY ("exposeTpId") REFERENCES "ExposeTp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

DROP TABLE "Note";
ALTER TABLE "Note_new" RENAME TO "Note";

CREATE UNIQUE INDEX "Note_eleveId_exerciceId_key" ON "Note"("eleveId", "exerciceId");
CREATE UNIQUE INDEX "Note_eleveId_quizId_key" ON "Note"("eleveId", "quizId");
CREATE UNIQUE INDEX "Note_eleveId_examenId_key" ON "Note"("eleveId", "examenId");
CREATE UNIQUE INDEX "Note_exposeTpId_key" ON "Note"("exposeTpId");
CREATE INDEX "Note_profId_typeNote_idx" ON "Note"("profId", "typeNote");
CREATE INDEX "Note_matiereId_typeNote_idx" ON "Note"("matiereId", "typeNote");
CREATE INDEX "Note_eleveId_idx" ON "Note"("eleveId");
