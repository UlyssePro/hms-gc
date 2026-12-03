-- AddDateFields
-- Manually applied via prisma db execute

PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

ALTER TABLE "Lecon" ADD COLUMN "date" DATETIME;
ALTER TABLE "Exercice" ADD COLUMN "date" DATETIME;
ALTER TABLE "Quiz" ADD COLUMN "date" DATETIME;
ALTER TABLE "Examen" ADD COLUMN "date" DATETIME;

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
