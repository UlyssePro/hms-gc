-- Migration : note de comportement (tnComporte / nComporte)
-- profId et matiereId deviennent nullable (une note de comportement n'a ni prof ni matière).
-- Backup effectué avant exécution ; les notes existantes sont copiées.

CREATE TABLE "Note_new" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "typeNote" TEXT NOT NULL,
    "date" DATETIME,
    "profId" TEXT,
    "matiereId" TEXT,
    "eleveId" TEXT,
    "numeros" TEXT NOT NULL DEFAULT '[]',
    "nExo" REAL,
    "nET" REAL,
    "nQuiz" REAL,
    "nExam" REAL,
    "nComporte" REAL,
    "exerciceId" TEXT,
    "quizId" TEXT,
    "examenId" TEXT,
    "exposeTpId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Note_prof_fkey" FOREIGN KEY ("profId") REFERENCES "Enseignant" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_matiere_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_eleve_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_exercice_fkey" FOREIGN KEY ("exerciceId") REFERENCES "Exercice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_quiz_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_examen_fkey" FOREIGN KEY ("examenId") REFERENCES "Examen" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_exposeTp_fkey" FOREIGN KEY ("exposeTpId") REFERENCES "ExposeTp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Copie des notes existantes
INSERT INTO "Note_new" (
  "id", "typeNote", "date", "profId", "matiereId", "eleveId", "numeros",
  "nExo", "nET", "nQuiz", "nExam", "nComporte",
  "exerciceId", "quizId", "examenId", "exposeTpId",
  "createdAt", "updatedAt"
)
SELECT
  "id", "typeNote", "date", "profId", "matiereId", "eleveId", "numeros",
  "nExo", "nET", "nQuiz", "nExam", NULL,
  "exerciceId", "quizId", "examenId", "exposeTpId",
  "createdAt", "updatedAt"
FROM "Note";

DROP TABLE "Note";
ALTER TABLE "Note_new" RENAME TO "Note";

CREATE UNIQUE INDEX "Note_eleveId_exerciceId_key" ON "Note"("eleveId", "exerciceId");
CREATE UNIQUE INDEX "Note_eleveId_quizId_key" ON "Note"("eleveId", "quizId");
CREATE UNIQUE INDEX "Note_eleveId_examenId_key" ON "Note"("eleveId", "examenId");
CREATE UNIQUE INDEX "Note_exposeTpId_key" ON "Note"("exposeTpId");
CREATE INDEX "Note_profId_typeNote_idx" ON "Note"("profId", "typeNote");
CREATE INDEX "Note_matiereId_typeNote_idx" ON "Note"("matiereId", "typeNote");
CREATE INDEX "Note_eleveId_idx" ON "Note"("eleveId");
