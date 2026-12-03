-- CreateTable
CREATE TABLE "ReponseExercice" (
    "id" TEXT NOT NULL,
    "exerciceId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "reponseEleve" TEXT,
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReponseExercice_exerciceId_eleveId_key" ON "ReponseExercice"("exerciceId", "eleveId");

-- CreateIndex
CREATE INDEX "ReponseExercice_exerciceId_eleveId_idx" ON "ReponseExercice"("exerciceId", "eleveId");
