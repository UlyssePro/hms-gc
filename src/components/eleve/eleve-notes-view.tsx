"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  CALENDRIER_VIDE,
  periodeDe,
  periodeDeDate,
  type CalendrierScolaire,
} from "@/lib/calendrier";

type NoteItem = {
  id: string;
  typeNote: "tnExo" | "tnET" | "tnQuiz" | "tnExam" | "tnComporte";
  typeNoteLabel: string;
  date: string | null;
  periode?: number | null;
  matiere: { label: string; abrev: string | null } | null;
  prof: { id: string; nom: string; prenom: string };
  source: string | null;
  valeur: number | null;
  notes: number[];
  moyenne: number | null;
};

type PeriodeNav = { code: string; nom: string };

type NotesPayload = {
  notes: NoteItem[];
  periodes: number[];
  matieres: { id: string; label: string }[];
  calendrier: CalendrierScolaire | null;
  semaineCourante?: number;
};

const TYPE_NOTE_CLASS: Record<NoteItem["typeNote"], string> = {
  tnExo: "bg-indigo-500/10 text-indigo-300 border-indigo-500/20",
  tnET: "bg-violet-500/10 text-violet-300 border-violet-500/20",
  tnQuiz: "bg-cyan-500/10 text-cyan-300 border-cyan-500/20",
  tnExam: "bg-amber-500/10 text-amber-300 border-amber-500/20",
  tnComporte: "bg-rose-500/10 text-rose-300 border-rose-500/20",
};

const NOTES_API = "/api/eleves/me/notes";

/** « P2 » → 2 (le numéro stocké dans Note.periode) */
function numeroPeriode(code: string): number | null {
  const n = Number(code.replace(/[^0-9]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function api<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(
      (data as { error?: string }).error || `Erreur ${res.status}`,
    );
  return data as T;
}

function NoteValue({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="text-slate-600">—</span>;
  }
  const cls = value >= 10 ? "text-emerald-300" : "text-red-400";
  return <span className={`text-sm font-semibold ${cls}`}>{value}/20</span>;
}

function NoteCard({ note }: { note: NoteItem }) {
  return (
    <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-white">
            {/* Note de lot (exercices/examen) : pas de matière, on affiche
                le libellé du lot (ex. « Lot d'exercices période 2 ») */}
            {note.matiere?.label ?? note.source ?? "—"}
          </span>
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[11px] ${TYPE_NOTE_CLASS[note.typeNote] ?? ""}`}
          >
            {note.typeNoteLabel}
          </span>
        </div>
        <NoteValue value={note.valeur} />
      </div>

      {note.source && (
        <p className="mt-2 line-clamp-2 text-xs text-slate-300">
          {note.source}
        </p>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          {note.prof ? `${note.prof.prenom} ${note.prof.nom}` : "—"}
        </span>
        <span>
          {note.date ? new Date(note.date).toLocaleDateString("fr-FR") : ""}
        </span>
      </div>
    </div>
  );
}

export function EleveNotesView() {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodesNiveau, setPeriodesNiveau] = useState<number[]>([]);
  const [matieresNiveau, setMatieresNiveau] = useState<
    { id: string; label: string }[]
  >([]);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [periodeCourante, setPeriodeCourante] = useState<string | null>(null);
  const [periodeFilter, setPeriodeFilter] = useState<string>("all");
  const periodeInitialisee = useRef(false);
  const [matiereFilter, setMatiereFilter] = useState<string>("all");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await api<NotesPayload>(NOTES_API);
        if (!alive) return;
        setNotes(data.notes ?? []);
        setPeriodesNiveau(data.periodes ?? []);
        setMatieresNiveau(data.matieres ?? []);
        const cal = data.calendrier ?? null;
        setCalendrier(cal);
        setPeriodeCourante(periodeDe(new Date(), cal ?? CALENDRIER_VIDE));
      } catch (err) {
        toast.error((err as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // On démarre sur la période courante, comme côté enseignant.
  useEffect(() => {
    if (periodeInitialisee.current) return;
    if (!periodeCourante) return;
    periodeInitialisee.current = true;
    setPeriodeFilter(periodeCourante);
  }, [periodeCourante]);

  // Matières du programme du niveau + matières des notes déjà attribuées
  const matieres = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of matieresNiveau) map.set(m.label, m.label);
    for (const note of notes) {
      const label = note.matiere?.label;
      if (label) map.set(label, label);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [notes, matieresNiveau]);

  // Périodes du calendrier scolaire (comme la page Notes du prof) ; à
  // défaut, celles du programme du niveau et des notes de lot.
  const periodesNav = useMemo<PeriodeNav[]>(() => {
    const codes = (calendrier?.periodes ?? [])
      .map((p) => ({ code: p.code, nom: p.nom }))
      .filter((p) => numeroPeriode(p.code) !== null);
    if (codes.length > 0) return codes;
    return [
      ...new Set([
        ...periodesNiveau,
        ...notes
          .map((n) => n.periode)
          .filter((p): p is number => typeof p === "number"),
      ]),
    ]
      .sort((a, b) => a - b)
      .map((n) => ({ code: String(n), nom: `Période ${n}` }));
  }, [calendrier, periodesNiveau, notes]);

  // Période "active" pour la navigation (période courante si "Toutes")
  const periodeActive =
    periodeFilter === "all"
      ? (periodeCourante ?? periodesNav[0]?.code ?? "all")
      : periodeFilter;

  // Navigation précédent / suivant parmi les périodes
  const indexPeriode = periodesNav.findIndex((p) => p.code === periodeActive);
  const periodePrecedente =
    indexPeriode > 0 ? periodesNav[indexPeriode - 1].code : periodeActive;
  const periodeSuivante =
    indexPeriode >= 0 && indexPeriode < periodesNav.length - 1
      ? periodesNav[indexPeriode + 1].code
      : periodeActive;

  const filteredNotes = useMemo(() => {
    const numero =
      periodeFilter === "all" ? null : numeroPeriode(periodeFilter);
    // Période d'une note : celle du lot si elle est stockée, sinon celle
    // déduite de sa date dans le calendrier scolaire (comme côté prof).
    const periodeNote = (n: NoteItem): number | null =>
      typeof n.periode === "number"
        ? n.periode
        : periodeDeDate(n.date, calendrier);

    return notes.filter((n) => {
      // Les notes de lot (exercices, examen) ont une période et pas de
      // matière : elles ne sont jamais exclues par le filtre matière.
      if (
        matiereFilter !== "all" &&
        n.matiere?.label !== matiereFilter &&
        n.periode == null
      ) {
        return false;
      }
      // Filtre période : ne garder que les notes de la période choisie.
      if (numero !== null && periodeNote(n) !== numero) {
        return false;
      }
      return true;
    });
  }, [notes, matiereFilter, periodeFilter, calendrier]);

  const moyenneGlobale = useMemo(() => {
    const valeurs = filteredNotes
      .map((n) => n.valeur)
      .filter((v): v is number => v !== null);
    if (!valeurs.length) return null;
    return (
      Math.round(
        (valeurs.reduce((a, b) => a + b, 0) / valeurs.length) * 100,
      ) / 100
    ).toFixed(2);
  }, [filteredNotes]);

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Mes notes</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">
            {filteredNotes.length} élément(s)
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-slate-400">
            Moyenne générale :{" "}
            <span className="text-sm font-semibold text-white">
              {moyenneGlobale !== null ? `${moyenneGlobale} / 20` : "—"}
            </span>
          </span>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {/* Navigation par période (identique à la page Notes du prof) */}
            <div className="flex items-center gap-2">
              <Tooltip content="Période précédente">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Période précédente"
                  onClick={() => setPeriodeFilter(periodePrecedente)}
                >
                  <ChevronLeft className="text-[#cfd2d4] hover:text-[#edf1f5]" />
                </Button>
              </Tooltip>
              <Select value={periodeFilter} onValueChange={setPeriodeFilter}>
                <SelectTrigger className="w-[15rem] text-left">
                  <SelectValue placeholder="Toutes les périodes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les périodes</SelectItem>
                  {periodesNav.map((p) => (
                    <SelectItem key={p.code} value={p.code}>
                      {p.nom} ({p.code})
                      {/* Étoile rouge sur la période courante */}
                      <span className="text-red-600">
                        {p.code === periodeCourante ? " *" : ""}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Tooltip content="Période suivante">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Période suivante"
                  onClick={() => setPeriodeFilter(periodeSuivante)}
                >
                  <ChevronRight className="text-[#cfd2d4] hover:text-[#edf1f5]" />
                </Button>
              </Tooltip>
            </div>

            <Select value={matiereFilter} onValueChange={setMatiereFilter}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Matière" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes les matières</SelectItem>
                {matieres.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filteredNotes.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucune note enregistrée.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredNotes.map((note) => (
                  <NoteCard key={note.id} note={note} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
