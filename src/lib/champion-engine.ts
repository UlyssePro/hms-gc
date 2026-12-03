/** Règles métier de Questions pour un champion. Ce module ne dépend ni de React ni de Prisma. */

export type Manche = "m1" | "m2" | "m3";

export const TARGET_M1 = 9;
export const TARGET_M2 = 4;
export const TARGET_M3 = 12; // Validé : officiel 12 points
export const ROUND2_DURATION_SEC = 40; // 40 secondes pour le 4 à la suite
export const ANSWER_DURATION_MS = 5000; // Temps maximal pour répondre après un buzzer
export const FACEOFF_DURATION_SEC = 20;
export const FACEOFF_STAGE_DEADLINES_SEC = [8, 14, 18, 20] as const;
export const REQUIRED_CANDIDATS = 4; // Exactement 4 candidats sur le plateau

export const MANCHE_CONFIG: Record<
  Manche,
  { label: string; mode: "buzz" | "serie"; target: number; minQuestions: number }
> = {
  m1: { label: "9 points gagnants", mode: "buzz", target: TARGET_M1, minQuestions: 9 },
  m2: { label: "4 à la suite", mode: "serie", target: TARGET_M2, minQuestions: 4 },
  m3: { label: "Face-à-face", mode: "buzz", target: TARGET_M3, minQuestions: 12 },
};

export type QuestionQpc = {
  sourceType: "exercice" | "quiz";
  sourceId: string;
  question: string;
  reponse: string;
  indices?: string[];
  categorie?: string | null;
  niveau?: string | null;
  points?: number;
  manche: Manche;
};

export type ProgressionJoueur = { current: number; best: number };
export type ProgressionManche2 = Record<string, ProgressionJoueur>;

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

export function parseFaceoffClues(value: unknown): string[] {
  const parsed =
    typeof value === "string" ? parseJson<unknown>(value, null) : value;
  if (!Array.isArray(parsed) || parsed.length !== 4) return ["", "", "", ""];
  return parsed.map((clue) => String(clue ?? "").trim());
}

export function normalizeQuestions(input: unknown): QuestionQpc[] {
  if (!Array.isArray(input)) throw new Error("La liste des questions est invalide.");
  const seen = new Set<string>();
  return input.map((raw, index) => {
    const q = raw as Record<string, unknown>;
    const sourceType = q?.sourceType;
    const sourceId = String(q?.sourceId ?? "").trim();
    const manche = q?.manche;
    const question = String(q?.question ?? "").trim();
    const reponse = String(q?.reponse ?? "").trim();
    const indices = Array.isArray(q?.indices)
      ? q.indices.map((indice) => String(indice ?? "").trim()).filter(Boolean)
      : [];
    if (sourceType !== "exercice" && sourceType !== "quiz") throw new Error(`Type invalide à la question ${index + 1}.`);
    if (!sourceId || !question || !reponse) throw new Error(`Question ${index + 1} incomplète.`);
    if (manche !== "m1" && manche !== "m2" && manche !== "m3") throw new Error(`Manche invalide à la question ${index + 1}.`);
    if (manche === "m3" && indices.length !== 4) {
      throw new Error(`Question ${index + 1} du Face-à-face : saisissez exactement 4 indices.`);
    }
    const key = `${sourceType}:${sourceId}`;
    if (seen.has(key)) throw new Error("Une même question ne peut pas être sélectionnée deux fois.");
    seen.add(key);
    return {
      sourceType, sourceId, question, reponse, manche,
      indices: indices.length > 0 ? indices : undefined,
      points: Number(q.points) > 0 ? Number(q.points) : 1,
      categorie: typeof q.categorie === "string" ? q.categorie : null,
      niveau: typeof q.niveau === "string" ? q.niveau : null,
    };
  });
}

export function getFaceoffClueIssues(
  questions: readonly Pick<QuestionQpc, "manche" | "indices">[],
): string[] {
  return questions.flatMap((question, index) => {
    const count = question.indices?.filter((indice) => indice.trim().length > 0).length ?? 0;
    return question.manche === "m3" && count !== 4
      ? [`Question Face-à-face ${index + 1} : ${count}/4 indices saisis.`]
      : [];
  });
}

export function getQuestionMinimumIssues(
  questions: readonly Pick<QuestionQpc, "manche">[],
): string[] {
  const manches: Manche[] = ["m1", "m2", "m3"];
  return manches.flatMap((manche) => {
    const minimum = MANCHE_CONFIG[manche].minQuestions;
    const count = questions.filter((question) => question.manche === manche).length;
    return count < minimum
      ? [
          `${MANCHE_CONFIG[manche].label} : ${count}/${minimum} questions (${minimum - count} manquante(s)).`,
        ]
      : [];
  });
}

export function normalizeRoundProgress(value: unknown): ProgressionManche2 {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: ProgressionManche2 = {};
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === "number") {
      const n = Math.max(0, Math.min(4, Math.floor(raw)));
      result[id] = { current: n, best: n };
      continue;
    }
    if (raw && typeof raw === "object") {
      const item = raw as Record<string, unknown>;
      const current = Math.max(0, Math.min(4, Number(item.current) || 0));
      const best = Math.max(current, Math.min(4, Number(item.best) || 0));
      result[id] = { current, best };
    }
  }
  return result;
}

/**
 * Calcul du 4 à la suite (Manche 2).
 * Une mauvaise réponse remet la série en cours (`current`) à 0,
 * mais conserve le meilleur score (`best`) et NE termine PAS le tour tant que le chrono n'est pas expiré
 * (sauf si le joueur atteint 4/4 qui termine immédiatement le tour avec succès).
 */
export function applyFourInARow(
  progress: ProgressionManche2,
  playerId: string,
  isCorrect: boolean,
): { progress: ProgressionManche2; current: number; best: number; completed: boolean } {
  const previous = progress[playerId] ?? { current: 0, best: 0 };
  const current = isCorrect ? Math.min(TARGET_M2, previous.current + 1) : 0;
  const best = Math.max(previous.best, current);
  const next = { ...progress, [playerId]: { current, best } };
  return { progress: next, current, best, completed: current === TARGET_M2 };
}

/**
 * Points dégressifs du Face-à-face (Manche 3) selon le palier d'indice (4, 3, 2, 1).
 */
export function faceoffPoints(clueLevel: number): number {
  const level = Math.max(1, Math.min(4, Math.floor(clueLevel)));
  return 5 - level;
}

/**
 * Évalue les qualifications en Manche 1 (« 9 points gagnants »).
 * Les 3 premiers candidats à atteindre 9 points sont qualifiés.
 * Le 4ème est éliminé.
 */
export function checkManche1Status(candidats: { eleveId: string; score: number; qualified: boolean; eliminated: boolean; out: boolean }[]): {
  qualifiedIds: string[];
  eliminatedId: string | null;
  tieBreakIds: string[] | null;
  mancheCompleted: boolean;
} {
  const active = candidats.filter((c) => !c.out);
  const qualified = active.filter((c) => c.qualified || c.score >= TARGET_M1);
  const notQualified = active.filter((c) => !qualified.some((q) => q.eleveId === c.eleveId));

  // Si 3 sont qualifiés, le 4ème restant est éliminé
  if (qualified.length >= 3) {
    const eliminated = notQualified[0] ?? null;
    return {
      qualifiedIds: qualified.slice(0, 3).map((c) => c.eleveId),
      eliminatedId: eliminated ? eliminated.eleveId : null,
      tieBreakIds: null,
      mancheCompleted: true,
    };
  }

  // Si moins de 3 qualifiés mais plusieurs ex æquo pour la dernière place qualificative
  const tiedAtTarget = notQualified.filter((c) => c.score >= TARGET_M1);
  if (qualified.length + tiedAtTarget.length > 3) {
    return {
      qualifiedIds: qualified.map((c) => c.eleveId),
      eliminatedId: null,
      tieBreakIds: tiedAtTarget.map((c) => c.eleveId),
      mancheCompleted: false,
    };
  }

  return {
    qualifiedIds: qualified.map((c) => c.eleveId),
    eliminatedId: null,
    tieBreakIds: null,
    mancheCompleted: false,
  };
}

/**
 * Évalue les finalistes en Manche 2 (« 4 à la suite ») une fois que tous ont joué.
 * Les 2 meilleurs scores sont qualifiés pour le Face-à-face.
 */
export function checkManche2Finalists(candidats: { eleveId: string; score: number; out: boolean }[]): {
  finalistIds: string[];
  eliminatedId: string | null;
  tieBreakIds: string[] | null;
} {
  const eligible = candidats.filter((c) => !c.out);
  if (eligible.length < 3) {
    return {
      finalistIds: eligible.map((c) => c.eleveId),
      eliminatedId: null,
      tieBreakIds: null,
    };
  }

  // Trier par score décroissant
  const sorted = [...eligible].sort((a, b) => b.score - a.score);
  const first = sorted[0];
  const second = sorted[1];
  const third = sorted[2];

  // Si égalité entre le 2ème et le 3ème (et différent du 1er)
  if (second.score === third.score && first.score > second.score) {
    return {
      finalistIds: [first.eleveId],
      eliminatedId: null,
      tieBreakIds: [second.eleveId, third.eleveId],
    };
  }

  // Si égalité parfaite à 3 (ex: tous à 2 points ou 1 point)
  if (first.score === second.score && second.score === third.score) {
    return {
      finalistIds: [],
      eliminatedId: null,
      tieBreakIds: sorted.map((c) => c.eleveId),
    };
  }

  // Deux meilleurs scores distincts du troisième
  return {
    finalistIds: [first.eleveId, second.eleveId],
    eliminatedId: third.eleveId,
    tieBreakIds: null,
  };
}

