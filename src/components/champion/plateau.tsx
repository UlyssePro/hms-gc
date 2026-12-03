"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Socket } from "socket.io-client";
import {
  ANSWER_DURATION_MS,
  FACEOFF_DURATION_SEC,
} from "@/lib/champion-engine";

/* ───────────────────────── Types (miroir de champion-server.ts) ───────────────────────── */

export type MancheId = "m1" | "m2" | "m3";

export type Candidat = {
  eleveId: string;
  name: string;
  photo?: string | null;
  numero?: string | null;
  score: number;
  locked: boolean;
  out: boolean;
  streak: number;
  done: boolean;

  qualified: boolean;
  eliminated: boolean;
  qualifiedAt: number | null;
  firstname: string;
  lastname: string;
  dob: string | null;
  domic: string | null;
  contact: string | null;
  obs: string | null;
  libeleComporte: string | null;
  classeId: string | null;
  classe: {
    id: string;
    label: string;
  } | null;
  genreId: string | null;
  genre: {
    id: string;
    label: string;
    gen: string;
  } | null;
};

export type ChampionQuestion = {
  sourceType: string;
  sourceId: string;
  question: string;
  reponse?: string;
  indices?: string[];
  categorie?: string | null;
  niveau?: string | null;
  points: number;
  manche: MancheId;
};

export type ChampionState = {
  now: number;
  partieId: string;
  classeId: string | null;
  lanceurNom?: string;
  manche: MancheId;
  mancheInfo: { label: string; mode: "buzz" | "serie"; target: number };
  phase:
    | "lobby"
    | "faceoff-choice"
    | "reading"
    | "buzzed"
    | "reveal"
    | "manche-end";
  candidats: Candidat[];
  index: number;
  startedAt: number | null;
  fullyRead: boolean;
  buzz: { eleveId: string; elapsedMs: number | null; at: number } | null;
  activeId: string | null;
  lastResult: {
    seq: number;
    eleveId: string | null;
    correct: boolean;
    points: number;
  } | null;
  played: number[];
  questions: ChampionQuestion[];
  tieBreak: string[] | null;
  round2Timer?: { startedAt: number; durationSec: number } | null;
  clueLevel?: number;
  faceoffChooserId?: string | null;
  faceoffHandId?: string | null;
  faceoffStartAt?: number | null;
  faceoffPausedAt?: number | null;
  faceoffClueIndex?: number;
  winnerId?: string | null;
};

export const WORD_MS = 300; // vitesse de lecture de la question

/** Couleurs des pupitres, comme sur le plateau. */
const PUPITRE_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
  "#a855f7",
  "#14b8a6",
  "#ec4899",
  "#f97316",
];

/** URL de la photo d'un candidat, avec repli sur une image par défaut. */
function badgeForGen(gen?: string | null): string {
  if (gen === "M") return "/uploads/eleves/default-eleve-g.png";
  if (gen === "F") return "/uploads/eleves/default-eleve-f.png";
  return "/uploads/eleves/default-eleve.png";
}

function badgeForEleve(e: Candidat): string {
  return e.photo || badgeForGen(e.genre?.gen);
}

let audioCtx: AudioContext | null = null;
let muted = false;
export const setChampionMuted = (v: boolean) => {
  muted = v;
};
export const isChampionMuted = () => muted;

function tone(
  freq: number,
  dur: number,
  type: OscillatorType,
  delay = 0,
  gain = 0.14,
) {
  if (muted || typeof window === "undefined") return;
  try {
    audioCtx ??= new (
      window.AudioContext || (window as any).webkitAudioContext
    )();
    const ctx = audioCtx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  } catch {
    /* audio indisponible : on ignore */
  }
}

export function playSound(
  kind: "buzz" | "correct" | "wrong" | "start" | "win",
) {
  if (kind === "buzz") {
    tone(880, 0.12, "square", 0, 0.16);
    tone(1175, 0.22, "square", 0.08, 0.14);
  } else if (kind === "correct") {
    [523, 659, 784, 1047].forEach((f, i) =>
      tone(f, 0.18, "triangle", i * 0.09, 0.16),
    );
  } else if (kind === "wrong") {
    tone(180, 0.45, "sawtooth", 0, 0.16);
    tone(130, 0.5, "sawtooth", 0.15, 0.16);
  } else if (kind === "start") {
    tone(392, 0.15, "triangle", 0, 0.12);
    tone(587, 0.3, "triangle", 0.12, 0.12);
  } else {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
      tone(f, 0.22, "triangle", i * 0.11, 0.16),
    );
  }
}

/* ───────────────────────── Hooks ───────────────────────── */

export type ChampionFinal = { scores: Candidat[] } | null;

/** Écoute l'état de la partie diffusé par le serveur. */
export function useChampionState(socket?: Socket | null) {
  const [state, setState] = useState<ChampionState | null>(null);
  const [final, setFinal] = useState<ChampionFinal>(null);
  const offsetRef = useRef(0); // serveur - client (ms)
  const serverNow = useCallback(
    () => Date.now() + offsetRef.current,
    [],
  );

  useEffect(() => {
    if (!socket) return;
    const onState = (s: ChampionState) => {
      offsetRef.current = s.now - Date.now();
      setFinal(null);
      setState(s);
    };
    const onEnded = (d: { scores?: Candidat[] }) => {
      setState(null);
      setFinal({ scores: Array.isArray(d?.scores) ? d.scores : [] });
    };
    const onStop = () => {
      setState(null);
      setFinal(null);
    };
    const sync = () => socket.emit("champion-sync");
    socket.on("champion-state", onState);
    socket.on("champion-game-ended", onEnded);
    socket.on("stop-champion", onStop);
    socket.on("connect", sync);
    if (socket.connected) sync(); // la vue vient de se monter (ex. après un F5)
    return () => {
      socket.off("connect", sync);
      socket.off("champion-state", onState);
      socket.off("champion-game-ended", onEnded);
      socket.off("stop-champion", onStop);
    };
  }, [socket]);

  return {
    state,
    final,
    setFinal,
    serverNow,
  };
}

/** Horloge qui tourne pendant qu'`active` est vrai. */
function useTicker(active: boolean, every = 80) {
  const [, force] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => force((n) => n + 1), every);
    return () => clearInterval(id);
  }, [active, every]);
}

/** Déclenche les sons une seule fois par évènement. */
export function useChampionSounds(state: ChampionState | null) {
  const last = useRef<{
    phase?: string;
    index?: number;
    seq?: number;
    manche?: string;
  }>({});
  useEffect(() => {
    if (!state) {
      last.current = {};
      return;
    }
    const l = last.current;
    if (state.phase === "buzzed" && l.phase !== "buzzed") playSound("buzz");
    if (
      state.phase === "reading" &&
      (l.index !== state.index || l.phase === "lobby") &&
      l.phase !== undefined
    )
      playSound("start");
    if (state.lastResult && state.lastResult.seq !== l.seq) {
      if (state.lastResult.eleveId)
        playSound(state.lastResult.correct ? "correct" : "wrong");
    }
    if (state.phase === "manche-end" && l.phase !== "manche-end")
      playSound("win");
    last.current = {
      phase: state.phase,
      index: state.index,
      seq: state.lastResult?.seq,
      manche: state.manche,
    };
  }, [state]);
}

/* ───────────────────────── Plateau ───────────────────────── */

export function Plateau({
  state,
  serverNow,
  meId,
  prof = false,
  split = false,
  showAnswer = true,
  barHeight = "h-6",
  pupitresBottom = false,
  children,
}: {
  state: ChampionState;
  serverNow: () => number;
  meId?: string;
  prof?: boolean;
  split?: boolean;
  showAnswer?: boolean;
  barHeight?: string;
  pupitresBottom?: boolean;
  children?: React.ReactNode;
}) {
  const q = state.index >= 0 ? state.questions[state.index] : null;
  const animating =
    state.phase === "reading" ||
    state.phase === "buzzed" ||
    Boolean(state.faceoffStartAt) ||
    Boolean(state.round2Timer);
  useTicker(animating);

  const buzzer = state.buzz
    ? state.candidats.find((c) => c.eleveId === state.buzz!.eleveId)
    : null;
  const target = state.mancheInfo.target;
  const round2Remaining = state.round2Timer
    ? Math.max(
        0,
        state.round2Timer.durationSec * 1000 -
          (serverNow() - state.round2Timer.startedAt),
      )
    : null;
  const faceoffNow = state.faceoffPausedAt ?? serverNow();
  const faceoffRemaining = state.faceoffStartAt
    ? Math.max(
        0,
        FACEOFF_DURATION_SEC * 1000 -
          (faceoffNow - state.faceoffStartAt),
      )
    : null;

  return (
    <div className={`qpc-stage relative overflow-hidden rounded-3xl border border-sky-400/20 p-1 sm:p-1 ${pupitresBottom ? "flex flex-col" : ""}`}>
      <div className="qpc-spots" aria-hidden />

      {/* Bandeau titre */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="qpc-logo">
          <span className="qpc-logo-q">Q</span>
          <span className="tracking-[0.25em]">UESTIONS POUR UN CHAMPION</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="qpc-pill">{state.mancheInfo.label}</span>
          {state.mancheInfo.mode === "buzz" && (
            <span className="qpc-pill qpc-pill-dim">
              {target} pts pour se qualifier
            </span>
          )}
          {state.manche === "m2" && state.activeId && (
            <span className="qpc-pill qpc-pill-dim">
              ⏱ {round2Remaining === null ? "Prêt" : `${Math.ceil(round2Remaining / 1000)} s`}
            </span>
          )}
          {state.manche === "m3" && faceoffRemaining !== null && (
            <span className="qpc-pill qpc-pill-dim">
              ⏱ {Math.ceil(faceoffRemaining / 1000)} s
            </span>
          )}
          {state.manche !== "m1" && q && (
            <span className="qpc-pill qpc-pill-dim">
              Question à {q.points} pt{q.points > 1 ? "s" : ""}
            </span>
          )}
          {state.tieBreak && state.tieBreak.length > 0 && (
            <span className="qpc-pill">Jeu décisif</span>
          )}
        </div>
      </div>

      {/* Écran de question central */}
      {split ? (
        <div className="relative z-10 mt-2 grid grid-cols-1 gap-4 lg:grid-cols-[39%_60%]">
          <div className="flex min-h-0 flex-col gap-2">
            <div className="relative z-10 mx-auto w-full max-w-4xl">
              <QuestionScreen
                state={state}
                q={q}
                serverNow={serverNow}
                buzzerName={buzzer?.name}
                prof={prof}
                showAnswer={showAnswer}
              />
            </div>
            {children && <div className="flex justify-center py-2">{children}</div>}
          </div>
          <div
            className="relative z-10 mt-1.5 grid gap-2 sm:gap-4"
            style={{
              gridTemplateColumns: `repeat(${Math.min(Math.max(state.candidats.filter((c) => !c.out).length, 1), 4)}, minmax(0, 1fr))`,
            }}
          >
            {state.candidats
              .map((c, i) => ({ c, i }))
              .filter(({ c }) => !c.out)
              .map(({ c, i }) => (
                <Pupitre
                  key={c.eleveId}
                  c={c}
                  color={PUPITRE_COLORS[i % PUPITRE_COLORS.length]}
                  target={target}
                  me={c.eleveId === meId}
                  buzzed={state.buzz?.eleveId === c.eleveId}
                  active={
                    state.manche === "m3"
                      ? state.faceoffHandId === c.eleveId
                      : state.activeId === c.eleveId
                  }
                  serie={state.mancheInfo.mode === "serie"}
                  prof={prof}
                  tieBreak={state.tieBreak}
                  barHeight={barHeight}
                />
              ))}
          </div>
        </div>
        ) : (
          <div className={`relative z-10 mx-auto mt-2 max-w-4xl ${pupitresBottom ? "mb-2" : ""}`}>
            <QuestionScreen
            state={state}
            q={q}
            serverNow={serverNow}
            buzzerName={buzzer?.name}
            prof={prof}
            showAnswer={showAnswer}
          />
          </div>
        )}

      {/* Résultat */}
      {state.lastResult && state.lastResult.eleveId && (
        <ResultFlash key={state.lastResult.seq} state={state} />
      )}

      {/* Pupitres (mode non-split) */}
      {!split && (
        <div
          className={`relative z-10 grid gap-2 sm:gap-4 ${pupitresBottom ? "mt-auto" : "mt-1.5"}`}
          style={{
            gridTemplateColumns: `repeat(${Math.min(Math.max(state.candidats.filter((c) => !c.out).length, 1), 4)}, minmax(0, 1fr))`,
          }}
        >
          {state.candidats
            .map((c, i) => ({ c, i }))
            .filter(({ c }) => !c.out)
            .map(({ c, i }) => (
              <Pupitre
                key={c.eleveId}
                c={c}
                color={PUPITRE_COLORS[i % PUPITRE_COLORS.length]}
                target={target}
                me={c.eleveId === meId}
                buzzed={state.buzz?.eleveId === c.eleveId}
                active={
                  state.manche === "m3"
                    ? state.faceoffHandId === c.eleveId
                    : state.activeId === c.eleveId
                }
                serie={state.mancheInfo.mode === "serie"}
                 prof={prof}
                 tieBreak={state.tieBreak}
                 barHeight={barHeight}
               />
            ))}
        </div>
      )}
    </div>
  );
}

function QuestionScreen({
  state,
  q,
  serverNow,
  buzzerName,
  prof,
  showAnswer = true,
}: {
  state: ChampionState;
  q: ChampionQuestion | null;
  serverNow: () => number;
  buzzerName?: string;
  prof: boolean;
  showAnswer?: boolean;
}) {
  const words = useMemo(
    () => (q ? q.question.split(/\s+/).filter(Boolean) : []),
    [q],
  );

  let shown = words.length;
  if (state.phase === "reading" && !state.fullyRead && state.startedAt) {
    shown = Math.min(
      words.length,
      Math.floor((serverNow() - state.startedAt) / WORD_MS) + 1,
    );
  } else if (state.phase === "buzzed" && state.buzz?.elapsedMs != null) {
    shown = Math.min(
      words.length,
      Math.floor(state.buzz.elapsedMs / WORD_MS) + 1,
    );
  }
  // Le prof voit toujours la question en entier (en grisé pour la partie non lue)
  const reading = state.phase === "reading" && shown < words.length;

  const remaining =
    state.phase === "buzzed" && state.buzz
      ? Math.max(0, ANSWER_DURATION_MS - (serverNow() - state.buzz.at))
      : null;

  const fontSizeClass = useMemo(() => {
    const len = q?.question?.length ?? 0;
    if (len > 150) return "text-sm sm:text-base";
    if (len > 90) return "text-base sm:text-lg";
    return "text-base sm:text-xl";
  }, [q?.question]);

  if (!q && prof) return null;

  return (
    <div className="qpc-screen">
      {!q ? (
        <div className="py-2 text-center">
          <p className="qpc-glow text-1xl font-extrabold tracking-wide sm:text-3xl">
            {state.phase === "manche-end"
              ? "Manche terminée"
              : "Préparez-vous…"}
          </p>
          <p className="mt-2 text-sm text-sky-200/70">
            {state.mancheInfo.mode === "serie"
              ? "Quatre bonnes réponses d'affilée pour se qualifier."
              : "Le premier à buzzer a la main. Mauvaise réponse : on est bloqué pour la question."}
          </p>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="qpc-theme">
              {q.categorie ?? "Culture générale"}
            </span>
            <span
              className="flex items-center gap-1"
              title={`${q.points} point(s)`}
            >
              {Array.from({ length: Math.min(q.points, 4) }).map((_, i) => (
                <span key={i} className="qpc-dot" />
              ))}
              <span className="ml-1 text-xs font-semibold text-amber-300">
                {q.points} pt{q.points > 1 ? "s" : ""}
              </span>
            </span>
          </div>

          {state.manche === "m3" && !prof ? (
            <div className="flex min-h-[3.5rem] flex-col items-center justify-center gap-2 text-center">
              {state.phase === "faceoff-choice" ? (
                <p className="text-sm font-semibold text-sky-100">
                  {state.candidats.find(
                    (candidate) =>
                      candidate.eleveId === state.faceoffChooserId,
                  )?.name ?? "Le candidat"} choisit de prendre ou passer la main.
                </p>
              ) : (
                <>
                  <span className="text-xs font-bold uppercase tracking-widest text-amber-300">
                    Indice {Math.max(1, (state.faceoffClueIndex ?? 0) + 1)}
                  </span>
                  <p className="font-bold leading-snug text-white">
                    {q.indices?.[state.faceoffClueIndex ?? 0] ??
                      "En attente du prochain indice…"}
                  </p>
                  {state.faceoffHandId && (
                    <p className="text-xs font-semibold text-sky-200">
                      {state.candidats.find(
                        (candidate) =>
                          candidate.eleveId === state.faceoffHandId,
                      )?.name ?? "Un candidat"} a la main
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              <p className={`h-[3.5rem] overflow-hidden text-center font-bold leading-snug text-white break-words line-clamp-3 ${fontSizeClass}`}>
                {words.map((w, i) => (
                  <span
                    key={i}
                    className={
                      i < shown ? "qpc-word" : prof ? "text-white/20" : "opacity-0"
                    }
                  >
                    {w}{" "}
                  </span>
                ))}
                {reading && <span className="qpc-cursor" aria-hidden />}
              </p>
              {state.manche === "m3" && prof && (
                <ol className="mt-3 space-y-1 text-left text-sm text-amber-100">
                  {q.indices?.map((indice, index) => (
                    <li
                      key={index}
                      className={
                        index === state.faceoffClueIndex
                          ? "font-bold text-amber-300"
                          : undefined
                      }
                    >
                      {index + 1}. {indice}
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}

          {state.phase === "buzzed" && (
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-amber-300">
                <span>{buzzerName ?? "Un candidat"} a la main</span>
                <span>
                  {remaining != null && remaining > 0
                    ? `${Math.ceil(remaining / 1000)} s`
                    : "Temps écoulé"}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-black/40">
                <div
                  className="qpc-timer h-full rounded-full"
                  style={{
                    width: `${((remaining ?? 0) / ANSWER_DURATION_MS) * 100}%`,
                  }}
                />
              </div>
            </div>
          )}

          {showAnswer && !prof && (state.phase === "reveal" || state.phase === "manche-end") &&
            q.reponse && (
              <div className="qpc-answer mt-4">
                <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300/80">
                  Réponse
                </span>
                <p className="mt-1 text-base font-semibold text-emerald-100 sm:text-lg">
                  {q.reponse}
                </p>
              </div>
            )}
        </>
      )}
    </div>
  );
}

function ResultFlash({ state }: { state: ChampionState }) {
  const r = state.lastResult!;
  const c = state.candidats.find((x) => x.eleveId === r.eleveId);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex justify-center">
      <div
        className={`qpc-flash ${r.correct ? "qpc-flash-ok" : "qpc-flash-ko"}`}
      >
        <div className="text-2xl font-black uppercase tracking-wider sm:text-4xl">
          {r.correct ? `Bonne réponse ! +${r.points}` : "Mauvaise réponse"}
        </div>
        <div className="mt-1 text-sm font-semibold opacity-90">{c?.name}</div>
      </div>
    </div>
  );
}

function Pupitre({
  c,
  color,
  target,
  me,
  buzzed,
  active,
  serie,
  prof = false,
  tieBreak = null,
  barHeight = "h-6",
}: {
  c: Candidat;
  color: string;
  target: number;
  me: boolean;
  buzzed: boolean;
  active: boolean;
  serie: boolean;
  prof?: boolean;
  tieBreak?: string[] | null;
  barHeight?: string;
}) {
  const [bump, setBump] = useState(false);
  const prev = useRef(c.score);
  useEffect(() => {
    if (c.score > prev.current) {
      setBump(true);
      const t = setTimeout(() => setBump(false), 700);
      prev.current = c.score;
      return () => clearTimeout(t);
    }
    prev.current = c.score;
  }, [c.score]);

  const dimmed =
    c.eliminated ||
    (target === 9 && c.qualified) || // Seuls les qualifiés de la Manche 1 sont grisés pour laisser jouer les autres
    (tieBreak && tieBreak.length > 0 && !tieBreak.includes(c.eleveId)) ||
    (!serie && c.locked) ||
    (serie && c.done && !active);
  const lamps = Math.min(target, 12);
  const lampHeight =
    target === 12
      ? 1.7
      : barHeight === "h-16"
        ? 4
        : barHeight === "h-12"
          ? 3
          : barHeight === "h-10"
            ? 2.5
            : barHeight === "h-8"
              ? 2
              : 1.5;

  return (
    <div
      className={`qpc-pupitre ${buzzed ? "qpc-pupitre-buzz" : ""} ${dimmed ? "qpc-pupitre-dim" : ""} ${
        active ? "qpc-pupitre-active" : ""
      } ${me ? "ring-2 ring-white/70" : ""}`}
      style={{ ["--pc" as any]: color }}
    >
      <div className={`qpc-lamp ${buzzed ? "qpc-lamp-on" : ""}`} />
      <div
        className="qpc-avatar"
        style={{ width: prof ? "3.5rem" : "clamp(3.5rem, 8vw, 6.5rem)", height: prof ? "3.5rem" : "clamp(3.5rem, 8vw, 6.5rem)" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={badgeForEleve(c)}
          alt=""
          className="h-full w-full object-cover"
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              "/uploads/eleves/default-eleve.png";
          }}
        />
      </div>
      <div className="qpc-plate" title={c.name}>
        {c.name}
        {me && <span className="ml-1 text-[10px] opacity-80">(toi)</span>}
      </div>
      <div className={`qpc-led mb-2 ${bump ? "qpc-led-bump" : ""}`}>
        {String(c.score).padStart(2, "0")}
      </div>
      <div className="border border-[#67696b] rounded h-auto w-full p-1 rotate-180">
        {Array.from({ length: lamps }).map((_, i) => {
          return (
            <div
              key={i}
              className={`w-full ${target === 12 ? "mb-0.5" : "mb-0.5 sm:mb-1"} rounded-sm transition-colors ${i < c.score ? "bg-[#37d3cb]" : "bg-slate-800"}`}
              style={{ height: `${lampHeight}rem` }}
            ></div>
          );
        })}
      </div>
      {!serie && c.locked && <div className="qpc-locked">✕ bloqué</div>}
      {serie && active && (
        <div className="qpc-locked text-amber-300">
          à toi · série {c.streak}/{target}
        </div>
      )}
      {serie && c.done && !active && <div className="qpc-locked">passé</div>}
    </div>
  );
}

/* ───────────────────────── Fin de manche / podium ───────────────────────── */

export function Classement({
  candidats,
  titre,
  target,
}: {
  candidats: Candidat[];
  titre: string;
  target?: number;
}) {
  const sorted = candidats
    .filter((c) => !c.out)
    .slice()
    .sort((a, b) => b.score - a.score);
  const medals = ["🥇", "🥈", "🥉"];
  return (
    <div className="qpc-screen">
      <h2 className="qpc-glow mb-2 text-center text-2xl font-black uppercase tracking-wider">
        {titre}
      </h2>
      <div className="space-y-2">
        {sorted.map((c, i) => (
          <div
            key={c.eleveId}
            className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
              i === 0
                ? "border-amber-400/60 bg-amber-400/10"
                : "border-white/10 bg-black/20"
            }`}
          >
            <span className="flex items-center gap-3 text-lg font-semibold text-white">
              <span className="w-8 text-center text-2xl">
                {medals[i] ?? i + 1}
              </span>
              {c.name}
              {target && c.score >= target && (
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                  qualifié
                </span>
              )}
            </span>
            <span className="qpc-led !text-2xl">
              {String(c.score).padStart(2, "0")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── Bouton buzzer ───────────────────────── */

export type BuzzerState = "ready" | "buzzed" | "locked" | "wait" | "eliminated" | "not_in_tiebreak";

export function BuzzerButton({
  enabled,
  state,
  onBuzz,
}: {
  enabled: boolean;
  state: BuzzerState;
  onBuzz: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  const onBuzzRef = useRef(onBuzz);
  onBuzzRef.current = onBuzz;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const handleBuzz = () => {
    if (!enabledRef.current) return;
    onBuzzRef.current();
  };

  // Barre d'espace = buzzer, quel que soit l'élément qui a le focus
  // (sauf pendant une saisie de texte). Écoute en phase de capture pour passer
  // avant un bouton focalisé (Son, Réduire…) qui réagirait lui aussi à l'espace.
  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return (
        !!el &&
        (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      );
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTyping(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || !enabledRef.current) return;
      setPressed(true);
      onBuzzRef.current();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTyping(e.target)) return;
      e.preventDefault(); // évite le « clic » sur le bouton focalisé au relâchement
      e.stopPropagation();
      setPressed(false);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
    };
  }, []);

  const label = {
    ready: "BUZZ !",
    buzzed: "À TOI !",
    locked: "BLOQUÉ",
    wait: "ATTENDS…",
    eliminated: "ÉLIMINÉ",
    not_in_tiebreak: "EN ATTENTE",
  }[state] || "ATTENDS…";
  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        disabled={!enabled}
        tabIndex={-1}
        onClick={handleBuzz}
        onPointerDown={(e) => {
          if (enabled) {
            setPressed(true);
            handleBuzz();
          }
        }}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => setPressed(false)}
        className={`qpc-buzzer ${enabled ? "qpc-buzzer-ready" : ""} ${pressed ? "qpc-buzzer-down" : ""} ${
          state === "buzzed" ? "qpc-buzzer-hit" : ""
        }`}
      >
        {label}
      </button>
      {enabled && (
        <span className="text-xs text-sky-200/60">
          ou appuie sur la barre d'espace
        </span>
      )}
    </div>
  );
}

/* ───────────────────────── Modale plein écran ───────────────────────── */

export function FullscreenModal({
  open,
  onMinimize,
  title,
  children,
  hideMinimize = false,
}: {
  open: boolean;
  onMinimize: () => void;
  title: string;
  children: React.ReactNode;
  hideMinimize?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Verrouille le défilement de la page derrière la modale + Échap pour réduire
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (document.activeElement as HTMLElement | null)?.blur?.(); // aucun bouton ne garde le focus
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onMinimize();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onMinimize]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="qpc-fs fixed inset-0 z-[200] flex flex-col"
    >
      <div className="qpc-spots" aria-hidden />
      <div className="relative z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-black/30 px-4 py-2 backdrop-blur">
        <span className="text-xs font-bold uppercase tracking-[0.2em] text-sky-200">
          {title}
        </span>
        {!hideMinimize && (
          <button
            type="button"
            onClick={onMinimize}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-sky-100 hover:bg-white/15"
          >
            ⤡ Réduire (Échap)
          </button>
        )}
      </div>
      <div className="relative z-10 flex-1 overflow-auto p-2 sm:p-3">
        <div className="mx-auto flex h-full w-full max-w-none flex-col gap-4">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
