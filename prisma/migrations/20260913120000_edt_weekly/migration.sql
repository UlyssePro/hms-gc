-- CreateTable
CREATE TABLE "EdtSemaine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "debut" DATETIME NOT NULL,
    "fin" DATETIME NOT NULL,
    "reference" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EdtSemaine_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_GrilleEmploiTemps" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "edtSemaineId" TEXT,
    "position" INTEGER NOT NULL,
    "annee" TEXT,
    "jour" INTEGER NOT NULL,
    "task" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'NON_FAIT',
    "enseignantId" TEXT NOT NULL,
    "matiereId" TEXT,
    "classeId" TEXT NOT NULL,
    "lieuId" TEXT,
    "horaireId" TEXT,
    "date" DATETIME,
    CONSTRAINT "GrilleEmploiTemps_edtSemaineId_fkey" FOREIGN KEY ("edtSemaineId") REFERENCES "EdtSemaine" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GrilleEmploiTemps_enseignantId_fkey" FOREIGN KEY ("enseignantId") REFERENCES "Enseignant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "GrilleEmploiTemps_matiereId_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GrilleEmploiTemps_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "GrilleEmploiTemps_lieuId_fkey" FOREIGN KEY ("lieuId") REFERENCES "LieuEcole" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_GrilleEmploiTemps" ("annee", "classeId", "date", "enseignantId", "horaireId", "id", "jour", "lieuId", "matiereId", "position", "statut", "task") SELECT "annee", "classeId", "date", "enseignantId", "horaireId", "id", "jour", "lieuId", "matiereId", "position", "statut", "task" FROM "GrilleEmploiTemps";
DROP TABLE "GrilleEmploiTemps";
ALTER TABLE "new_GrilleEmploiTemps" RENAME TO "GrilleEmploiTemps";
CREATE INDEX "GrilleEmploiTemps_edtSemaineId_idx" ON "GrilleEmploiTemps"("edtSemaineId");
CREATE UNIQUE INDEX "GrilleEmploiTemps_edtSemaineId_classeId_jour_position_key" ON "GrilleEmploiTemps"("edtSemaineId", "classeId", "jour", "position");
CREATE UNIQUE INDEX "GrilleEmploiTemps_edtSemaineId_enseignantId_jour_position_key" ON "GrilleEmploiTemps"("edtSemaineId", "enseignantId", "jour", "position");
CREATE TABLE "new_Repartition" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "numItem" TEXT,
    "semaine" INTEGER NOT NULL,
    "date" DATETIME,
    "jour" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "taux" INTEGER,
    "statut" TEXT NOT NULL DEFAULT 'NON_FAIT',
    "task" TEXT,
    "devoir" TEXT,
    "observation" TEXT,
    "other" TEXT,
    "sessionId" TEXT,
    "classeId" TEXT NOT NULL,
    "matiereId" TEXT NOT NULL,
    "enseignantId" TEXT,
    "lieuId" TEXT,
    "periodeId" TEXT,
    "sourceGrilleId" TEXT,
    "horaireId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Repartition_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Repartition_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Repartition_matiereId_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Repartition_enseignantId_fkey" FOREIGN KEY ("enseignantId") REFERENCES "Enseignant" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Repartition_lieuId_fkey" FOREIGN KEY ("lieuId") REFERENCES "LieuEcole" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Repartition_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Repartition_sourceGrilleId_fkey" FOREIGN KEY ("sourceGrilleId") REFERENCES "GrilleEmploiTemps" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Repartition" ("classeId", "createdAt", "date", "devoir", "enseignantId", "horaireId", "id", "jour", "lieuId", "matiereId", "numItem", "observation", "other", "periodeId", "position", "semaine", "sessionId", "sourceGrilleId", "statut", "task", "taux", "updatedAt") SELECT "classeId", "createdAt", "date", "devoir", "enseignantId", "horaireId", "id", "jour", "lieuId", "matiereId", "numItem", "observation", "other", "periodeId", "position", "semaine", "sessionId", "sourceGrilleId", "statut", "task", "taux", "updatedAt" FROM "Repartition";
DROP TABLE "Repartition";
ALTER TABLE "new_Repartition" RENAME TO "Repartition";
CREATE INDEX "Repartition_classeId_matiereId_statut_idx" ON "Repartition"("classeId", "matiereId", "statut");
CREATE INDEX "Repartition_semaine_idx" ON "Repartition"("semaine");
CREATE UNIQUE INDEX "Repartition_classeId_matiereId_semaine_jour_position_key" ON "Repartition"("classeId", "matiereId", "semaine", "jour", "position");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "EdtSemaine_sessionId_debut_idx" ON "EdtSemaine"("sessionId", "debut");

-- CreateIndex
CREATE UNIQUE INDEX "EdtSemaine_sessionId_numero_key" ON "EdtSemaine"("sessionId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "EdtSemaine_sessionId_debut_fin_key" ON "EdtSemaine"("sessionId", "debut", "fin");
