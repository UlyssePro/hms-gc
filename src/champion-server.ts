import type { Server, Socket } from "socket.io";
import fs from "fs";
import path from "path";
import { prisma } from "./lib/prisma";
import {
  TARGET_M1,
  TARGET_M2,
  TARGET_M3,
  ROUND2_DURATION_SEC,
  ANSWER_DURATION_MS,
  FACEOFF_DURATION_SEC,
  FACEOFF_STAGE_DEADLINES_SEC,
  REQUIRED_CANDIDATS,
  getFaceoffClueIssues,
  getQuestionMinimumIssues,
  checkManche1Status,
  checkManche2Finalists,
  faceoffPoints,
} from "./lib/champion-engine";

export type MancheId = "m1" | "m2" | "m3";
export const WORD_MS = 300;

export const MANCHES: Record<
  MancheId,
  { label: string; mode: "buzz" | "serie"; target: number }
> = {
  m1: { label: "9 points gagnants", mode: "buzz", target: TARGET_M1 },
  m2: { label: "4 à la suite", mode: "serie", target: TARGET_M2 },
  m3: { label: "Face-à-face", mode: "buzz", target: TARGET_M3 }, // Validé : officiel 12 points
};

export type Question = {
  sourceType: string;
  sourceId: string;
  question: string;
  reponse: string;
  indices?: string[];
  categorie?: string | null;
  niveau?: string | null;
  points: number;
  manche: MancheId;
};

export type Candidat = {
  eleveId: string;
  name: string;
  photo?: string | null;
  genre?: { gen?: string | null } | null;
  numero?: string | null;
  score: number;
  locked: boolean;
  out: boolean;
  qualified: boolean;
  eliminated: boolean;
  streak: number;
  done: boolean;
};

export type Phase =
  | "lobby"
  | "faceoff-choice"
  | "reading"
  | "buzzed"
  | "reveal"
  | "manche-end";

export type Game = {
  partieId: string;
  classeId: string | null;
  lanceurNom?: string;
  manche: MancheId;
  phase: Phase;
  candidats: Candidat[];
  questions: Question[];
  index: number;
  startedAt: number | null;
  fullyRead: boolean;
  buzz: { eleveId: string; elapsedMs: number | null; at: number } | null;
  activeId: string | null; // Candidat qui joue en Manche 2
  round2Timer: { startedAt: number; durationSec: number } | null; // Chrono 40s
  clueLevel: number; // Palier d'indice en Face-à-face (1 => 4pts, 2 => 3pts, 3 => 2pts, 4 => 1pt)
  faceoffChooserId: string | null;
  faceoffHandId: string | null;
  faceoffNextChooserId: string | null;
  faceoffStartAt: number | null;
  faceoffPausedAt: number | null;
  faceoffClueIndex: number;
  lastResult: {
    seq: number;
    eleveId: string | null;
    correct: boolean;
    points: number;
  } | null;
  seq: number;
  played: number[];
  tieBreak: string[] | null;
  winnerId: string | null;
  updatedAt: number;
};

/* ── Persistance multi-parties ── */
const SAVE_FILE = path.join(process.cwd(), ".champion-state.json");
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

const games = new Map<string, Game>();
const classGames = new Map<string, string>(); // classeId -> partieId
const round2Timeouts = new Map<string, ReturnType<typeof setTimeout>>();
const buzzTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
const faceoffTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
let lastActivePartieId: string | null = null;

function loadAllGames(): void {
  try {
    if (!fs.existsSync(SAVE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(SAVE_FILE, "utf8"));
    const now = Date.now();
    if (raw && typeof raw === "object") {
      if (raw.partieId) {
        if (now - (raw.updatedAt ?? 0) <= MAX_AGE_MS) {
          games.set(raw.partieId, raw);
          if (raw.classeId) classGames.set(raw.classeId, raw.partieId);
          lastActivePartieId = raw.partieId;
        }
      } else {
        for (const [id, g] of Object.entries(raw as Record<string, Game>)) {
          if (g?.partieId && now - (g.updatedAt ?? 0) <= MAX_AGE_MS) {
            games.set(id, g);
            if (g.classeId) classGames.set(g.classeId, id);
            lastActivePartieId = id;
          }
        }
      }
    }
  } catch (e) {
    console.error("[ChampionServer] Erreur chargement sauvegarde:", e);
  }
}

loadAllGames();

function saveAllGames(): void {
  try {
    const obj: Record<string, Game> = {};
    for (const [id, g] of games.entries()) {
      obj[id] = g;
    }
    fs.writeFileSync(SAVE_FILE, JSON.stringify(obj));
  } catch {
    /* disque en lecture seule */
  }
}

function getGame(partieId?: string | null): Game | null {
  if (partieId && games.has(partieId)) return games.get(partieId)!;
  if (lastActivePartieId && games.has(lastActivePartieId)) return games.get(lastActivePartieId)!;
  if (games.size > 0) return Array.from(games.values())[0];
  return null;
}

const isProf = (s: Socket) => s.rooms.has("role:prof") || (s.data as any)?.userRole?.toLowerCase() === "prof";

function view(g: Game, withAnswers: boolean) {
  const revealed = g.phase === "reveal" || g.phase === "manche-end";
  return {
    now: Date.now(),
    partieId: g.partieId,
    classeId: g.classeId,
    lanceurNom: g.lanceurNom,
    manche: g.manche,
    mancheInfo: MANCHES[g.manche],
    phase: g.phase,
    candidats: g.candidats,
    index: g.index,
    startedAt: g.startedAt,
    fullyRead: g.fullyRead,
    buzz: g.buzz,
    activeId: g.activeId,
    round2Timer: g.round2Timer,
    clueLevel: g.clueLevel,
    faceoffChooserId: g.faceoffChooserId,
    faceoffHandId: g.faceoffHandId,
    faceoffStartAt: g.faceoffStartAt,
    faceoffPausedAt: g.faceoffPausedAt,
    faceoffClueIndex: g.faceoffClueIndex,
    lastResult: g.lastResult,
    played: g.played,
    tieBreak: g.tieBreak,
    winnerId: g.winnerId,
    questions: g.questions.map((q, i) => {
      const currentFaceoffQuestion = q.manche === "m3" && i === g.index;
      const visibleClueCount = currentFaceoffQuestion
        ? Math.max(0, (g.faceoffClueIndex ?? -1) + 1)
        : 0;
      return {
        ...q,
        question: withAnswers || q.manche !== "m3" ? q.question : "",
        indices: withAnswers
          ? q.indices
          : currentFaceoffQuestion
            ? q.indices?.slice(0, visibleClueCount) ?? []
            : [],
        reponse: withAnswers || (revealed && i === g.index) ? q.reponse : undefined,
      };
    }),
  };
}

type SyncDbOptions = {
  lastReponse?: {
    sourceType: string;
    sourceId: string;
    eleveId: string;
    isCorrect: boolean;
    points: number;
  };
};

function broadcast(io: Server, g: Game, syncOptions?: SyncDbOptions) {
  g.updatedAt = Date.now();
  saveAllGames();

  const profView = view(g, true);
  const eleveView = view(g, false);

  // Émission ciblée aux salons de la partie
  io.to(`partie:${g.partieId}:prof`).emit("champion-state", profView);
  io.to(`partie:${g.partieId}:eleve`).emit("champion-state", eleveView);
  io.to(`partie:${g.partieId}`).emit("champion-state", eleveView);

  // Rétrocompatibilité globale pour les vues en écoute
  io.to("role:prof").emit("champion-state", profView);
  io.to("role:eleve").emit("champion-state", eleveView);

  // Synchronisation en base SQLite en tâche de fond (non bloquante)
  syncGameToDb(g, syncOptions).catch((err) => {
    console.error(`[ChampionServer] Erreur sync DB partie ${g.partieId}:`, err);
  });
}

function clearRound2Timeout(partieId: string) {
  const timeout = round2Timeouts.get(partieId);
  if (timeout) clearTimeout(timeout);
  round2Timeouts.delete(partieId);
}

function clearBuzzTimeout(partieId: string) {
  const timeout = buzzTimeouts.get(partieId);
  if (timeout) clearTimeout(timeout);
  buzzTimeouts.delete(partieId);
}

function clearFaceoffTimeout(partieId: string) {
  const timeout = faceoffTimeouts.get(partieId);
  if (timeout) clearTimeout(timeout);
  faceoffTimeouts.delete(partieId);
}

function scheduleFaceoffTimeout(io: Server, g: Game) {
  if (
    g.manche !== "m3" ||
    g.phase !== "reading" ||
    !g.faceoffStartAt ||
    g.faceoffPausedAt !== null ||
    faceoffTimeouts.has(g.partieId)
  ) {
    return;
  }

  const startedAt = g.faceoffStartAt;
  const clueIndex = g.faceoffClueIndex;
  const deadlineSeconds = Math.min(
    FACEOFF_DURATION_SEC,
    FACEOFF_STAGE_DEADLINES_SEC[
      Math.min(clueIndex, FACEOFF_STAGE_DEADLINES_SEC.length - 1)
    ],
  );
  const deadline = startedAt + deadlineSeconds * 1000;
  const timeout = setTimeout(() => {
    if (faceoffTimeouts.get(g.partieId) !== timeout) return;
    faceoffTimeouts.delete(g.partieId);

    const current = games.get(g.partieId);
    if (
      current !== g ||
      current.manche !== "m3" ||
      current.phase !== "reading" ||
      current.faceoffStartAt !== startedAt ||
      current.faceoffClueIndex !== clueIndex ||
      current.faceoffPausedAt !== null
    ) {
      return;
    }

    const remaining = deadline - Date.now();
    if (remaining > 0) {
      scheduleFaceoffTimeout(io, current);
      return;
    }

    if (clueIndex < 3) {
      current.faceoffClueIndex = clueIndex + 1;
      current.clueLevel = current.faceoffClueIndex + 1;
      const question = current.questions[current.index];
      if (question) question.points = faceoffPoints(current.clueLevel);
      scheduleFaceoffTimeout(io, current);
    } else {
      current.phase = "reveal";
      const chooser = current.faceoffChooserId;
      const nextChooser = eligible(current).find(
        (candidate) => candidate.eleveId !== chooser,
      );
      current.faceoffNextChooserId = nextChooser?.eleveId ?? chooser;
      current.faceoffChooserId = null;
      current.faceoffHandId = null;
      current.faceoffStartAt = null;
      current.faceoffPausedAt = null;
    }
    broadcast(io, current);
  }, Math.max(0, deadline - Date.now()));

  faceoffTimeouts.set(g.partieId, timeout);
}

function resumeFaceoffClock(io: Server, g: Game) {
  if (g.faceoffStartAt && g.faceoffPausedAt !== null) {
    g.faceoffStartAt += Date.now() - g.faceoffPausedAt;
    g.faceoffPausedAt = null;
  }
  scheduleFaceoffTimeout(io, g);
}

function recordWrongBuzz(io: Server, g: Game): SyncDbOptions | null {
  if (g.phase !== "buzzed" || !g.buzz) return null;
  const q = g.questions[g.index];
  const candidate = g.candidats.find((item) => item.eleveId === g.buzz!.eleveId);
  if (!q || !candidate) return null;

  clearBuzzTimeout(g.partieId);
  g.seq += 1;
  candidate.locked = true;
  g.lastResult = {
    seq: g.seq,
    eleveId: candidate.eleveId,
    correct: false,
    points: 0,
  };
  g.buzz = null;
  const remaining = eligible(g).filter(
    (item) => !item.locked && (g.manche === "m1" ? !item.qualified : true),
  );
  if (g.manche === "m3") {
    const nextHand = remaining.find((item) => item.eleveId !== candidate.eleveId);
    if (nextHand && g.faceoffStartAt) {
      g.faceoffHandId = nextHand.eleveId;
      g.phase = "reading";
      g.fullyRead = true;
      resumeFaceoffClock(io, g);
    } else {
      clearFaceoffTimeout(g.partieId);
      g.faceoffHandId = null;
      g.faceoffStartAt = null;
      g.faceoffPausedAt = null;
      g.phase = "reveal";
    }
  } else if (remaining.length === 0) {
    g.phase = "reveal";
  } else {
    g.phase = "reading";
    g.fullyRead = true;
  }

  return {
    lastReponse: {
      sourceType: q.sourceType,
      sourceId: q.sourceId,
      eleveId: candidate.eleveId,
      isCorrect: false,
      points: 0,
    },
  };
}

function scheduleBuzzTimeout(io: Server, g: Game) {
  if (!g.buzz || g.phase !== "buzzed" || buzzTimeouts.has(g.partieId)) return;

  const buzzAt = g.buzz.at;
  const deadline = buzzAt + ANSWER_DURATION_MS;
  const timeout = setTimeout(() => {
    if (buzzTimeouts.get(g.partieId) !== timeout) return;
    buzzTimeouts.delete(g.partieId);

    const current = games.get(g.partieId);
    if (
      current !== g ||
      current.phase !== "buzzed" ||
      current.buzz?.at !== buzzAt
    ) {
      return;
    }

    const remaining = deadline - Date.now();
    if (remaining > 0) {
      scheduleBuzzTimeout(io, current);
      return;
    }

    const syncOptions = recordWrongBuzz(io, current);
    if (syncOptions) broadcast(io, current, syncOptions);
  }, Math.max(0, deadline - Date.now()));

  buzzTimeouts.set(g.partieId, timeout);
}

function finishManche2IfComplete(g: Game) {
  const remainingToPlay = g.candidats.filter((candidate) => !candidate.out && !candidate.done);
  if (remainingToPlay.length > 0) return;

  const { finalistIds, eliminatedId, tieBreakIds } = checkManche2Finalists(g.candidats);
  for (const candidate of g.candidats) {
    if (finalistIds.includes(candidate.eleveId)) candidate.qualified = true;
    if (eliminatedId === candidate.eleveId) {
      candidate.eliminated = true;
      candidate.out = true;
    }
  }
  g.tieBreak = tieBreakIds;
  g.phase = "manche-end";
}

function finishManche2Turn(g: Game) {
  clearRound2Timeout(g.partieId);
  const active = g.candidats.find((candidate) => candidate.eleveId === g.activeId);
  if (active) active.done = true;
  g.activeId = null;
  g.round2Timer = null;
  g.buzz = null;
  if (g.index >= 0) g.phase = "reveal";
  finishManche2IfComplete(g);
}

function scheduleRound2Timeout(io: Server, g: Game) {
  if (!g.activeId || !g.round2Timer || round2Timeouts.has(g.partieId)) return;

  const startedAt = g.round2Timer.startedAt;
  const deadline = startedAt + g.round2Timer.durationSec * 1000;
  const timeout = setTimeout(() => {
    if (round2Timeouts.get(g.partieId) !== timeout) return;
    round2Timeouts.delete(g.partieId);

    const current = games.get(g.partieId);
    if (
      current !== g ||
      current.round2Timer?.startedAt !== startedAt ||
      !current.activeId
    ) {
      return;
    }

    const remaining = deadline - Date.now();
    if (remaining > 0) {
      scheduleRound2Timeout(io, current);
      return;
    }

    finishManche2Turn(current);
    broadcast(io, current);
  }, Math.max(0, deadline - Date.now()));

  round2Timeouts.set(g.partieId, timeout);
}

function startRound2Timer(io: Server, g: Game) {
  clearRound2Timeout(g.partieId);
  g.round2Timer = {
    startedAt: Date.now(),
    durationSec: ROUND2_DURATION_SEC,
  };
  scheduleRound2Timeout(io, g);
}

async function syncGameToDb(g: Game, options?: SyncDbOptions) {
  try {
    // 1. Mise à jour des scores absolus des joueurs (source de vérité unique)
    for (const c of g.candidats) {
      await (prisma as any).championJoueur.updateMany({
        where: { partieId: g.partieId, eleveId: c.eleveId },
        data: { score: c.score },
      });
    }

    // 2. Enregistrement de la réponse si un verdict vient d'être posé
    if (options?.lastReponse) {
      const rep = options.lastReponse;
      await (prisma as any).championReponse.create({
        data: {
          partieId: g.partieId,
          sourceType: rep.sourceType,
          sourceId: rep.sourceId,
          eleveId: rep.eleveId,
          isCorrect: rep.isCorrect,
          points: rep.points,
        },
      });
    }

    // 3. Mise à jour de l'état global de la partie
    const currentQ = g.index >= 0 ? g.questions[g.index] : null;
    await (prisma as any).championPartie.update({
      where: { id: g.partieId },
      data: {
        currentRound: g.manche,
        currentSourceType: currentQ?.sourceType ?? null,
        currentSourceId: currentQ?.sourceId ?? null,
        winnerId: g.winnerId,
        activePlayerId: g.activeId,
        buzzerEleveId: g.buzz?.eleveId ?? null,
        status: g.winnerId ? "TERMINEE" : "EN_COURS",
        qualifiedIdsJson: JSON.stringify(g.candidats.filter((c) => c.qualified).map((c) => c.eleveId)),
      },
    });
  } catch {
    // Si la partie n'existe pas encore en base SQLite, on continue en mémoire
  }
}

/** À appeler quand un client s'identifie (reconnexion / rechargement de page). */
export function syncChampionTo(socket: Socket, role: string) {
  const isTeacher = role.toLowerCase() === "prof";
  const classeId = (socket.data as any)?.classeId;
  let targetGame: Game | null = null;

  if (classeId && classGames.has(classeId)) {
    targetGame = games.get(classGames.get(classeId)!) ?? null;
  }
  // Pour un professeur : accès à sa partie ou à la dernière partie active
  if (!targetGame && isTeacher) {
    targetGame = getGame();
  }
  // Pour un élève : STRICTEMENT la partie de sa classe (anti-fuite inter-classes)
  if (!targetGame) return;

  socket.join(`partie:${targetGame.partieId}`);
  if (isTeacher) {
    socket.join(`partie:${targetGame.partieId}:prof`);
  } else {
    socket.join(`partie:${targetGame.partieId}:eleve`);
  }

  socket.emit("launch-champion", {
    partieId: targetGame.partieId,
    classeId: targetGame.classeId,
    resync: true,
  });
  socket.emit("champion-state", view(targetGame, isTeacher));
}

function eligible(g: Game) {
  return g.candidats.filter((c) => !c.out && !c.eliminated);
}

export function registerChampionHandlers(io: Server, socket: Socket) {
  for (const game of games.values()) {
    scheduleRound2Timeout(io, game);
    scheduleBuzzTimeout(io, game);
    scheduleFaceoffTimeout(io, game);
  }

  // Un client qui (re)monte sa vue redemande l'état courant
  socket.on("champion-sync", (data?: { partieId?: string }) => {
    const isTeacher = isProf(socket);
    const classeId = (socket.data as any)?.classeId;
    let g = getGame(data?.partieId);

    // Si élève, vérifier la concordance de classe
    if (!isTeacher && g && g.classeId && classeId && g.classeId !== classeId) {
      return;
    }
    if (!g) return;

    socket.join(`partie:${g.partieId}`);
    if (isTeacher) socket.join(`partie:${g.partieId}:prof`);
    else socket.join(`partie:${g.partieId}:eleve`);
    socket.emit("champion-state", view(g, isTeacher));
  });

  socket.on("launch-champion", (data: any) => {
    if (!isProf(socket)) return;

    const rawCandidats = Array.isArray(data?.candidats) ? data.candidats : [];
    if (rawCandidats.length !== REQUIRED_CANDIDATS) {
      socket.emit("champion-error", {
        message: `La partie nécessite exactement ${REQUIRED_CANDIDATS} candidats.`,
      });
      return;
    }
    // Strict QPC : exactement 4 pupitres
    const candidats: Candidat[] = rawCandidats.slice(0, REQUIRED_CANDIDATS).map((c: any) => ({
      eleveId: String(c.eleveId),
      name: String(c.name ?? "Candidat"),
      photo: c.photo ?? null,
      genre: c.genre ?? null,
      numero: c.numero ?? null,
      score: 0,
      locked: false,
      out: false,
      qualified: false,
      eliminated: false,
      streak: 0,
      done: false,
    }));

    const questions: Question[] = (Array.isArray(data?.questions) ? data.questions : []).map((q: any) => ({
      sourceType: String(q.sourceType),
      sourceId: String(q.sourceId),
      question: String(q.question ?? ""),
      reponse: String(q.reponse ?? ""),
      indices: Array.isArray(q.indices)
        ? q.indices.map((indice: unknown) => String(indice ?? "").trim()).filter(Boolean)
        : [],
      categorie: q.categorie ?? null,
      niveau: q.niveau ?? null,
      points: Number(q.points) > 0 ? Number(q.points) : 1,
      manche: (["m1", "m2", "m3"].includes(q.manche) ? q.manche : "m1") as MancheId,
    }));

    const questionIssues = getQuestionMinimumIssues(questions);
    if (questionIssues.length > 0) {
      socket.emit("champion-error", {
        message: `Répartition insuffisante : ${questionIssues.join(" ")}`,
      });
      return;
    }
    const clueIssues = getFaceoffClueIssues(questions);
    if (clueIssues.length > 0) {
      socket.emit("champion-error", {
        message: `Indices du Face-à-face incomplets : ${clueIssues.join(" ")}`,
      });
      return;
    }

    const partieId = String(data?.partieId ?? `champion-${Date.now()}`);
    const classeId = data?.classeId ? String(data.classeId) : null;

    const newGame: Game = {
      partieId,
      classeId,
      lanceurNom: data?.lanceurNom ?? "Professeur",
      manche: "m1",
      phase: "lobby",
      candidats,
      questions,
      index: -1,
      startedAt: null,
      fullyRead: false,
      buzz: null,
      activeId: null,
      round2Timer: null,
      clueLevel: 1, // Face-à-face démarre à 4 points (indice palier 1)
      faceoffChooserId: null,
      faceoffHandId: null,
      faceoffNextChooserId: null,
      faceoffStartAt: null,
      faceoffPausedAt: null,
      faceoffClueIndex: -1,
      lastResult: null,
      seq: 0,
      played: [],
      tieBreak: null,
      winnerId: null,
      updatedAt: Date.now(),
    };

    games.set(partieId, newGame);
    lastActivePartieId = partieId;
    if (classeId) classGames.set(classeId, partieId);

    socket.join(`partie:${partieId}`);
    socket.join(`partie:${partieId}:prof`);

    const launchPayload = {
      partieId: newGame.partieId,
      classeId: newGame.classeId,
      lanceurNom: newGame.lanceurNom,
    };

    // Émettre aux élèves de la classe ciblée
    if (classeId) {
      io.to(`class:${classeId}`).emit("launch-champion", launchPayload);
    }
    // Rétrocompatibilité : émission globale filtrée côté client
    io.to("role:eleve").emit("launch-champion", launchPayload);

    broadcast(io, newGame);
  });

  socket.on("champion-set-manche", (data: { partieId?: string; manche?: MancheId; eleveIds?: string[] }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g || !data?.manche || !MANCHES[data.manche]) return;
    if (g.manche === "m2" && g.tieBreak?.length && data.manche !== "m2") {
      socket.emit("champion-error", {
        message: "Résolvez l'égalité de la manche 2 avant de passer à la suite.",
      });
      return;
    }

    clearRound2Timeout(g.partieId);
    clearBuzzTimeout(g.partieId);
    clearFaceoffTimeout(g.partieId);
    g.manche = data.manche;
    const m = data.manche;
    g.played = g.played.filter((i) => g.questions[i]?.manche !== m);

    const keep = Array.isArray(data.eleveIds) && data.eleveIds.length ? new Set(data.eleveIds) : null;
    for (const c of g.candidats) {
      c.score = 0;
      c.locked = false;
      c.streak = 0;
      c.done = false;
      c.qualified = false;
      c.eliminated = false;
      c.out = keep ? !keep.has(c.eleveId) : false;
    }

    g.phase = "lobby";
    g.index = -1;
    g.buzz = null;
    g.activeId = null;
    g.round2Timer = null;
    g.clueLevel = 1;
    g.faceoffChooserId = null;
    g.faceoffHandId = null;
    g.faceoffNextChooserId = null;
    g.faceoffStartAt = null;
    g.faceoffPausedAt = null;
    g.faceoffClueIndex = -1;
    g.lastResult = null;
    g.startedAt = null;
    g.tieBreak = null;
    broadcast(io, g);
  });

  socket.on("champion-set-active", (data: { partieId?: string; eleveId?: string }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g || MANCHES[g.manche].mode !== "serie") return;
    if (g.activeId) return;

    const c = g.candidats.find((x) => x.eleveId === data?.eleveId && !x.out && !x.done);
    if (!c) return;

    g.activeId = c.eleveId;
    c.streak = 0;
    if (g.index >= 0 && g.phase === "reading") startRound2Timer(io, g);
    broadcast(io, g);
  });

  socket.on("champion-end-tour", (data: { partieId?: string }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g || !g.activeId) return;
    finishManche2Turn(g);
    broadcast(io, g);
  });

  socket.on(
    "champion-resolve-tie-break",
    (data: { partieId?: string; finalistIds?: string[] }) => {
      if (!isProf(socket)) return;
      const g = getGame(data?.partieId);
      if (!g || g.manche !== "m2" || !g.tieBreak?.length) return;

      const qualifiedIds = g.candidats
        .filter((candidate) => candidate.qualified && !candidate.out)
        .map((candidate) => candidate.eleveId);
      const requiredChoices = Math.max(0, 2 - qualifiedIds.length);
      const finalistIds = Array.isArray(data?.finalistIds)
        ? [...new Set(data.finalistIds.map(String))]
        : [];
      if (
        finalistIds.length !== requiredChoices ||
        finalistIds.some((id) => !g.tieBreak!.includes(id))
      ) {
        socket.emit("champion-error", {
          message: `Sélectionnez exactement ${requiredChoices} candidat(s) parmi les ex æquo.`,
        });
        return;
      }

      const selected = new Set([...qualifiedIds, ...finalistIds]);
      for (const candidate of g.candidats) {
        if (selected.has(candidate.eleveId)) {
          candidate.qualified = true;
          candidate.eliminated = false;
          candidate.out = false;
        } else if (g.tieBreak.includes(candidate.eleveId)) {
          candidate.qualified = false;
          candidate.eliminated = true;
          candidate.out = true;
        }
      }
      g.tieBreak = null;
      g.phase = "manche-end";
      broadcast(io, g);
    },
  );

  socket.on("champion-open-question", (data: { partieId?: string; index?: number; points?: number }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g) return;

    const i = Number(data?.index);
    if (!Number.isInteger(i) || i < 0 || i >= g.questions.length) return;

    clearBuzzTimeout(g.partieId);
    clearFaceoffTimeout(g.partieId);
    g.index = i;
    if (!g.played.includes(i)) g.played.push(i);

    // Ajustement des points selon la manche
    if (g.manche === "m1") {
      const customPts = Number(data?.points);
      if (customPts > 0 && customPts <= 3) {
        g.questions[i].points = customPts;
      }
    } else if (g.manche === "m3") {
      g.clueLevel = 1;
      g.questions[i].points = faceoffPoints(1);
      g.faceoffChooserId =
        g.faceoffNextChooserId &&
        eligible(g).some((candidate) => candidate.eleveId === g.faceoffNextChooserId)
          ? g.faceoffNextChooserId
          : eligible(g)[0]?.eleveId ?? null;
      g.faceoffNextChooserId = null;
      g.faceoffHandId = null;
      g.faceoffStartAt = null;
      g.faceoffPausedAt = null;
      g.faceoffClueIndex = -1;
      for (const candidate of eligible(g)) candidate.locked = false;
      g.phase = "faceoff-choice";
      g.startedAt = null;
      g.fullyRead = false;
      g.buzz = null;
      g.lastResult = null;

      broadcast(io, g);
      return;
    }

    g.phase = "reading";
    g.startedAt = Date.now();
    g.fullyRead = false;
    g.buzz = null;
    g.lastResult = null;

    // Déblocage des candidats pour la nouvelle question
    for (const c of g.candidats) {
      if (g.manche === "m1") {
        if (!c.qualified && !c.eliminated && !c.out) c.locked = false;
      } else {
        if (!c.eliminated && !c.out) c.locked = false;
      }
    }
    if (g.manche === "m2" && g.activeId && !g.round2Timer) {
      startRound2Timer(io, g);
    }
    broadcast(io, g);
  });

  socket.on(
    "champion-faceoff-choice",
    (data: { partieId?: string; choice?: "take" | "pass" }) => {
      const g = getGame(data?.partieId);
      if (!g || g.manche !== "m3" || g.phase !== "faceoff-choice") return;
      if (data?.choice !== "take" && data?.choice !== "pass") return;

      const chooserId = g.faceoffChooserId;
      const verifiedEleveId = (socket.data as any)?.eleveId;
      if (
        !isProf(socket) &&
        (!verifiedEleveId || verifiedEleveId !== chooserId)
      ) {
        return;
      }

      const chooser = eligible(g).find((candidate) => candidate.eleveId === chooserId);
      if (!chooser) return;
      const opponent = eligible(g).find((candidate) => candidate.eleveId !== chooserId);
      const hand = data.choice === "take" ? chooser : opponent;
      if (!hand) {
        socket.emit("champion-error", {
          message: "Deux candidats doivent être actifs pour le Face-à-face.",
        });
        return;
      }

      g.faceoffHandId = hand.eleveId;
      g.faceoffClueIndex = 0;
      g.clueLevel = 1;
      g.questions[g.index].points = faceoffPoints(1);
      g.phase = "reading";
      g.startedAt = Date.now();
      g.faceoffStartAt = g.startedAt;
      g.faceoffPausedAt = null;
      g.fullyRead = true;
      g.buzz = null;
      resumeFaceoffClock(io, g);
      broadcast(io, g);
    },
  );

  socket.on("champion-buzz", (data: { partieId?: string; eleveId?: string }) => {
    // Interdiction formelle aux professeurs de buzzer
    if (isProf(socket)) return;

    const g = getGame(data?.partieId);
    if (!g || MANCHES[g.manche].mode !== "buzz") return;
    if (g.phase !== "reading") return; // Premier arrivé, premier servi

    // Sécurisation stricte : vérification de l'identité du socket élève
    const verifiedEleveId = (socket.data as any)?.eleveId;
    const targetEleveId = data?.eleveId;

    if (!verifiedEleveId || verifiedEleveId !== targetEleveId) {
      console.warn(`[ChampionServer] Buzz rejeté : identité non vérifiée socket=${verifiedEleveId} vs payload=${targetEleveId}`);
      return;
    }

    const c = g.candidats.find((x) => x.eleveId === targetEleveId);
    if (!c || c.locked || c.out || c.eliminated) return;
    if (g.manche === "m1" && c.qualified) return; // En M1, les qualifiés ne buzzent plus
    if (g.manche === "m3" && c.eleveId !== g.faceoffHandId) return;

    // En cas de jeu décisif (tie-break), seuls les joueurs à égalité peuvent buzzer
    if (g.tieBreak && g.tieBreak.length > 0 && !g.tieBreak.includes(c.eleveId)) return;

    const now = Date.now();
    g.buzz = {
      eleveId: c.eleveId,
      elapsedMs: g.fullyRead || !g.startedAt ? null : now - g.startedAt,
      at: now,
    };
    g.phase = "buzzed";
    if (g.manche === "m3") {
      clearFaceoffTimeout(g.partieId);
      g.faceoffPausedAt = now;
    }
    scheduleBuzzTimeout(io, g);
    broadcast(io, g);
  });

  socket.on("champion-verdict", (data: { partieId?: string; correct?: boolean }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g) return;

    const mode = MANCHES[g.manche].mode;
    const q = g.questions[g.index];
    if (!q) return;

    let syncReponseOption: SyncDbOptions["lastReponse"] | undefined;

    if (mode === "buzz") {
      if (g.phase !== "buzzed" || !g.buzz) return;
      if (Date.now() >= g.buzz.at + ANSWER_DURATION_MS) {
        const syncOptions = recordWrongBuzz(io, g);
        if (syncOptions) broadcast(io, g, syncOptions);
        return;
      }
      const c = g.candidats.find((x) => x.eleveId === g.buzz!.eleveId);
      if (!c) return;
      clearBuzzTimeout(g.partieId);

      if (data?.correct) g.seq += 1;
      const pts = data?.correct ? (q.points || 1) : 0;
      syncReponseOption = {
        sourceType: q.sourceType,
        sourceId: q.sourceId,
        eleveId: c.eleveId,
        isCorrect: Boolean(data?.correct),
        points: pts,
      };

      if (data?.correct) {
        c.score += pts;
        g.lastResult = { seq: g.seq, eleveId: c.eleveId, correct: true, points: pts };
        g.phase = "reveal";
        g.buzz = null;

        // Manche 1 (9 points gagnants)
        if (g.manche === "m1") {
          if (c.score >= MANCHES.m1.target) c.qualified = true;
          const status = checkManche1Status(g.candidats);
          if (status.mancheCompleted) {
            for (const cand of g.candidats) {
              if (status.qualifiedIds.includes(cand.eleveId)) cand.qualified = true;
              if (status.eliminatedId === cand.eleveId) {
                cand.eliminated = true;
                cand.out = true;
              }
            }
            g.phase = "manche-end";
            g.tieBreak = null;
          } else if (status.tieBreakIds) {
            g.tieBreak = status.tieBreakIds;
          }
        }
        // Manche 3 (Face-à-face, 12 points)
        else if (g.manche === "m3") {
          clearFaceoffTimeout(g.partieId);
          const chooser = g.faceoffChooserId;
          const nextChooser = eligible(g).find(
            (candidate) => candidate.eleveId !== chooser,
          );
          g.faceoffNextChooserId = nextChooser?.eleveId ?? chooser;
          g.faceoffChooserId = null;
          g.faceoffHandId = null;
          g.faceoffStartAt = null;
          g.faceoffPausedAt = null;
          if (c.score >= MANCHES.m3.target) {
            g.winnerId = c.eleveId;
            g.phase = "manche-end";
          }
        }
      } else {
        const syncOptions = recordWrongBuzz(io, g);
        if (syncOptions) syncReponseOption = syncOptions.lastReponse;
      }
    } else {
      // 4 à la suite (Manche 2)
      const c = g.candidats.find((x) => x.eleveId === g.activeId);
      if (!c || g.phase !== "reading") return;

      // Vérification de l'échéance au cas où le verdict arrive en même temps que le timer.
      if (g.round2Timer?.startedAt) {
        const deadline =
          g.round2Timer.startedAt + g.round2Timer.durationSec * 1000;
        if (Date.now() >= deadline) {
          finishManche2Turn(g);
          broadcast(io, g);
          return;
        }
      }

      g.seq += 1;
      const pts = data?.correct ? 1 : 0;
      syncReponseOption = {
        sourceType: q.sourceType,
        sourceId: q.sourceId,
        eleveId: c.eleveId,
        isCorrect: Boolean(data?.correct),
        points: pts,
      };

      if (data?.correct) {
        c.streak += 1;
        c.score = Math.max(c.score, c.streak);
        g.lastResult = { seq: g.seq, eleveId: c.eleveId, correct: true, points: 1 };
        g.phase = "reveal";

        // Si 4 à la suite réussi (4/4) : tour réussi immédiatement !
        if (c.streak >= MANCHES.m2.target) {
          finishManche2Turn(g);
        }
      } else {
        // En cas d'erreur : réinitialisation de la série, mais le tour continue jusqu'au chrono 40s !
        c.streak = 0;
        g.lastResult = { seq: g.seq, eleveId: c.eleveId, correct: false, points: 0 };
        g.phase = "reveal";
      }
    }

    broadcast(io, g, { lastReponse: syncReponseOption });
  });

  socket.on("champion-reveal", (data?: { partieId?: string }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g || g.index < 0) return;

    clearBuzzTimeout(g.partieId);
    clearFaceoffTimeout(g.partieId);
    g.seq += 1;
    g.lastResult = { seq: g.seq, eleveId: null, correct: false, points: 0 };
    g.buzz = null;
    g.phase = "reveal";
    if (g.manche === "m3") {
      const chooser = g.faceoffChooserId;
      const nextChooser = eligible(g).find(
        (candidate) => candidate.eleveId !== chooser,
      );
      g.faceoffNextChooserId = nextChooser?.eleveId ?? chooser;
      g.faceoffChooserId = null;
      g.faceoffHandId = null;
      g.faceoffStartAt = null;
      g.faceoffPausedAt = null;
    }
    broadcast(io, g);
  });

  socket.on("champion-end-manche", (data?: { partieId?: string }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g) return;

    clearRound2Timeout(g.partieId);
    clearBuzzTimeout(g.partieId);
    clearFaceoffTimeout(g.partieId);
    g.phase = "manche-end";
    g.buzz = null;
    g.activeId = null;
    g.round2Timer = null;
    g.faceoffChooserId = null;
    g.faceoffHandId = null;
    g.faceoffStartAt = null;
    g.faceoffPausedAt = null;
    broadcast(io, g);
  });

  socket.on("champion-game-ended", (data?: { partieId?: string }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g) return;

    const payload = { partieId: g.partieId, scores: g.candidats, winnerId: g.winnerId };
    clearRound2Timeout(g.partieId);
    clearBuzzTimeout(g.partieId);
    clearFaceoffTimeout(g.partieId);
    games.delete(g.partieId);
    if (g.classeId && classGames.get(g.classeId) === g.partieId) {
      classGames.delete(g.classeId);
    }
    if (lastActivePartieId === g.partieId) lastActivePartieId = null;
    saveAllGames();

    io.to(`partie:${g.partieId}`).emit("champion-game-ended", payload);
    io.to("role:eleve").emit("champion-game-ended", payload);
    io.to("role:prof").emit("champion-game-ended", payload);
  });

  socket.on("stop-champion", (data?: { partieId?: string }) => {
    if (!isProf(socket)) return;
    const g = getGame(data?.partieId);
    if (!g) return;

    const partieId = g.partieId;
    clearRound2Timeout(partieId);
    clearBuzzTimeout(partieId);
    games.delete(partieId);
    if (g.classeId && classGames.get(g.classeId) === partieId) {
      classGames.delete(g.classeId);
    }
    if (lastActivePartieId === partieId) lastActivePartieId = null;
    saveAllGames();

    io.to(`partie:${partieId}`).emit("stop-champion", { partieId });
    io.to("role:eleve").emit("stop-champion", { partieId });
    io.to("role:prof").emit("stop-champion", { partieId });
  });
}
