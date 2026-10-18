-- Migration : periode des exercices (derivee de la date, comme pour les examens)
-- Backup effectue avant execution ; aucune donnee supprimee.

ALTER TABLE "Exercice" ADD COLUMN "periode" INTEGER;
CREATE INDEX IF NOT EXISTS "Exercice_classeTypeId_periode_ordre_idx" ON "Exercice"("classeTypeId", "periode", "ordre");
