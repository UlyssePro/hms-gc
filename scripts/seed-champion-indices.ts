import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "../src/generated/prisma/client";

type SourceType = "exercice" | "quiz";

type ClueEntry = {
  sourceType: SourceType;
  sourceId: string;
  indices: string[];
};

function isClueSet(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((clue) => typeof clue === "string" && clue.trim().length > 0)
  );
}

function hasStoredClues(value: string | null): boolean {
  if (!value) return false;
  try {
    return isClueSet(JSON.parse(value));
  } catch {
    return false;
  }
}

const catalogPath = resolve(
  process.cwd(),
  "prisma",
  "data",
  "champion-indices.json",
);
const rawCatalog: unknown = JSON.parse(readFileSync(catalogPath, "utf8"));
if (!rawCatalog || typeof rawCatalog !== "object" || Array.isArray(rawCatalog)) {
  throw new Error("Le catalogue d'indices doit être un objet JSON.");
}

const entries: ClueEntry[] = Object.entries(rawCatalog).map(([key, value]) => {
  const [sourceType, sourceId, ...extra] = key.split(":");
  if (
    extra.length > 0 ||
    (sourceType !== "exercice" && sourceType !== "quiz") ||
    !sourceId ||
    !isClueSet(value)
  ) {
    throw new Error(`Entrée invalide dans le catalogue : ${key}`);
  }
  return { sourceType, sourceId, indices: value.map((clue) => clue.trim()) };
});

if (entries.length !== 160) {
  throw new Error(`Le catalogue doit contenir 160 questions, reçu : ${entries.length}.`);
}

const prisma = new PrismaClient({
  adapter: new PrismaLibSql({
    url: process.env.DATABASE_URL || "file:./dev.db",
  }),
});

try {
  const [exercices, quizzes] = await Promise.all([
    prisma.exercice.findMany({
      select: { id: true, championIndicesJson: true },
    }),
    prisma.quiz.findMany({
      select: { id: true, championIndicesJson: true },
    }),
  ]);
  const sourceRows = {
    exercice: new Map(exercices.map((row) => [row.id, row.championIndicesJson])),
    quiz: new Map(quizzes.map((row) => [row.id, row.championIndicesJson])),
  };
  const missing = entries.filter(
    ({ sourceType, sourceId }) => !sourceRows[sourceType].has(sourceId),
  );
  if (missing.length > 0) {
    throw new Error(
      `Questions sources introuvables (${missing.length}) : ${missing
        .map(({ sourceType, sourceId }) => `${sourceType}:${sourceId}`)
        .join(", ")}`,
    );
  }

  const malformedExisting = entries.filter(({ sourceType, sourceId }) => {
    const stored = sourceRows[sourceType].get(sourceId);
    return (
      stored !== null &&
      stored !== undefined &&
      stored !== "" &&
      !hasStoredClues(stored)
    );
  });
  if (malformedExisting.length > 0) {
    throw new Error(
      `Indices déjà enregistrés mais invalides : ${malformedExisting
        .map(({ sourceType, sourceId }) => `${sourceType}:${sourceId}`)
        .join(", ")}`,
    );
  }

  let inserted = 0;
  let preserved = 0;
  for (const { sourceType, sourceId, indices } of entries) {
    const stored = sourceRows[sourceType].get(sourceId);
    if (stored) {
      preserved += 1;
      continue;
    }

    const data = { championIndicesJson: JSON.stringify(indices) };
    const result =
      sourceType === "exercice"
        ? await prisma.exercice.updateMany({
            where: { id: sourceId, championIndicesJson: stored },
            data,
          })
        : await prisma.quiz.updateMany({
            where: { id: sourceId, championIndicesJson: stored },
            data,
          });
    if (result.count !== 1) {
      throw new Error(`Écriture concurrente détectée pour ${sourceType}:${sourceId}.`);
    }
    inserted += 1;
  }

  console.log(
    `Indices QPC vérifiés : ${entries.length} questions, ${inserted} ajoutées, ${preserved} déjà renseignées.`,
  );
} finally {
  await prisma.$disconnect();
}
