"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Socket } from "socket.io-client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VoiceInput } from "@/components/ui/voice-input";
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
import {
  CheckCircle,
  FileText,
  Info,
  Square,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { RowActions } from "@/components/ui/row-actions";
import { ExportPdfButton } from "../ui/export-pdf-button";

import {
  libelleSemaine,
  libelleSemaineEtendu,
  type CalendrierScolaire,
} from "@/lib/repartition";
import HeadCardPage from "../HeadCardPage";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import { periodeDeDate } from "@/lib/calendrier";
import SpeechPlayer from "../speech/SpeechPlayer";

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

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

type QuizRow = {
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
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  quiz: QuizRow[];
  calendrier: {
    semaines: { n: number; lundi: string }[];
    nbSemaines: number;
    vacances: { debut: string; fin: string }[];
  } | null;
  semaineCourante: number;
};

const NONE = "__none__";

function QuizModal({ quiz, onClose }: { quiz: QuizRow; onClose: () => void }) {
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Quiz #{quiz.ordre}</DialogTitle>
      </DialogHeader>
      <div className="space-y-3 text-sm text-slate-200">
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">{quiz.categorie}</Badge>
        </div>
        {quiz.choix && Array.isArray(quiz.choix) && quiz.choix.length > 0 && (
          <div className="space-y-1">
            {quiz.choix.map((c: any, idx: number) => (
              <div
                key={idx}
                className="rounded border border-[#1e293b] bg-[#0f172a] px-3 py-2 text-xs text-slate-300"
              >
                {String.fromCharCode(65 + idx)}.{" "}
                {typeof c === "string" ? c : (c?.texte ?? "—")}
              </div>
            ))}
          </div>
        )}
        <div className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
          <p className="text-xs font-semibold text-[#67c7f5]">Réponse</p>
          <p className="mt-1 whitespace-pre-wrap mb-4 text-slate-300">
            {quiz.reponse}
          </p>
          <SpeechPlayer text={quiz.reponse} />
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Fermer
        </Button>
      </div>
    </DialogContent>
  );
}

type QuizForm = {
  titre: string;
  reponse: string;
  choix: { texte: string; estCorrecte: boolean }[];
  niveau: string;
  categorie: string;
  ordre: number;
  classeTypeId: string;
};

function normalizeQuizChoix(
  choix: string | number | boolean | null | Record<string, unknown> | unknown[],
): { texte: string; estCorrecte: boolean }[] {
  if (Array.isArray(choix)) {
    return choix.map((item) => {
      if (typeof item === "string") {
        return { texte: item, estCorrecte: false };
      }
      if (item && typeof item === "object") {
        const record = item as Record<string, unknown>;
        return {
          texte: typeof record.texte === "string" ? record.texte : "",
          estCorrecte:
            typeof record.estCorrecte === "boolean"
              ? record.estCorrecte
              : false,
        };
      }
      return { texte: String(item ?? ""), estCorrecte: false };
    });
  }
  return [];
}

function QuizEditModal({
  quiz,
  classeTypes,
  onClose,
  onSaved,
}: {
  quiz: QuizRow;
  classeTypes: ClasseTypeRow[];
  onClose: () => void;
  onSaved: (updated: QuizRow) => void;
}) {
  const [form, setForm] = useState<QuizForm>({
    titre: quiz.titre,
    reponse: quiz.reponse,
    choix: normalizeQuizChoix(quiz.choix),
    niveau: "",
    categorie: "",
    ordre: quiz.ordre,
    classeTypeId: quiz.classeTypeId || NONE,
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/enseignant/quiz/${quiz.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...form, choix: form.choix }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Échec de la mise à jour");
      }
      const updated = (await res.json()) as QuizRow;
      onSaved(updated);
      onClose();
      toast.success("Quiz modifié.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Modifier le quiz</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label>Titre</Label>
          <VoiceInput
            value={form.titre}
            onValueChange={(v) => setForm((f) => ({ ...f, titre: v }))}
          />
        </div>
        <div className="grid gap-2">
          <Label>Réponse</Label>
          <VoiceInput
            value={form.reponse}
            onValueChange={(v) => setForm((f) => ({ ...f, reponse: v }))}
          />
        </div>
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <Label>Choix</Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-[#67c7f5]"
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  choix: [...f.choix, { texte: "", estCorrecte: false }],
                }))
              }
            >
              Ajouter
            </Button>
          </div>
          <div className="grid gap-2">
            {form.choix.map((choix, index) => (
              <div
                key={index}
                className="flex items-center gap-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-2"
              >
                <VoiceInput
                  value={choix.texte}
                  onValueChange={(v) =>
                    setForm((f) => {
                      const next = [...f.choix];
                      next[index] = { ...next[index], texte: v };
                      return { ...f, choix: next };
                    })
                  }
                  placeholder={`Choix ${index + 1}`}
                  className="flex-1"
                />
                <Tooltip
                  content={
                    choix.estCorrecte
                      ? "Retirer la bonne réponse"
                      : "Marquer comme bonne réponse"
                  }
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={`h-7 w-7 ${
                      choix.estCorrecte
                        ? "text-emerald-400"
                        : "text-slate-400 hover:text-[#67c7f5]"
                    }`}
                    onClick={() =>
                      setForm((f) => {
                        const next = [...f.choix];
                        next[index] = {
                          ...next[index],
                          estCorrecte: !next[index].estCorrecte,
                        };
                        return { ...f, choix: next };
                      })
                    }
                    aria-label={
                      choix.estCorrecte
                        ? "Retirer la bonne réponse"
                        : "Marquer comme bonne réponse"
                    }
                  >
                    ✓
                  </Button>
                </Tooltip>
                <Tooltip content={`Supprimer le choix ${index + 1}`}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-[#fa3737] hover:text-[#fa3737]"
                    onClick={() =>
                      setForm((f) => {
                        const next = f.choix.filter((_, idx) => idx !== index);
                        return { ...f, choix: next };
                      })
                    }
                    aria-label={`Supprimer le choix ${index + 1}`}
                  >
                    ×
                  </Button>
                </Tooltip>
              </div>
            ))}
            {form.choix.length === 0 && (
              <p className="text-xs text-slate-500">
                Aucun choix pour ce quiz.
              </p>
            )}
          </div>
        </div>
        <div className="grid gap-2">
          <Label>Niveau</Label>
          <VoiceInput
            value={form.niveau}
            onValueChange={(v) => setForm((f) => ({ ...f, niveau: v }))}
          />
        </div>
        <div className="grid gap-2">
          <Label>Catégorie</Label>
          <VoiceInput
            value={form.categorie}
            onValueChange={(v) => setForm((f) => ({ ...f, categorie: v }))}
          />
        </div>
        <div className="grid gap-2">
          <Label>Ordre</Label>
          <VoiceInput
            type="number"
            value={form.ordre}
            onValueChange={(v) => setForm((f) => ({ ...f, ordre: Number(v) }))}
          />
        </div>
        <div className="grid gap-2">
          <Label>Niveau / Classe</Label>
          <Select
            value={form.classeTypeId}
            onValueChange={(v) => setForm((f) => ({ ...f, classeTypeId: v }))}
          >
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner un niveau" />
            </SelectTrigger>
            <SelectContent>
              {classeTypes.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Annuler
        </Button>
        <Button onClick={save} disabled={saving}>
          {saving ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </DialogContent>
  );
}

type ReponseQuizEleveRow = {
  eleveId: string;
  firstname: string;
  lastname: string;
  numero: string;
  classeLabel: string;
  selectedIndex: number;
  selectedAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  submittedAt: string;
};

function ReponsesQuizModal({
  quiz,
  socket,
  onClose,
}: {
  quiz: QuizRow;
  socket?: Socket | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [reponses, setReponses] = useState<ReponseQuizEleveRow[]>([]);
  const [correctAnswer, setCorrectAnswer] = useState<string>("");
  const [deletingEleveId, setDeletingEleveId] = useState<string | null>(null);
  const [confirmingEleveId, setConfirmingEleveId] = useState<string | null>(
    null,
  );
  const [notesEleves, setNotesEleves] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const notesChargees = useRef<Record<string, string>>({});

  const enregistrerNote = async (eleveId: string, valeur: string) => {
    setSavingNoteId(eleveId);
    try {
      const res = await fetch("/api/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          typeNote: "tnQuiz",
          quizId: quiz.id,
          eleveId,
          note: valeur.trim(),
          date: quiz.date,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Erreur lors de l'enregistrement");
      }
      notesChargees.current = {
        ...notesChargees.current,
        [eleveId]: valeur.trim(),
      };
      toast.success("Note enregistrée.");
    } catch (err) {
      toast.error((err as Error).message);
      setNotesEleves((prev) => ({
        ...prev,
        [eleveId]: notesChargees.current[eleveId] ?? "",
      }));
    } finally {
      setSavingNoteId(null);
    }
  };

  const supprimerReponse = async (r: ReponseQuizEleveRow) => {
    setDeletingEleveId(r.eleveId);
    try {
      const res = await fetch(
        `/api/enseignant/quiz/${quiz.id}/reponses?eleveId=${encodeURIComponent(r.eleveId)}`,
        { method: "DELETE", credentials: "include" },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Erreur lors de la suppression");
      }
      setReponses((prev) => prev.filter((x) => x.eleveId !== r.eleveId));
      socket?.emit("quiz-reponse-supprimee", {
        quizId: quiz.id,
        eleveId: r.eleveId,
      });
      toast.success("Réponse supprimée.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeletingEleveId(null);
      setConfirmingEleveId(null);
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const [res, notesRes] = await Promise.all([
          fetch(`/api/enseignant/quiz/${quiz.id}/reponses`, {
            credentials: "include",
          }),
          fetch(`/api/notes?quizId=${encodeURIComponent(quiz.id)}`, {
            credentials: "include",
          }),
        ]);
        if (!res.ok) throw new Error("Non autorisé");
        const data = (await res.json()) as {
          quiz?: { reponse?: string | null };
          reponses?: ReponseQuizEleveRow[];
        };
        const notesData = notesRes.ok
          ? ((await notesRes.json()) as {
              eleveId: string | null;
              nQuiz: number | null;
            }[])
          : [];
        if (alive) {
          setReponses(data.reponses ?? []);
          setCorrectAnswer(data.quiz?.reponse ?? "");
          const map: Record<string, string> = {};
          for (const n of notesData) {
            if (n.eleveId && n.nQuiz !== null && n.nQuiz !== undefined) {
              map[n.eleveId] = String(n.nQuiz);
            }
          }
          notesChargees.current = map;
          setNotesEleves(map);
        }
      } catch (err) {
        toast.error((err as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [quiz.id]);

  return (
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Réponses — {quiz.titre || "Quiz"}</DialogTitle>
      </DialogHeader>
      {correctAnswer && (
        <div className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
          <p className="text-xs font-semibold text-[#67c7f5]">
            Réponse attendue
          </p>
          <p className="mt-1 whitespace-pre-wrap text-slate-300">
            {correctAnswer}
          </p>
        </div>
      )}
      {loading ? (
        <LoadingSpinner className="h-32 w-full" label="Chargement..." />
      ) : reponses.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">
          Aucun élève n&apos;a répondu à ce quiz.
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-400">
            {reponses.length} élève(s) ont répondu
          </p>
          {reponses.map((r) => (
            <div
              key={r.eleveId}
              className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-white">
                  {r.firstname} {r.lastname}
                </p>
                <span className="text-xs text-slate-400">N°{r.numero}</span>
                <Badge
                  variant="outline"
                  className={getClasseBadgeClass(r.classeLabel)}
                >
                  {r.classeLabel || "—"}
                </Badge>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span>Réponse : {r.selectedAnswer}</span>
                </div>
                {confirmingEleveId === r.eleveId ? (
                  <div className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/5 px-2 py-1">
                    <span className="mr-1 text-[11px] text-red-300">
                      Confirmer ?
                    </span>
                    <Tooltip content="Confirmer la suppression">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-[#34d399] hover:text-[#6ee7b7]"
                        disabled={deletingEleveId === r.eleveId}
                        onClick={() => void supprimerReponse(r)}
                        aria-label="Confirmer la suppression"
                      >
                        <CheckCircle className="h-4 w-4" />
                      </Button>
                    </Tooltip>
                    <Tooltip content="Annuler la suppression">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-slate-400 hover:text-slate-200"
                        disabled={deletingEleveId === r.eleveId}
                        onClick={() => setConfirmingEleveId(null)}
                        aria-label="Annuler la suppression"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </Tooltip>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={r.isCorrect ? "success" : "destructive"}
                      className="text-[11px]"
                    >
                      {r.isCorrect ? "Correct" : "Incorrect"}
                    </Badge>
                    <Tooltip content="Supprimer la réponse de cet élève">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-red-500 hover:text-red-400"
                        disabled={deletingEleveId === r.eleveId}
                        onClick={() => setConfirmingEleveId(r.eleveId)}
                        aria-label="Supprimer la réponse de cet élève"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </Tooltip>
                  </div>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Label className="text-[11px] text-slate-400">Note /20</Label>
                <VoiceInput
                  type="number"
                  min={0}
                  max={20}
                  step={0.25}
                  value={notesEleves[r.eleveId] ?? ""}
                  onValueChange={(v) =>
                    setNotesEleves((prev) => ({
                      ...prev,
                      [r.eleveId]: v,
                    }))
                  }
                  onBlur={(e) => {
                    const avant = notesChargees.current[r.eleveId] ?? "";
                    if (e.target.value.trim() !== avant) {
                      void enregistrerNote(r.eleveId, e.target.value);
                    }
                  }}
                  disabled={savingNoteId === r.eleveId}
                  placeholder="—"
                  className="h-8 w-24 border-[#1e293b] bg-[#0f172a] text-slate-200"
                />
                {savingNoteId === r.eleveId && (
                  <span className="text-[11px] text-slate-500">
                    Enregistrement…
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {new Date(r.submittedAt).toLocaleString("fr-FR")}
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Fermer
        </Button>
      </div>
    </DialogContent>
  );
}

type NoteQuizLotRow = {
  eleveId: string;
  firstname: string;
  numero: string;
  classeLabel: string;
  nQuiz: number | null;
};

/**
 * Récapitulatif des notes d'un lot de quiz lancé : la note totale (/20)
 * de chaque élève, calculée automatiquement à l'envoi (somme des scores du
 * lot, ramenée sur 20).
 */
function NotesQuizLotDialog({
  lot,
  socket,
  onClose,
}: {
  lot: {
    ids: string[];
    periode: number | null;
    classeTypeId: string | null;
    libelle: string;
  };
  socket?: Socket | null;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<NoteQuizLotRow[]>([]);
  const [loading, setLoading] = useState(true);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/notes?typeNote=tnQuiz&periode=${encodeURIComponent(String(lot.periode ?? ""))}`,
        { credentials: "include" },
      );
      const data = res.ok
        ? ((
            (await res.json()) as {
              notes?: {
                eleveId: string | null;
                nQuiz: number | null;
                eleve: {
                  id: string;
                  firstname: string;
                  numero: string | null;
                  classe: { label: string } | null;
                } | null;
              }[];
            }
          ).notes ?? [])
        : [];
      setRows(
        data
          .filter((n) => n.eleve)
          .map((n) => ({
            eleveId: n.eleveId ?? n.eleve!.id,
            firstname: n.eleve!.firstname,
            numero: n.eleve!.numero ?? "",
            classeLabel: n.eleve!.classe?.label ?? "—",
            nQuiz: n.nQuiz,
          }))
          .sort((a, b) => (b.nQuiz ?? -1) - (a.nQuiz ?? -1)),
      );
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [lot.periode]);

  useEffect(() => {
    void charger();
  }, [charger]);

  // Rafraîchissement quand un élève envoie ses réponses
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handle = () => void charger();
    s.on("quiz-reponse-soumise", handle);
    s.on("quiz-reponse-supprimee", handle);
    return () => {
      s.off("quiz-reponse-soumise", handle);
      s.off("quiz-reponse-supprimee", handle);
    };
  }, [socket, charger]);

  const moyenne =
    rows.length > 0 && rows.some((r) => r.nQuiz !== null)
      ? Math.round(
          (rows
            .map((r) => r.nQuiz)
            .filter((v): v is number => v !== null)
            .reduce((a, b) => a + b, 0) /
            rows.filter((r) => r.nQuiz !== null).length) *
            100,
        ) / 100
      : null;

  return (
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Notes des quiz — {lot.libelle}</DialogTitle>
        <DialogDescription>
          Note totale sur 20, calculée automatiquement (somme des scores du
          lot).
        </DialogDescription>
      </DialogHeader>

      {loading ? (
        <LoadingSpinner className="h-32 w-full" label="Chargement..." />
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">
          Aucune note enregistrée pour ce lot.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{rows.length} élève(s)</span>
            {moyenne !== null && <span>Moyenne du lot : {moyenne} / 20</span>}
          </div>
          {rows.map((r) => (
            <div
              key={r.eleveId}
              className="flex items-center justify-between gap-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-white">{r.firstname}</p>
                <span className="text-xs text-slate-400">N°{r.numero}</span>
                <Badge variant="outline">{r.classeLabel}</Badge>
              </div>
              <span
                className={`text-sm font-semibold ${
                  r.nQuiz === null
                    ? "text-slate-600"
                    : r.nQuiz >= 10
                      ? "text-emerald-300"
                      : "text-red-400"
                }`}
              >
                {r.nQuiz !== null ? `${r.nQuiz} / 20` : "—"}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Fermer
        </Button>
      </div>
    </DialogContent>
  );
}

export function EnseignantQuizView({ socket }: { socket?: Socket | null }) {
  const [loading, setLoading] = useState(true);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [quiz, setQuiz] = useState<QuizRow[]>([]);
  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [periodeFilter, setPeriodeFilter] = useState<string>(NONE);
  const [query, setQuery] = useState("");

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  const [quizModal, setQuizModal] = useState<QuizRow | null>(null);
  const [quizEdit, setQuizEdit] = useState<QuizRow | null>(null);
  const [quizReponsesModal, setQuizReponsesModal] = useState<QuizRow | null>(
    null,
  );
  const [enseignantInfo, setEnseignantInfo] = useState<{
    nom?: string;
    prenom?: string;
    matiere?: { label?: string } | null;
    sessionLabel?: string | null;
  } | null>(null);
  const [enseignantLoading, setEnseignantLoading] = useState(true);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Lancement par lot : les quiz d'une période partent ensemble.
  const [lotLance, setLotLance] = useState<{
    ids: string[];
    periode: number | null;
    classeTypeId: string | null;
    libelle: string;
  } | null>(null);
  const [lotDialogOpen, setLotDialogOpen] = useState(false);
  const [notesLotDialogOpen, setNotesLotDialogOpen] = useState(false);
  const [lotPeriode, setLotPeriode] = useState<string>(NONE);
  const lotPeriodeInitialisee = useRef(false);
  const [lotClasseTypeId, setLotClasseTypeId] = useState<string>(NONE);
  const socketRef = useRef<Socket | null | undefined>(socket);
  socketRef.current = socket;

  // Libellés des classes (utilisés dans le lot lancé)
  const classeLabelOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const ct of classeTypes) m.set(ct.id, ct.label);
    return m;
  }, [classeTypes]);

  const openEdit = (quizItem: QuizRow) => setQuizEdit(quizItem);

  const handleSaved = (updated: QuizRow) => {
    setQuiz((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
  };

  // Notifications de réponses élèves (websocket)
  useEffect(() => {
    if (!socket) return;
    const handleSoumise = (data: {
      quizId: string;
      eleveId: string;
      eleveName?: string;
    }) => {
      toast.info("Réponse reçue", {
        description: `${data.eleveName || "Un élève"} a répondu au quiz.`,
        duration: 4000,
      });
    };
    socket.on("quiz-reponse-soumise", handleSoumise);
    return () => {
      socket.off("quiz-reponse-soumise", handleSoumise);
    };
  }, [socket]);

  const periodeCourante = periodeDeDate(new Date(), calendrier);

  // Périodes disponibles dans la banque de quiz
  const periodesDisponibles = useMemo(() => {
    const set = new Set<number>();
    for (const q of quiz) {
      if (typeof q.periode === "number") set.add(q.periode);
    }
    return [...set].sort((a, b) => a - b);
  }, [quiz]);

  useEffect(() => {
    if (lotPeriodeInitialisee.current) return;
    if (lotPeriode !== NONE) {
      lotPeriodeInitialisee.current = true;
      return;
    }
    if (
      periodeCourante === null ||
      !periodesDisponibles.includes(periodeCourante)
    ) {
      return;
    }

    setLotPeriode(String(periodeCourante));
    lotPeriodeInitialisee.current = true;
  }, [lotPeriode, periodesDisponibles, periodeCourante]);

  // Lancement par lot : les quiz d'une période partent ensemble.
  const lancerLot = useCallback(
    async (periode: number, classeTypeIdLot: string | null) => {
      if (!socketRef.current?.connected) {
        toast.error("Connexion au serveur de diffusion indisponible.");
        return;
      }
      // Le lot est récupéré via l'API pour être complet quel que soit
      // l'affichage.
      let lot: QuizRow[] = [];
      try {
        const params = new URLSearchParams({ periode: String(periode) });
        if (classeTypeIdLot) params.set("classeTypeId", classeTypeIdLot);
        const res = await fetch(`/api/enseignant/quiz?${params.toString()}`, {
          credentials: "include",
        });
        if (res.ok) {
          const data = (await res.json()) as { quiz?: QuizRow[] };
          lot = data.quiz ?? [];
        }
      } catch {
        // repli sur les quiz déjà chargés
      }
      if (lot.length === 0) {
        lot = quiz.filter(
          (q) =>
            q.periode === periode &&
            (!classeTypeIdLot || q.classeTypeId === classeTypeIdLot),
        );
      }
      if (lot.length === 0) {
        toast.error("Aucun quiz trouvé pour cette période.");
        return;
      }

      const libelle = `${lot.length} quiz · période ${periode}${
        classeTypeIdLot
          ? ` · ${classeLabelOf.get(classeTypeIdLot) ?? classeTypeIdLot}`
          : ""
      }`;

      socketRef.current.emit("launch-quiz", {
        quiz: lot.map((q) => ({
          quizId: q.id,
          titre: q.titre ?? undefined,
          categorie: q.categorie,
          niveau: q.niveau,
          classeTypeId: q.classeTypeId ?? undefined,
          ordre: q.ordre,
          periode: q.periode ?? undefined,
          date: q.date,
          reponse: q.reponse,
          choix: q.choix,
        })),
        lanceurNom: enseignantInfo
          ? `${enseignantInfo.prenom ?? ""} ${enseignantInfo.nom ?? ""}`.trim()
          : undefined,
      });

      setLotLance({
        ids: lot.map((q) => q.id),
        periode,
        classeTypeId: classeTypeIdLot,
        libelle,
      });
      setLotDialogOpen(false);
      toast.success(`Lot de quiz lancé : ${libelle}`);
    },
    [quiz, classeLabelOf, enseignantInfo],
  );

  const arreterLot = useCallback(() => {
    setLotLance((current) => {
      if (current && socketRef.current?.connected) {
        socketRef.current.emit("stop-quiz", {});
      }
      return null;
    });
    toast.info("Lancement arrêté.");
  }, []);

  // Arrête automatiquement le lot si le prof quitte l'onglet
  const lotLanceRef = useRef(lotLance);
  lotLanceRef.current = lotLance;
  useEffect(() => {
    return () => {
      if (lotLanceRef.current && socketRef.current?.connected) {
        socketRef.current.emit("stop-quiz", {});
      }
    };
  }, [socket]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      // Une période couvre plusieurs semaines : elle remplace le filtre
      // semaine
      if (periodeFilter !== NONE) {
        params.set("periode", periodeFilter);
      } else if (semaine === null) {
        // "Toutes les semaines" : aucun filtre de date
      } else if (semaine != null) {
        params.set("semaine", String(semaine));
      } else if (semaineCourante != null) {
        params.set("semaine", String(semaineCourante));
      }
      const qs = params.toString();
      const res = await fetch(`/api/enseignant/quiz${qs ? `?${qs}` : ""}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Non autorisé");
      const data = (await res.json()) as ApiResponse & {
        calendrier?: CalendrierScolaire | null;
        semaineCourante?: number;
      };
      setClasseTypes(data.classeTypes ?? []);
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
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [classeTypeId, semaine, periodeFilter, semaineCourante]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setEnseignantLoading(true);
        const res = await fetch("/api/enseignant/me", {
          credentials: "include",
        });
        if (res.ok && alive) {
          const data = await res.json().catch(() => ({}));
          setEnseignantInfo(data);
        }
      } catch {
        // ignore
      } finally {
        if (alive) setEnseignantLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const quizFiltres = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quiz.filter((qRow) => {
      if (classeTypeId !== NONE && qRow.classeTypeId !== classeTypeId)
        return false;
      if (!q) return true;
      const haystack = [qRow.titre, qRow.categorie]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [quiz, classeTypeId, query]);

  const totalQuiz = quizFiltres.length;

  const handleExportQuizPdf = async () => {
    if (!quizFiltres.length) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const classeLabelMap = new Map(classeTypes.map((c) => [c.id, c.label]));

      const doc = new jsPDF("p", "mm", "a4");

      const classeText =
        classeTypeId !== NONE ? (classeLabelMap.get(classeTypeId) ?? "") : "";
      const semaineText =
        semaineActive == null
          ? "Toutes les semaines"
          : `Semaine ${semaineActive}`;
      const isFiltered = classeTypeId !== NONE || semaineActive != null;
      const pdfTitle = isFiltered
        ? `Liste des quiz - ${classeText ? `${classeText} - ` : ""}${semaineText}`
        : "Liste des quiz (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Liste des quiz",
        author: "HMS",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;

      try {
        const logoRes = await fetch("/uploads/logos/logo-memo.png");
        if (logoRes.ok) {
          const logoBlob = await logoRes.blob();
          const logoUrl = URL.createObjectURL(logoBlob);
          doc.addImage(logoUrl, "PNG", margin, 8, 18, 18);
          URL.revokeObjectURL(logoUrl);
        }
      } catch (logoError) {
        console.error("[PDF] logo error:", logoError);
      }

      doc.setFontSize(8);
      doc.text("COLLEGE PRIVE", margin + 22, 11);
      doc.text("HOUSSEN MEMORIAL SCHOOL", margin + 22, 15);
      doc.text("B.P 284 - TEL 034 77 401 49", margin + 22, 19);

      doc.setFontSize(12);
      doc.text("LISTE DES QUIZ", pageWidth / 2, 25, { align: "center" });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 26, pageWidth - margin, 26);

      const enseignantNom =
        [enseignantInfo?.prenom, enseignantInfo?.nom]
          .filter(Boolean)
          .join(" ") || "";
      const matiereLabel = enseignantInfo?.matiere?.label ?? "";
      const schoolYear = enseignantInfo?.sessionLabel ?? "";

      let currentY = 30;
      if (enseignantNom) {
        doc.setFontSize(9);
        doc.text(`ENSEIGNANT : ${enseignantNom}`, margin + 22, currentY);
        currentY += 4;
      }
      if (matiereLabel) {
        doc.text(`MATIERE : ${matiereLabel}`, margin + 22, currentY);
        currentY += 4;
      }
      if (schoolYear) {
        doc.setFontSize(9);
        doc.text(`ANNEE SCOLAIRE : ${schoolYear}`, margin + 22, currentY);
        const semaineSelectionnee = calendrier?.semaines.find((s) => s.n === semaineActive);
        const derniereSemaine = calendrier?.semaines[calendrier.semaines.length - 1]?.n;
        const semaineLabel = semaineActive == null
          ? `Toutes les semaines (S1 à la S${derniereSemaine ?? "-"})`
          : (semaineSelectionnee ? libelleSemaineEtendu(semaineSelectionnee) : `Semaine ${semaineActive}`);
        const semaineText = `Semaine : ${semaineLabel}`;
        const semaineWidth = doc.getTextWidth(semaineText);
        doc.text(semaineText, pageWidth - margin - semaineWidth, currentY);
        currentY += 4;
      }

      const tableStartY = currentY + 1;

      const rows = quizFiltres
        .slice()
        .sort(
          (a, b) =>
            a.ordre - b.ordre || (a.titre || "").localeCompare(b.titre || ""),
        )
        .map((q) => {
          const classeLabel =
            classeLabelMap.get(q.classeTypeId || "__none__") ?? "-";
          const choixText = Array.isArray(q.choix)
            ? q.choix
                .map((c) => {
                  if (typeof c === "string") return c;
                  if (c && typeof c === "object") {
                    const record = c as Record<string, unknown>;
                    return typeof record.texte === "string" ? record.texte : "";
                  }
                  return String(c ?? "");
                })
                .join(" ; ")
            : "-";
          return [
            String(q.ordre),
            classeLabel,
            q.categorie || "-",
            q.niveau || "-",
            q.titre || "-",
            q.reponse || "-",
            choixText || "-",
          ];
        });

      autoTable(doc, {
        startY: tableStartY,
        head: [
          ["#", "Classe", "Catégorie", "Période", "Titre", "Réponse", "Choix"],
        ],
        body: rows,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          4: { cellWidth: 35 },
          5: { cellWidth: 35 },
          6: { cellWidth: 50 },
        },
      });

      const totalPages =
        (doc.internal as any).getNumberOfPages?.() ||
        doc.internal.pages?.length ||
        1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        if (i > 1) {
          doc.text("Suite", pageWidth / 2, 10, { align: "center" });
        }
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i}/${totalPages}`, margin, pageHeight - 10, {
          align: "left",
        });
        if (totalPages > 1 && i < totalPages) {
          doc.text("A suivre", pageWidth / 2, pageHeight - 10, {
            align: "center",
          });
        }
        doc.setFontSize(7);
        doc.setTextColor(180, 180, 180);
        (doc as any).setFontStyle?.("italic") ??
          doc.setFont("helvetica", "italic");
        doc.text(
          `Andlys's Creations - ${new Date().getFullYear()}`,
          pageWidth + 22,
          pageHeight - 4,
          { align: "right", angle: 90 },
        );
        (doc as any).setFontStyle?.("normal") ??
          doc.setFont("helvetica", "normal");
      }

      const blob = doc.output("blob");
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
      setPdfModalOpen(true);
    } catch (e) {
      console.error("[PDF] export error:", e);
      toast.error("Erreur lors de la génération du PDF.");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="animate-fadeIn">
      <HeadCardPage
        subLabel={"Banque de quiz"}
        labelCount={"quiz"}
        total={totalQuiz}
        query={query}
        setQuery={setQuery}
        classeTypeId={classeTypeId}
        setClasseTypeId={setClasseTypeId}
        NONE={NONE}
        classeTypes={classeTypes}
        setSemaine={setSemaine}
        semaineActive={semaineActive}
        periodeFilter={periodeFilter}
        setPeriodeFilter={setPeriodeFilter}
        calendrier={calendrier}
        semaineCourante={semaineCourante}
        handleExportPdf={handleExportQuizPdf}
        headerActions={
          <div className="flex items-center gap-2">
            <Button
              className="rounded-xl bg-[#22c55e] font-semibold text-white hover:bg-[#16a34a]"
              onClick={() => setLotDialogOpen(true)}
              disabled={!!socket && !socket.connected}
              title={
                lotLance
                  ? "Un lot de quiz est déjà en cours"
                  : "Lancer les quiz d'une période"
              }
            >
              <Zap className="h-4 w-4" />
            </Button>
          </div>
        }
        filtres={quizFiltres}
        exportingPdf={exportingPdf}
        enseignantLoading={enseignantLoading}
        enseignantInfo={enseignantInfo}
      />

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : quizFiltres.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              {classeTypeId === NONE
                ? "Sélectionnez un niveau pour voir les quiz."
                : "Aucun quiz disponible pour ce périmètre."}
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              {lotLance && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-2 text-xs font-medium text-[#67c7f5]">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                    </span>
                    Quiz en cours : {lotLance.libelle}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={() => setNotesLotDialogOpen(true)}
                    >
                      Voir les notes
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={arreterLot}
                    >
                      Arrêter
                    </Button>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-3 gap-4">
                {quizFiltres.map((q, i) => (
                  <div
                    key={q.id}
                    className="relative rounded-2xl border border-[#1e293b] bg-[#0f172a]/50 px-4 py-3 text-left transition hover:border-[#67c7f5]/40 hover:bg-[#111827]"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={getClasseBadgeClass(`#${i + 1}`)}
                      >
                        #{i + 1}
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
                    <p className="mt-1 text-xs font-medium text-white">
                      {q.titre}
                    </p>
                    <RowActions
                      className="absolute top-3 right-2"
                      actions={[
                        {
                          label: "Réponses",
                          icon: <Users className="h-4 w-4" />,
                          onClick: () => setQuizReponsesModal(q),
                        },
                        {
                          label: "Modifier",
                          onClick: () => openEdit(q),
                        },
                        {
                          label: "Voir",
                          icon: <Info className="h-4 w-4" />,
                          onClick: () => setQuizModal(q),
                        },
                      ]}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={!!quizModal}
        onOpenChange={(open) => !open && setQuizModal(null)}
      >
        {quizModal && (
          <QuizModal quiz={quizModal} onClose={() => setQuizModal(null)} />
        )}
      </Dialog>

      <Dialog
        open={!!quizEdit}
        onOpenChange={(open) => !open && setQuizEdit(null)}
      >
        {quizEdit && (
          <QuizEditModal
            quiz={quizEdit}
            classeTypes={classeTypes}
            onClose={() => setQuizEdit(null)}
            onSaved={handleSaved}
          />
        )}
      </Dialog>

      <Dialog
        open={!!quizReponsesModal}
        onOpenChange={(open) => !open && setQuizReponsesModal(null)}
      >
        {quizReponsesModal && (
          <ReponsesQuizModal
            quiz={quizReponsesModal}
            socket={socket}
            onClose={() => setQuizReponsesModal(null)}
          />
        )}
      </Dialog>

      {/* Dialogue : choix de la période à lancer (lot de quiz) */}
      {lotDialogOpen && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setLotDialogOpen(false);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Lancer les quiz</DialogTitle>
              <DialogDescription>
                Les quiz de la période choisie seront envoyés aux élèves en une
                seule fois.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <Label htmlFor="lot-periode-quiz">Période</Label>
                <Select value={lotPeriode} onValueChange={setLotPeriode}>
                  <SelectTrigger id="lot-periode-quiz" className="mt-1 w-full">
                    <SelectValue placeholder="Choisir une période" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>- Sélectionner -</SelectItem>
                    {periodesDisponibles.map((p) => (
                      <SelectItem key={p} value={String(p)}>
                        Période {p}
                        <span className="text-red-600">
                          {p === periodeCourante ? " *" : ""}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="lot-classe-quiz">Niveau (optionnel)</Label>
                <Select
                  value={lotClasseTypeId}
                  onValueChange={setLotClasseTypeId}
                >
                  <SelectTrigger id="lot-classe-quiz" className="mt-1 w-full">
                    <SelectValue placeholder="Tous les niveaux" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Tous les niveaux</SelectItem>
                    {classeTypes.map((ct) => (
                      <SelectItem key={ct.id} value={ct.id}>
                        {ct.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setLotDialogOpen(false)}>
                Annuler
              </Button>
              <Button
                disabled={lotPeriode === NONE || !socket?.connected}
                onClick={() => {
                  const periode = Number(lotPeriode);
                  if (Number.isNaN(periode)) return;
                  void lancerLot(
                    periode,
                    lotClasseTypeId === NONE ? null : lotClasseTypeId,
                  );
                }}
              >
                <Zap className="mr-2 h-4 w-4" />
                Lancer
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {notesLotDialogOpen && lotLance && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setNotesLotDialogOpen(false);
          }}
        >
          <NotesQuizLotDialog
            lot={lotLance}
            socket={socket}
            onClose={() => setNotesLotDialogOpen(false)}
          />
        </Dialog>
      )}

      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div className="relative flex-1 overflow-hidden bg-white">
            <Tooltip
              content="Fermer l’aperçu"
              position="left"
              wrapperClassName="absolute inline-flex top-1 right-1 z-10"
            >
              <button
                type="button"
                onClick={() => {
                  setPdfModalOpen(false);
                  setPdfUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return null;
                  });
                }}
                aria-label="Fermer l’aperçu"
                className="rounded bg-black/60 text-red-500 hover:bg-black/80 w-5 h-5 flex items-center justify-center cursor-pointer"
              >
                X
              </button>
            </Tooltip>
            {pdfUrl && (
              <iframe
                src={pdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation Quiz"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
