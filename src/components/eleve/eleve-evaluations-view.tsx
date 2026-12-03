"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  LockKeyhole,
} from "lucide-react";
import type { Socket } from "socket.io-client";
import type { LaunchEvaluationEvent } from "@/components/eleve/eleve-shell";

type EvaluationSummary = {
  id: string;
  titre: string;
  dureeMinutes: number;
  startedAt: string;
  statut: "ACTIVE" | "COMPLETED";
  totalQuestions: number;
  score: number | null;
  bonnesReponses: number | null;
  submittedAt: string | null;
  aSoumis: boolean;
};

type EvaluationQuestion = {
  id: string;
  titre: string;
  categorie: string;
  choix: { texte: string }[];
};

type EvaluationDetail = {
  id: string;
  titre: string;
  dureeMinutes: number;
  startedAt: string;
  statut: "ACTIVE" | "COMPLETED";
  questions: EvaluationQuestion[];
  submission: {
    score: number;
    bonnesReponses: number;
    totalQuestions: number;
    submittedAt: string;
  } | null;
};

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, credentials: "include" });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
  return data;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

export function EleveEvaluationsView({
  launchEvent,
  socket,
}: {
  launchEvent?: LaunchEvaluationEvent | null;
  socket?: Socket | null;
}) {
  const [evaluations, setEvaluations] = useState<EvaluationSummary[]>([]);
  const [detail, setDetail] = useState<EvaluationDetail | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingEvaluation, setLoadingEvaluation] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitRef = useRef<() => void>(() => {});
  const submittedRef = useRef(false);

  const loadList = useCallback(async () => {
    const data = await getJson<EvaluationSummary[]>("/api/eleves/me/evaluations");
    setEvaluations(data);
  }, []);

  useEffect(() => {
    let active = true;
    getJson<EvaluationSummary[]>("/api/eleves/me/evaluations")
      .then((data) => {
        if (active) setEvaluations(data);
      })
      .catch((error: unknown) => {
        if (active) toast.error((error as Error).message);
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const ouvrirEvaluation = useCallback(async (id: string) => {
    setLoadingEvaluation(true);
    setDetail(null);
    setSelectedAnswers({});
    setCurrentIndex(0);
    submittedRef.current = false;
    try {
      const data = await getJson<EvaluationDetail>(
        `/api/eleves/me/evaluations/${encodeURIComponent(id)}`,
      );
      setDetail(data);
      if (data.submission) submittedRef.current = true;
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setLoadingEvaluation(false);
    }
  }, []);

  useEffect(() => {
    if (launchEvent?.evaluationId) {
      void ouvrirEvaluation(launchEvent.evaluationId);
    }
  }, [launchEvent?.evaluationId, ouvrirEvaluation]);

  useEffect(() => {
    if (!socket) return;
    const handleStop = (data: {
      evaluationId?: string;
      expired?: boolean;
    }) => {
      if (!data.evaluationId) return;
      if (data.expired && detail?.id === data.evaluationId) {
        submitRef.current();
        return;
      }
      setDetail((current) => {
        if (!current || current.id !== data.evaluationId) return current;
        return { ...current, statut: "COMPLETED", questions: [] };
      });
    };
    socket.on("stop-evaluation", handleStop);
    return () => {
      socket.off("stop-evaluation", handleStop);
    };
  }, [detail?.id, socket]);

  const envoyer = useCallback(
    async (expiration = false) => {
      if (!detail || submittedRef.current || saving) return;
      submittedRef.current = true;
      setSaving(true);
      try {
        const result = await getJson<{
          submission: EvaluationDetail["submission"];
        }>(`/api/eleves/me/evaluations/${encodeURIComponent(detail.id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reponses: detail.questions.map((question) => ({
              quizId: question.id,
              selectedIndex: selectedAnswers[question.id] ?? null,
            })),
          }),
        });
        setDetail((current) =>
          current
            ? {
                ...current,
                statut: "COMPLETED",
                questions: [],
                submission: result.submission,
              }
            : current,
        );
        socket?.emit("evaluation-submitted", {
          evaluationId: detail.id,
        });
        toast.success(
          expiration
            ? "Temps écoulé : vos réponses ont été envoyées."
            : "Évaluation envoyée.",
        );
        await loadList();
      } catch (error) {
        submittedRef.current = false;
        toast.error((error as Error).message);
      } finally {
        setSaving(false);
      }
    },
    [detail, loadList, saving, selectedAnswers, socket],
  );
  submitRef.current = () => void envoyer(true);

  const deadline = useMemo(
    () =>
      detail
        ? new Date(detail.startedAt).getTime() + detail.dureeMinutes * 60_000
        : 0,
    [detail],
  );

  useEffect(() => {
    if (
      !detail ||
      detail.statut !== "ACTIVE" ||
      detail.submission ||
      detail.questions.length === 0
    ) {
      return;
    }
    const update = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(remaining);
      if (remaining === 0) submitRef.current();
    };
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [deadline, detail]);

  const question = detail?.questions[currentIndex];
  const progression = detail?.questions.length
    ? ((currentIndex + 1) / detail.questions.length) * 100
    : 0;

  return (
    <div className="space-y-5 pb-8">
      {detail ? (
        <section className="mx-auto max-w-3xl rounded-2xl border border-[#1e293b] bg-[#111827]/80 p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1e293b] pb-4">
            <div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="mb-3 inline-flex items-center gap-1 text-xs text-[#94a3b8] hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Mes évaluations
              </button>
              <h2 className="text-xl font-semibold text-[#f9f6f9]">{detail.titre}</h2>
              <p className="mt-1 text-sm text-[#94a3b8]">
                {detail.questions.length > 0
                  ? `Question ${currentIndex + 1} / ${detail.questions.length}`
                  : "Résultat de l’évaluation"}
              </p>
            </div>
            {detail.questions.length > 0 && (
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-sm ${
                  remainingSeconds <= 30
                    ? "border-rose-500/50 bg-rose-500/10 text-rose-300"
                    : "border-[#0072CE]/50 bg-[#0072CE]/10 text-[#67c7f5]"
                }`}
                aria-live="polite"
              >
                <Clock3 className="h-4 w-4" />
                {formatTime(remainingSeconds)}
              </div>
            )}
          </div>

          {detail.submission ? (
            <div className="py-12 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
              <h3 className="mt-4 text-xl font-semibold text-white">Évaluation terminée</h3>
              <p className="mt-2 text-[#94a3b8]">
                {detail.submission.bonnesReponses} bonne(s) réponse(s) sur{" "}
                {detail.submission.totalQuestions}
              </p>
              <p className="mt-3 text-4xl font-bold text-[#67c7f5]">
                {detail.submission.score}/20
              </p>
            </div>
          ) : detail.statut !== "ACTIVE" ? (
            <div className="py-12 text-center">
              <LockKeyhole className="mx-auto h-10 w-10 text-[#94a3b8]" />
              <h3 className="mt-4 font-semibold text-white">Cette évaluation est terminée</h3>
              <p className="mt-2 text-sm text-[#94a3b8]">
                Le temps est écoulé ou l’enseignant a arrêté la passation.
              </p>
            </div>
          ) : loadingEvaluation ? (
            <p className="py-12 text-center text-sm text-[#94a3b8]">Chargement de l’évaluation…</p>
          ) : question ? (
            <>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#1e293b]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#00A3E0] to-[#0072CE] transition-all"
                  style={{ width: `${progression}%` }}
                />
              </div>
              <div className="mt-6">
                <span className="inline-flex rounded-full border border-[#0072CE]/40 bg-[#0072CE]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#67c7f5]">
                  {question.categorie || "Question"}
                </span>
                <h3 className="mt-4 whitespace-pre-wrap text-lg font-medium leading-relaxed text-white">
                  {question.titre}
                </h3>
                <fieldset className="mt-5 space-y-3" disabled={saving}>
                  <legend className="sr-only">Choisissez une réponse</legend>
                  {question.choix.map((choice, index) => {
                    const selected = selectedAnswers[question.id] === index;
                    return (
                      <label
                        key={`${question.id}-${index}`}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm transition ${
                          selected
                            ? "border-[#0072CE] bg-[#0072CE]/10 text-white"
                            : "border-[#263449] bg-[#0f172a]/60 text-slate-300 hover:border-[#0072CE]/60"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`evaluation-${question.id}`}
                          checked={selected}
                          onChange={() =>
                            setSelectedAnswers((answers) => ({
                              ...answers,
                              [question.id]: index,
                            }))
                          }
                          className="mt-0.5 accent-[#0072CE]"
                        />
                        <span className="font-semibold text-[#67c7f5]">
                          {String.fromCharCode(65 + index)}.
                        </span>
                        <span>{choice.texte}</span>
                      </label>
                    );
                  })}
                </fieldset>
              </div>
              <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[#1e293b] pt-4">
                <span className="text-xs text-[#94a3b8]">
                  {Object.keys(selectedAnswers).length} réponse(s) sélectionnée(s)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
                    disabled={currentIndex === 0 || saving}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#334155] px-4 py-2 text-sm text-slate-300 hover:text-white disabled:opacity-40"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Précédente
                  </button>
                  {currentIndex < detail.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentIndex((index) =>
                          Math.min(detail.questions.length - 1, index + 1),
                        )
                      }
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0072CE] px-4 py-2 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50"
                    >
                      Suivante
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void envoyer()}
                      disabled={saving || Object.keys(selectedAnswers).length === 0}
                      className="rounded-xl bg-[#0072CE] px-4 py-2 text-sm font-medium text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {saving ? "Envoi…" : "Terminer et envoyer"}
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="py-12 text-center text-sm text-[#94a3b8]">
              Aucune question n’est disponible pour cette évaluation.
            </p>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-5 sm:p-6">
          <div>
            <h2 className="text-xl font-semibold text-[#f9f6f9]">Mes évaluations</h2>
            <p className="mt-1 text-sm text-[#94a3b8]">
              Les évaluations de votre classe apparaissent ici. Une évaluation lancée
              par votre enseignant s’ouvrira automatiquement.
            </p>
          </div>
          {loadingList ? (
            <p className="mt-5 text-sm text-[#94a3b8]">Chargement…</p>
          ) : evaluations.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-[#334155] p-6 text-center">
              <ClipboardCheck className="mx-auto h-8 w-8 text-[#64748b]" />
              <p className="mt-3 text-sm text-[#94a3b8]">Aucune évaluation pour le moment.</p>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {evaluations.map((evaluation) => {
                const active = evaluation.statut === "ACTIVE" && !evaluation.aSoumis;
                return (
                  <article
                    key={evaluation.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-4"
                  >
                    <div>
                      <h3 className="font-medium text-white">{evaluation.titre}</h3>
                      <p className="mt-1 text-xs text-[#94a3b8]">
                        {evaluation.totalQuestions} question(s) · {evaluation.dureeMinutes} min ·{" "}
                        {new Date(evaluation.startedAt).toLocaleString("fr-FR")}
                      </p>
                      {evaluation.aSoumis && evaluation.score !== null && (
                        <p className="mt-2 text-sm text-[#67c7f5]">
                          Résultat : {evaluation.score}/20 · {evaluation.bonnesReponses}/
                          {evaluation.totalQuestions} bonnes réponses
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs ${active ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-700/60 text-slate-300"}`}>
                        {evaluation.aSoumis ? "Réponse envoyée" : active ? "En cours" : "Terminée"}
                      </span>
                      {active && (
                        <button
                          type="button"
                          onClick={() => void ouvrirEvaluation(evaluation.id)}
                          className="rounded-lg bg-[#0072CE] px-3 py-1.5 text-xs font-medium text-white hover:brightness-110"
                        >
                          Continuer
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {!loadingList && (
            <button
              type="button"
              onClick={() => void loadList().catch((error: unknown) => toast.error((error as Error).message))}
              className="mt-4 text-xs text-[#67c7f5] hover:underline"
            >
              Actualiser
            </button>
          )}
        </section>
      )}
    </div>
  );
}
