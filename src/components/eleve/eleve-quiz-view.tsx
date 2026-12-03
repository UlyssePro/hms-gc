"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Socket } from "socket.io-client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchInput } from "@/components/ui/search-input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Check, Lock, Send } from "lucide-react";
import { RowActions } from "@/components/ui/row-actions";

import {
  libelleSemaine,
  libelleSemaineEtendu,
  type CalendrierScolaire,
} from "@/lib/repartition";
import { similarite, mentionPour } from "@/lib/notation-exercice";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import HeadCardPage from "../HeadCardPage";
import { useEleveNav } from "./eleve-shell";

type Classe = { id: string; label: string };
type Matiere = { id: string; label: string; abrev: string | null };
type Quiz = {
  id: string;
  titre: string;
  reponse: string;
  choix: string | number | boolean | null | Record<string, unknown> | unknown[];
  ordre: number;
  categorie: string;
  classeTypeId: string | null;
  niveau: string;
  periode: number | null;
  date: string | null;
  reponseSoumise?: boolean;
  selectedIndex?: number | null;
  isCorrect?: boolean | null;
};

type Question = {
  texte?: string;
  estCorrecte?: boolean;
};

function parseQuestions(choix: Quiz["choix"]): Question[] {
  const raw = choix ?? [];
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? (() => {
          try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })()
      : [];

  return list
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => ({
      texte: typeof item.texte === "string" ? item.texte : undefined,
      estCorrecte: typeof item.estCorrecte === "boolean" ? item.estCorrecte : undefined,
    }));
}

/**
 * Traitement d'un lot de quiz reçu de l'enseignant : chaque quiz est répondu
 * sur place (choix unique), l'envoi est groupé — un seul appel pour tout le
 * lot, comme les exercices et les examens.
 */
function QuizLotTraitementModal({
  quizLot,
  onSoumettre,
  saving,
}: {
  quizLot: Quiz[];
  onSoumettre: (choix: { quizId: string; selectedIndex: number; isCorrect: boolean }[]) => void;
  saving: boolean;
}) {
  const [selections, setSelections] = useState<Record<string, number>>({});

  const repondus = quizLot.filter((q) => selections[q.id] != null);
  const tousRepondus = repondus.length === quizLot.length;

  const handleSubmit = () => {
    onSoumettre(
      quizLot.map((q) => {
        const selectedIndex = selections[q.id] ?? 0;
        const questions = parseQuestions(q.choix);
        return {
          quizId: q.id,
          selectedIndex,
          isCorrect: questions[selectedIndex]?.estCorrecte === true,
        };
      }),
    );
  };

  return (
    <DialogContent
      className="max-h-[90vh] overflow-y-auto sm:max-w-2xl [&>button]:hidden"
      onEscapeKeyDown={(e) => e.preventDefault()}
      onPointerDownOutside={(e) => e.preventDefault()}
      onInteractOutside={(e) => e.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#0072CE]" />
          Quiz lancés par l'enseignant
        </DialogTitle>
        <DialogDescription>
          {quizLot.length} quiz à traiter. Répondez à chacun puis envoyez en une
          seule fois — les quiz sans réponse compteront pour 0.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {quizLot.map((q, index) => {
          const questions = parseQuestions(q.choix);
          const selection = selections[q.id];
          return (
            <div
              key={q.id}
              className="rounded-2xl border border-[#1e293b] bg-[#0f172a]/50 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={getClasseBadgeClass(`#${q.ordre}`)}
                >
                  #{q.ordre}
                </Badge>
                <Badge
                  variant="outline"
                  className={getClasseBadgeClass(q.niveau)}
                >
                  {q.niveau}
                </Badge>
                <Badge
                  variant="secondary"
                  className={getClasseBadgeClass(q.categorie)}
                >
                  {q.categorie}
                </Badge>
                {q.periode != null && (
                  <Badge
                    variant="outline"
                    className={getClasseBadgeClass(`P${q.periode}`)}
                  >
                    P{q.periode}
                  </Badge>
                )}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-200">
                {index + 1}. {q.titre || "Quiz sans titre"}
              </p>
              {questions.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {questions.map((question, qIndex) => (
                    <label
                      key={qIndex}
                      className={`flex items-center gap-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-2 text-xs text-slate-300 cursor-pointer ${selection === qIndex ? "border-[#67c7f5]/60" : ""}`}
                    >
                      <input
                        type="radio"
                        name={`quiz-lot-${q.id}`}
                        value={String(qIndex)}
                        checked={selection === qIndex}
                        onChange={() =>
                          setSelections((prev) => ({ ...prev, [q.id]: qIndex }))
                        }
                        className="h-3.5 w-3.5 accent-[#67c7f5]"
                      />
                      <span className="flex-1">{question.texte}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3 text-xs text-slate-400">
                  Contenu non disponible
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-400">
          {repondus.length} / {quizLot.length} répondu
          {repondus.length > 1 ? "s" : ""}
        </span>
        <Button onClick={handleSubmit} disabled={saving || !tousRepondus}>
          <Send className="h-4 w-4" />
          {saving ? "Envoi..." : "Envoyer mes réponses"}
        </Button>
      </div>
    </DialogContent>
  );
}


function QuizCard({ quizItem }: { quizItem: Quiz }) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(quizItem.selectedIndex ?? null);
  const [submitted, setSubmitted] = useState(quizItem.reponseSoumise ?? false);
  const [saving, setSaving] = useState(false);

  const questions = useMemo(() => parseQuestions(quizItem.choix), [quizItem.choix]);

  const handleSelect = (index: number) => {
    setSelectedIndex(index);
  };

  const handleSubmit = async () => {
    if (selectedIndex == null || saving) return;
    const isCorrect = questions[selectedIndex]?.estCorrecte === true;
    setSaving(true);
    try {
      const res = await fetch("/api/eleves/me/quiz/reponse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          quizId: quizItem.id,
          selectedIndex,
          isCorrect,
        }),
      });
      if (!res.ok) throw new Error("Erreur lors de la sauvegarde");
      setSubmitted(true);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const hasSelection = selectedIndex !== null;

  return (
    <div
      className={`relative rounded-2xl border border-[#1e293b] bg-[#0f172a]/50 p-4 ${submitted ? "opacity-90" : ""} ${quizItem.reponseSoumise ? "border-green-500/40" : ""}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        {!submitted && (
          <RowActions
            actions={[
              {
                label: saving ? "Enregistrement..." : "Valider",
                icon: <Check className="h-4 w-4" />,
                onClick: handleSubmit,
                disabled: !hasSelection || saving,
              },
            ]}
          />
        )}
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={getClasseBadgeClass(`#${quizItem.ordre}`)}
            >
              #{quizItem.ordre}
            </Badge>
            {quizItem.date && (
              <Badge variant="outline" className="text-[11px]">
                {new Date(quizItem.date).toLocaleDateString("fr-FR")}
              </Badge>
            )}
            <Badge
              variant="outline"
              className={getClasseBadgeClass(quizItem.niveau)}
            >
              {quizItem.niveau}
            </Badge>
            <Badge
              variant="secondary"
              className={getClasseBadgeClass(quizItem.categorie)}
            >
              {quizItem.categorie}
            </Badge>
            {quizItem.periode != null && (
              <Badge
                variant="outline"
                className={getClasseBadgeClass(`P${quizItem.periode}`)}
              >
                P{quizItem.periode}
              </Badge>
            )}
            {quizItem.reponseSoumise && (
              <Badge variant="outline" className="border-green-500/60 text-[10px] text-green-300">
                Fait
              </Badge>
            )}
          </div>
          <p className="mt-2 text-sm font-semibold text-white">
            {quizItem.titre || "Quiz sans titre"}
          </p>
          {quizItem.niveau && (
            <p className="text-xs text-slate-400">Niveau : {quizItem.niveau}</p>
          )}
          <div className="mt-3 space-y-2">
            {questions.length > 0 ? (
              questions.map((question, index) => {
                const isSelected = selectedIndex === index;
                const showCorrect = submitted && question.estCorrecte === true;
                const showWrong = submitted && isSelected && question.estCorrecte !== true;
                return (
                  <label
                    key={index}
                    className={`flex items-center gap-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-2 text-xs text-slate-300 ${
                      submitted ? "pointer-events-none opacity-80" : "cursor-pointer"
                    } ${
                      showCorrect ? "border-green-500/60" : showWrong ? "border-red-500/60" : ""
                    }`}
                  >
                    <input
                      type="radio"
                      name={`quiz-${quizItem.id}-question-${index}`}
                      value={String(index)}
                      checked={isSelected}
                      onChange={() => handleSelect(index)}
                      disabled={submitted}
                      className="h-3.5 w-3.5 accent-[#67c7f5]"
                    />
                    <span className="flex-1">{question.texte}</span>
                    {showCorrect && (
                      <span className="text-[10px] font-semibold text-green-400">Bonne réponse</span>
                    )}
                  </label>
                );
              })
            ) : (
              <div className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3 text-xs text-slate-400">
                <p className="font-semibold text-slate-200">Debug : contenu de choix</p>
                <pre className="mt-1 whitespace-pre-wrap">
                  {typeof quizItem.choix === "string"
                    ? quizItem.choix
                    : JSON.stringify(quizItem.choix, null, 2)}
                </pre>
              </div>
            )}
          </div>
          {quizItem.reponseSoumise && quizItem.selectedIndex != null && (
            <div className="mt-3 space-y-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-[#67c7f5]">
                  Votre réponse
                </p>
                {(() => {
                  const isCorrect = quizItem.isCorrect === true;
                  const m = mentionPour(isCorrect ? 1 : 0);
                  return (
                    <Badge variant={m.variant} className="text-[11px]">
                      {m.label} · {m.pourcentage}%
                    </Badge>
                  );
                })()}
              </div>
              <p className="whitespace-pre-wrap text-slate-300">
                {questions[quizItem.selectedIndex]?.texte ?? "—"}
              </p>
              <div className="border-t border-[#1e293b] pt-2">
                <p className="text-[11px] font-semibold text-[#a52bca]">
                  Réponse
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-slate-300">
                  {questions.find((q) => q.estCorrecte === true)?.texte ?? quizItem.reponse ?? "—"}
                </p>
              </div>
            </div>
          )}
          {submitted && (
            <p className="mt-2 text-xs font-semibold text-green-400">Quiz validé</p>
          )}
        </div>
      </div>
    </div>
  );
}
type Exercice = {
  id: string;
  titre: string | null;
  classeTypeId: string | null;
  reponse: string | null;
  ordre: number;
  categorie: string;
  niveau: string;
};

type ApiResponse = {
  classes: Classe[];
  matieres: Matiere[];
  exercices: Exercice[];
  quiz: Quiz[];
  calendrier: CalendrierScolaire;
  semaineCourante: number;
};

const NONE = "__none__";

function semaineAujourdhui(
  semaines: { n: number; lundi: string }[],
  fallback: number,
): number {
  if (semaines.length === 0) return fallback;
  const maintenant = new Date();
  const dow = maintenant.getDay();
  const diff = (dow + 6) % 7;
  const lundiLocal = new Date(maintenant);
  lundiLocal.setDate(maintenant.getDate() - diff);
  const lundiUTC = Date.UTC(
    lundiLocal.getFullYear(),
    lundiLocal.getMonth(),
    lundiLocal.getDate(),
    12,
    0,
    0,
  );
  const lundiStr = new Date(lundiUTC).toISOString().split("T")[0];
  const trouve = semaines.find((s) => s.lundi.startsWith(lundiStr));
  if (trouve) return trouve.n;
  const avant = semaines.filter((s) => new Date(s.lundi).getTime() <= lundiUTC);
  return avant.length > 0 ? avant[avant.length - 1].n : fallback;
}

export function EleveQuizView() {
  const { quizLance, socket } = useEleveNav();
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<Classe[]>([]);
  const [matieres, setMatieres] = useState<Matiere[]>([]);
  const [exercices, setExercices] = useState<Exercice[]>([]);
  const [quiz, setQuiz] = useState<Quiz[]>([]);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [classeId, setClasseId] = useState<string>(NONE);
  const [matiereId, setMatiereId] = useState<string>(NONE);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [query, setQuery] = useState("");

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  const [savingQuiz, setSavingQuiz] = useState(false);

  // Lot de quiz reçu (les quiz d'une période).
  const [quizTraitement, setQuizTraitement] = useState<Quiz[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeId !== NONE) params.set("classeId", classeId);
      if (matiereId !== NONE) params.set("matiereId", matiereId);
      if (semaine !== null) params.set("semaine", String(semaine));
      const qs = params.toString();
      const res = await fetch(`/api/eleves/me/quiz${qs ? `?${qs}` : ""}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Non autorisé");
      const data = (await res.json()) as ApiResponse;
      setClasses(data.classes ?? []);
      setMatieres(data.matieres ?? []);
      setExercices(data.exercices ?? []);
      setQuiz(data.quiz ?? []);
      setCalendrier(data.calendrier ?? null);
      setSemaineCourante(
        (current) =>
          current ??
          semaineAujourdhui(
            data.calendrier?.semaines ?? [],
            data.semaineCourante ?? 1,
          ),
      );
      setLoading(false);
    } catch (err) {
      toast.error((err as Error).message);
      setLoading(false);
    }
  }, [classeId, matiereId, semaine]);

  useEffect(() => {
    void load();
  }, [load]);

  // Suppression d'une réponse par l'enseignant : on rafraîchit la liste
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handleSupprimee = (data: { quizId?: string }) => {
      console.log("[EleveQuiz] Received quiz-reponse-supprimee:", data);
      toast.info("Réponse supprimée", {
        description:
          "L'enseignant a supprimé une réponse. La liste des quiz a été actualisée.",
        duration: 4000,
      });
      loadRef.current();
    };
    s.on("quiz-reponse-supprimee", handleSupprimee);
    return () => {
      s.off("quiz-reponse-supprimee", handleSupprimee);
    };
  }, [socket]);

  // Résolution du lot lancé (contexte du shell).
  // Le lot envoyé par le prof contient TOUS les quiz de la période : c'est
  // lui qu'on affiche, sans dépendre de la liste chargée (qui n'est filtrée
  // que sur la semaine courante et les Répartitions).
  const prevLotIdRef = useRef<string | null>(null);

  useEffect(() => {
    const lotPayload = Array.isArray(quizLance?.quiz) ? quizLance.quiz : [];
    if (lotPayload.length === 0) {
      setQuizTraitement([]);
      prevLotIdRef.current = null;
      return;
    }

    // Identité du lot : évite de rouvrir la modale à chaque re-render.
    const lotId = lotPayload.map((q) => q.quizId).join("|");

    // Les quiz déjà répondus sont masqués ; la liste chargée ne sert qu'à
    // enrichir l'affichage (badges, contenu complet).
    const connus = new Map(quiz.map((q) => [q.id, q]));
    const lot = lotPayload
      .reduce<Quiz[]>((acc, item) => {
        const connu = connus.get(item.quizId);
        if (connu?.reponseSoumise) return acc;
        acc.push({
          id: item.quizId,
          titre: item.titre ?? connu?.titre ?? "",
          reponse: item.reponse ?? connu?.reponse ?? "",
          choix: item.choix ?? connu?.choix ?? null,
          ordre: item.ordre ?? connu?.ordre ?? 0,
          categorie: item.categorie ?? connu?.categorie ?? "",
          classeTypeId: item.classeTypeId ?? connu?.classeTypeId ?? null,
          niveau: item.niveau ?? connu?.niveau ?? "",
          periode: item.periode ?? connu?.periode ?? null,
          date: item.date ?? connu?.date ?? null,
          reponseSoumise: false,
        });
        return acc;
      }, [])
      .sort((a, b) => a.ordre - b.ordre);

    if (lot.length === 0) {
      setQuizTraitement([]);
      prevLotIdRef.current = lotId;
      return;
    }

    if (prevLotIdRef.current !== lotId) {
      prevLotIdRef.current = lotId;
      toast.info("Quiz lancés", {
        description: `${lot.length} quiz · période ${
          lotPayload[0]?.periode ?? "—"
        }`,
        duration: 4000,
      });
    }
    setQuizTraitement(lot);
  }, [quizLance, quiz]);
  const handleQuizLotSubmit = async (
    choix: { quizId: string; selectedIndex: number; isCorrect: boolean }[],
  ) => {
    if (choix.length === 0 || savingQuiz) return;
    setSavingQuiz(true);
    try {
      const periode = quizTraitement.find((q) => q.periode != null)?.periode;
      const res = await fetch("/api/eleves/me/quiz/lot/reponse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ periode, reponses: choix }),
      });
      if (!res.ok) throw new Error("Erreur lors de la sauvegarde");
      // Mettre à jour localement
      const parId = new Map(choix.map((c) => [c.quizId, c]));
      setQuiz((prev) =>
        prev.map((q) => {
          const c = parId.get(q.id);
          return c
            ? {
                ...q,
                reponseSoumise: true,
                selectedIndex: c.selectedIndex,
                isCorrect: c.isCorrect,
              }
            : q;
        }),
      );
      // Notifier le prof via socket
      if (socket?.connected) {
        for (const c of choix) {
          socket.emit("submit-quiz-reponse", {
            quizId: c.quizId,
            eleveId: c.quizId, // placeholder, le serveur retrouvera via auth
            eleveName: undefined,
          });
        }
      }
      setQuizTraitement([]);
      toast.success("Réponses envoyées.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingQuiz(false);
    }
  };

  const filtres = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quiz.filter((qItem) => {
      if (classeId !== NONE && qItem.classeTypeId !== classeId) {
        return false;
      }
      if (!q) return true;
      const haystack = [qItem.titre, qItem.categorie, qItem.niveau]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [quiz, classeId, query]);

  const totalQuiz = filtres.length;

  return (
    <div className={quizTraitement.length > 0 ? "pointer-events-none select-none" : "animate-fadeIn"}>
      <HeadCardPage
        subLabel="Mes quiz"
        labelCount="quiz"
        total={totalQuiz}
        query={query}
        setQuery={setQuery}
        classeTypeId={classeId}
        setClasseTypeId={setClasseId}
        NONE={NONE}
        classeTypes={classes}
        setSemaine={setSemaine}
        semaineActive={semaineActive}
        calendrier={calendrier}
        semaineCourante={semaineCourante}
        filtres={filtres}
      />

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filtres.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              {classeId === NONE
                ? "Sélectionnez une classe pour voir les quiz."
                : "Aucun quiz disponible pour ce périmètre."}
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtres.map((quizItem) => (
                  <QuizCard key={quizItem.id} quizItem={quizItem} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={quizTraitement.length > 0} onOpenChange={() => {}}>
        {quizTraitement.length > 0 && (
          <QuizLotTraitementModal
            quizLot={quizTraitement}
            onSoumettre={handleQuizLotSubmit}
            saving={savingQuiz}
          />
        )}
      </Dialog>

      {/* Bandeau fixe pendant le lot de quiz en cours */}
      {quizTraitement.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center">
          <div className="mt-2 flex items-center gap-2 rounded-full border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-1.5 text-xs font-medium text-[#67c7f5] shadow-lg">
            <Lock className="h-3.5 w-3.5" />
            Quiz en cours — page en lecture seule
          </div>
        </div>
      )}
    </div>
  );
}
