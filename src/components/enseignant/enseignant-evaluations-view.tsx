"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { Socket } from "socket.io-client";
import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { parseEvaluationChoices } from "@/lib/evaluation-quiz";
import { periodeDeDate, type CalendrierScolaire } from "@/lib/calendrier";
import HeadCardPage from "@/components/HeadCardPage";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const NONE = "__none__";

type ClasseTypeOption = {
  id: string;
  label: string;
};

type QuizOption = {
  id: string;
  titre: string;
  categorie: string;
  ordre: number;
  classeTypeId: string | null;
  periode: number | null;
  choix: unknown;
};

type EvaluationRow = {
  id: string;
  titre: string;
  classeId: string | null;
  classeTypeId: string | null;
  statut: string;
  dureeMinutes: number;
  startedAt: string;
  classe: { label: string } | null;
  classeType: { label: string } | null;
  questions: {
    quizId: string;
    quiz: { titre: string; categorie: string; choix: unknown };
  }[];
  submissions: {
    id: string;
    score: number;
    bonnesReponses: number;
    totalQuestions: number;
    reponses: unknown;
    submittedAt: string;
    eleve: { firstname: string; lastname: string; numero: string | null };
  }[];
};

type EvaluationAnswer = {
  quizId: string;
  selectedIndex: number | null;
  isCorrect: boolean;
};

function parseEvaluationAnswers(raw: unknown): EvaluationAnswer[] {
  if (!Array.isArray(raw)) return [];

  return raw.flatMap((answer): EvaluationAnswer[] => {
    if (typeof answer !== "object" || answer === null) return [];
    const item = answer as Record<string, unknown>;
    const selectedIndex = item.selectedIndex;
    if (
      typeof item.quizId !== "string" ||
      typeof item.isCorrect !== "boolean" ||
      (selectedIndex !== null &&
        (typeof selectedIndex !== "number" ||
          !Number.isInteger(selectedIndex)))
    ) {
      return [];
    }

    return [{
      quizId: item.quizId,
      selectedIndex,
      isCorrect: item.isCorrect,
    }];
  });
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, credentials: "include" });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
  return data;
}

export function EnseignantEvaluationsView({
  socket,
}: {
  socket: Socket | null;
}) {
  const [classeTypes, setClasseTypes] = useState<ClasseTypeOption[]>([]);
  const [quiz, setQuiz] = useState<QuizOption[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRow[]>([]);
  const [periodeFilter, setPeriodeFilter] = useState(NONE);
  const [periodeCourante, setPeriodeCourante] = useState<number | null>(null);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [classeTypeId, setClasseTypeId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"questions" | "recent">("questions");
  const [titre, setTitre] = useState("Évaluation chronométrée");
  const [dureeMinutes, setDureeMinutes] = useState(20);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [deletingEvaluationId, setDeletingEvaluationId] = useState<string | null>(null);
  const [confirmingDeleteSubmissionId, setConfirmingDeleteSubmissionId] =
    useState<string | null>(null);
  const [deletingSubmissionId, setDeletingSubmissionId] = useState<string | null>(null);
  const [expandedSubmissionId, setExpandedSubmissionId] = useState<string | null>(null);

  const loadEvaluations = useCallback(async () => {
    const data = await getJson<EvaluationRow[]>("/api/enseignant/evaluations");
    setEvaluations(data);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      getJson<{
        quiz?: QuizOption[];
        classeTypes?: ClasseTypeOption[];
        calendrier?: CalendrierScolaire | null;
      }>("/api/enseignant/quiz"),
      getJson<EvaluationRow[]>("/api/enseignant/evaluations"),
    ])
      .then(([quizData, evaluationRows]) => {
        if (!active) return;
        const currentPeriod = periodeDeDate(new Date(), quizData.calendrier);
        setClasseTypes(quizData.classeTypes ?? []);
        setQuiz(quizData.quiz ?? []);
        setCalendrier(quizData.calendrier ?? null);
        setPeriodeCourante(currentPeriod);
        setPeriodeFilter(currentPeriod === null ? NONE : String(currentPeriod));
        setEvaluations(evaluationRows);
      })
      .catch((error: unknown) => {
        if (active) toast.error((error as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setSelectedIds([]);
  }, [periodeFilter]);

  useEffect(() => {
    if (!socket) return;
    const handleSubmission = (data: { evaluationId?: string }) => {
      if (!data?.evaluationId) return;
      void loadEvaluations().catch((error: unknown) =>
        toast.error((error as Error).message),
      );
    };
    socket.on("evaluation-submitted", handleSubmission);
    return () => {
      socket.off("evaluation-submitted", handleSubmission);
    };
  }, [loadEvaluations, socket]);

  const classeTypeSelectionne = classeTypes.find((item) => item.id === classeTypeId);
  const quizDisponibles = useMemo(() => {
    const terme = search.trim().toLocaleLowerCase("fr");
    return quiz
      .filter(
        (item) =>
          item.classeTypeId === classeTypeSelectionne?.id &&
          (periodeFilter === NONE || item.periode === Number(periodeFilter)) &&
          parseEvaluationChoices(item.choix).length >= 2 &&
          parseEvaluationChoices(item.choix).filter((choice) => choice.estCorrecte)
            .length === 1,
      )
      .filter(
        (item) =>
          !terme ||
          item.titre.toLocaleLowerCase("fr").includes(terme) ||
          item.categorie.toLocaleLowerCase("fr").includes(terme),
      )
      .sort((a, b) => a.ordre - b.ordre);
  }, [classeTypeSelectionne?.id, periodeFilter, quiz, search]);
  const evaluationsFiltrees = useMemo(() => {
    const parPeriode = evaluations.filter(
      (evaluation) =>
        periodeFilter === NONE ||
        periodeDeDate(evaluation.startedAt, calendrier) === Number(periodeFilter),
    );
    const terme = search.trim().toLocaleLowerCase("fr");
    if (!terme) return parPeriode;
    return parPeriode.filter((evaluation) =>
      `${evaluation.titre} ${evaluation.classeType?.label ?? evaluation.classe?.label ?? ""}`
        .toLocaleLowerCase("fr")
        .includes(terme),
    );
  }, [calendrier, evaluations, periodeFilter, search]);

  const lancer = async () => {
    if (!socket?.connected) {
      toast.error("Connexion au serveur de diffusion indisponible.");
      return;
    }
    if (!classeTypeSelectionne || selectedIds.length === 0) {
      toast.error("Choisissez un type de classe et au moins une question.");
      return;
    }
    setSaving(true);
    try {
      const evaluation = await getJson<{
        id: string;
        titre: string;
        classeTypeId: string;
        classeIds: string[];
        dureeMinutes: number;
        startedAt: string;
        quizIds: string[];
      }>("/api/enseignant/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classeTypeId,
          titre,
          dureeMinutes,
          quizIds: selectedIds,
        }),
      });
      socket.emit("launch-evaluation", {
        evaluationId: evaluation.id,
        classeTypeId,
        classeIds: evaluation.classeIds,
        quizIds: evaluation.quizIds,
        dureeMinutes: evaluation.dureeMinutes,
        titre: evaluation.titre,
        startedAt: evaluation.startedAt,
      });
      setSelectedIds([]);
      toast.success(`Évaluation lancée pour ${classeTypeSelectionne.label}.`);
      await loadEvaluations();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const arreter = async (evaluation: EvaluationRow) => {
    try {
      const res = await fetch(`/api/enseignant/evaluations/${evaluation.id}`, {
        method: "PATCH",
        credentials: "include",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`);
      socket?.emit("stop-evaluation", {
        evaluationId: evaluation.id,
      });
      toast.info("Évaluation arrêtée.");
      await loadEvaluations();
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const supprimer = async (evaluation: EvaluationRow) => {
    setDeletingEvaluationId(evaluation.id);
    try {
      await getJson<{ ok: boolean }>(
        `/api/enseignant/evaluations/${encodeURIComponent(evaluation.id)}`,
        { method: "DELETE" },
      );
      setEvaluations((current) =>
        current.filter((item) => item.id !== evaluation.id),
      );
      setConfirmingDeleteId(null);
      toast.success("Évaluation et résultats associés supprimés.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setDeletingEvaluationId(null);
    }
  };

  const supprimerSoumission = async (
    evaluation: EvaluationRow,
    submissionId: string,
  ) => {
    setDeletingSubmissionId(submissionId);
    try {
      await getJson<{ ok: boolean }>(
        `/api/enseignant/evaluations/${encodeURIComponent(evaluation.id)}/soumissions/${encodeURIComponent(submissionId)}`,
        { method: "DELETE" },
      );
      setEvaluations((current) =>
        current.map((item) =>
          item.id === evaluation.id
            ? {
                ...item,
                submissions: item.submissions.filter(
                  (submission) => submission.id !== submissionId,
                ),
              }
            : item,
        ),
      );
      setConfirmingDeleteSubmissionId(null);
      toast.success("Réponse de l’élève supprimée.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setDeletingSubmissionId(null);
    }
  };

  const actualiser = async () => {
    try {
      await loadEvaluations();
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const basculeQuestion = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  };

  return (
    <div className="animate-fadeIn">
      <HeadCardPage
        subLabel="Évaluations"
        total={
          activeTab === "questions"
            ? quizDisponibles.length
            : evaluationsFiltrees.length
        }
        searchOnly
        query={search}
        setQuery={setSearch}
        NONE={NONE}
        periodeFilter={periodeFilter}
        setPeriodeFilter={setPeriodeFilter}
        periodeCourante={periodeCourante}
        calendrier={calendrier}
      />
      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex flex-col">
          <div
            role="tablist"
            aria-label="Gestion des évaluations"
            className="mb-3 flex flex-wrap gap-2 border-b border-[#1e293b] pb-2"
          >
            <button
              type="button"
              role="tab"
              id="evaluations-tab-questions"
              aria-selected={activeTab === "questions"}
              aria-controls="evaluations-panel-questions"
              onClick={() => setActiveTab("questions")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                activeTab === "questions"
                  ? "bg-[#0072CE]/15 text-[#67c7f5]"
                  : "text-[#94a3b8] hover:bg-[#1e293b] hover:text-white"
              }`}
            >
              Questions disponibles
            </button>
            <button
              type="button"
              role="tab"
              id="evaluations-tab-recent"
              aria-selected={activeTab === "recent"}
              aria-controls="evaluations-panel-recent"
              onClick={() => setActiveTab("recent")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                activeTab === "recent"
                  ? "bg-[#0072CE]/15 text-[#67c7f5]"
                  : "text-[#94a3b8] hover:bg-[#1e293b] hover:text-white"
              }`}
            >
              Évaluations récentes
            </button>
          </div>
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : (
            <>
              <div
                id="evaluations-panel-questions"
                role="tabpanel"
                aria-labelledby="evaluations-tab-questions"
                hidden={activeTab !== "questions"}
                className="min-h-0 flex-1 overflow-y-auto custom-scrollbar-hide"
              >
                <section className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[#0072CE]/15 p-3 text-[#67c7f5]">
            <ClipboardCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-[#f9f6f9]">Créer une évaluation</h2>
            <p className="mt-1 text-sm text-[#94a3b8]">
              Sélectionnez des questions de la banque Quiz et lancez une passation
              chronométrée pour toutes les classes d’un même type.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="evaluation-classe">Type de classe</Label>
            <Select
              value={classeTypeId}
              onValueChange={(value) => {
                setClasseTypeId(value);
                setSelectedIds([]);
              }}
            >
              <SelectTrigger id="evaluation-classe" className="w-full">
                <SelectValue placeholder="Sélectionner un type de classe" />
              </SelectTrigger>
              <SelectContent>
                {classeTypes.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="evaluation-titre">Titre</Label>
            <Input
              id="evaluation-titre"
              value={titre}
              onChange={(event) => setTitre(event.target.value)}
              maxLength={120}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="evaluation-duree">Durée (minutes, maximum 180)</Label>
            <Input
              id="evaluation-duree"
              type="number"
              min={1}
              max={180}
              value={dureeMinutes}
              onChange={(event) => setDureeMinutes(Number(event.target.value))}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-medium text-[#f9f6f9]">
            Questions disponibles
            {classeTypeSelectionne ? ` · ${quizDisponibles.length}` : ""}
          </h3>
        </div>
        <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
          {!classeTypeSelectionne ? (
            <p className="rounded-xl border border-dashed border-[#334155] p-4 text-sm text-[#94a3b8]">
              Sélectionnez un type de classe pour afficher les questions correspondantes.
            </p>
          ) : quizDisponibles.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#334155] p-4 text-sm text-[#94a3b8]">
              Aucun quiz à choix multiples avec un corrigé valide pour ce type de classe.
            </p>
          ) : (
            quizDisponibles.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-3 text-sm hover:border-[#0072CE]/70"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.includes(item.id)}
                  onChange={() => basculeQuestion(item.id)}
                  className="mt-1 accent-[#0072CE]"
                />
                <span className="min-w-0 flex-1 text-slate-200">
                  <span className="font-medium">#{item.ordre} · {item.titre}</span>
                  <span className="mt-1 block text-xs text-[#94a3b8]">
                    {item.categorie} · {parseEvaluationChoices(item.choix).length} choix
                  </span>
                </span>
              </label>
            ))
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-[#94a3b8]">
            {selectedIds.length} question(s) sélectionnée(s)
          </span>
          <button
            type="button"
            onClick={() => void lancer()}
            disabled={
              saving ||
              !socket?.connected ||
              !classeTypeSelectionne ||
              selectedIds.length === 0 ||
              !titre.trim() ||
              !Number.isInteger(dureeMinutes) ||
              dureeMinutes < 1 ||
              dureeMinutes > 180
            }
            className="inline-flex items-center gap-2 rounded-xl bg-[#0072CE] px-4 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {saving ? "Lancement..." : "Lancer l’évaluation"}
          </button>
        </div>
      </section>
              </div>
              <div
                id="evaluations-panel-recent"
                role="tabpanel"
                aria-labelledby="evaluations-tab-recent"
                hidden={activeTab !== "recent"}
                className="min-h-0 flex-1 overflow-y-auto custom-scrollbar-hide"
              >
                <section className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#f9f6f9]">Évaluations récentes</h2>
            <p className="mt-1 text-sm text-[#94a3b8]">Résultats enregistrés par élève.</p>
          </div>
          <button
            type="button"
            onClick={() => void actualiser()}
            className="rounded-lg border border-[#334155] p-2 text-[#94a3b8] hover:text-white"
            aria-label="Actualiser les évaluations"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
        {evaluationsFiltrees.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#334155] p-5 text-sm text-[#94a3b8]">
            {evaluations.length === 0
              ? "Aucune évaluation lancée pour le moment."
              : "Aucune évaluation ne correspond à la recherche."}
          </p>
        ) : (
          <div className="space-y-3">
            {evaluationsFiltrees.map((evaluation) => {
              const active =
                evaluation.statut === "ACTIVE" &&
                Date.now() <
                  new Date(evaluation.startedAt).getTime() +
                    evaluation.dureeMinutes * 60_000;
              return (
                <article
                  key={evaluation.id}
                  className="rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-4"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 flex-1 flex-col gap-3 lg:flex-row lg:items-start">
                      <div className="w-full shrink-0 rounded-xl bg-[#111827]/70 p-3 lg:w-[28rem]">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="min-w-0 break-words font-medium text-[#f9f6f9]">
                            {evaluation.titre}
                          </h3>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${active ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-700/60 text-slate-300"}`}>
                            {active ? "En cours" : "Terminée"}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-normal break-words text-xs leading-relaxed text-[#94a3b8]">
                          {evaluation.classeType?.label ?? evaluation.classe?.label ?? "Type inconnu"} · {evaluation.questions.length} question(s) ·{" "}
                          {new Date(evaluation.startedAt).toLocaleString("fr-FR")}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#94a3b8]">
                          <Users className="h-3.5 w-3.5" />
                          {evaluation.submissions.length} réponse(s) reçue(s)
                          <Clock3 className="h-3.5 w-3.5" />
                          {evaluation.dureeMinutes} min
                        </div>
                        {active && (
                          <div className="mt-3 flex justify-end">
                            <button
                              type="button"
                              onClick={() => void arreter(evaluation)}
                              className="inline-flex items-center gap-2 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/10"
                            >
                              <Square className="h-3.5 w-3.5" />
                              Arrêter
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    {!active &&
                      (confirmingDeleteId === evaluation.id ? (
                        <div className="flex items-center justify-end gap-2 lg:shrink-0">
                          <span className="text-xs text-[#94a3b8]">
                            Supprimer aussi les résultats ?
                          </span>
                          <button
                            type="button"
                            disabled={deletingEvaluationId === evaluation.id}
                            onClick={() => void supprimer(evaluation)}
                            className="rounded-lg p-2 text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50"
                            aria-label="Confirmer la suppression de l’évaluation et de ses résultats"
                            title="Confirmer la suppression"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingEvaluationId === evaluation.id}
                            onClick={() => setConfirmingDeleteId(null)}
                            className="rounded-lg p-2 text-[#94a3b8] hover:bg-slate-700/50 disabled:opacity-50"
                            aria-label="Annuler la suppression"
                            title="Annuler"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex justify-end lg:shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmingDeleteId(evaluation.id)}
                            className="rounded-lg p-2 text-rose-300 hover:bg-rose-500/10"
                            aria-label="Supprimer l’évaluation terminée"
                            title="Supprimer l’évaluation terminée"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                  </div>
                  <details className="mt-4 rounded-xl border border-[#263449] bg-[#111827]/50">
                    <summary className="cursor-pointer px-3 py-3 text-sm font-medium text-slate-200 marker:text-[#67c7f5]">
                      Questions de l’évaluation ({evaluation.questions.length})
                    </summary>
                    <div className="space-y-3 border-t border-[#263449] p-3">
                      {evaluation.questions.map((question, index) => {
                        const choix = parseEvaluationChoices(question.quiz.choix);
                        return (
                          <article
                            key={`${evaluation.id}-${index}`}
                            className="rounded-xl border border-[#263449] bg-[#111827]/70 p-3"
                          >
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                              <span className="rounded-full border border-[#0072CE]/40 bg-[#0072CE]/10 px-2 py-0.5 text-xs text-[#67c7f5]">
                                {question.quiz.categorie || "Sans type"}
                              </span>
                              <span className="text-xs text-[#64748b]">
                                Question {index + 1}
                              </span>
                            </div>
                            <p className="whitespace-pre-wrap text-sm font-medium text-slate-100">
                              {question.quiz.titre}
                            </p>
                            <details className="mt-3 rounded-lg border border-[#263449] bg-[#0f172a]/60">
                              <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-slate-300 marker:text-[#67c7f5]">
                                Réponses ({choix.length})
                              </summary>
                              {choix.length > 0 ? (
                                <ul className="grid gap-2 border-t border-[#263449] p-3 sm:grid-cols-2">
                                  {choix.map((choice, choiceIndex) => (
                                    <li
                                      key={`${evaluation.id}-${index}-${choiceIndex}`}
                                      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                                        choice.estCorrecte
                                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                                          : "border-[#263449] bg-[#0f172a]/60 text-slate-300"
                                      }`}
                                    >
                                      <span className="font-semibold text-[#67c7f5]">
                                        {String.fromCharCode(65 + choiceIndex)}.
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        {choice.texte}
                                      </span>
                                      {choice.estCorrecte && (
                                        <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide">
                                          Bonne réponse
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="border-t border-[#263449] px-3 py-2 text-xs text-[#64748b]">
                                  Choix de réponse indisponibles.
                                </p>
                              )}
                            </details>
                          </article>
                        );
                      })}
                    </div>
                  </details>
                  <section className="mt-4 rounded-xl bg-[#111827]/50 p-3">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h4 className="text-sm font-semibold text-slate-200">
                        Élèves ayant répondu
                      </h4>
                      <span className="text-xs text-[#94a3b8]">
                        {evaluation.submissions.length}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[36rem] text-left text-xs">
                        <thead className="text-[#94a3b8]">
                          <tr className="border-b border-[#263449]">
                            <th scope="col" className="px-3 py-2 font-medium">#</th>
                            <th scope="col" className="px-3 py-2 font-medium">Nom</th>
                            <th scope="col" className="px-3 py-2 font-medium">Nombre réponses</th>
                            <th scope="col" className="px-3 py-2 font-medium">Note</th>
                            <th scope="col" className="px-3 py-2 text-center font-medium">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#263449] text-slate-300">
                          {evaluation.submissions.length > 0 ? (
                            evaluation.submissions.map((submission, index) => {
                              const answers = parseEvaluationAnswers(submission.reponses);
                              const expanded = expandedSubmissionId === submission.id;
                              return (
                                <Fragment key={submission.id}>
                                  <tr>
                                    <td className="px-3 py-2 text-[#94a3b8]">
                                      {submission.eleve.numero ?? index + 1}
                                    </td>
                                    <td className="px-3 py-2 font-medium">
                                      <button
                                        type="button"
                                        aria-expanded={expanded}
                                        aria-controls={
                                          expanded
                                            ? `evaluation-answers-${submission.id}`
                                            : undefined
                                        }
                                        onClick={() =>
                                          setExpandedSubmissionId(
                                            expanded ? null : submission.id,
                                          )
                                        }
                                        className="inline-flex items-center gap-2 text-left hover:text-[#67c7f5]"
                                      >
                                        <ChevronDown
                                          className={`h-4 w-4 shrink-0 transition-transform ${
                                            expanded ? "rotate-180" : ""
                                          }`}
                                        />
                                        {submission.eleve.firstname} {submission.eleve.lastname}
                                      </button>
                                    </td>
                                    <td className="px-3 py-2">
                                      {submission.bonnesReponses}/{submission.totalQuestions} bonnes réponses
                                    </td>
                                    <td className="px-3 py-2 font-semibold text-[#67c7f5]">
                                      {submission.score}/20
                                    </td>
                                    <td className="px-3 py-2">
                                      <div className="flex items-center justify-center gap-1">
                                        {confirmingDeleteSubmissionId === submission.id ? (
                                          <>
                                            <button
                                              type="button"
                                              disabled={deletingSubmissionId === submission.id}
                                              onClick={() =>
                                                void supprimerSoumission(evaluation, submission.id)
                                              }
                                              className="rounded-lg p-2 text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50"
                                              aria-label={`Confirmer la suppression de la réponse de ${submission.eleve.firstname} ${submission.eleve.lastname}`}
                                              title="Confirmer la suppression"
                                            >
                                              <CheckCircle2 className="h-4 w-4" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={deletingSubmissionId === submission.id}
                                              onClick={() =>
                                                setConfirmingDeleteSubmissionId(null)
                                              }
                                              className="rounded-lg p-2 text-[#94a3b8] hover:bg-slate-700/50 disabled:opacity-50"
                                              aria-label="Annuler la suppression de la réponse"
                                              title="Annuler"
                                            >
                                              <X className="h-4 w-4" />
                                            </button>
                                          </>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setConfirmingDeleteSubmissionId(submission.id)
                                            }
                                            className="rounded-lg p-2 text-rose-300 hover:bg-rose-500/10"
                                            aria-label={`Supprimer la réponse de ${submission.eleve.firstname} ${submission.eleve.lastname}`}
                                            title="Supprimer la réponse de l’élève"
                                          >
                                            <Trash2 className="h-4 w-4" />
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                  {expanded && (
                                    <tr>
                                      <td colSpan={5} className="border-t border-[#263449] p-3">
                                        <div
                                          id={`evaluation-answers-${submission.id}`}
                                          className="rounded-lg bg-[#0f172a]/70 p-3"
                                        >
                                          {answers.length > 0 ? (
                                            <ul className="space-y-2">
                                              {answers.map((answer, answerIndex) => {
                                                const question = evaluation.questions.find(
                                                  (item) => item.quizId === answer.quizId,
                                                );
                                                const choices = question
                                                  ? parseEvaluationChoices(question.quiz.choix)
                                                  : [];
                                                const choice =
                                                  answer.selectedIndex === null
                                                    ? null
                                                    : choices[answer.selectedIndex] ?? null;
                                                const answered = answer.selectedIndex !== null;

                                                return (
                                                  <li
                                                    key={`${submission.id}-${answer.quizId}`}
                                                    className={`rounded-lg border p-3 ${
                                                      !answered
                                                        ? "border-slate-600/50 bg-slate-700/20"
                                                        : answer.isCorrect
                                                          ? "border-emerald-500/30 bg-emerald-500/5"
                                                          : "border-rose-500/30 bg-rose-500/5"
                                                    }`}
                                                  >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                      <span className="text-sm font-medium text-slate-100">
                                                        {question?.quiz.titre ??
                                                          `Question ${answerIndex + 1}`}
                                                      </span>
                                                      <span
                                                        className={`text-xs font-medium ${
                                                          !answered
                                                            ? "text-slate-400"
                                                            : answer.isCorrect
                                                              ? "text-emerald-300"
                                                              : "text-rose-300"
                                                        }`}
                                                      >
                                                        {!answered
                                                          ? "Sans réponse"
                                                          : answer.isCorrect
                                                            ? "Bonne réponse"
                                                            : "Mauvaise réponse"}
                                                      </span>
                                                    </div>
                                                    <p className="mt-1 text-sm text-slate-300">
                                                      {choice?.texte ??
                                                        (answered
                                                          ? "Choix de réponse indisponible."
                                                          : "Aucune réponse sélectionnée.")}
                                                    </p>
                                                  </li>
                                                );
                                              })}
                                            </ul>
                                          ) : (
                                            <p className="text-sm text-[#94a3b8]">
                                              Les réponses détaillées sont indisponibles.
                                            </p>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </Fragment>
                              );
                            })
                          ) : (
                            <tr>
                              <td colSpan={5} className="px-3 py-6 text-center text-[#64748b]">
                                Aucun élève n’a encore répondu à cette évaluation.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </article>
              );
            })}
          </div>
        )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
