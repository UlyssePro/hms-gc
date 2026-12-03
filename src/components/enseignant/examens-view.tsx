"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from "react";
import { toast } from "sonner";
import type { Socket } from "socket.io-client";

import { AddButton } from "@/components/ui/add-button";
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
import { showConfirmToast } from "@/lib/toast.actions";
import {
  CheckCircle,
  Eye,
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

const NONE = "__none__";
const ALL = "__all__";

type Examen = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  periode: number;
  categorie: string;
  titre: string;
  reponse: string | null;
  date: string | null;
  createdAt: string;
  updatedAt: string;
};

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  examens: Examen[];
  calendrier: {
    semaines: { n: number; lundi: string }[];
    nbSemaines: number;
    vacances: { debut: string; fin: string }[];
  } | null;
  semaineCourante: number;
};

type DialogMode = "create" | "edit";

type SequenceOption = {
  id: string;
  code: string;
  titre: string;
  classeTypeId: string;
};

function parseBullets(text: string | undefined | null): string[] {
  if (!text) return [];
  const parts = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const bullets: string[] = [];
  for (const part of parts) {
    if (part.startsWith("-")) {
      bullets.push(part.slice(1).trim());
    } else if (part.includes(";")) {
      bullets.push(
        ...part
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } else {
      bullets.push(part);
    }
  }
  return bullets;
}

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

function formatDate(dateStr: string) {
  try {
    return new Date(dateStr).toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

type NoteLotRow = {
  eleveId: string;
  firstname: string;
  numero: string;
  classeLabel: string;
  nExam: number | null;
};

/**
 * Récapitulatif des notes d'un lot d'examen lancé : la note totale (/20) de
 * chaque élève, calculée automatiquement à l'envoi (2 points par question).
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
        `/api/notes?typeNote=tnExam&periode=${encodeURIComponent(String(lot.periode ?? ""))}`,
        { credentials: "include" },
      );
      const data = res.ok
        ? ((
            (await res.json()) as {
              notes?: {
                eleveId: string | null;
                nExam: number | null;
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
            nExam: n.nExam,
          }))
          .sort((a, b) => (b.nExam ?? -1) - (a.nExam ?? -1)),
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
    s.on("examen-reponse-soumise", handle);
    s.on("examen-reponse-supprimee", handle);
    return () => {
      s.off("examen-reponse-soumise", handle);
      s.off("examen-reponse-supprimee", handle);
    };
  }, [socket, charger]);

  const moyenne =
    rows.length > 0 && rows.some((r) => r.nExam !== null)
      ? Math.round(
          (rows
            .map((r) => r.nExam)
            .filter((v): v is number => v !== null)
            .reduce((a, b) => a + b, 0) /
            rows.filter((r) => r.nExam !== null).length) *
            100,
        ) / 100
      : null;

  return (
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Notes de l'examen — {lot.libelle}</DialogTitle>
        <DialogDescription>
          Note totale sur 20, calculée automatiquement (2 points par question,
          10 questions).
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
                  r.nExam === null
                    ? "text-slate-600"
                    : r.nExam >= 10
                      ? "text-emerald-300"
                      : "text-red-400"
                }`}
              >
                {r.nExam !== null ? `${r.nExam} / 20` : "—"}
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

type ReponseExamenRow = {
  eleveId: string;
  firstname: string;
  numero: string;
  classeLabel: string;
  reponseEleve: string | null;
  submittedAt: string;
};

function ReponsesExamenModal({
  examen,
  socket,
  onClose,
}: {
  examen: Examen;
  socket?: Socket | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [reponses, setReponses] = useState<ReponseExamenRow[]>([]);
  const [deletingEleveId, setDeletingEleveId] = useState<string | null>(null);
  const [confirmingEleveId, setConfirmingEleveId] = useState<string | null>(
    null,
  );
  // Notes totales du lot (calculées automatiquement à l'envoi de l'élève)
  const [notesLot, setNotesLot] = useState<Record<string, number>>({});
  const [notesLotLoading, setNotesLotLoading] = useState(false);

  // Chargement des réponses + des notes totales du lot (par élève)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const [res, notesRes] = await Promise.all([
          fetch(`/api/enseignant/examens/${examen.id}/reponses`, {
            credentials: "include",
          }),
          fetch(
            `/api/notes?typeNote=tnExam&periode=${encodeURIComponent(String(examen.periode ?? ""))}`,
            { credentials: "include" },
          ),
        ]);
        if (!res.ok) throw new Error("Non autorisé");
        const data = (await res.json()) as {
          reponses?: ReponseExamenRow[];
        };
        const notesData = notesRes.ok
          ? ((
              (await notesRes.json()) as {
                notes?: {
                  eleveId: string | null;
                  periode: number | null;
                  nExam: number | null;
                }[];
              }
            ).notes ?? [])
          : [];
        if (alive) {
          setReponses(data.reponses ?? []);
          const map: Record<string, number> = {};
          for (const n of notesData) {
            if (n.eleveId && n.nExam !== null && n.nExam !== undefined) {
              map[n.eleveId] = n.nExam;
            }
          }
          setNotesLot(map);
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
  }, [examen.id, examen.periode]);

  const supprimerReponse = async (r: ReponseExamenRow) => {
    setDeletingEleveId(r.eleveId);
    try {
      const res = await fetch(
        `/api/enseignant/examens/${examen.id}/reponses?eleveId=${encodeURIComponent(r.eleveId)}`,
        { method: "DELETE", credentials: "include" },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Erreur lors de la suppression");
      }
      setReponses((prev) => prev.filter((x) => x.eleveId !== r.eleveId));
      socket?.emit("examen-reponse-supprimee", {
        examenId: examen.id,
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

  return (
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Réponses — {examen.titre || "Examen"}</DialogTitle>
      </DialogHeader>
      {loading ? (
        <LoadingSpinner className="h-32 w-full" label="Chargement..." />
      ) : reponses.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">
          Aucun élève n'a répondu à cet examen.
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
                {confirmingEleveId === r.eleveId ? (
                  <div className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/5 px-2 py-1">
                    <span className="mr-1 text-xs text-red-300">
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
              <p className="mt-1 whitespace-pre-wrap text-slate-300">
                {r.reponseEleve || "—"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="text-xs text-slate-400">
                  Note du lot (auto) :
                </span>
                <Badge variant="outline" className="text-xs font-semibold">
                  {notesLot[r.eleveId] !== undefined
                    ? `${notesLot[r.eleveId]} / 20`
                    : "—"}
                </Badge>
                <span className="text-xs text-slate-500">
                  Total calculé à l'envoi (2 pts par question)
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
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

export function ExamensView({ socket }: { socket?: Socket | null }) {
  const [loading, setLoading] = useState(true);
  const [examens, setExamens] = useState<Examen[]>([]);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [search, setSearch] = useState("");
  const [classeTypeFilter, setClasseTypeFilter] = useState<string>(ALL);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [periodeFilter, setPeriodeFilter] = useState<string>(NONE);

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<DialogMode>("create");
  const [selectedExamen, setSelectedExamen] = useState<Examen | null>(null);
  const [selectedBullet, setSelectedBullet] = useState<{
    line: string;
    reponse: string;
  } | null>(null);
  const [form, setForm] = useState({
    titre: "",
    reponse: "",
    periode: "",
    classeTypeId: NONE,
    categorie: "",
    ordre: 0,
    niveau: "",
  });
  const [saving, setSaving] = useState(false);

  const [sequences, setSequences] = useState<SequenceOption[]>([]);
  const [assignTarget, setAssignTarget] = useState<Examen | null>(null);
  const [selectedSequenceId, setSelectedSequenceId] = useState<string>(NONE);
  const [assignSaving, setAssignSaving] = useState(false);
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
  const [query, setQuery] = useState("");

  // Lancement par lot : les questions d'une période partent ensemble.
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
  const [reponsesModal, setReponsesModal] = useState<Examen | null>(null);
  const socketRef = useRef<Socket | null | undefined>(socket);
  socketRef.current = socket;

  const classeLabelOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const ct of classeTypes) {
      m.set(ct.id, ct.label);
    }
    return m;
  }, [classeTypes]);

  const periodeCourante = periodeDeDate(new Date(), calendrier);

  // Périodes disponibles dans la banque
  const periodesDisponibles = useMemo(() => {
    const set = new Set<number>();
    for (const e of examens) {
      if (typeof e.periode === "number") set.add(e.periode);
    }
    return [...set].sort((a, b) => a - b);
  }, [examens]);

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

  // Lancement par lot : les questions d'une période partent ensemble.
  const lancerLot = useCallback(
    async (periode: number, classeTypeId: string | null) => {
      if (!socketRef.current?.connected) {
        toast.error("Connexion au serveur de diffusion indisponible.");
        return;
      }
      // Le lot est récupéré via l'API pour être complet quel que soit l'affichage.
      let lot: Examen[] = [];
      try {
        const params = new URLSearchParams({ periode: String(periode) });
        if (classeTypeId) params.set("classeTypeId", classeTypeId);
        const res = await fetch(`/api/examens?${params.toString()}`, {
          credentials: "include",
        });
        if (res.ok) {
          const data = (await res.json()) as { examens?: Examen[] };
          lot = data.examens ?? [];
        }
      } catch {
        // repli sur les examens déjà chargés
      }
      if (lot.length === 0) {
        lot = examens.filter(
          (e) =>
            e.periode === periode &&
            (!classeTypeId || e.classeTypeId === classeTypeId),
        );
      }
      if (lot.length === 0) {
        toast.error("Aucune question trouvée pour cette période.");
        return;
      }

      const libelle = `${lot.length} question(s) · période ${periode}${
        classeTypeId
          ? ` · ${classeLabelOf.get(classeTypeId) ?? classeTypeId}`
          : ""
      }`;

      socketRef.current.emit("launch-examen", {
        examens: lot.map((e) => ({
          examenId: e.id,
          titre: e.titre,
          categorie: e.categorie,
          niveau: e.niveau,
          classeTypeId: e.classeTypeId,
          periode: e.periode,
          ordre: e.ordre,
        })),
        lanceurNom: enseignantInfo
          ? `${enseignantInfo.prenom ?? ""} ${enseignantInfo.nom ?? ""}`.trim()
          : undefined,
      });

      setLotLance({
        ids: lot.map((e) => e.id),
        periode,
        classeTypeId,
        libelle,
      });
      setLotDialogOpen(false);
      toast.success(`Lot d'examens lancé : ${libelle}`);
    },
    [examens, classeLabelOf, enseignantInfo],
  );

  const arreterLot = useCallback(() => {
    setLotLance((current) => {
      if (current && socketRef.current?.connected) {
        socketRef.current.emit("stop-examen", {});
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
        socketRef.current.emit("stop-examen", {});
      }
    };
  }, [socket]);

  // Notifications de réponses élèves (websocket)
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handleSoumise = (data: {
      examenId: string;
      eleveId: string;
      eleveName?: string;
    }) => {
      toast.info("Réponse reçue", {
        description: `${data.eleveName || "Un élève"} a répondu à l'examen.`,
        duration: 4000,
      });
    };
    s.on("examen-reponse-soumise", handleSoumise);
    return () => {
      s.off("examen-reponse-soumise", handleSoumise);
    };
  }, [socket]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeFilter !== ALL)
        params.set("classeTypeId", classeTypeFilter);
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
      const res = await fetch(`/api/examens${qs ? `?${qs}` : ""}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Non autorisé");
      const data = (await res.json()) as ApiResponse & {
        calendrier?: CalendrierScolaire | null;
        semaineCourante?: number;
      };
      setExamens(data.examens);
      setClasseTypes(data.classeTypes);
      setCalendrier(data.calendrier ?? null);
      setSemaineCourante(
        (current) =>
          current ??
          semaineAujourdhui(
            data.calendrier?.semaines ?? [],
            data.semaineCourante ?? 1,
          ),
      );
      const [sequencesData] = await Promise.all([
        getJson<{ sequences: SequenceOption[] }>("/api/enseignant/sequences", {
          sequences: [],
        }),
      ]);
      setSequences(sequencesData.sequences ?? []);
    } catch (e) {
      toast.error("Erreur lors du chargement des données.");
    } finally {
      setLoading(false);
    }
  }, [classeTypeFilter, periodeFilter, semaine, semaineCourante]);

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

  // Le select "Tous les niveaux" de HeadCardPage utilise le sentinelle NONE,
  // alors que le filtrage interne utilise ALL : on adapte les deux.
  const handleClasseTypeFilterChange = (v: SetStateAction<string>) => {
    const value = typeof v === "function" ? v(classeTypeFilter) : v;
    setClasseTypeFilter(value === NONE ? ALL : value);
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return examens.filter((e) => {
      if (classeTypeFilter !== ALL) {
        if (e.classeTypeId !== classeTypeFilter) return false;
      }
      if (!term) return true;
      const label = classeLabelOf.get(e.classeTypeId) ?? null;
      return (
        e.titre.toLowerCase().includes(term) ||
        String(e.periode).toLowerCase().includes(term) ||
        label?.toLowerCase().includes(term) ||
        e.reponse?.toLowerCase().includes(term)
      );
    });
  }, [examens, search, classeTypeFilter, classeLabelOf]);

  const filteredSequences = useMemo(() => {
    if (classeTypeFilter === ALL) return sequences;
    return sequences.filter((s) => s.classeTypeId === classeTypeFilter);
  }, [sequences, classeTypeFilter]);

  const openCreate = () => {
    setDialogMode("create");
    setSelectedExamen(null);
    setForm({
      titre: "",
      reponse: "",
      periode: "",
      classeTypeId: NONE,
      categorie: "",
      ordre: 0,
      niveau: "",
    });
    setDialogOpen(true);
  };

  const openEdit = (examen: Examen) => {
    setDialogMode("edit");
    setSelectedExamen(examen);
    setForm({
      titre: examen.titre,
      reponse: examen.reponse ?? "",
      periode: String(examen.periode ?? ""),
      classeTypeId: examen.classeTypeId,
      categorie: examen.categorie,
      ordre: examen.ordre,
      niveau: examen.niveau,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.titre.trim()) {
      toast.error("Le titre est requis.");
      return;
    }
    setSaving(true);
    try {
      if (dialogMode === "create") {
        const created = await api<Examen>("/api/examens", "POST", {
          titre: form.titre,
          reponse: form.reponse || null,
          periode: Number(form.periode || 0),
          classeTypeId: form.classeTypeId === NONE ? null : form.classeTypeId,
          categorie: form.categorie,
          ordre: form.ordre,
          niveau: form.niveau,
        });
        setExamens((prev) => [created, ...prev]);
        toast.success("Examen créé.");
      } else if (selectedExamen) {
        const updated = await api<Examen>(
          `/api/examens/${selectedExamen.id}`,
          "PATCH",
          {
            titre: form.titre,
            reponse: form.reponse || null,
            periode: Number(form.periode || 0),
            classeTypeId: form.classeTypeId === NONE ? null : form.classeTypeId,
            categorie: form.categorie,
            ordre: form.ordre,
            niveau: form.niveau,
          },
        );
        setExamens((prev) =>
          prev.map((e) => (e.id === updated.id ? updated : e)),
        );
        toast.success("Examen modifié.");
      }
      setDialogOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (examen: Examen) => {
    const confirmed = await showConfirmToast({
      title: "Supprimer l'examen ?",
      description: examen.titre,
      confirmLabel: "Supprimer",
      cancelLabel: "Annuler",
    });
    if (!confirmed) return;
    try {
      await api(`/api/examens/${examen.id}`, "DELETE");
      setExamens((prev) => prev.filter((e) => e.id !== examen.id));
      toast.success("Examen supprimé.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const openAssign = (examen: Examen) => {
    setAssignTarget(examen);
    setSelectedSequenceId(NONE);
  };

  const handleAssign = async () => {
    if (!assignTarget) return;
    setAssignSaving(true);
    try {
      const res = await fetch("/api/enseignant/sequences/assign", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          type: "examen",
          id: assignTarget.id,
          sequenceId: selectedSequenceId === NONE ? null : selectedSequenceId,
        }),
      });
      if (!res.ok) throw new Error("Affectation échouée");
      toast.success("Séquence mise à jour.");
      setAssignTarget(null);
      void load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAssignSaving(false);
    }
  };

  const total = filtered.length;

  const handleExportExamensPdf = async () => {
    if (!filtered.length) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const classeLabelMap = new Map(classeTypes.map((c) => [c.id, c.label]));

      const doc = new jsPDF("p", "mm", "a4");

      const classeText =
        classeTypeFilter !== ALL
          ? (classeLabelMap.get(classeTypeFilter) ?? "")
          : "";
      const semaineText =
        semaineActive == null
          ? "Toutes les semaines"
          : `Semaine ${semaineActive}`;
      const isFiltered = classeTypeFilter !== ALL || semaineActive != null;
      const pdfTitle = isFiltered
        ? `Liste des examens - ${classeText ? `${classeText} - ` : ""}${semaineText}`
        : "Liste des examens (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Liste des examens",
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
      doc.text("LISTE DES EXAMENS", pageWidth / 2, 25, { align: "center" });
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

      const rows = filtered
        .slice()
        .sort(
          (a, b) =>
            a.ordre - b.ordre || (a.titre || "").localeCompare(b.titre || ""),
        )
        .map((examen) => {
          const classeLabel = classeLabelMap.get(examen.classeTypeId) ?? "-";
          const bullets = parseBullets(examen.titre);
          const reponses = parseBullets(examen.reponse ?? "");
          const contenu =
            bullets.length > 0
              ? bullets
                  .map((line, idx) => {
                    const reponse = reponses[idx];
                    return reponse ? `${line} → ${reponse}` : line;
                  })
                  .join(".")
              : "-";
          return [
            String(examen.ordre),
            classeLabel,
            examen.categorie || "-",
            String(examen.periode ?? "-"),
            examen.titre || "-",
            reponses,
          ];
        });

      autoTable(doc, {
        startY: tableStartY,
        head: [
          ["#", "Classe", "Catégorie", "Période", "Titre", "Énoncé / Réponse"],
        ],
        body: rows,
        styles: { fontSize: 8, overflow: "linebreak" },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          0: { cellWidth: 8 },
          1: { cellWidth: 20 },
          2: { cellWidth: 20 },
          3: { cellWidth: 16 },
          4: { cellWidth: 28 },
          5: { cellWidth: 90 },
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
        subLabel={"Banque d'examens"}
        labelCount={"examen"}
        total={total}
        query={query}
        setQuery={setQuery}
        classeTypeId={classeTypeFilter === ALL ? NONE : classeTypeFilter}
        setClasseTypeId={handleClasseTypeFilterChange}
        NONE={NONE}
        classeTypes={classeTypes}
        setSemaine={setSemaine}
        semaineActive={semaineActive}
        periodeFilter={periodeFilter}
        setPeriodeFilter={setPeriodeFilter}
        calendrier={calendrier}
        semaineCourante={semaineCourante}
        handleExportPdf={handleExportExamensPdf}
        filtres={filtered}
        exportingPdf={exportingPdf}
        enseignantLoading={enseignantLoading}
        enseignantInfo={enseignantInfo}
        headerActions={
          <Tooltip
            content={
              lotLance
                ? "Un examen est déjà en cours"
                : "Lancer les questions d'une période"
            }
          >
            <Button
              className="rounded-xl bg-[#22c55e] font-semibold text-white hover:bg-[#16a34a]"
              onClick={() => setLotDialogOpen(true)}
              disabled={!!socket && !socket.connected}
              aria-label={
                lotLance
                  ? "Un examen est déjà en cours"
                  : "Lancer les questions d'une période"
              }
            >
              <Zap className="h-4 w-4" />
            </Button>
          </Tooltip>
        }
      />

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucun examen trouvé.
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
                    Examen en cours : {lotLance.libelle}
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
                {filtered.map((examen, i) => {
                  const classeTypeLabel =
                    classeLabelOf.get(examen.classeTypeId) ?? null;
                  const bullets = parseBullets(examen.titre);
                  return (
                    <div
                      key={examen.id}
                      className="relative flex flex-col gap-3 rounded-2xl border border-[#1e293b] bg-[#0f172a]/50 px-4 py-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={getClasseBadgeClass(`#${i + 1}`)}
                        >
                          #{i + 1}
                        </Badge>
                        {classeTypeLabel && (
                          <Badge
                            variant="outline"
                            className={getClasseBadgeClass(classeTypeLabel)}
                          >
                            {classeTypeLabel}
                          </Badge>
                        )}
                        {examen.categorie && (
                          <Badge
                            variant="secondary"
                            className={getClasseBadgeClass(examen.categorie)}
                          >
                            {examen.categorie}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={getClasseBadgeClass(`P${examen.periode}`)}
                        >
                          P{examen.periode}
                        </Badge>
                      </div>
                      {bullets.length > 0 ? (
                        <ul className="space-y-1 pl-1 text-xs text-[#94a3b8]">
                          {bullets.map((line, idx) => {
                            const reponse =
                              (examen.reponse
                                ? parseBullets(examen.reponse)[idx]
                                : null) ?? null;
                            return (
                              <li
                                key={idx}
                                className="flex items-start justify-between gap-3"
                              >
                                <span className="flex-1 text-xs text-white">
                                  {line}
                                </span>
                                {/* {reponse ? (
                                  <span className="shrink-0 text-xs font-semibold text-[#a52bca]">
                                    Réponse {idx + 1}
                                  </span>
                                ) : null} */}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="text-sm text-slate-400">Aucun énoncé</p>
                      )}
                      <RowActions
                        className="absolute top-3 right-2"
                        actions={[
                          {
                            label: "Réponses",
                            icon: <Users className="h-4 w-4" />,
                            onClick: () => setReponsesModal(examen),
                          },
                          {
                            label: "Modifier",
                            onClick: () => openEdit(examen),
                          },
                          ...bullets.flatMap((line, idx) => {
                            const rep =
                              (examen.reponse
                                ? parseBullets(examen.reponse)[idx]
                                : null) ?? null;
                            return rep
                              ? [
                                  {
                                    label: `Voir réponse ${idx + 1}`,
                                    icon: <Info className="h-4 w-4" />,
                                    onClick: () =>
                                      setSelectedBullet({
                                        line,
                                        reponse: rep,
                                      }),
                                  },
                                ]
                              : [];
                          }),
                        ]}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={!!selectedBullet}
        onOpenChange={(open) => !open && setSelectedBullet(null)}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Réponse</DialogTitle>
          </DialogHeader>
          <div className="text-sm text-[#94a3b8] whitespace-pre-wrap">
            {selectedBullet?.reponse ?? ""}
          </div>
          <SpeechPlayer text={selectedBullet?.reponse ?? ""} />
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {dialogMode === "create" ? "Nouvel examen" : "Modifier l'examen"}
            </DialogTitle>
            <DialogDescription>
              Renseignez les informations de l'examen.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="titre">Titre</Label>
              <VoiceInput
                id="titre"
                value={form.titre}
                onValueChange={(v) => setForm((f) => ({ ...f, titre: v }))}
                placeholder="Titre de l'examen"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="niveau">Niveau</Label>
              <VoiceInput
                id="niveau"
                value={form.niveau}
                onValueChange={(v) => setForm((f) => ({ ...f, niveau: v }))}
                placeholder="Ex: 4e, 3e..."
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="categorie">Catégorie</Label>
              <VoiceInput
                id="categorie"
                value={form.categorie}
                onValueChange={(v) => setForm((f) => ({ ...f, categorie: v }))}
                placeholder="Ex: Algèbre, Géométrie..."
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ordre">Ordre</Label>
              <VoiceInput
                id="ordre"
                type="number"
                value={form.ordre}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, ordre: Number(v) || 0 }))
                }
                placeholder="Ordre d'affichage"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="reponse">Réponse (optionnel)</Label>
              <VoiceInput
                id="reponse"
                value={form.reponse}
                onValueChange={(v) => setForm((f) => ({ ...f, reponse: v }))}
                placeholder="Réponse attendue ou corrigé"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="periode">Période</Label>
              <VoiceInput
                id="periode"
                type="number"
                value={form.periode}
                onValueChange={(v) => setForm((f) => ({ ...f, periode: v }))}
                placeholder="Ex: 1, 2..."
              />
            </div>
            <div className="grid gap-2">
              <Label>Niveau de classe</Label>
              <Select
                value={form.classeTypeId}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, classeTypeId: v }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un niveau" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Aucun niveau</SelectItem>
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
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={saving}
            >
              Annuler
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving
                ? "Enregistrement..."
                : dialogMode === "create"
                  ? "Créer"
                  : "Enregistrer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!assignTarget}
        onOpenChange={(open) => !open && setAssignTarget(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Affecter à une séquence</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <p className="text-sm text-slate-300">
                Examen :{" "}
                <span className="font-medium text-white">
                  {assignTarget?.titre}
                </span>
              </p>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium text-slate-200">
                Séquence
              </label>
              <Select
                value={selectedSequenceId}
                onValueChange={setSelectedSequenceId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner une séquence" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Aucune séquence</SelectItem>
                  {filteredSequences.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.code} — {s.titre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setAssignTarget(null)}
              disabled={assignSaving}
            >
              Annuler
            </Button>
            <Button onClick={handleAssign} disabled={assignSaving}>
              {assignSaving ? "Enregistrement..." : "Enregistrer"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!reponsesModal}
        onOpenChange={(open) => !open && setReponsesModal(null)}
      >
        {reponsesModal && (
          <ReponsesExamenModal
            examen={reponsesModal}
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

      {/* Dialogue : choix de la période à lancer (lot de 10 questions) */}
      {lotDialogOpen && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setLotDialogOpen(false);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Lancer les examens</DialogTitle>
              <DialogDescription>
                Les questions de la période choisie seront envoyées aux élèves
                en une seule fois.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <Label htmlFor="lot-periode">Période</Label>
                <Select value={lotPeriode} onValueChange={setLotPeriode}>
                  <SelectTrigger id="lot-periode" className="mt-1 w-full">
                    <SelectValue placeholder="Choisir une période" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>— Sélectionner —</SelectItem>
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
                <Label htmlFor="lot-classe">Niveau (optionnel)</Label>
                <Select
                  value={lotClasseTypeId}
                  onValueChange={setLotClasseTypeId}
                >
                  <SelectTrigger id="lot-classe" className="mt-1 w-full">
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
                title="Prévisualisation Examens"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
