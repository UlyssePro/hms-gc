-- Table des réponses des élèves aux examens (miroir de ReponseExercice)
CREATE TABLE "ReponseExamen" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examenId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "reponseEleve" TEXT,
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "ReponseExamen_examenId_eleveId_key" ON "ReponseExamen"("examenId", "eleveId");
CREATE INDEX "ReponseExamen_examenId_eleveId_idx" ON "ReponseExamen"("examenId", "eleveId");
