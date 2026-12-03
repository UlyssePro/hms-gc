"use client";

// ---------------------------------------------------------------------------
// Module « Notes » — le corps de l'onglet. Monté par admin/page.tsx.
// Cartes par élève (notes par branche : Exercice, Exposé/TP, Quiz, Examen) +
// filtres + Dialog CRUD. Données via /api/notes (+ eleves, enseignants,
// matieres, classes pour les selects/filtres).
// NB : eleveId, profId et matiereId sont REQUIS dans le modèle Note.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { CustomTable } from "@/components/ui/custom-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RowActions } from "@/components/ui/row-actions";
import { SearchInput } from "@/components/ui/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { showConfirmToast } from "@/lib/toast.actions";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import { ExportPdfButton } from "../ui/export-pdf-button";
import { ChevronLeft, ChevronRight, FileText, Table } from "lucide-react";
import {
  CALENDRIER_VIDE,
  periodeDe,
  type CalendrierScolaire,
} from "@/lib/calendrier";
import {
  libelleSourceNote,
  valeurNote as valeurNotePartagee,
} from "@/lib/note-value";
import { libelleEtatComporte, classeEtatComporte } from "@/lib/comporte";

const ALL_PERIODES = "__all_periodes__";

const NONE = "__none__";
const ALL = "__all__";

type ClasseRef = { id: string; label: string };
type MatiereRef = { id: string; label: string };
type EleveRef = {
  id: string;
  firstname: string;
  lastname: string;
  photo: string | null;
  numero: string | null;
  libeleComporte: string | null;
  genre: { id: string; label: string; gen: string } | null;
  classe: { id: string; label: string } | null;
};
type ProfRef = { id: string; nom: string; prenom: string };
type GenreRef = { id: string; label: string; gen: string };
type Note = {
  id: string;
  typeNote: "tnExo" | "tnET" | "tnQuiz" | "tnExam" | "tnComporte" | "tnBrute";
  date: string | null;
  profId: string | null;
  matiereId: string | null;
  eleveId: string | null;
  numeros: unknown;
  periode: number | null;
  nExo: number | null;
  nET: number | null;
  nQuiz: number | null;
  nExam: number | null;
  nComporte: number | null;
  nBrute: number | null;
  eleve: EleveRef | null;
  prof: ProfRef | null;
  matiere: { id: string; label: string; abrev: string | null } | null;
  exercice: { id: string; titre: string | null } | null;
  quiz: { id: string; titre: string | null } | null;
  examen: { id: string; titre: string | null } | null;
  exposeTp: { id: string; contenu: string | null } | null;
};

type EleveNoteGroup = {
  eleve: EleveRef | null;
  notes: Note[];
};

const TYPE_NOTE_LABEL: Record<Note["typeNote"], string> = {
  tnExo: "Exercice",
  tnET: "Exposé / TP",
  tnQuiz: "Quiz",
  tnExam: "Examen",
  tnComporte: "Comportement",
  tnBrute: "Note brute",
};

const TYPE_NOTE_CLASS: Record<Note["typeNote"], string> = {
  tnExo: "bg-indigo-500/10 text-indigo-300 border-indigo-500/20",
  tnET: "bg-violet-500/10 text-violet-300 border-violet-500/20",
  tnQuiz: "bg-cyan-500/10 text-cyan-300 border-cyan-500/20",
  tnExam: "bg-amber-500/10 text-amber-300 border-amber-500/20",
  tnComporte: "bg-rose-500/10 text-rose-300 border-rose-500/20",
  tnBrute: "bg-slate-500/10 text-slate-300 border-slate-500/20",
};

/**
 * Ordre d'affichage des classes, imposé : les quatrièmes d'abord, puis les
 * secondes. Les libellés absents de cette liste (nouvelles classes, classes
 * sans nom) sont placés à la fin, entre elles par ordre alphabétique.
 */
const ORDRE_CLASSES = [
  "4A",
  "4B",
  "4C",
  "4D",
  "4E",
  "2L1",
  "2L2",
  "2OSE1",
  "2OSE2",
  "2S1",
  "2S2",
  "PL2",
];

/** Rang de la classe dans l'ordre imposé (les inconnues en dernier). */
function rangClasse(label: string | undefined): number {
  if (!label) return ORDRE_CLASSES.length;
  const index = ORDRE_CLASSES.indexOf(label);
  return index === -1 ? ORDRE_CLASSES.length : index;
}

/**
 * Ordre des élèves, partagé par la page et les exports :
 *   1. classe, dans l'ordre imposé (4A, … 4E, 2L1, 2L2, 2OSE1, 2OSE2, 2S1,
 *      2S2)
 *   2. genre — féminin d'abord (1F, 2F, 3F…), puis masculin (1G, 2G, 3G…)
 *   3. numéro d'ordre, comparé par sa partie numérique pour que « 09F »
 *      précède « 10F »
 *   4. nom, en dernier recours
 */
function comparerEleves(a: EleveRef | null, b: EleveRef | null): number {
  const la = a?.classe?.label ?? "";
  const lb = b?.classe?.label ?? "";

  const ra = rangClasse(la);
  const rb = rangClasse(lb);
  if (ra !== rb) return ra - rb;
  // Même rang : classes inconnues triées entre elles alphabétiquement
  if (ra === ORDRE_CLASSES.length && la !== lb) {
    return la.localeCompare(lb, "fr", { numeric: true });
  }

  // Genre en premier : féminin puis masculin (sans genre connu à la fin)
  const ga = a?.genre?.gen;
  const gb = b?.genre?.gen;
  if (ga !== gb) {
    if (!ga) return 1;
    if (!gb) return -1;
    return ga === "F" ? -1 : 1;
  }

  // Puis le numéro d'ordre : 1, 2, 3…
  const na = numeroEleveValeur(a);
  const nb = numeroEleveValeur(b);
  if (na !== nb) return na - nb;

  const nomA = `${a?.lastname ?? ""} ${a?.firstname ?? ""}`;
  const nomB = `${b?.lastname ?? ""} ${b?.firstname ?? ""}`;
  return nomA.localeCompare(nomB, "fr", { numeric: true });
}

/** Partie numérique du numéro d'ordre (« 012G » → 12), ou +inf si absent. */
function numeroEleveValeur(eleve: EleveRef | null): number {
  const brut = eleve?.numero;
  if (!brut) return Number.MAX_SAFE_INTEGER;
  const trouve = /^(\d+)/.exec(brut.trim());
  if (!trouve) return Number.MAX_SAFE_INTEGER;
  const n = Number(trouve[1]);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

/**
 * Rend une valeur utilisable dans un nom de fichier : les caractères
 * interdits par Windows et les espaces sont remplacés par un tiret.
 * Les accents et lettres sont conservés (valides dans les noms de fichiers).
 */
function nomFichierSur(valeur: string): string {
  return valeur
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-");
}

/** Valeur effective : une seule des colonnes est remplie selon typeNote. */
function valeurNote(note: Note): number | null {
  return valeurNotePartagee(note);
}

// ---------------------------------------------------------------------------
// Modèle « État des notes » (feuille Etat_notes.xlsx) : une ligne par élève,
// cinq blocs de périodes de 5 colonnes (Exo, Exp, Qz, Exa, Mne).
// Mne = moyenne des 4 rubriques présentes (AVERAGE du tableur).
// ---------------------------------------------------------------------------

/** Les 4 rubriques du modèle, dans l'ordre des colonnes. */
const RUBRIQUES_ETAT: {
  cle: "Exo" | "Exp" | "Qz" | "Exa";
  typeNote: Note["typeNote"];
}[] = [
  { cle: "Exo", typeNote: "tnExo" },
  { cle: "Exp", typeNote: "tnET" },
  { cle: "Qz", typeNote: "tnQuiz" },
  { cle: "Exa", typeNote: "tnExam" },
];

/** Libellés de période du modèle (« PERIODE 1 »…« PERIODE 5 »). */
const LIBELLES_PERIODES_ETAT = [
  "PERIODE 1",
  "PERIODE 2",
  "PERIODE 3",
  "PERIODE 4",
  "PERIODE 5",
];

/** Nombre de périodes du modèle (5), utilisé quand le calendrier est absent. */
const NB_PERIODES_ETAT = 5;

type LigneEtatNote = {
  numero: string;
  nom: string;
  /** 5 périodes × 5 colonnes (Exo, Exp, Qz, Exa, Mne) ; null = cellule vide. */
  cellules: (number | null)[][];
  /** Moyenne générale sur les 5 périodes. */
  mg: number | null;
};

/**
 * Numéros de période à exporter. Ceux du calendrier s'il en fournit,
 * sinon 1 à 5 (le modèle du tableur).
 */
function periodesEtat(
  calendrier: CalendrierScolaire | null | undefined,
): number[] {
  if (!calendrier?.periodes?.length) {
    return Array.from({ length: NB_PERIODES_ETAT }, (_, i) => i + 1);
  }
  return calendrier.periodes.map((p) => {
    const n = Number(String(p.code).replace(/[^0-9]/g, ""));
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
}

/** Formate une note comme le tableur : 8.5 → « 8.5 », 10 → « 10 ». */
function afficherValeurEtat(valeur: number | null): string {
  if (valeur === null) return "";
  return String(Math.round(valeur * 100) / 100);
}

/**
 * Construit les lignes de l'état des notes à partir des groupes de la page.
 * Les notes de toutes périodes sont incluses : un état est cumulatif, il ne
 * suit donc pas le filtre de période en cours (contrairement à `filtered`).
 */
function construireLignesEtat(
  groupes: EleveNoteGroup[],
  calendrier: CalendrierScolaire | null | undefined,
  periodes?: number[],
): LigneEtatNote[] {
  const periodesUtilisees = periodes ?? periodesEtat(calendrier);
  const lignes: LigneEtatNote[] = [];

  for (const groupe of groupes) {
    const eleve = groupe.eleve;
    if (!eleve) continue; // les notes collectives n'ont pas de ligne nominative

    // Index des notes de l'élève par (période, rubrique) pour cet export.
    const parRubrique = new Map<Note["typeNote"], Note[]>();
    for (const note of groupe.notes) {
      const liste = parRubrique.get(note.typeNote);
      if (liste) liste.push(note);
      else parRubrique.set(note.typeNote, [note]);
    }

    const cellules: (number | null)[][] = [];
    for (const periode of periodesUtilisees) {
      const valeurs: (number | null)[] = [];
      for (const rubrique of RUBRIQUES_ETAT) {
        const note = parRubrique
          .get(rubrique.typeNote)
          ?.find((n) => n.periode === periode);
        valeurs.push(note ? valeurNote(note) : null);
      }
      // Note brute pour cette période (si toutes les rubriques sont vides)
      const noteBrutePeriode = parRubrique
        .get("tnBrute")
        ?.find((n) => n.periode === periode);
      const valeurBrutePeriode = noteBrutePeriode
        ? valeurNote(noteBrutePeriode)
        : null;
      // Mne = moyenne des rubriques renseignées, comme AVERAGE du tableur,
      // sinon la note brute (nBrute) si toutes les rubriques sont vides.
      const presentes = valeurs.filter((v): v is number => v !== null);
      let moyenne: number | null = null;
      if (presentes.length > 0) {
        moyenne =
          Math.round(
            (presentes.reduce((a, b) => a + b, 0) / presentes.length) * 100,
          ) / 100;
      } else if (valeurBrutePeriode !== null) {
        moyenne = valeurBrutePeriode;
      }
      valeurs.push(moyenne);
      cellules.push(valeurs);
    }
    // MG = moyenne générale sur les 5 périodes (moyenne des Mne non nulls)
    const mnes = cellules
      .map((c) => c[c.length - 1])
      .filter((v): v is number => v !== null);
    const mg =
      mnes.length > 0
        ? Math.round((mnes.reduce((a, b) => a + b, 0) / mnes.length) * 100) /
          100
        : null;

    lignes.push({
      numero: eleve.numero ?? "",
      nom: `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`.trim() || "—",
      cellules,
      mg,
    });
  }

  return lignes;
}

/**
 * Libellé de groupe de la cellule fusionnée du modèle (« FILLES 4A ») :
 * libellé de classe, préfixé par le genre si toutes les lignes le partagent.
 */
function libelleGroupeEtat(
  lignes: LigneEtatNote[],
  groupes: EleveNoteGroup[],
  classeLabel: string | undefined,
  toutesClasses: boolean,
): string {
  if (toutesClasses || !classeLabel) return "TOUTES CLASSES";
  const genres = new Set(
    groupes.map((g) => g.eleve?.genre?.gen).filter((g): g is string => !!g),
  );
  const prefixe =
    genres.size === 1 ? ([...genres][0] === "F" ? "FILLES" : "GARCONS") : "";
  return prefixe ? `${prefixe} ${classeLabel}` : classeLabel;
}

/** La note tombe-t-elle dans les bornes de la période sélectionnée ? */
function noteDansPeriode(
  note: Note,
  bornes: { debut: Date; fin: Date } | null,
): boolean {
  if (!bornes) return true;
  if (!note.date) return false;
  const d = new Date(note.date);
  return d >= bornes.debut && d <= bornes.fin;
}

/**
 * Visibilité matière. Les notes sans matière (comportement, lot d'examen ou
 * d'exercices) ne dépendent d'aucune matière : un lot est identifié par sa
 * période, elles ne sont donc jamais exclues.
 */
function noteMatiereVisible(note: Note, matiereFilter: string): boolean {
  if (matiereFilter === ALL) return true;
  const sansMatiere =
    note.matiereId === null &&
    (note.typeNote === "tnComporte" || note.periode != null);
  if (sansMatiere) return true;
  return note.matiereId === matiereFilter;
}

/** Libellé de l'élément noté (source de la note). */
function sourceNote(note: Note): string | null {
  // Un lot d'exercices ou d'examen est identifié par sa période
  const libelle = libelleSourceNote(note);
  return libelle === "—" ? null : libelle;
}

function elevesNote(note: Note): string[] {
  return Array.isArray(note.numeros) ? note.numeros.map((v) => String(v)) : [];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function api<T>(
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `Erreur ${res.status}`,
    );
  }
  return data as T;
}

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

// Coloration d'une note : rouge < 10, vert >= 10, neutre si non numérique.
function NoteValue({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="text-slate-600">—</span>;
  }
  const cls = value >= 10 ? "text-emerald-300" : "text-red-400";
  return <span className={`text-sm font-semibold ${cls}`}>{value}/20</span>;
}

function elevePhotoWithGenderFallback(eleve: {
  photo: string | null;
  genre: { gen: string } | null;
}): string {
  if (eleve.photo) return eleve.photo;
  const gen = eleve.genre?.gen;
  if (gen === "F") return "/uploads/eleves/default-eleve-f.png";
  if (gen === "M") return "/uploads/eleves/default-eleve-g.png";
  return "/uploads/eleves/default.png";
}

// Ordre d'affichage des rubriques dans une carte : 1 Exercice, 2 Exposés et TP,
// 3 Quiz, 4 Examen
const ORDRE_TYPE_NOTE: Record<Note["typeNote"], number> = {
  tnExo: 0,
  tnET: 1,
  tnQuiz: 2,
  tnExam: 3,
  tnComporte: 4,
  tnBrute: 5,
};

function NoteCard({
  group,
  eleveNames,
  onDelete,
  showDetails = true,
  periodeNumero = null,
  onSaved,
}: {
  group: EleveNoteGroup;
  eleveNames: Map<string, string>;
  onDelete?: (note: Note) => void;
  showDetails?: boolean;
  periodeNumero?: number | null;
  onSaved?: () => Promise<void>;
}) {
  const eleve = group.eleve;
  const eleveNom = eleve
    ? `${eleve.firstname ?? ""} ${eleve.lastname ?? ""}`.trim()
    : "";
  const notesTriees = [...group.notes].sort(
    (a, b) => ORDRE_TYPE_NOTE[a.typeNote] - ORDRE_TYPE_NOTE[b.typeNote],
  );

  const RUBRIQUE_TYPES = ["tnExo", "tnET", "tnQuiz", "tnExam"];
  const hasRubrique = notesTriees.some(
    (n) => RUBRIQUE_TYPES.includes(n.typeNote) && valeurNotePartagee(n) !== null,
  );
  const noteBrute = notesTriees.find((n) => n.typeNote === "tnBrute");
  const valeurBrute = noteBrute ? valeurNotePartagee(noteBrute) : null;
          const notesAffichees = notesTriees.filter(
            (n) =>
              n.typeNote !== "tnBrute" ||
              (periodeNumero == null && !hasRubrique),
          );

  const [bruteInput, setBruteInput] = useState<string>(
    valeurBrute !== null ? String(valeurBrute) : "",
  );
  const saveBrute = async () => {
    if (!eleve?.id || periodeNumero == null) return;
    const periodeCible = periodeNumero;
    const v =
      bruteInput.trim() === ""
        ? null
        : Number(bruteInput.trim().replace(",", "."));
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 20)) return;
    try {
      const res = await fetch("/api/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          typeNote: "tnBrute",
          eleveId: eleve.id,
          periode: periodeCible,
          note: v === null ? "" : v,
        }),
      });
      const text = await res.text();
      if (!res.ok) return;
      if (onSaved) await onSaved();
    } catch (e) {
      console.error("[saveBrute] exception:", e);
    }
  };
  useEffect(() => {
    setBruteInput(valeurBrute !== null ? String(valeurBrute) : "");
  }, [valeurBrute]);

  // Moyenne de l'élève (toutes les rubriques confondues, sur 20)
  const moyenneEleve = (() => {
    const valeurs = notesTriees
      .map((n) => valeurNote(n))
      .filter((v): v is number => v !== null);
    if (valeurs.length === 0) return null;
    return (
      Math.round((valeurs.reduce((a, b) => a + b, 0) / valeurs.length) * 100) /
      100
    );
  })();

  return (
    <div className="group relative rounded-2xl border border-slate-800 bg-slate-900/70 p-4 transition hover:border-slate-700 hover:bg-slate-900">
      {onDelete && (
        <div className="absolute right-3 top-3 opacity-0 transition group-hover:opacity-100">
          <RowActions
            actions={group.notes.map((note) => {
              const source = sourceNote(note);
              return {
                label: `Supprimer — ${TYPE_NOTE_LABEL[note.typeNote]}`,
                destructive: true,
                onClick: () => onDelete(note),
              };
            })}
          />
        </div>
      )}

      <div>
        <div className="flex items-center gap-3">
          {eleve ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={elevePhotoWithGenderFallback(eleve)}
                alt=""
                className="h-16 w-16 shrink-0 rounded-lg border border-slate-700 bg-slate-800 object-cover"
              />
              <div className="min-w-0">
                <h4 className="truncate text-base font-semibold text-white">
                  {eleveNom || "—"}
                </h4>
                <div className="flex items-center gap-1.5">
                  <Badge
                    variant="outline"
                    className={getClasseBadgeClass(eleve.classe?.label ?? "")}
                  >
                    {eleve.classe?.label ?? "—"}
                  </Badge>
                  {eleve.numero && (
                    <span className="text-[11px] text-slate-400">
                      N°{eleve.numero}
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="min-w-0">
              <h4 className="truncate text-base font-semibold text-white">
                {eleveNames.size > 0 ? "Exposé / TP (collectif)" : "—"}
              </h4>
              <p className="text-xs text-slate-400">
                Note attribuée à un groupe d'élèves
              </p>
            </div>
          )}
          {hasRubrique && (
            <div className="ml-auto mr-3 text-right">
              <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                Moyenne
              </span>
              <NoteValue value={moyenneEleve} />
            </div>
          )}
        </div>

         <div className="mt-3 space-y-2">
            {notesAffichees.length === 0 && hasRubrique ? (
              <p className="text-xs text-slate-500">Aucune note enregistrée.</p>
            ) : (
              <>
                {notesAffichees.map((note) => {
              const source = sourceNote(note);
              return (
                <div
                  key={note.id}
                   className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={TYPE_NOTE_CLASS[note.typeNote]}
                      >
                        {note.typeNote === "tnBrute"
                          ? `Note P${note.periode ?? ""}`.trim()
                          : TYPE_NOTE_LABEL[note.typeNote]}
                      </Badge>
                      {note.typeNote === "tnComporte" &&
                        eleve?.libeleComporte && (
                          <Badge
                            variant="outline"
                            className={classeEtatComporte(eleve.libeleComporte)}
                          >
                            {libelleEtatComporte(eleve.libeleComporte)}
                          </Badge>
                        )}
                      {note.date && (
                        <span className="text-[11px] text-slate-500">
                          {new Date(note.date).toLocaleDateString("fr-FR")}
                        </span>
                      )}
                      {showDetails && (
                        <span className="text-sm font-medium text-white">
                          {note.matiere?.label ?? "—"}
                        </span>
                      )}
                    </div>
                    <NoteValue value={valeurNote(note)} />
                  </div>

                  {source && (
                    <p className="line-clamp-2 text-xs text-slate-300">
                      {source}
                    </p>
                  )}

                  {showDetails && (
                    <p className="text-[11px] text-slate-400">
                      {note.prof ? `${note.prof.prenom} ${note.prof.nom}` : "—"}
                    </p>
                  )}
                </div>
              );
             })}
             {!hasRubrique && eleve && periodeNumero != null && (
                 <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1">
                 <div className="flex items-center justify-between gap-2">
                   <div className="flex flex-wrap items-center gap-1.5">
                     <Badge
                       variant="outline"
                       className="bg-slate-500/10 text-slate-300 border-slate-500/20"
                     >
                       Note P{periodeNumero}
                     </Badge>
                   </div>
                   <input
                     className="w-20 rounded border border-slate-700 bg-slate-800 text-sm text-white px-2"
                     value={bruteInput}
                     onChange={(e) => setBruteInput(e.target.value)}
                     onKeyUp={(e) => {
                       if (e.key === "Enter") void saveBrute();
                     }}
                     onBlur={() => void saveBrute()}
                   />
                 </div>
               </div>
             )}
           </>
         )}
         </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Vue principale
// ---------------------------------------------------------------------------
export function NotesView({
  scope = "all",
  profId,
  profLabel,
  teacherMatiereId,
}: {
  scope?: "all" | "mine";
  profId?: string;
  profLabel?: string;
  teacherMatiereId?: string;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [elevesList, setEleves] = useState<EleveRef[]>([]);
  const [profs, setProfs] = useState<ProfRef[]>([]);
  const [matieres, setMatieres] = useState<MatiereRef[]>([]);
  const [classes, setClasses] = useState<ClasseRef[]>([]);
  const [genres, setGenres] = useState<GenreRef[]>([]);
  const [genreFilter, setGenreFilter] = useState<string>(ALL);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [classeFilter, setClasseFilter] = useState<string>(ALL);
  const [matiereFilter, setMatiereFilter] = useState<string>(ALL);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [periodeCourante, setPeriodeCourante] = useState<string | null>(null);
  const [periodeFilter, setPeriodeFilter] = useState<string>(ALL_PERIODES);
  const periodeInitialisee = useRef(false);

  // On démarre sur la période courante : les données sont filtrées immédiatement.
  useEffect(() => {
    if (periodeInitialisee.current) return;
    if (!periodeCourante) return;
    periodeInitialisee.current = true;
    setPeriodeFilter(periodeCourante);
  }, [periodeCourante]);
  const isTeacherMode = scope === "mine";
  const effectiveMatiereFilter = isTeacherMode
    ? (teacherMatiereId ?? ALL)
    : matiereFilter;

  // Index des élèves par id : noms d'affichage + rattachement des notes tnET
  const eleveNames = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of elevesList) {
      m.set(e.id, `${e.firstname ?? ""} ${e.lastname ?? ""}`.trim());
    }
    return m;
  }, [elevesList]);

  const eleves = useMemo(
    () => new Map(elevesList.map((e) => [e.id, e] as const)),
    [elevesList],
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
  const [exportingExcel, setExportingExcel] = useState(false);

   const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const [nt, el, pr, ma, cl, ge] = await Promise.all([
      getJson<{
        notes?: Note[];
        calendrier?: {
          semaines: { n: number; lundi: string }[];
          nbSemaines?: number;
          vacances?: { debut: string; fin: string }[];
        } | null;
        semaineCourante?: number;
      }>(`/api/notes${scope === "mine" ? "?scope=mine" : ""}`, {}),
      getJson<EleveRef[]>(
        `/api/eleves${scope === "mine" ? "?scope=mine" : ""}`,
        [],
      ),
      getJson<ProfRef[]>("/api/enseignants", []),
      getJson<MatiereRef[]>("/api/matieres", []),
      getJson<ClasseRef[]>("/api/classes", []),
      getJson<GenreRef[]>("/api/genres", []),
    ]);
    const cal = (nt.calendrier as CalendrierScolaire | null) ?? null;
    setCalendrier(cal);
    setPeriodeCourante(periodeDe(new Date(), cal ?? CALENDRIER_VIDE));
    setNotes(nt.notes ?? []);
    setEleves(el);
    setProfs(pr);
    setMatieres(ma);
    setClasses(cl);
    setGenres(ge);
    if (!silent) setLoading(false);
  }, [scope]);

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

  // Période "active" pour la navigation (période courante si "Toutes")
  const periodeActive =
    periodeFilter === ALL_PERIODES
      ? (periodeCourante ?? calendrier?.periodes[0]?.code ?? ALL_PERIODES)
      : periodeFilter;

  // Bornes de la période sélectionnée (bornes inclusives)
  const bornesPeriode = useMemo(() => {
    if (periodeFilter === ALL_PERIODES) return null;
    const periode = calendrier?.periodes.find((p) => p.code === periodeFilter);
    if (!periode) return null;
    return { debut: new Date(periode.debut), fin: new Date(periode.fin) };
  }, [periodeFilter, calendrier]);

  // Navigation précédent / suivant parmi les périodes
  const indexPeriode = calendrier?.periodes.findIndex(
    (p) => p.code === periodeActive,
  );
  const periodePrecedente =
    indexPeriode !== undefined && indexPeriode > 0
      ? calendrier!.periodes[indexPeriode - 1].code
      : periodeActive;
  const periodeSuivante =
    indexPeriode !== undefined &&
    indexPeriode >= 0 &&
    indexPeriode < (calendrier?.periodes.length ?? 0) - 1
      ? calendrier!.periodes[indexPeriode + 1].code
      : periodeActive;

  // Cartes pilotées par la table Élèves : chaque élève inscrit a une carte,
  // même sans aucune note. Les filtres portent sur l'élève (classe, genre,
  // recherche par nom) ; la période ne filtre que les notes affichées, elle
  // ne retire jamais un élève de la liste.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    // 1. Les élèves retenus par les filtres qui portent sur l'élève
    const elevesRetenus = elevesList
      .filter((e) => {
        if (classeFilter !== ALL && e.classe?.id !== classeFilter) return false;
        if (genreFilter !== ALL && e.genre?.id !== genreFilter) return false;
        if (q) {
          // Recherche par nom uniquement
          const nom = `${e.firstname ?? ""} ${e.lastname ?? ""}`
            .trim()
            .toLowerCase();
          if (!nom.includes(q)) return false;
        }
        return true;
      })
      // Ordre forcé : classe, numéro (1F/1G d'abord), genre, nom
      .sort(comparerEleves);

    // 2. Les notes rattachées à chaque élève
    const groupes = new Map<string, EleveNoteGroup>();
    for (const eleve of elevesRetenus) {
      groupes.set(eleve.id, { eleve, notes: [] });
    }

    // Note individuelle : directement sur la carte de l'élève
    for (const note of notes) {
      if (!note.eleveId) continue;
      const groupe = groupes.get(note.eleveId);
      if (!groupe) continue; // l'élève est filtré côté page
      if (note.typeNote === "tnBrute") {
        if (bornesPeriode) {
          const pn = Number(String(periodeFilter).replace(/[^0-9]/g, ""));
          if (note.periode !== pn) continue;
        }
      } else {
        if (!noteDansPeriode(note, bornesPeriode)) continue;
      }
      if (!noteMatiereVisible(note, effectiveMatiereFilter)) continue;
      if (!groupe.notes.some((n) => n.id === note.id)) {
        groupe.notes.push(note);
      }
    }

    // Note collective d'exposé/TP : répartie sur la carte de chaque
    // participant retenu par les filtres.
    for (const note of notes) {
      if (note.eleveId || note.typeNote !== "tnET") continue;
      if (!noteDansPeriode(note, bornesPeriode)) continue;
      if (!noteMatiereVisible(note, effectiveMatiereFilter)) continue;
      for (const id of elevesNote(note)) {
        const groupe = groupes.get(id);
        if (!groupe) continue;
        if (!groupe.notes.some((n) => n.id === note.id)) {
          groupe.notes.push(note);
        }
      }
    }

    // Les élèves sont déjà triés (classe, numéro, genre, nom) : on conserve
    // cet ordre en construisant les groupes.
    return Array.from(groupes.values());
  }, [
    elevesList,
    notes,
    query,
    classeFilter,
    genreFilter,
    effectiveMatiereFilter,
    bornesPeriode,
  ]);

  // Les trois filtres (Période, Classe, Genre) doivent TOUS être renseignés
  // pour autoriser l'export : si l'un d'eux est encore sur « Toutes/Tous »,
  // les boutons PDF et CSV restent désactivés.
   const filtresEtatComplets =
     classeFilter !== ALL &&
     genreFilter !== ALL;
  const handleDelete = useCallback(
    async (note: Note) => {
      const name = `${note.eleve?.firstname ?? ""} ${note.eleve?.lastname ?? ""}`;
      const ok = await showConfirmToast({
        title: "Supprimer cette note ?",
        description: `Concerne ${name.trim() || "cet élève"}.`,
        destructive: true,
      });
      if (!ok) return;
      try {
        await api(`/api/notes/${note.id}`, "DELETE");
        toast.success("Note supprimée.");
        await load();
      } catch (err) {
        toast.error((err as Error).message);
      }
    },
    [load],
  );

  // Groupes pour l'export : mêmes élèves que la page, mais TOUTES les
  // périodes (le modèle du tableur a 5 blocs de périodes).
  const groupesEtat = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groupeParEleve = new Map<string, EleveNoteGroup>();

    // Même filtre élève que la page (classe, genre, nom) et même ordre forcé
    const elevesRetenus = elevesList
      .filter((eleve) => {
        if (classeFilter !== ALL && eleve.classe?.id !== classeFilter)
          return false;
        if (genreFilter !== ALL && eleve.genre?.id !== genreFilter)
          return false;
        if (q) {
          const nom = `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`
            .trim()
            .toLowerCase();
          if (!nom.includes(q)) return false;
        }
        return true;
      })
      .sort(comparerEleves);

    for (const eleve of elevesRetenus) {
      groupeParEleve.set(eleve.id, { eleve, notes: [] });
    }

    const ajouter = (eleveId: string, note: Note) => {
      const groupe = groupeParEleve.get(eleveId);
      if (!groupe) return;
      if (!noteMatiereVisible(note, effectiveMatiereFilter)) return;
      if (!groupe.notes.some((n) => n.id === note.id)) {
        groupe.notes.push(note);
      }
    };

    for (const note of notes) {
      if (note.eleveId) {
        ajouter(note.eleveId, note);
      } else if (note.typeNote === "tnET") {
        // Note collective d'exposé/TP : sur la carte de chaque participant
        for (const id of elevesNote(note)) ajouter(id, note);
      }
    }

    // Ordre forcé identique à la page (les élèves ont déjà été triés)
    return Array.from(groupeParEleve.values());
  }, [
    elevesList,
    notes,
    query,
    classeFilter,
    genreFilter,
    effectiveMatiereFilter,
  ]);

   const lignesEtat = useMemo(
     () => construireLignesEtat(groupesEtat, calendrier),
     [groupesEtat, calendrier],
   );

  const classeFiltreeLabel = useMemo(
    () => classes.find((c) => c.id === classeFilter)?.label,
    [classes, classeFilter],
  );

  const libelleGroupe = useMemo(
    () =>
      libelleGroupeEtat(
        lignesEtat,
        groupesEtat,
        classeFiltreeLabel,
        classeFilter === ALL,
      ),
    [lignesEtat, groupesEtat, classeFiltreeLabel, classeFilter],
  );

  const handleExportNotesPdf = async () => {
    if (!filtresEtatComplets || !lignesEtat.length) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const doc = new jsPDF("l", "mm", "a4");

      const classeText =
        classeFilter !== ALL && classeFiltreeLabel
          ? classeFiltreeLabel
          : "";
      const genreLabel =
        genreFilter !== ALL
          ? genres.find((g) => g.id === genreFilter)?.label || null
          : null;
      const isFiltered = classeFilter !== ALL || !!genreLabel;
      const pdfTitle = isFiltered
        ? `État des notes - ${classeText ? `${classeText} - ` : ""}${genreLabel || "Tous genres"}`
        : "État des notes (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "État des notes",
        author: "HMS",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 12;
       const periodes = periodesEtat(calendrier);
      const nbRubriques = RUBRIQUES_ETAT.length + 1; // Exo Exp Qz Exa Mne

      // --- En-tête école (comme les autres exports) ---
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
      doc.text("ETAT DES NOTES", pageWidth / 2, 25, { align: "center" });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 26, pageWidth - margin, 26);

      const enseignantNom =
        [enseignantInfo?.nom, enseignantInfo?.prenom]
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
        doc.text(`ANNEE SCOLAIRE : ${schoolYear}`, margin + 22, currentY);
        currentY += 4;
      }

      const tableStartY = currentY + 5;

      // --- Deux lignes d'en-tête ---
      // Grille : 0 = N°, 1 = nom, 2 à 26 = 5 périodes x 5 colonnes (27 au total).
      // Seul l'en-tête utilise colSpan (libellés de période fusionnés sur leurs
      // 5 colonnes) : le corps reste plat, donc aucun décalage possible.
      const enteteLigne1: (string | { content: string; colSpan: number })[] = [
        "N°",
        libelleGroupe,
      ];
      const enteteLigne2: string[] = ["", ""];
      for (let i = 0; i < periodes.length; i++) {
        const libellePeriode =
          LIBELLES_PERIODES_ETAT[i] ?? `PERIODE ${periodes[i]}`;
        enteteLigne1.push({ content: libellePeriode, colSpan: nbRubriques });
        enteteLigne2.push(...RUBRIQUES_ETAT.map((r) => r.cle), "Mne");
      }
      enteteLigne1.push({ content: "MG", colSpan: 1 });
      enteteLigne2.push("MG");

      // --- Corps : une ligne par élève (même grille, sans fusion) ---
      const body = lignesEtat.map((ligne) => [
        ligne.numero || "—",
        ligne.nom,
        ...ligne.cellules.flatMap((valeurs) =>
          valeurs.map((v) => afficherValeurEtat(v)),
        ),
        afficherValeurEtat(ligne.mg),
      ]);

      // Largeurs en paysage : A=11,4 · B-C=24,4 · données=4,7 dans le
      // tableur, élargies pour rester lisibles sur A4 paysage.
      const largeurDonnee = 8;
      autoTable(doc, {
        startY: tableStartY,
        head: [enteteLigne1, enteteLigne2],
        body,
        styles: {
          fontSize: 7,
          cellPadding: 0.5,
          lineWidth: 0.1,
          halign: "center",
          valign: "middle",
        },
        headStyles: {
          fillColor: [30, 41, 59],
          fontSize: 7,
          font: "helvetica",
          fontStyle: "bold",
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        tableWidth: "auto",
        columnStyles: {
          0: { cellWidth: 8, halign: "center" },
          1: { cellWidth: 64, halign: "left" },
        },
        didParseCell: (data) => {
          // Colonnes de données (indices >= 2 après N° et le nom)
          if (data.column.index >= 2) {
            data.cell.styles.cellWidth = largeurDonnee;
          }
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

  const handleExportNotesExcel = async () => {
    if (!filtresEtatComplets || !lignesEtat.length) return;
    setExportingExcel(true);
    try {
       const periodes = periodesEtat(calendrier);
      const nbRubriques = RUBRIQUES_ETAT.length + 1;

      // Même grille que le PDF : 1 (N°) + 1 (nom) + 5 x 5 = 27 colonnes.
      const entete1 = ["N°", libelleGroupe];
      for (let i = 0; i < periodes.length; i++) {
        entete1.push(
          LIBELLES_PERIODES_ETAT[i] ?? `PERIODE ${periodes[i]}`,
          ...Array(nbRubriques - 1).fill(""),
        );
      }
      entete1.push("MG");

      const entete2 = ["", ""];
      for (let i = 0; i < periodes.length; i++) {
        entete2.push(...RUBRIQUES_ETAT.map((r) => r.cle), "Mne");
      }
      entete2.push("MG");

      const lignesCsv = lignesEtat.map((ligne) => [
        ligne.numero || "—",
        ligne.nom,
        ...ligne.cellules.flatMap((valeurs) =>
          valeurs.map((v) => afficherValeurEtat(v)),
        ),
        afficherValeurEtat(ligne.mg),
      ]);

      // Échappement CSV : guillemets doublés + champ cité si séparateur
      const echapper = (valeur: string) =>
        /[";\n]/.test(valeur) ? `"${valeur.replace(/"/g, '""')}"` : valeur;

      const BOM = "\uFEFF";
      const csvContent =
        BOM +
        [entete1, entete2, ...lignesCsv]
          .map((row) => row.map(echapper).join(";"))
          .join("\r\n");

      const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      // Nom demandé : Etat_notes_<classe>_<genre>_<periode>_<date>.csv
      const classeNom = nomFichierSur(classeFiltreeLabel ?? "classe");
      const genreNom = nomFichierSur(
        genres.find((g) => g.id === genreFilter)?.gen ?? "genre",
      );
      const periodeNom = nomFichierSur(periodeFilter);
      const dateFichier = new Date().toISOString().slice(0, 10);
      link.download = `Etat_notes_${classeNom}_${genreNom}_${periodeNom}_${dateFichier}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("[Excel] export error:", e);
      toast.error("Erreur lors de la génération du fichier Excel.");
    } finally {
      setExportingExcel(false);
    }
  };
  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Notes</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">
            {filtered.length} élève(s)
          </div>
        </div>

        <div className="flex justify-between">
          <SearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="Rechercher..."
          />
          <div className="flex flex-col gap-2 sm:flex-row">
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
                <SelectTrigger className="w-[12rem] text-left">
                  <SelectValue placeholder="Période" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_PERIODES}>Périodes</SelectItem>
                  {calendrier?.periodes.map((p) => (
                    <SelectItem key={p.code} value={p.code}>
                      {p.nom} ({p.code})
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
            <Select value={classeFilter} onValueChange={setClasseFilter}>
              <SelectTrigger className="w-[8rem]">
                <SelectValue placeholder="Classe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Classe</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={genreFilter} onValueChange={setGenreFilter}>
              <SelectTrigger className="w-[8rem]">
                <SelectValue placeholder="Genre" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Genre</SelectItem>
                {genres.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {!isTeacherMode && (
              <Select value={matiereFilter} onValueChange={setMatiereFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="Matière" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Matière</SelectItem>
                  {matieres.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <ExportPdfButton
              onClick={() => void handleExportNotesPdf()}
              disabled={
                exportingPdf ||
                enseignantLoading ||
                !enseignantInfo ||
                // Les 3 filtres Période / Classe / Genre sont requis
                !filtresEtatComplets
              }
              title={
                !filtresEtatComplets
                  ? "Sélectionnez une période, une classe et un genre"
                  : undefined
              }
            >
              <FileText className="h-4 w-4" />
              PDF Notes
            </ExportPdfButton>
            <ExportPdfButton
              onClick={() => void handleExportNotesExcel()}
              disabled={
                exportingExcel ||
                enseignantLoading ||
                !enseignantInfo ||
                !filtresEtatComplets
              }
              title={
                !filtresEtatComplets
                  ? "Sélectionnez une période, une classe et un genre"
                  : undefined
              }
            >
              <Table className="h-4 w-4 text-white" />
              CSV Notes
            </ExportPdfButton>
          </div>
        </div>
      </div>

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucun élève trouvé.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((group) => (
                   <NoteCard
                     key={group.eleve?.id ?? group.notes[0]?.id ?? "collectif"}
                     group={group}
                     eleveNames={eleveNames}
                     showDetails={!isTeacherMode}
                     periodeNumero={
                       periodeFilter !== ALL_PERIODES
                         ? Number(String(periodeFilter).replace(/[^0-9]/g, "")) ||
                           null
                         : null
                     }
                     onSaved={async () => {
                       await load(true);
                     }}
                     onDelete={
                       scope === "all"
                         ? (note) => void handleDelete(note)
                         : undefined
                     }
                   />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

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
                title="Prévisualisation Notes"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
