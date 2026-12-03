-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN "periode" INTEGER;

-- CreateIndex
CREATE INDEX "Quiz_classeTypeId_periode_ordre_idx" ON "Quiz"("classeTypeId", "periode", "ordre");
