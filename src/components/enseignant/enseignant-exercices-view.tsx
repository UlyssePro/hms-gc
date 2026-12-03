"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Socket } from "socket.io-client";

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
import { VoiceTextarea } from "@/components/ui/voice-textarea";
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
import { Badge } from "../ui/badge";

import {
  libelleSemaine,
  libelleSemaineEtendu,
  type CalendrierScolaire,
} from "@/lib/repartition";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import { periodeDeDate } from "@/lib/calendrier";
import HeadCardPage from "../HeadCardPage";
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

type ExerciceRow = {
  id: string;
  titre: string | null;
  classeTypeId: string | null;
  reponse: string | null;
  ordre: number;
  categorie: string;
  niveau: string;
  periode: number | null;
  date: string | null;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  exercices: ExerciceRow[];
  calendrier: {
    semaines: { n: number; lundi: string }[];
    nbSemaines: number;
    vacances: { debut: string; fin: string }[];
  } | null;
  semaineCourante: number;
};

const NONE = "__none__";

function ExerciceModal({
  exercice,
  onClose,
}: {
  exercice: ExerciceRow;
  onClose: () => void;
}) {
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{exercice.titre || "Exercice"}</DialogTitle>
      </DialogHeader>
      <div className="space-y-2 text-sm text-slate-200">
        <p className="whitespace-pre-wrap text-slate-300">
          {exercice.titre || "Exercice sans titre"}
        </p>
        {exercice.reponse && (
          <div className="mt-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
            <p className="text-xs font-semibold text-[#67c7f5]">Réponse</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-300">
              {exercice.reponse}
            </p>
          </div>
        )}
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Fermer
        </Button>
      </div>
    </DialogContent>
  );
}

type ExerciceForm = {
  titre: string;
  reponse: string;
  niveau: string;
  categorie: string;
  ordre: number;
  classeTypeId: string;
};

function ExerciceEditModal({
  exercice,
  classeTypes,
  onClose,
  onSaved,
}: {
  exercice: ExerciceRow;
  classeTypes: ClasseTypeRow[];
  onClose: () => void;
  onSaved: (updated: ExerciceRow) => void;
}) {
  const [form, setForm] = useState<ExerciceForm>({
    titre: exercice.titre || "",
    reponse: exercice.reponse || "",
    niveau: "",
    categorie: "",
    ordre: 0,
    classeTypeId: exercice.classeTypeId || NONE,
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/enseignant/exercices/${exercice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Échec de la mise à jour");
      }
      const updated = (await res.json()) as ExerciceRow;
      onSaved(updated);
      onClose();
      toast.success("Exercice modifié.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Modifier l'exercice</DialogTitle>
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
          <VoiceTextarea
            value={form.reponse}
            onValueChange={(v) => setForm((f) => ({ ...f, reponse: v }))}
          />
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

type ReponseEleveRow = {
  eleveId: string;
  firstname: string;
  numero: string;
  classeLabel: string;
  reponseEleve: string | null;
  submittedAt: string;
  similarite: number;
  mention: string;
  variant:
    | "destructive"
    | "warning"
    | "default"
    | "success"
    | "outline"
    | "secondary";
};

function ReponsesModal({
  exercice,
  socket,
  onClose,
}: {
  exercice: ExerciceRow;
  socket?: Socket | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [reponses, setReponses] = useState<ReponseEleveRow[]>([]);
  const [reponseAttendue, setReponseAttendue] = useState<string>("");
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
          typeNote: "tnExo",
          exerciceId: exercice.id,
          eleveId,
          note: valeur.trim(),
          date: exercice.date,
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

  const supprimerReponse = async (r: ReponseEleveRow) => {
    setDeletingEleveId(r.eleveId);
    try {
      const res = await fetch(
        `/api/enseignant/exercices/${exercice.id}/reponses?eleveId=${encodeURIComponent(r.eleveId)}`,
        { method: "DELETE", credentials: "include" },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Erreur lors de la suppression");
      }
      setReponses((prev) => prev.filter((x) => x.eleveId !== r.eleveId));
      socket?.emit("exercice-reponse-supprimee", {
        exerciceId: exercice.id,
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

  // Chargement des réponses + des notes déjà attribuées (tnExo / nExo)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const [repRes, notesRes] = await Promise.all([
          fetch(`/api/enseignant/exercices/${exercice.id}/reponses`, {
            credentials: "include",
          }),
          fetch(`/api/notes?exerciceId=${encodeURIComponent(exercice.id)}`, {
            credentials: "include",
          }),
        ]);
        if (!repRes.ok) throw new Error("Non autorisé");
        const data = (await repRes.json()) as {
          exercice?: { reponse?: string | null };
          reponses?: ReponseEleveRow[];
        };
        const notesData = notesRes.ok
          ? ((await notesRes.json()) as {
              eleveId: string | null;
              nExo: number | null;
            }[])
          : [];
        if (alive) {
          setReponses(data.reponses ?? []);
          setReponseAttendue(data.exercice?.reponse ?? "");
          const map: Record<string, string> = {};
          for (const n of notesData) {
            if (n.eleveId && n.nExo !== null && n.nExo !== undefined) {
              map[n.eleveId] = String(n.nExo);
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
  }, [exercice.id]);

  return (
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Réponses — {exercice.titre || "Exercice"}</DialogTitle>
      </DialogHeader>
      {reponseAttendue && (
        <div className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
          <p className="text-xs font-semibold text-[#67c7f5]">
            Réponse attendue
          </p>
          <p className="mt-1 whitespace-pre-wrap text-slate-300 mb-2">
            {reponseAttendue}
          </p>
          <SpeechPlayer text={reponseAttendue} />
        </div>
      )}
      {loading ? (
        <LoadingSpinner className="h-32 w-full" label="Chargement..." />
      ) : reponses.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">
          Aucun élève n&apos;a répondu à cet exercice.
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
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-white">
                    {r.firstname}
                  </p>
                  <span className="text-xs text-slate-400">N°{r.numero}</span>
                  <Badge
                    variant="outline"
                    className={getClasseBadgeClass(r.classeLabel)}
                  >
                    {r.classeLabel || "—"}
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={r.variant} className="text-[11px]">
                    {r.mention} · {r.similarite}%
                  </Badge>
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
                  )}
                </div>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-slate-300">
                {r.reponseEleve || "—"}
              </p>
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

type NoteLotRow = {
  eleveId: string;
  firstname: string;
  numero: string;
  classeLabel: string;
  nExo: number | null;
};

/**
 * Récapitulatif des notes d'un lot d'exercices lancé : la note totale (/20)
 * de chaque élève, calculée automatiquement à l'envoi (somme des scores du
 * lot, ramenée sur 20).
 */
function NotesLotDialog({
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
  const [rows, setRows] = useState<NoteLotRow[]>([]);
  const [loading, setLoading] = useState(true);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/notes?typeNote=tnExo&periode=${encodeURIComponent(String(lot.periode ?? ""))}`,
        { credentials: "include" },
      );
      const data = res.ok
        ? ((
            (await res.json()) as {
              notes?: {
                eleveId: string | null;
                nExo: number | null;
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
            nExo: n.nExo,
          }))
          .sort((a, b) => (b.nExo ?? -1) - (a.nExo ?? -1)),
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
    s.on("exercice-reponse-soumise", handle);
    s.on("exercice-reponse-supprimee", handle);
    return () => {
      s.off("exercice-reponse-soumise", handle);
      s.off("exercice-reponse-supprimee", handle);
    };
  }, [socket, charger]);

  const moyenne =
    rows.length > 0 && rows.some((r) => r.nExo !== null)
      ? Math.round(
          (rows
            .map((r) => r.nExo)
            .filter((v): v is number => v !== null)
            .reduce((a, b) => a + b, 0) /
            rows.filter((r) => r.nExo !== null).length) *
            100,
        ) / 100
      : null;

  return (
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Notes des exercices — {lot.libelle}</DialogTitle>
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
                  r.nExo === null
                    ? "text-slate-600"
                    : r.nExo >= 10
                      ? "text-emerald-300"
                      : "text-red-400"
                }`}
              >
                {r.nExo !== null ? `${r.nExo} / 20` : "—"}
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

export function EnseignantExercicesView({
  socket,
}: {
  socket?: Socket | null;
}) {
  const [loading, setLoading] = useState(true);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [exercices, setExercices] = useState<ExerciceRow[]>([]);
  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [periodeFilter, setPeriodeFilter] = useState<string>(NONE);
  const [query, setQuery] = useState("");

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  const [exerciceModal, setExerciceModal] = useState<ExerciceRow | null>(null);
  const [exerciceEdit, setExerciceEdit] = useState<ExerciceRow | null>(null);
  const [reponsesModal, setReponsesModal] = useState<ExerciceRow | null>(null);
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

  // Lancement d'exercice vers les élèves (websocket)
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

  // Libelles des classes (utilises dans le lot lance)
  const classeLabelOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const ct of classeTypes) m.set(ct.id, ct.label);
    return m;
  }, [classeTypes]);

  const openEdit = (exercice: ExerciceRow) => setExerciceEdit(exercice);

  const handleSaved = (updated: ExerciceRow) => {
    setExercices((prev) =>
      prev.map((e) => (e.id === updated.id ? updated : e)),
    );
  };

  // Notifications de réponses élèves (websocket)
  useEffect(() => {
    if (!socket) return;
    const handleSoumise = (data: {
      exerciceId: string;
      eleveId: string;
      eleveName?: string;
    }) => {
      toast.info("Réponse reçue", {
        description: `${data.eleveName || "Un élève"} a répondu à l'exercice.`,
        duration: 4000,
      });
    };
    socket.on("exercice-reponse-soumise", handleSoumise);
    return () => {
      socket.off("exercice-reponse-soumise", handleSoumise);
    };
  }, [socket]);

  const periodeCourante = periodeDeDate(new Date(), calendrier);

  // Periodes disponibles dans la banque d exercices
  const periodesDisponibles = useMemo(() => {
    const set = new Set<number>();
    for (const e of exercices) {
      if (typeof e.periode === "number") set.add(e.periode);
    }
    return [...set].sort((a, b) => a - b);
  }, [exercices]);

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

  // Lancement par lot : les exercices d une periode partent ensemble.
  const lancerLot = useCallback(
    async (periode: number, classeTypeIdLot: string | null) => {
      if (!socketRef.current?.connected) {
        toast.error("Connexion au serveur de diffusion indisponible.");
        return;
      }
      let lot: ExerciceRow[] = [];
      try {
        const params = new URLSearchParams({ periode: String(periode) });
        if (classeTypeIdLot) params.set("classeTypeId", classeTypeIdLot);
        const res = await fetch(
          `/api/enseignant/exercices?${params.toString()}`,
          { credentials: "include" },
        );
        if (res.ok) {
          const data = await res.json();
          lot = data.exercices ?? [];
        }
      } catch {
        // repli sur les exercices deja charges
      }
      if (lot.length === 0) {
        lot = exercices.filter(
          (e) =>
            e.periode === periode &&
            (!classeTypeIdLot || e.classeTypeId === classeTypeIdLot),
        );
      }
      if (lot.length === 0) {
        toast.error("Aucun exercice trouve pour cette periode.");
        return;
      }

      const libelle = `${lot.length} exercice(s) - periode ${periode}${
        classeTypeIdLot
          ? ` - ${classeLabelOf.get(classeTypeIdLot) ?? classeTypeIdLot}`
          : ""
      }`;

      socketRef.current.emit("launch-exercice", {
        exercices: lot.map((e) => ({
          exerciceId: e.id,
          titre: e.titre,
          categorie: e.categorie,
          niveau: e.niveau,
          classeTypeId: e.classeTypeId ?? undefined,
          ordre: e.ordre,
          periode: e.periode ?? undefined,
          date: e.date,
        })),
        lanceurNom: enseignantInfo
          ? `${enseignantInfo.prenom ?? ""} ${enseignantInfo.nom ?? ""}`.trim()
          : undefined,
      });

      setLotLance({
        ids: lot.map((e) => e.id),
        periode,
        classeTypeId: classeTypeIdLot,
        libelle,
      });
      setLotDialogOpen(false);
      toast.success(`Lot d exercices lance : ${libelle}`);
    },
    [exercices, classeLabelOf, enseignantInfo],
  );

  const arreterLot = useCallback(() => {
    setLotLance((current) => {
      if (current && socketRef.current?.connected) {
        socketRef.current.emit("stop-exercice", {});
      }
      return null;
    });
    toast.info("Lancement arrete.");
  }, []);

  // Arrete automatiquement le lot si le prof quitte l onglet
  const lotLanceRef = useRef(lotLance);
  lotLanceRef.current = lotLance;
  useEffect(() => {
    return () => {
      if (lotLanceRef.current && socketRef.current?.connected) {
        socketRef.current.emit("stop-exercice", {});
      }
    };
  }, [socket]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      // Une periode couvre plusieurs semaines : elle remplace le filtre semaine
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
      const res = await fetch(
        `/api/enseignant/exercices${qs ? `?${qs}` : ""}`,
        {
          credentials: "include",
        },
      );
      if (!res.ok) throw new Error("Non autorisé");
      const data = (await res.json()) as ApiResponse & {
        calendrier?: CalendrierScolaire | null;
        semaineCourante?: number;
      };
      setClasseTypes(data.classeTypes ?? []);
      setExercices(data.exercices ?? []);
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

  const filtres = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercices.filter((e) => {
      if (classeTypeId !== NONE && e.classeTypeId !== classeTypeId)
        return false;
      if (!q) return true;
      const haystack = [e.titre].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }, [exercices, classeTypeId, query]);

  const totalExercices = filtres.length;

  const handleExportExercicesPdf = async () => {
    if (!filtres.length) return;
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
        ? `Liste des exercices - ${classeText ? `${classeText} - ` : ""}${semaineText}`
        : "Liste des exercices (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Liste des exercices",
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
      doc.text("LISTE DES EXERCICES", pageWidth / 2, 25, { align: "center" });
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

      const rows = filtres
        .slice()
        .sort(
          (a, b) =>
            a.ordre - b.ordre || (a.titre || "").localeCompare(b.titre || ""),
        )
        .map((exercice) => {
          const classeLabel =
            classeLabelMap.get(exercice.classeTypeId || "__none__") ?? "-";
          return [
            String(exercice.ordre),
            classeLabel,
            exercice.categorie || "-",
            exercice.titre || "-",
            exercice.reponse || "-",
          ];
        });

      autoTable(doc, {
        startY: tableStartY,
        head: [["#", "Classe", "Catégorie", "Titre", "Réponse"]],
        body: rows,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          3: { cellWidth: 40 },
          4: { cellWidth: 60 },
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
        subLabel="Banque d'exercices"
        labelCount="exercice"
        total={totalExercices}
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
        handleExportPdf={handleExportExercicesPdf}
        headerActions={
          <div className="flex items-center gap-2">
            <Tooltip
              content={
                lotLance
                  ? "Un lot d exercices est deja en cours"
                  : "Lancer les exercices d une periode"
              }
            >
              <Button
                className="rounded-xl bg-[#22c55e] font-semibold text-white hover:bg-[#16a34a]"
                onClick={() => setLotDialogOpen(true)}
                disabled={!!socket && !socket.connected}
                aria-label={
                  lotLance
                    ? "Un lot d'exercices est déjà en cours"
                    : "Lancer les exercices d'une période"
                }
              >
                <Zap className="h-4 w-4" />
              </Button>
            </Tooltip>
          </div>
        }
        filtres={filtres}
        exportingPdf={exportingPdf}
        enseignantLoading={enseignantLoading}
        enseignantInfo={enseignantInfo}
      />

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filtres.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucun exercice trouvé.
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
                    Exercice en cours : {lotLance.libelle}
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
                      Arreter
                    </Button>
                  </div>
                </div>
              )}
              <div className="h-full overflow-y-auto custom-scrollbar-hide">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filtres.map((exercice, i) => (
                    <div
                      key={exercice.id}
                      className="relative rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-4 text-left transition hover:border-[#67c7f5]/40 hover:bg-[#111827]"
                    >
                      <div className="flex flex-wrap gap-2">
                        <Badge
                          variant="outline"
                          className={getClasseBadgeClass(`#${i + 1}`)}
                        >
                          #{i + 1}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={getClasseBadgeClass(exercice.niveau)}
                        >
                          {exercice.niveau}
                        </Badge>
                        <Badge
                          variant="secondary"
                          className={getClasseBadgeClass(exercice.categorie)}
                        >
                          {exercice.categorie}
                        </Badge>
                        {exercice.periode != null && (
                          <Badge
                            variant="outline"
                            className={getClasseBadgeClass(
                              `P${exercice.periode}`,
                            )}
                          >
                            P{exercice.periode}
                          </Badge>
                        )}
                        {exercice.date && (
                          <Badge variant="outline" className="text-[11px]">
                            {new Date(exercice.date).toLocaleDateString(
                              "fr-FR",
                            )}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-2 text-xs font-medium text-white line-clamp-2">
                        {exercice.titre || "Exercice sans titre"}
                      </p>
                      <RowActions
                        className="absolute top-3 right-2"
                        actions={[
                          {
                            label: "Réponses",
                            icon: <Users className="h-4 w-4" />,
                            onClick: () => setReponsesModal(exercice),
                          },
                          {
                            label: "Modifier",
                            onClick: () => openEdit(exercice),
                          },
                          {
                            label: "Voir",
                            icon: <Info className="h-4 w-4" />,
                            onClick: () => setExerciceModal(exercice),
                          },
                        ]}
                      />
                    </div>
                  ))}
                  {filtres.length === 0 && (
                    <p className="col-span-full text-sm text-slate-400">
                      Aucun exercice trouvé.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={!!exerciceModal}
        onOpenChange={(open) => !open && setExerciceModal(null)}
      >
        {exerciceModal && (
          <ExerciceModal
            exercice={exerciceModal}
            onClose={() => setExerciceModal(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={!!exerciceEdit}
        onOpenChange={(open) => !open && setExerciceEdit(null)}
      >
        {exerciceEdit && (
          <ExerciceEditModal
            exercice={exerciceEdit}
            classeTypes={classeTypes}
            onClose={() => setExerciceEdit(null)}
            onSaved={handleSaved}
          />
        )}
      </Dialog>

      <Dialog
        open={!!reponsesModal}
        onOpenChange={(open) => !open && setReponsesModal(null)}
      >
        {reponsesModal && (
          <ReponsesModal
            exercice={reponsesModal}
            socket={socket}
            onClose={() => setReponsesModal(null)}
          />
        )}
      </Dialog>

      {/* Récapitulatif des notes du lot en cours (total /20 par élève) */}
      {notesLotDialogOpen && lotLance && (
        <NotesLotDialog
          lot={lotLance}
          socket={socket}
          onClose={() => setNotesLotDialogOpen(false)}
        />
      )}

      {/* Dialogue : choix de la periode a lancer (lot d exercices) */}
      {lotDialogOpen && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setLotDialogOpen(false);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Lancer les exercices</DialogTitle>
              <DialogDescription>
                Les exercices de la periode choisie seront envoyes aux eleves en
                une seule fois.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <Label htmlFor="lot-periode-exo">Periode</Label>
                <Select value={lotPeriode} onValueChange={setLotPeriode}>
                  <SelectTrigger id="lot-periode-exo" className="mt-1 w-full">
                    <SelectValue placeholder="Choisir une periode" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>- Selectionner -</SelectItem>
                    {periodesDisponibles.map((p) => (
                      <SelectItem key={p} value={String(p)}>
                        Periode {p}
                        <span className="text-red-600">
                          {p === periodeCourante ? " *" : ""}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="lot-classe-exo">Niveau (optionnel)</Label>
                <Select
                  value={lotClasseTypeId}
                  onValueChange={setLotClasseTypeId}
                >
                  <SelectTrigger id="lot-classe-exo" className="mt-1 w-full">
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

      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div className="relative flex-1 overflow-hidden bg-white">
            <button
              onClick={() => {
                setPdfModalOpen(false);
                setPdfUrl((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return null;
                });
              }}
              className="absolute top-1 right-1 z-10 rounded bg-black/60 text-red-500 hover:bg-black/80 w-5 h-5 flex items-center justify-center cursor-pointer"
            >
              X
            </button>
            {pdfUrl && (
              <iframe
                src={pdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation Exercices"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
