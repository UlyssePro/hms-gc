-- Migration : état de comportement de l'élève (Eleve.libeleComporte)
-- Colonne nullable, Enum EtatComporte. Backup effectué avant exécution.

ALTER TABLE "Eleve" ADD COLUMN "libeleComporte" TEXT;
