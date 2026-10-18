-- ============================================================================
-- Migration : simplifier le cahier de texte
-- - Repartition + RepartitionItem -> CahierTexte + Progression
-- ============================================================================

-- Désactiver les contraintes FK pour la durée de la migration
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

-- ---------------------------------------------------------------------------
-- 1. Créer CahierTexte
-- ---------------------------------------------------------------------------
CREATE TABLE "CahierTexte" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL,
    "jour" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "taux" INTEGER,
    "contenu" TEXT NOT NULL DEFAULT '',
    "devoir" TEXT,
    "observation" TEXT,
    "sessionId" TEXT,
    "classeId" TEXT NOT NULL,
    "matiereId" TEXT NOT NULL,
    "enseignantId" TEXT NOT NULL,
    "lieuId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CahierTexte_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CahierTexte_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CahierTexte_matiereId_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CahierTexte_enseignantId_fkey" FOREIGN KEY ("enseignantId") REFERENCES "Enseignant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CahierTexte_lieuId_fkey" FOREIGN KEY ("lieuId") REFERENCES "LieuEcole" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- ---------------------------------------------------------------------------
-- 2. Migrer les données Repartition -> CahierTexte
-- ---------------------------------------------------------------------------
-- regles :
-- - date manquante -> aujourd'hui (les 457 enregistrements ont tous une date)
-- - task NULL -> '' (contenu obligatoire)
-- - jour est déjà déduit de date dans les données existantes
-- - semaine, statut, other, sourceGrilleId, horaireId, periodeId sont supprimés
INSERT INTO "CahierTexte" (
    "id", "date", "jour", "position", "taux",
    "contenu", "devoir", "observation",
    "sessionId", "classeId", "matiereId", "enseignantId", "lieuId",
    "createdAt", "updatedAt"
)
SELECT
    id,
    COALESCE(date, CURRENT_TIMESTAMP),
    CASE
        WHEN date IS NOT NULL THEN (strftime('%w', date) + 1)
        ELSE (strftime('%w', "createdAt") + 1)
    END,
    position,
    taux,
    COALESCE(task, ''),
    devoir,
    observation,
    sessionId,
    classeId,
    matiereId,
    COALESCE(enseignantId, (SELECT id FROM "Enseignant" LIMIT 1)),
    lieuId,
    "createdAt",
    "updatedAt"
FROM "Repartition";

-- ---------------------------------------------------------------------------
-- 3. Créer Progression (vide)
-- ---------------------------------------------------------------------------
CREATE TABLE "Progression" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "semaine" INTEGER NOT NULL,
    "jour" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "statut" TEXT NOT NULL DEFAULT 'NON_FAIT',
    "contenuPrev" TEXT,
    "tauxPrev" INTEGER,
    "sessionId" TEXT,
    "classeId" TEXT NOT NULL,
    "matiereId" TEXT NOT NULL,
    "enseignantId" TEXT,
    "lieuId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Progression_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Progression_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Progression_matiereId_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Progression_enseignantId_fkey" FOREIGN KEY ("enseignantId") REFERENCES "Enseignant" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Progression_lieuId_fkey" FOREIGN KEY ("lieuId") REFERENCES "LieuEcole" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- ---------------------------------------------------------------------------
-- 4. Supprimer les anciennes tables
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS "RepartitionItem";
DROP TABLE IF EXISTS "Repartition";

-- ---------------------------------------------------------------------------
-- 5. Index CahierTexte
-- ---------------------------------------------------------------------------
CREATE INDEX "CahierTexte_classeId_matiereId_date_idx" ON "CahierTexte"("classeId", "matiereId", "date");
CREATE INDEX "CahierTexte_enseignantId_date_idx" ON "CahierTexte"("enseignantId", "date");
CREATE INDEX "CahierTexte_sessionId_idx" ON "CahierTexte"("sessionId");
CREATE UNIQUE INDEX "CahierTexte_classeId_matiereId_date_position_key" ON "CahierTexte"("classeId", "matiereId", "date", "position");

-- ---------------------------------------------------------------------------
-- 6. Index Progression
-- ---------------------------------------------------------------------------
CREATE INDEX "Progression_classeId_matiereId_semaine_idx" ON "Progression"("classeId", "matiereId", "semaine");
CREATE INDEX "Progression_semaine_idx" ON "Progression"("semaine");
CREATE UNIQUE INDEX "Progression_classeId_matiereId_semaine_jour_position_key" ON "Progression"("classeId", "matiereId", "semaine", "jour", "position");

-- Réactiver les contraintes FK
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
