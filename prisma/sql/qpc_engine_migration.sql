-- Migration additive pour le moteur QPC (SQLite).
-- À exécuter UNE SEULE FOIS si vous n'utilisez pas `npx prisma db push`.
ALTER TABLE "ChampionPartie" ADD COLUMN "currentRound" TEXT NOT NULL DEFAULT 'm1';
ALTER TABLE "ChampionPartie" ADD COLUMN "questionsJson" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "qualifiedIdsJson" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "roundProgressJson" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "completedRound2Json" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "finalistsJson" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "tieBreakIdsJson" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "faceoffScoresJson" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "activePlayerId" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "roundDeadline" DATETIME;
ALTER TABLE "ChampionPartie" ADD COLUMN "winnerId" TEXT;
ALTER TABLE "ChampionPartie" ADD COLUMN "buzzerEleveId" TEXT;
ALTER TABLE "Exercice" ADD COLUMN "championIndicesJson" TEXT;
ALTER TABLE "Quiz" ADD COLUMN "championIndicesJson" TEXT;
