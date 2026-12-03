CREATE TABLE "FpjPresence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL,
    "debut" TEXT NOT NULL,
    "fin" TEXT NOT NULL,
    "observations" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'NON_FAIT',
    "enseignantId" TEXT NOT NULL,
    "classeId" TEXT,
    "classeTypeId" TEXT,
    "lieuId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FpjPresence_enseignantId_fkey" FOREIGN KEY ("enseignantId") REFERENCES "Enseignant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FpjPresence_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FpjPresence_classeTypeId_fkey" FOREIGN KEY ("classeTypeId") REFERENCES "ClasseType" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FpjPresence_lieuId_fkey" FOREIGN KEY ("lieuId") REFERENCES "LieuEcole" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "FpjPresence_enseignantId_date_idx" ON "FpjPresence"("enseignantId", "date");
CREATE INDEX "FpjPresence_date_idx" ON "FpjPresence"("date");
CREATE INDEX "FpjPresence_classeTypeId_idx" ON "FpjPresence"("classeTypeId");
