-- Migration : note totale d'un lot d'examen (Note.periode)
-- + contrainte d'unicité (eleveId, typeNote, periode).
-- Backup effectué avant exécution ; les notes existantes sont conservées.

-- 1. Nouvelle colonne
ALTER TABLE "Note" ADD COLUMN "periode" INTEGER;

-- 2. Recalcul de l'index unique composite (l'ancien porte sur 2 colonnes)
DROP INDEX IF EXISTS "Note_eleveId_typeNote_periode_key";
CREATE UNIQUE INDEX "Note_eleveId_typeNote_periode_key" ON "Note"("eleveId", "typeNote", "periode");
