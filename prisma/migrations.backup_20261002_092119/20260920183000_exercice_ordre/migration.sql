-- AlterTable
ALTER TABLE "Exercice" ADD COLUMN "ordre" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Exercice_classeId_matiereId_ordre_idx" ON "Exercice"("classeId", "matiereId", "ordre");
