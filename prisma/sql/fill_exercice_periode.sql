UPDATE "Exercice" SET "periode" = 1 WHERE "date" >= '2026-09-07T12:00:00.000Z' AND "date" <= '2026-10-30T12:00:00.000Z';
UPDATE "Exercice" SET "periode" = 2 WHERE "date" >= '2026-11-09T12:00:00.000Z' AND "date" <= '2026-12-19T12:00:00.000Z';
UPDATE "Exercice" SET "periode" = 3 WHERE "date" >= '2027-01-04T12:00:00.000Z' AND "date" <= '2027-02-26T12:00:00.000Z';
UPDATE "Exercice" SET "periode" = 4 WHERE "date" >= '2027-03-01T12:00:00.000Z' AND "date" <= '2027-04-30T12:00:00.000Z';
UPDATE "Exercice" SET "periode" = 5 WHERE "date" >= '2027-05-10T12:00:00.000Z' AND "date" <= '2027-07-03T12:00:00.000Z';
UPDATE "Exercice" SET "periode" = NULL WHERE "periode" IS NOT NULL AND ("date" IS NULL OR "date" < '2026-09-07T12:00:00.000Z' OR "date" > '2027-07-03T12:00:00.000Z');
