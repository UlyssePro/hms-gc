"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type { LaunchExposeTpEvent } from "@/components/eleve/eleve-shell";
import { toast } from "sonner";

import { AddButton } from "@/components/ui/add-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { ExportPdfButton } from "@/components/ui/export-pdf-button";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { VoiceInput } from "@/components/ui/voice-input";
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
import { VoiceTextarea } from "@/components/ui/voice-textarea";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { showConfirmToast } from "@/lib/toast.actions";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import { periodeDeDate, type CalendrierScolaire } from "@/lib/calendrier";
import {
  X,
  Calendar,
  Users,
  FileText,
  Info,
  BookOpen,
  ListChecks,
  Lock,
  Zap,
  Square,
  Trash2,
  CheckCircle,
} from "lucide-react";
import SpeechPlayer from "../speech/SpeechPlayer";

const NONE = "__none__";
const ALL = "__all__";

type ClasseRef = {
  id: string;
  label: string;
  classeTypeId?: string | null;
  classeType?: { id: string; label: string } | null;
};
type ClasseTypeRef = { id: string; label: string };
type NoteRef = {
  id: string;
  note1: string | null;
  note2: string | null;
  note3: string | null;
  note4: string | null;
  note5: string | null;
};
type ExposeTp = {
  id: string;
  questionId: string;
  numeros: string[];
  contenu: string;
  note: number | null;
  type: "EXPOS" | "TP";
  date: string | null;
  createdAt: string;
  updatedAt: string;
  question: {
    id: string;
    label: string;
    classeTypeId: string;
    enseignantId: string;
    sessionId: string | null;
    date: string | null;
  };
};

type SujetExposeTp = {
  id: string;
  label: string;
  expo: string | null;
  periode: number | null;
  classeTypeId: string;
  enseignantId: string;
  sessionId: string | null;
  date: string | null;
  createdAt: string;
  updatedAt: string;
  classeType: { id: string; label: string } | null;
  _count: { exposesTp: number };
};

// Un lot d'exposés/TP en cours (les sujets d'une période)
type LotExposeTp = {
  lotId: string;
  sujets: { sujetId: string; label: string; periode: number | null }[];
  type: "EXPOS" | "TP";
  periode: number | null;
  classeTypeId: string | null;
  libelle: string;
};

// Lot reçu par l'élève (payload websocket)
type LotEleve = {
  sujets: { sujetId: string; label?: string; periode?: number | null }[];
  type: "EXPOS" | "TP";
  periode: number | null;
  lotId?: string;
};

type DialogMode = "create" | "edit";

type DialogState = {
  item: ExposeTp | null;
  mode: DialogMode;
};

type SujetDialogState = {
  item: SujetExposeTp | null;
  mode: DialogMode;
};

type TabId = "sujets" | "et";

const TYPE_OPTIONS = [
  { value: "EXPOS", label: "Exposé", variant: "default" as const },
  { value: "TP", label: "TP", variant: "secondary" as const },
];

const TABS: { id: TabId; label: string; icon: typeof BookOpen }[] = [
  { id: "sujets", label: "Sujets", icon: BookOpen },
  { id: "et", label: "Exposés / TP", icon: ListChecks },
];

function getTypeBadge(type: string) {
  const option = TYPE_OPTIONS.find((o) => o.value === type);
  const label = option?.label ?? type;
  return (
    <Badge variant="outline" className={getClasseBadgeClass(label)}>
      {label}
    </Badge>
  );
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

export function ExposeTpView({
  role = "prof",
  socket,
  launchEvent,
  user,
}: {
  role?: "prof" | "eleve";
  socket?: Socket | null;
  launchEvent?: LaunchExposeTpEvent | null;
  user?: {
    id?: string;
    name?: string;
    numero?: string | null;
    firstname?: string | null;
    classeId?: string | null;
  } | null;
}) {
  const isTeacher = role === "prof";
  const [tab, setTab] = useState<TabId>(isTeacher ? "sujets" : "et");
  const [items, setItems] = useState<ExposeTp[]>([]);
  const [sujets, setSujets] = useState<SujetExposeTp[]>([]);
  const [classes, setClasses] = useState<ClasseRef[]>([]);
  const [notes, setNotes] = useState<NoteRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [classeFilter, setClasseFilter] = useState<string>(ALL);
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [dateFilter, setDateFilter] = useState<string>(
    () => new Date().toISOString().split("T")[0],
  );
  const [periodeFilter, setPeriodeFilter] = useState<string>(ALL);
  const periodeFilterInitialisee = useRef(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [sujetDialog, setSujetDialog] = useState<SujetDialogState | null>(null);
  const [eleveDialog, setEleveDialog] = useState(false);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRef[]>([]);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const periodeCourante = periodeDeDate(new Date(), calendrier);
  const periodesSelect = useMemo(() => {
    const disponibles = new Map<number, string>();
    calendrier?.periodes.forEach((periode, index) => {
      disponibles.set(index + 1, periode.nom);
    });
    sujets.forEach((sujet) => {
      if (typeof sujet.periode === "number" && sujet.periode > 0) {
        disponibles.set(
          sujet.periode,
          disponibles.get(sujet.periode) ?? `Période ${sujet.periode}`,
        );
      }
    });
    if (disponibles.size === 0) {
      for (let periode = 1; periode <= 5; periode += 1) {
        disponibles.set(periode, `Période ${periode}`);
      }
    }
    return [...disponibles.entries()].sort(([a], [b]) => a - b);
  }, [calendrier, sujets]);
  const [enseignantInfo, setEnseignantInfo] = useState<{
    nom?: string;
    prenom?: string;
    sessionLabel?: string | null;
    sessionId?: string | null;
  } | null>(null);
  const [enseignantLoading, setEnseignantLoading] = useState(true);
  const [eleveLookup, setEleveLookup] = useState<
    Record<string, { prenom: string; numero: string }>
  >({});

  // Lot d'exposés/TP lancé par l'enseignant (les sujets d'une période)
  const [lotLance, setLotLance] = useState<LotExposeTp | null>(null);
  const [lotDialogOpen, setLotDialogOpen] = useState(false);
  const [notesLotDialogOpen, setNotesLotDialogOpen] = useState(false);
  // Modale de suivi des thèmes du lot : s'ouvre au lancement
  const [sujetsLotOpen, setSujetsLotOpen] = useState(false);
  const [lotPeriode, setLotPeriode] = useState<string>(NONE);
  const lotPeriodeInitialisee = useRef(false);
  const [lotType, setLotType] = useState<"EXPOS" | "TP">("EXPOS");
  const [lotClasseTypeId, setLotClasseTypeId] = useState<string>(ALL);
  const [launchPicker, setLaunchPicker] = useState<SujetExposeTp | null>(null);
  const [expoView, setExpoView] = useState<SujetExposeTp | null>(null);
  const socketRef = useRef<Socket | null | undefined>(socket);
  socketRef.current = socket;

  useEffect(() => {
    if (periodeFilterInitialisee.current) return;
    if (periodeFilter !== ALL) {
      periodeFilterInitialisee.current = true;
      return;
    }
    if (periodeCourante === null) return;

    setPeriodeFilter(String(periodeCourante));
    periodeFilterInitialisee.current = true;
  }, [periodeCourante, periodeFilter]);

  useEffect(() => {
    if (lotPeriodeInitialisee.current) return;
    if (lotPeriode !== NONE) {
      lotPeriodeInitialisee.current = true;
      return;
    }
    if (
      periodeCourante === null ||
      !sujets.some((sujet) => sujet.periode === periodeCourante)
    ) {
      return;
    }

    setLotPeriode(String(periodeCourante));
    lotPeriodeInitialisee.current = true;
  }, [lotPeriode, periodeCourante, sujets]);

  const [eleveLaunch, setEleveLaunch] = useState<LotEleve | null>(null);
  const eleveLaunchEvent = role === "eleve" ? (launchEvent ?? null) : null;

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    // Pour l'onglet Sujets, on filtre par classeTypeId ; pour Exposés/TP, par classeTypeId (via question)
    if (classeFilter !== ALL) params.set("classeTypeId", classeFilter);
    if (typeFilter !== ALL) params.set("type", typeFilter);
    // Filtre période (onglet Sujets uniquement)
    if (tab === "sujets" && periodeFilter !== ALL) {
      params.set("periode", periodeFilter);
    }
    const qs = params.toString();

    if (tab === "sujets") {
      const [data, clTypes] = await Promise.all([
        getJson<{
          items: SujetExposeTp[];
          calendrier: CalendrierScolaire | null;
        }>(`/api/sujet-expose-tp${qs ? `?${qs}` : ""}`, {
          items: [],
          calendrier: null,
        }),
        getJson<ClasseTypeRef[]>("/api/classe-types", []),
      ]);
      setSujets(Array.isArray(data.items) ? data.items : []);
      setClasseTypes(Array.isArray(clTypes) ? clTypes : []);
      setCalendrier(data.calendrier ?? null);
      // Les classes sont aussi chargées dans l'onglet Sujets : la modale
      // de suivi du lot les utilise pour afficher les groupes (prenom, numero).
      if (isTeacher) {
        const cl = await getJson<ClasseRef[]>("/api/classes?scope=mine", []);
        setClasses(Array.isArray(cl) ? cl : []);
      }
      if (isTeacher) {
        const [nt, sj] = await Promise.all([
          getJson<NoteRef[]>("/api/notes?scope=mine", []),
          getJson<{
            items: SujetExposeTp[];
            calendrier: CalendrierScolaire | null;
          }>(`/api/sujet-expose-tp${qs ? `?${qs}` : ""}`, {
            items: [],
            calendrier: null,
          }),
        ]);
        setNotes(nt);
        setSujets(sj.items);
        setCalendrier(sj.calendrier ?? null);
      }
    } else {
      const [data, cl] = await Promise.all([
        getJson<ExposeTp[]>(`/api/expose-tp${qs ? `?${qs}` : ""}`, []),
        getJson<ClasseRef[]>(
          `/api/classes?scope=${isTeacher ? "mine" : "all"}`,
          [],
        ),
      ]);
      setItems(data);
      setClasses(cl);
      if (isTeacher) {
        const [nt, sj] = await Promise.all([
          getJson<NoteRef[]>("/api/notes?scope=mine", []),
          getJson<{
            items: SujetExposeTp[];
            calendrier: CalendrierScolaire | null;
          }>(`/api/sujet-expose-tp${qs ? `?${qs}` : ""}`, {
            items: [],
            calendrier: null,
          }),
        ]);
        setNotes(nt);
        setSujets(sj.items);
        setCalendrier(sj.calendrier ?? null);
      }
    }
    setLoading(false);
  }, [classeFilter, typeFilter, isTeacher, tab, periodeFilter]);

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

  // Fetch élève data to build lookup map for displaying numero values in Participants column
  useEffect(() => {
    if ((isTeacher || !isTeacher) && classes.length > 0) {
      // For both teachers and students, fetch eleves for their classes
      const fetchEleves = async () => {
        const lookup: Record<string, { prenom: string; numero: string }> = {};
        try {
          // Fetch eleves for each class
          for (const classe of classes) {
            const res = await fetch(`/api/eleves?classeId=${classe.id}`, {
              credentials: "include",
            });
            if (res.ok) {
              const eleves = await res.json();
              for (const eleve of eleves) {
                if (eleve.numero) {
                  lookup[eleve.id] = {
                    prenom: eleve.firstname || "",
                    numero: String(eleve.numero),
                  };
                }
              }
            }
          }
          setEleveLookup(lookup);
        } catch (err) {
          console.error("Error fetching eleves for lookup:", err);
        }
      };
      fetchEleves();
    }
  }, [isTeacher, classes]);

  // Réception d'un lancement d'exposés/TP par lot (côté élève)
  useEffect(() => {
    const ev = eleveLaunchEvent;
    const lot = Array.isArray(ev?.sujets) ? ev!.sujets : [];
    if (lot.length === 0) return;
    let alive = true;
    (async () => {
      // Le lot est envoyé en entier : on garde les sujets que l'élève possède
      const data = await getJson<{ items: SujetExposeTp[] }>(
        "/api/sujet-expose-tp",
        { items: [] },
      );
      if (!alive) return;
      const ids = new Set((data.items ?? []).map((s) => s.id));
      const sujetsLot = (Array.isArray(ev?.sujets) ? ev!.sujets : []).filter(
        (s) => ids.has(s.sujetId),
      );
      if (sujetsLot.length === 0) return;
      setEleveLaunch({
        lotId: ev!.lotId,
        sujets: sujetsLot,
        type: ev!.type ?? "EXPOS",
        periode: ev!.periode ?? null,
      });
      setEleveDialog(true);
      toast.info("Exposés/TP lancés", {
        description: `${sujetsLot.length} sujet(s) · période ${ev!.periode ?? "—"}`,
        duration: 4000,
      });
    })();
    return () => {
      alive = false;
    };
  }, [eleveLaunchEvent]);

  // L'enseignant a arrêté le lancement : on rend la main à l'élève
  useEffect(() => {
    if (eleveLaunchEvent || !eleveLaunch) return;
    setEleveLaunch(null);
    setEleveDialog(false);
    toast.success("Lancement terminé", {
      description:
        "L'enseignant a mis fin au lancement. Vous reprenez la main.",
    });
  }, [eleveLaunchEvent, eleveLaunch]);

  // Création / modification d'un exposé-TP par le prof : la liste se rafraîchit
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handleUpdated = (data: { id?: string | null }) => {
      console.log("[ExposeTp] Received expose-tp-updated:", data);
      toast.info("Exposés/TP mis à jour", {
        description:
          "L'enseignant a modifié un exposé/TP. La liste a été actualisée.",
        duration: 3000,
      });
      loadRef.current();
    };
    s.on("expose-tp-updated", handleUpdated);
    return () => {
      s.off("expose-tp-updated", handleUpdated);
    };
  }, [socket]);

  useEffect(() => {
    void load();
  }, [load]);

  const classeTypeLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of classeTypes) map[c.id] = c.label;
    return map;
  }, [classeTypes]);

  const filteredSujets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sujets
      .filter((item) => {
        if (classeFilter !== ALL && item.classeTypeId !== classeFilter)
          return false;
        if (!q) return true;
        const text =
          `${item.label} ${item.classeType?.label ?? ""}`.toLowerCase();
        return text.includes(q);
      })
      .sort((a, b) => {
        // Tri par période du programme (P1…P5), puis classe, puis date
        const pa = a.periode ?? Number.MAX_SAFE_INTEGER;
        const pb = b.periode ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        const labelA = a.classeType?.label ?? "";
        const labelB = b.classeType?.label ?? "";
        if (labelA !== labelB) return labelA.localeCompare(labelB);
        const dateA = a.date ? new Date(a.date).getTime() : 0;
        const dateB = b.date ? new Date(b.date).getTime() : 0;
        if (dateB !== dateA) return dateB - dateA;
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      });
  }, [sujets, query, classeFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((item) => {
        if (classeFilter !== ALL && item.question.classeTypeId !== classeFilter)
          return false;
        if (typeFilter !== ALL && item.type !== typeFilter) return false;
        if (dateFilter) {
          if (!item.date || !item.date.startsWith(dateFilter)) return false;
        }
        if (!q) return true;
        const texte =
          `${item.question.label} ${classeTypeLabelById[item.question.classeTypeId] ?? ""}`.toLowerCase();
        return texte.includes(q);
      })
      .sort((a, b) => {
        const labelA = classeTypeLabelById[a.question.classeTypeId] ?? "";
        const labelB = classeTypeLabelById[b.question.classeTypeId] ?? "";
        if (labelA !== labelB) return labelA.localeCompare(labelB);
        const dateA = a.date ? new Date(a.date).getTime() : 0;
        const dateB = b.date ? new Date(b.date).getTime() : 0;
        if (dateB !== dateA) return dateB - dateA;
        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
  }, [items, query, classeFilter, typeFilter, dateFilter, classeTypeLabelById]);

  const handleDelete = useCallback(
    async (item: ExposeTp) => {
      const ok = await showConfirmToast({
        title: "Supprimer cet élément ?",
        description: item.question.label,
        destructive: true,
      });
      if (!ok) return;
      try {
        await api(`/api/expose-tp/${item.id}`, "DELETE");
        toast.success("Élément supprimé.");
        await load();
      } catch (err) {
        toast.error((err as Error).message);
      }
    },
    [load],
  );

  const handleDeleteSujet = useCallback(
    async (item: SujetExposeTp) => {
      const ok = await showConfirmToast({
        title: "Supprimer ce sujet ?",
        description:
          item._count.exposesTp > 0
            ? `${item.label} — ${item._count.exposesTp} exposé(s)/TP lié(s) seront aussi supprimés.`
            : item.label,
        destructive: true,
      });
      if (!ok) return;
      try {
        await api(`/api/sujet-expose-tp/${item.id}`, "DELETE");
        toast.success("Sujet supprimé.");
        await load();
      } catch (err) {
        toast.error((err as Error).message);
      }
    },
    [load],
  );

  // Lancement d'un lot de sujets (une période) vers les élèves
  const lancerLot = useCallback(
    async (payload: {
      periode: number;
      type: "EXPOS" | "TP";
      classeTypeId?: string | null;
    }) => {
      const params = new URLSearchParams({ periode: String(payload.periode) });
      if (payload.classeTypeId)
        params.set("classeTypeId", payload.classeTypeId);
      const data = await getJson<{ items: SujetExposeTp[] }>(
        `/api/sujet-expose-tp?${params.toString()}`,
        { items: [] },
      );
      const sujetsLot = Array.isArray(data.items) ? data.items : [];
      if (sujetsLot.length === 0) {
        toast.error("Aucun sujet pour cette période.");
        return;
      }
      if (!socketRef.current?.connected) {
        toast.error("Connexion au serveur de diffusion indisponible.");
        return;
      }

      const lotId = `expose-P${payload.periode}-${payload.type}`;
      const lot: LotExposeTp = {
        lotId,
        sujets: sujetsLot.map((s) => ({
          sujetId: s.id,
          label: s.label,
          periode: s.periode,
        })),
        type: payload.type,
        periode: payload.periode,
        classeTypeId: payload.classeTypeId ?? null,
        libelle: `${payload.type === "TP" ? "TP" : "Exposés"} · période ${payload.periode}`,
      };
      socketRef.current.emit("launch-expose-tp", {
        lotId,
        sujets: lot.sujets,
        type: payload.type,
        periode: payload.periode,
        classeTypeId: lot.classeTypeId,
        date: sujetsLot[0]?.date ?? null,
        lanceurNom: enseignantInfo
          ? `${enseignantInfo.prenom ?? ""} ${enseignantInfo.nom ?? ""}`.trim()
          : undefined,
      });
      setLotLance(lot);
      setLotDialogOpen(false);
      setSujetsLotOpen(true);
      toast.success(
        `Lot lancé : ${lot.libelle} (${lot.sujets.length} sujet(s))`,
      );
    },
    [enseignantInfo],
  );

  // Lancement d'un seul sujet (lot d'un élément), choix EXPOS / TP
  const lancerSujetSeul = useCallback(
    (sujet: SujetExposeTp, type: "EXPOS" | "TP") => {
      setLaunchPicker(null);
      if (!socketRef.current?.connected) {
        toast.error("Connexion au serveur de diffusion indisponible.");
        return;
      }
      const lotId = `expose-${sujet.id}-${type}`;
      const sujetsLot = [
        { sujetId: sujet.id, label: sujet.label, periode: sujet.periode },
      ];
      socketRef.current.emit("launch-expose-tp", {
        lotId,
        sujets: sujetsLot,
        type,
        periode: sujet.periode ?? null,
        classeTypeId: sujet.classeTypeId,
        date: sujet.date,
        lanceurNom: enseignantInfo
          ? `${enseignantInfo.prenom ?? ""} ${enseignantInfo.nom ?? ""}`.trim()
          : undefined,
      });
      setLotLance({
        lotId,
        sujets: sujetsLot,
        type,
        periode: sujet.periode ?? null,
        classeTypeId: sujet.classeTypeId,
        libelle: `${type === "TP" ? "TP" : "Exposé"} — ${sujet.label}`,
      });
      toast.success(
        `${type === "TP" ? "TP" : "Exposé"} lancé : ${sujet.label}`,
      );
    },
    [enseignantInfo],
  );

  const arreterLancement = useCallback(() => {
    setLotLance((current) => {
      if (current && socketRef.current?.connected) {
        socketRef.current.emit("stop-expose-tp", { lotId: current.lotId });
      }
      return null;
    });
    toast.info("Lancement arrêté.");
  }, []);

  const [exportingSujetsPdf, setExportingSujetsPdf] = useState(false);
  const [sujetsPdfUrl, setSujetsPdfUrl] = useState<string | null>(null);
  const [sujetsPdfModalOpen, setSujetsPdfModalOpen] = useState(false);

  const handleExportSujetsPdf = async () => {
    if (!Array.isArray(filteredSujets) || !filteredSujets.length) return;
    setExportingSujetsPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const safeClasseTypes = Array.isArray(classeTypes) ? classeTypes : [];
      const classeLabelMap = new Map(safeClasseTypes.map((c) => [c.id, c.label]));

      const doc = new jsPDF("p", "mm", "a4");

      const classeLabel =
        classeFilter !== ALL ? (classeLabelMap.get(classeFilter) ?? "") : "";
      const periodeObj = calendrier?.periodes.find(
        (p) => p.code === periodeFilter,
      );
      const periodeNom =
        periodeFilter === ALL
          ? "Toutes les périodes"
          : (periodeObj ? periodeObj.nom : `Période ${periodeFilter}`);
      const isFiltered = classeFilter !== ALL || periodeFilter !== ALL;
      const pdfTitle = isFiltered
        ? `Liste des sujets Exposés & TP - ${classeLabel ? `${classeLabel} - ` : ""}${periodeNom}`
        : "Liste des sujets Exposés & TP (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Liste des sujets exposés et TP",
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
      doc.text("LISTE DES SUJETS EXPOSÉS / TP", pageWidth / 2, 25, {
        align: "center",
      });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 26, pageWidth - margin, 26);

      const enseignantNom =
        [enseignantInfo?.prenom, enseignantInfo?.nom]
          .filter(Boolean)
          .join(" ") || "";
      const schoolYear = enseignantInfo?.sessionLabel ?? "";

      let currentY = 30;
      if (enseignantNom) {
        doc.setFontSize(9);
        doc.text(`ENSEIGNANT : ${enseignantNom}`, margin + 22, currentY);
        currentY += 4;
      }
      if (schoolYear) {
        doc.setFontSize(9);
        doc.text(`ANNEE SCOLAIRE : ${schoolYear}`, margin + 22, currentY);
        const periodeSelectionnee = Array.isArray(calendrier?.periodes)
          ? calendrier.periodes.find((p) => p.code === periodeFilter)
          : undefined;
        const periodeLabel =
          periodeFilter === ALL
            ? "Toutes les périodes"
            : periodeSelectionnee
              ? periodeSelectionnee.nom
              : `Période ${periodeFilter}`;
        const periodeText = `Période : ${periodeLabel}`;
        const periodeWidth = doc.getTextWidth(periodeText);
        doc.text(periodeText, pageWidth - margin - periodeWidth, currentY);
        currentY += 4;
      }

      const tableStartY = currentY + 1;

      const rows = (Array.isArray(filteredSujets) ? filteredSujets : [])
        .slice()
        .sort((a, b) => {
          const pa = a.periode ?? Number.MAX_SAFE_INTEGER;
          const pb = b.periode ?? Number.MAX_SAFE_INTEGER;
          if (pa !== pb) return pa - pb;
          const labelA = a.classeType?.label ?? "";
          const labelB = b.classeType?.label ?? "";
          if (labelA !== labelB) return labelA.localeCompare(labelB);
          return (
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
        })
        .map((sujet) => {
          const classeLabel =
            classeLabelMap.get(sujet.classeTypeId) ??
            sujet.classeType?.label ??
            "-";
          return [
            sujet.label,
            classeLabel,
            sujet.periode != null ? `P${sujet.periode}` : "-",
            sujet.expo || "-",
            sujet._count.exposesTp > 0
              ? `${sujet._count.exposesTp} exposé(s)/TP`
              : "0",
          ];
        });

      autoTable(doc, {
        startY: tableStartY,
        head: [["Sujet", "Classe", "Période", "Réponse (expo)", "Liens ET"]],
        body: rows,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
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
      setSujetsPdfUrl(url);
      setSujetsPdfModalOpen(true);
    } catch (err) {
      console.error("Erreur export PDF sujets:", err);
      toast.error("Erreur lors de l'export PDF des sujets.");
    } finally {
      setExportingSujetsPdf(false);
    }
  };

  const lotLanceRef = useRef(lotLance);
  lotLanceRef.current = lotLance;
  useEffect(() => {
    return () => {
      if (isTeacher && lotLanceRef.current && socketRef.current?.connected) {
        socketRef.current.emit("stop-expose-tp", {
          lotId: lotLanceRef.current.lotId,
        });
      }
    };
  }, [isTeacher, socket]);

  const activeCount =
    tab === "sujets" ? filteredSujets.length : filtered.length;

  return (
    <div
      className={
        !isTeacher && eleveLaunch
          ? "pointer-events-none select-none"
          : "animate-fadeIn"
      }
    >
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Exposés et TP</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">
            {activeCount} élément(s)
          </div>
        </div>

        {isTeacher && (
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex items-center">
              <SearchInput
                value={query}
                onValueChange={setQuery}
                placeholder="Rechercher..."
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex flex-wrap items-center gap-2">
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`flex items-center gap-2 rounded-[13px] px-3 py-1.5 text-sm transition-colors duration-200 border border-slate-700 h-[2.2rem] ${
                        active
                          ? "bg-[#8200ce] text-[#eef9ff]"
                          : "text-[#d6d5de] hover:bg-[#1e293b]"
                      }`}
                    >
                      <Icon size={14} />
                      {t.label}
                    </button>
                  );
                })}
              </div>
              {tab === "et" && (
                <Input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="w-auto border-slate-700 text-slate-300 h-9"
                />
              )}
              <Select value={classeFilter} onValueChange={setClasseFilter}>
                <SelectTrigger className="w-25">
                  <SelectValue placeholder="Classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Classes</SelectItem>
                  {(tab === "sujets" ? classeTypes : classes).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {tab === "sujets" && (
                <Select value={periodeFilter} onValueChange={setPeriodeFilter}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder="Périodes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Périodes</SelectItem>
                    {periodesSelect.map(([periode, nom]) => (
                      <SelectItem key={periode} value={String(periode)}>
                        {nom}
                        <span className="text-red-600">
                          {periode === periodeCourante ? " *" : ""}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {tab === "et" && (
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="w-[10rem]">
                    <SelectValue placeholder="Tous les types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Tous les types</SelectItem>
                    {TYPE_OPTIONS.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {tab === "sujets" && (
                <div className="flex items-center gap-2">
                  {/* Même pattern que la page Exercices / Examens : le
                      lancement se fait par lot depuis le haut */}
                  <AddButton
                    onClick={() =>
                      setSujetDialog({ item: null, mode: "create" })
                    }
                  >
                    Nouveau SJ
                  </AddButton>
                  <ExportPdfButton
                    disabled={
                      tab !== "sujets" ||
                      exportingSujetsPdf ||
                      filteredSujets.length === 0
                    }
                    onClick={() => void handleExportSujetsPdf()}
                  >
                    <FileText className="h-4 w-4" />
                    PDF sujets
                  </ExportPdfButton>
                  <Tooltip
                    content={
                      lotLance
                        ? "Un lot d'exposés/TP est déjà en cours"
                        : "Lancer les exposés/TP d'une période"
                    }
                  >
                    <Button
                      className="h-[2.2rem] rounded-xl bg-[#22c55e] font-semibold text-white hover:bg-[#16a34a]"
                      onClick={() => {
                        setLotPeriode(NONE);
                        setLotType("EXPOS");
                        setLotClasseTypeId(ALL);
                        setLotDialogOpen(true);
                      }}
                      disabled={!!socket && !socket.connected}
                      aria-label={
                        lotLance
                          ? "Un lot d'exposés/TP est déjà en cours"
                          : "Lancer les exposés/TP d'une période"
                      }
                    >
                      <Zap className="h-4 w-4" />
                    </Button>
                  </Tooltip>
                </div>
              )}
              {tab === "et" && (
                <AddButton
                  onClick={() => setDialog({ item: null, mode: "create" })}
                >
                  Nouveau ET
                </AddButton>
              )}
            </div>
          </div>
        )}

        {!isTeacher && (
          <div className="flex justify-between">
            <div>
              <SearchInput
                value={query}
                onValueChange={setQuery}
                placeholder="Rechercher..."
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-auto bg-[#1e293b] border-slate-700 text-slate-300 h-9"
              />
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-[10rem]">
                  <SelectValue placeholder="Tous les types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Tous les types</SelectItem>
                  {TYPE_OPTIONS.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : tab === "sujets" ? (
            filteredSujets.length === 0 ? (
              <div className="flex items-center justify-center h-64 text-slate-400">
                Aucun sujet trouvé.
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
                      Lot en cours : {lotLance.libelle} ·{" "}
                      {lotLance.sujets.length} sujet(s)
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() => setSujetsLotOpen(true)}
                      >
                        Voir les thèmes
                      </Button>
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
                        onClick={arreterLancement}
                      >
                        Arreter
                      </Button>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-4">
                  {filteredSujets.map((row, i) => (
                    <div
                      key={row.id}
                      className="relative rounded-2xl border border-slate-800 bg-[#111827]/70 p-4 flex flex-col gap-3 hover:border-slate-700 transition-colors"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex items-center gap-2 mb-2 flex-wrap">
                          <Badge
                            variant="outline"
                            className={`py-1 ${getClasseBadgeClass(`#${i + 1}`)}`}
                          >
                            #{i + 1}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={getClasseBadgeClass(
                              row.classeType?.label ?? "",
                            )}
                          >
                            {row.classeType?.label ?? "—"}
                          </Badge>
                          {row.periode != null && (
                            <Badge
                              variant="outline"
                              className={getClasseBadgeClass(`P${row.periode}`)}
                            >
                              P{row.periode}
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className={`py-1 ${getClasseBadgeClass(
                              `${row._count.exposesTp} exposé(s)/TP`,
                            )}`}
                          >
                            {row._count.exposesTp} exposé(s)/TP
                          </Badge>
                        </div>
                        {isTeacher && (
                          <RowActions
                            actions={[
                              {
                                label: "Voir",
                                icon: <Info className="h-4 w-4" />,
                                onClick: () => setExpoView(row),
                              },
                              {
                                label: "Modifier",
                                onClick: () =>
                                  setSujetDialog({ item: row, mode: "edit" }),
                              },
                              {
                                label: "Supprimer",
                                onClick: () => void handleDeleteSujet(row),
                                destructive: true,
                              },
                            ]}
                          />
                        )}
                      </div>

                      <h3 className="text-white text-xs font-medium line-clamp-2">
                        {row.label}
                      </h3>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucun exposé/TP trouvé.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-4">
                {filtered.map((row, i) => {
                  const numIds = Array.isArray(row.numeros) ? row.numeros : [];
                  const participantsList = numIds
                    .map((id) => {
                      const info = eleveLookup[id as string];
                      if (info !== undefined) {
                        return `N° ${info.numero} - ${info.prenom}`;
                      }
                      return id as string;
                    })
                    .filter((str): str is string => str !== "");

                  return (
                    <div
                      key={row.id}
                      className="relative rounded-2xl border border-slate-800 bg-[#111827]/70 p-4 flex flex-col gap-3 hover:border-slate-700 transition-colors"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-2">
                            <Badge
                              variant="outline"
                              className={getClasseBadgeClass(`#${i + 1}`)}
                            >
                              #{i + 1}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={getClasseBadgeClass(
                                classeTypeLabelById[
                                  row.question.classeTypeId
                                ] ?? "",
                              )}
                            >
                              {classeTypeLabelById[row.question.classeTypeId] ??
                                "—"}
                            </Badge>
                            {getTypeBadge(row.type)}
                          </div>
                          <h3 className="text-white font-medium line-clamp-2">
                            {row.question.label}
                          </h3>
                        </div>
                        {isTeacher && (
                          <RowActions
                            actions={[
                              {
                                label: "Modifier",
                                onClick: () =>
                                  setDialog({ item: row, mode: "edit" }),
                              },
                              {
                                label: "Supprimer",
                                onClick: () => void handleDelete(row),
                                destructive: true,
                              },
                            ]}
                          />
                        )}
                      </div>

                      <div className="text-sm text-slate-400 flex-1 bg-slate-900/50 p-3 rounded-lg border border-slate-800/50">
                        <div className="flex items-center gap-2 mb-1 text-slate-500">
                          <FileText size={14} />
                          <span className="text-xs font-medium uppercase tracking-wider">
                            Contenu
                          </span>
                        </div>
                        <div className="line-clamp-4 whitespace-pre-wrap">
                          {row.contenu ? (
                            row.contenu
                          ) : (
                            <span className="italic text-slate-500">
                              Aucun contenu additionnel
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 text-xs text-slate-400 border-t border-slate-800/50 pt-3 mt-2">
                        <div className="flex items-center gap-2 justify-between">
                          <div className="flex items-center gap-1.5">
                            <Calendar size={14} className="text-slate-500" />
                            <span>
                              {row.date
                                ? new Date(row.date).toLocaleDateString("fr-FR")
                                : "—"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span
                              className={
                                row.note !== null
                                  ? "text-slate-300 font-medium bg-slate-800 px-2 py-0.5 rounded"
                                  : ""
                              }
                            >
                              Note: {row.note !== null ? `${row.note}/20` : "—"}
                            </span>
                          </div>
                        </div>
                        <div className="xflex items-start gap-1.5">
                          <div className="flex items-start gap-1.5 mb-1">
                            <Users
                              size={14}
                              className="text-slate-500 mt-[1px] shrink-0"
                            />{" "}
                            Participants
                          </div>
                          <ul className="flex flex-col gap-0.5 ml-1">
                            {participantsList.length > 0 ? (
                              participantsList.map((p, i) => (
                                <li key={i}>• {p}</li>
                              ))
                            ) : (
                              <li>—</li>
                            )}
                          </ul>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {dialog && isTeacher && (
        <ExposeTpFormDialog
          key={dialog.item?.id ?? "new"}
          item={dialog.item}
          mode={dialog.mode}
          classes={classes}
          sujets={sujets}
          notes={notes}
          enseignantInfo={enseignantInfo}
          socket={socket}
          allElevesLookup={eleveLookup}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            void load();
          }}
        />
      )}

      {sujetDialog && isTeacher && (
        <SujetFormDialog
          key={sujetDialog.item?.id ?? "new-sujet"}
          item={sujetDialog.item}
          mode={sujetDialog.mode}
          classeTypes={classeTypes}
          enseignantInfo={enseignantInfo}
          onClose={() => setSujetDialog(null)}
          onSaved={() => {
            setSujetDialog(null);
            void load();
          }}
        />
      )}

      {expoView && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setExpoView(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{expoView.label}</DialogTitle>
            </DialogHeader>
            <div className="space-y-2 text-xs text-slate-200">
              <p className="whitespace-pre-wrap text-slate-300">
                {expoView.expo || "Aucune réponse"}
              </p>
            </div>
            {expoView.expo && <SpeechPlayer text={expoView.expo} />}
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setExpoView(null)}>
                Fermer
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {launchPicker && isTeacher && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setLaunchPicker(null);
          }}
        >
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Lancer le sujet</DialogTitle>
              <DialogDescription className="line-clamp-3">
                {launchPicker.label}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => lancerSujetSeul(launchPicker, "EXPOS")}
                className="justify-start"
              >
                <Zap className="mr-2 h-4 w-4" />
                Lancer comme Exposé
              </Button>
              <Button
                variant="secondary"
                onClick={() => lancerSujetSeul(launchPicker, "TP")}
                className="justify-start"
              >
                <Zap className="mr-2 h-4 w-4" />
                Lancer comme TP
              </Button>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setLaunchPicker(null)}>
                Annuler
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Dialogue : lancer un lot de sujets (une période) */}
      {lotDialogOpen && isTeacher && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setLotDialogOpen(false);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Lancer un lot d'exposés / TP</DialogTitle>
              <DialogDescription>
                Tous les sujets de la période sélectionnée seront lancés aux
                élèves de la classe choisie.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label className="mb-2 block text-slate-300">Période</Label>
                <Select value={lotPeriode} onValueChange={setLotPeriode}>
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner une période" />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      ...new Set(
                        sujets
                          .map((s) => s.periode)
                          .filter((p): p is number => typeof p === "number"),
                      ),
                    ]
                      .sort((a, b) => a - b)
                      .map((p) => (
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
                <Label className="mb-2 block text-slate-300">Type</Label>
                <Select
                  value={lotType}
                  onValueChange={(v) => setLotType(v as "EXPOS" | "TP")}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner un type" />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPE_OPTIONS.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-2 block text-slate-300">Classe</Label>
                <Select
                  value={lotClasseTypeId}
                  onValueChange={setLotClasseTypeId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Toutes les classes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>Toutes les classes</SelectItem>
                    {classeTypes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.label}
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
                disabled={lotPeriode === NONE}
                onClick={() =>
                  void lancerLot({
                    periode: Number(lotPeriode),
                    type: lotType,
                    classeTypeId:
                      lotClasseTypeId === ALL ? null : lotClasseTypeId,
                  })
                }
              >
                <Zap className="mr-2 h-4 w-4" />
                Lancer le lot
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Suivi en direct des thèmes du lot : groupes ayant choisi */}
      {sujetsLotOpen && lotLance && (
        <SujetsLotDialog
          lot={lotLance}
          socket={socket}
          onClose={() => setSujetsLotOpen(false)}
        />
      )}

      {/* Récapitulatif des notes du lot en cours (total /20 par élève) */}
      {notesLotDialogOpen && lotLance && lotLance.periode != null && (
        <NotesLotDialog
          lot={lotLance}
          socket={socket}
          onClose={() => setNotesLotDialogOpen(false)}
        />
      )}

      {/* Bandeau fixe pendant un lancement d'exposé/TP (côté élève) */}
      {!isTeacher && eleveLaunch && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center">
          <div className="mt-2 flex items-center gap-2 rounded-full border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-1.5 text-xs font-medium text-[#67c7f5] shadow-lg">
            <Lock className="h-3.5 w-3.5" />
            {eleveLaunch.type === "TP" ? "TP" : "Exposé"} en cours — page en
            lecture seule
          </div>
        </div>
      )}

      {eleveDialog && !isTeacher && eleveLaunch && (
        <EleveExposeTpLotDialog
          key={
            eleveLaunch.lotId ??
            eleveLaunch.sujets.map((s) => s.sujetId).join(",")
          }
          lot={eleveLaunch}
          classeId={user?.classeId}
          socket={socket}
          user={user}
          onClose={() => {
            setEleveDialog(false);
            setEleveLaunch(null);
          }}
          onSaved={() => {
            setEleveDialog(false);
            setEleveLaunch(null);
            void load();
          }}
        />
      )}
      {sujetsPdfModalOpen && (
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
                  setSujetsPdfModalOpen(false);
                  setSujetsPdfUrl((prev: string | null) => {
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
            {sujetsPdfUrl && (
              <iframe
                src={sujetsPdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation Sujets"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SujetFormDialog({
  item,
  mode,
  classeTypes = [],
  enseignantInfo,
  onClose,
  onSaved,
}: {
  item: SujetExposeTp | null;
  mode: DialogMode;
  classeTypes: ClasseTypeRef[];
  enseignantInfo: {
    nom?: string;
    prenom?: string;
    sessionLabel?: string | null;
    sessionId?: string | null;
  } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = mode === "edit";
  const [label, setLabel] = useState(item?.label ?? "");
  const [classeTypeId, setClasseTypeId] = useState(item?.classeTypeId ?? NONE);
  const [date, setDate] = useState(
    item?.date ? new Date(item.date).toISOString().split("T")[0] : "",
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!label.trim()) {
      toast.error("Le label du sujet est requis.");
      return;
    }
    if (!classeTypeId || classeTypeId === NONE) {
      toast.error("Veuillez sélectionner un type de classe.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        label: label.trim(),
        classeTypeId,
        sessionId: enseignantInfo?.sessionId ?? null,
        date: date || null,
      };
      if (isEdit && item) {
        await api(`/api/sujet-expose-tp/${item.id}`, "PATCH", payload);
        toast.success("Sujet mis à jour.");
      } else {
        await api("/api/sujet-expose-tp", "POST", payload);
        toast.success("Sujet ajouté.");
      }
      onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Modifier le sujet" : "Nouveau sujet d'exposé / TP"}
          </DialogTitle>
          <DialogDescription>
            Un sujet peut être réutilisé pour plusieurs exposés ou TP.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="mb-2 block text-slate-300">Sujet</Label>
            <VoiceTextarea
              value={label}
              onValueChange={(v) => setLabel(v)}
              placeholder="Sujet de l'exposé / TP..."
              rows={2}
            />
          </div>

          <div>
            <Label className="mb-2 block text-slate-300">Type de classe</Label>
            <Select value={classeTypeId} onValueChange={setClasseTypeId}>
              <SelectTrigger>
                <SelectValue placeholder="Sélectionner un type de classe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>—</SelectItem>
                {classeTypes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="mb-2 block text-slate-300">Date</Label>
            <VoiceInput
              type="date"
              value={date}
              onValueChange={(v) => setDate(v)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting
              ? "Enregistrement…"
              : isEdit
                ? "Enregistrer"
                : "Ajouter"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Modale de lot (côté élève) : tous les sujets d'exposés/TP de la période
 * lancée, avec les productions déjà faites pré-remplies. L'envoi est groupé :
 * le serveur enregistre chaque contenu dans ExposeTp et calcule la note du
 * lot (somme sur 20).
 */

/**
 * Modale de lot côté élève : l'élève choisit UN sujet parmi ceux du lot
 * (les autres sont masqués), indique son groupe (les numéros des membres,
 * car c'est un travail de groupe) et rédige sa production. Le serveur
 * enregistre ExposeTp + une note collective (tnET + periode + numeros).
 */
type EleveRef = { id: string; firstname: string; numero: string };

/**
 * Modale de lot côté élève :
 *  1. l'élève choisit UN sujet parmi ceux du lot — un sujet déjà pris par un
 *     autre groupe n'est plus proposé, et le choix est définitif ;
 *  2. il insère les numéros des membres de son groupe (travail de groupe) ;
 *  3. il rédige sa production.
 * À l'envoi, le serveur enregistre ExposeTp puis calcule la note du lot avec
 * le détecteur intelligent (similarité, comme examens / exercices) et
 * l'insère dans Note (tnET + periode, note collective avec numeros).
 */
function EleveExposeTpLotDialog({
  lot,
  classeId,
  socket,
  user,
  onClose,
  onSaved,
}: {
  lot: LotEleve;
  classeId?: string | null;
  socket?: Socket | null;
  user?: {
    id?: string;
    name?: string;
    numero?: string | null;
    firstname?: string | null;
    classeId?: string | null;
  } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Sujet choisi (définitif) + thèmes déjà pris par d'autres groupes
  const [choisi, setChoisi] = useState<string | null>(null);
  const [pris, setPris] = useState<Set<string>>(new Set());
  const [contenu, setContenu] = useState("");
  // Numéros des membres du groupe (insérés via un select)
  const [numeros, setNumeros] = useState<string[]>(user?.id ? [user.id] : []);
  const [eleves, setEleves] = useState<EleveRef[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // True tant que les thèmes déjà pris ne sont pas connus : on ne peut
  // alors pas choisir de thème (rafraîchissement de la page).
  const [chargement, setChargement] = useState(true);
  // Sujet actuellement choisi (lu dans les callbacks socket)
  const choisiRef = useRef<string | null>(null);

  const sujetChoisi = lot.sujets.find((s) => s.sujetId === choisi) ?? null;
  // Garde la valeur courante pour les callbacks socket
  choisiRef.current = choisi;

  // Thèmes déjà pris (base) + production déjà envoyée par ce groupe.
  // Rejoué à chaque mise à jour temps réel : la modale reflète toujours la
  // base, donc un thème libéré par le prof fait revenir la modale à son état
  // initial (liste des thèmes libres).
  const charger = useCallback(async () => {
    try {
      const ids = lot.sujets.map((s) => s.sujetId).join(",");
      const data = await getJson<{
        miens?: {
          questionId: string;
          type: string;
          contenu: string;
          numeros?: string[];
        }[];
        prisParLot?: string[];
      }>(
        `/api/eleves/me/expose-tp?type=${encodeURIComponent(lot.type)}&sujetIds=${encodeURIComponent(ids)}`,
        {},
      );
      setPris(new Set(data.prisParLot ?? []));
      const mienne = (data.miens ?? []).find((r) => r.questionId);
      if (mienne) {
        // Production déjà envoyée par ce groupe : choix et contenu figés
        setChoisi(mienne.questionId);
        setContenu(mienne.contenu ?? "");
        if (mienne.numeros && mienne.numeros.length > 0) {
          setNumeros(mienne.numeros.map(String));
        }
      } else {
        // Aucun thème réservé par ce groupe : état initial
        setChoisi(null);
        setContenu("");
        setNumeros(user?.id ? [user.id] : []);
      }
    } catch {
      // ignore
    } finally {
      setChargement(false);
    }
  }, [lot.sujets, lot.type, user?.id]);

  useEffect(() => {
    void charger();
  }, [charger]);

  // Temps réel : un autre groupe prend un thème, ou le prof en libère un
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const duLot = (data: { lotId?: string }) =>
      !lot.lotId || !data?.lotId || data.lotId === lot.lotId;

    // Un thème devient pris : on le grise immédiatement
    const handlePris = (data: { lotId?: string; sujetId?: string }) => {
      if (!data?.sujetId || !duLot(data)) return;
      setPris((prev) => new Set([...prev, data.sujetId as string]));
    };

    // Le prof libère un thème : on relit la base. Si c'était le nôtre, la
    // modale revient à l'état initial (liste des thèmes libres).
    const handleLibere = (data: { lotId?: string; sujetId?: string }) => {
      if (!data?.sujetId || !duLot(data)) return;
      void charger().then(() => {
        if (choisiRef.current === data.sujetId) {
          toast.info("Votre thème a été libéré par l'enseignant.", {
            description: "Choisissez un autre sujet.",
          });
        }
      });
    };

    s.on("sujet-expose-tp-pris", handlePris);
    s.on("sujet-expose-tp-libere", handleLibere);
    return () => {
      s.off("sujet-expose-tp-pris", handlePris);
      s.off("sujet-expose-tp-libere", handleLibere);
    };
  }, [socket, lot.lotId, charger]);

  // Élèves de la classe : sélection des membres du groupe par numéro
  useEffect(() => {
    if (!classeId) {
      setEleves([]);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/eleves?classeId=${classeId}`, {
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!alive) return;
        setEleves(
          data
            .map(
              (e: {
                id: string;
                firstname: string | null;
                numero: string | null;
              }) => ({
                id: e.id,
                firstname: e.firstname ?? "",
                numero: e.numero ?? "",
              }),
            )
            .filter(
              (e: { id: string; firstname: string; numero: string }) =>
                e.firstname !== "" && e.numero !== "",
            ),
        );
      } catch {
        if (alive) setEleves([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [classeId]);

  const toggleNumero = (eleveId: string) =>
    setNumeros((prev) =>
      prev.includes(eleveId)
        ? prev.filter((id) => id !== eleveId)
        : [...prev, eleveId],
    );

  // Thèmes encore disponibles : ceux du lot non pris par un autre groupe
  // (le sien reste affiché, mais figé).
  const disponibles = lot.sujets.filter(
    (s) => !pris.has(s.sujetId) || s.sujetId === choisi,
  );

  // Réservation du sujet : enregistrée immédiatement, donc le choix
  // survit à un rafraîchissement et devient indisponible pour les autres.
  const [reservant, setReservant] = useState(false);
  async function choisirSujet(sujetId: string) {
    setReservant(true);
    try {
      const res = await fetch("/api/eleves/me/expose-tp/lot/choisir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          type: lot.type,
          lotId: lot.lotId,
          sujetId,
        }),
      });
      if (res.status === 409) {
        const data = await res.json().catch(() => ({}));
        toast.error(
          (data as { error?: string }).error ??
            "Ce sujet vient d'être choisi par un autre groupe.",
        );
        setPris((prev) => new Set([...prev, sujetId]));
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          (data as { error?: string }).error ?? "Échec de la sélection",
        );
      }
      setChoisi(sujetId);
      // Les autres groupes ne pourront plus choisir ce sujet
      const s = socket;
      if (s?.connected) {
        s.emit("sujet-expose-tp-choisi", { lotId: lot.lotId, sujetId });
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setReservant(false);
    }
  }

  // Envoi : un sujet, le groupe (numéros) et la production. Le serveur
  // enregistre ExposeTp puis calcule la note via le détecteur intelligent.
  async function handleSubmit() {
    if (!choisi) {
      toast.error("Choisissez un sujet.");
      return;
    }
    if (numeros.length === 0) {
      toast.error("Insérez les numéros des membres du groupe.");
      return;
    }
    if (!contenu.trim()) {
      toast.error("Saisissez votre production.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/eleves/me/expose-tp/lot/reponse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          type: lot.type,
          periode: lot.periode,
          lotId: lot.lotId,
          sujetId: choisi,
          numeros,
          contenu: contenu.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          (data as { error?: string }).error ?? "Échec de l'envoi",
        );
      }
      const result = (await res.json()) as { total: number };

      // Le thème est pris : les autres groupes ne pourront plus le choisir
      const s = socket;
      if (s?.connected) {
        s.emit("sujet-expose-tp-choisi", {
          lotId: lot.lotId,
          sujetId: choisi,
        });
      }

      toast.success("Exposé / TP envoyé.", {
        description: `Note obtenue : ${result.total} / 20 — groupe de ${numeros.length} membre(s)`,
        duration: 6000,
      });
      onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={() => {
        // Lot en cours : la modale ne se ferme pas
      }}
    >
      <DialogContent
        className="custom-doalog-70"
        showCloseButton={false}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            Exposés / TP — {lot.type === "TP" ? "TP" : "Exposés"} · période{" "}
            {lot.periode ?? "—"}
          </DialogTitle>
          <Badge
            variant="outline"
            className="mt-1 border-[#0072CE]/40 text-[#67c7f5]"
          >
            <Zap className="mr-1 h-3 w-3" />
            Lancé par l'enseignant
          </Badge>
          <DialogDescription>
            {lot.sujets.length} sujets proposés — choisissez-en un, insérez les
            numéros de votre groupe, puis rédigez votre production.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          {!sujetChoisi ? (
            /* Étape 1 : choisir un sujet parmi ceux encore disponibles */
            chargement ? (
              <div className="flex h-40 items-center justify-center">
                <LoadingSpinner
                  className="h-24 w-full"
                  label="Vérification des sujets disponibles…"
                />
              </div>
            ) : (
              <>
                <Label className="mb-2 block text-slate-300">
                  1. Choisissez un sujet
                </Label>
                {disponibles.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-400">
                    Tous les sujets de ce lot ont déjà été choisis.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {disponibles.map((sujet) => (
                      <button
                        key={sujet.sujetId}
                        type="button"
                        onClick={() => void choisirSujet(sujet.sujetId)}
                        disabled={reservant}
                        className="w-full rounded-lg border border-slate-800 bg-slate-900/40 p-3 text-left transition-colors hover:border-[#0072CE]"
                      >
                        <div className="mb-1 flex items-center gap-2">
                          {sujet.periode != null && (
                            <Badge
                              variant="outline"
                              className="border-indigo-500/20 bg-indigo-500/10 text-indigo-300"
                            >
                              P{sujet.periode}
                            </Badge>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap text-sm text-white">
                          {sujet.label ?? sujet.sujetId}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
                {pris.size > 0 && (
                  <p className="text-[11px] text-slate-500">
                    {pris.size} sujet(s) déjà choisi(s) par d'autres groupes.
                  </p>
                )}
              </>
            )
          ) : (
            <>
              {/* Sujet retenu : choix définitif, les autres sont masqués */}
              <div className="rounded-lg border border-[#0072CE]/40 bg-[#0f172a]/60 p-3">
                <div className="mb-1 flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className="border-indigo-500/20 bg-indigo-500/10 text-indigo-300"
                  >
                    P{sujetChoisi.periode ?? lot.periode ?? "—"}
                  </Badge>
                  <span className="text-xs text-slate-400">
                    Sujet choisi (définitif) — les {lot.sujets.length - 1}{" "}
                    autres ne sont plus disponibles
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-white">
                  {sujetChoisi.label ?? sujetChoisi.sujetId}
                </p>
              </div>

              {/* 2. Numéros des membres du groupe (select) */}
              <div>
                <Label className="mb-2 block text-slate-300">
                  2. Numéros du groupe
                </Label>
                <Select
                  value=""
                  onValueChange={toggleNumero}
                  disabled={eleves.length === 0}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Sélectionner un élève (numéro)…" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60 overflow-y-auto">
                    {eleves.length === 0 ? (
                      <SelectItem value={NONE} disabled>
                        Aucun élève trouvé pour cette classe
                      </SelectItem>
                    ) : (
                      eleves.map((eleve) => (
                        <SelectItem key={eleve.id} value={eleve.id}>
                          N° {eleve.numero} — {eleve.firstname}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <div className="mt-2 flex flex-wrap gap-2">
                  {numeros.map((id) => {
                    const eleve = eleves.find((e) => e.id === id);
                    // Fallback pour l'élève connecté : si la liste n'est pas encore chargée,
                    // on utilise les infos transmises via user (numero + firstname/name)
                    const isCurrentUser = user?.id && id === user.id;
                    const displayLabel = eleve
                      ? `N° ${eleve.numero} — ${eleve.firstname}`
                      : isCurrentUser &&
                          (user.numero || user.firstname || user.name)
                        ? `N° ${user.numero ?? "—"} — ${user.firstname ?? user.name ?? "—"}`
                        : id;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 rounded-md bg-[#0072CE] px-2 py-1 text-sm text-white"
                      >
                        {displayLabel}
                        <X
                          size={12}
                          className="cursor-pointer"
                          onClick={() => toggleNumero(id)}
                        />
                      </span>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {numeros.length} membre(s) dans le groupe
                </p>
              </div>

              {/* 3. Production du groupe */}
              <div>
                <Label className="mb-2 block text-slate-300">
                  3. Votre production
                </Label>
                <VoiceTextarea
                  value={contenu}
                  onValueChange={(v) => setContenu(v)}
                  placeholder="Votre exposé / TP…"
                  rows={10}
                />
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <span className="mr-auto text-xs text-slate-400">
            {sujetChoisi
              ? `${numeros.length} membre(s) · ${contenu.trim().length} car.`
              : "Choisissez un sujet pour continuer"}
          </span>
          <Button
            onClick={handleSubmit}
            disabled={
              submitting || !choisi || numeros.length === 0 || !contenu.trim()
            }
          >
            {submitting ? "Envoi…" : "Envoyer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type NoteLotRow = {
  eleveId: string;
  firstname: string;
  numero: string;
  classeLabel: string;
  nET: number | null;
  // Note de groupe (travail de groupe) : membres et libellé
  groupe?: string[];
  groupeLabel?: string;
};

/**
 * Récapitulatif des notes d'un lot d'exposés/TP : la note totale (/20) de
 * chaque élève, calculée automatiquement à l'envoi du lot (somme des scores,
 * ramenée sur 20).
 */
function NotesLotDialog({
  lot,
  socket,
  onClose,
}: {
  lot: LotExposeTp;
  socket?: Socket | null;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<NoteLotRow[]>([]);
  const [loading, setLoading] = useState(true);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/notes?typeNote=tnET&periode=${encodeURIComponent(String(lot.periode ?? ""))}`,
        { credentials: "include" },
      );
      const data = res.ok
        ? ((
            (await res.json()) as {
              notes?: {
                eleveId: string | null;
                nET: number | null;
                periode: number | null;
                eleve: {
                  id: string;
                  firstname: string;
                  numero: string | null;
                  classe: { label: string } | null;
                } | null;
                numeros?: unknown;
              }[];
            }
          ).notes ?? [])
        : [];
      setRows(
        data
          .filter((n) => n.periode === lot.periode)
          .map((n) => {
            // Note de groupe : eleveId null, membres dans numeros
            const membres = Array.isArray(n.numeros)
              ? n.numeros.map((v) => String(v))
              : [];
            if (!n.eleve) {
              return {
                eleveId: membres[0] ?? "",
                firstname: "Groupe",
                numero: "",
                classeLabel: "—",
                nET: n.nET,
                groupe: membres,
              };
            }
            return {
              eleveId: n.eleveId ?? n.eleve.id,
              firstname: n.eleve.firstname,
              numero: n.eleve.numero ?? "",
              classeLabel: n.eleve.classe?.label ?? "—",
              nET: n.nET,
              groupe: membres.length > 0 ? membres : undefined,
            };
          })
          .sort((a, b) => (b.nET ?? -1) - (a.nET ?? -1)),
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

  // Rafraîchissement quand un élève envoie ses productions
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handle = () => void charger();
    s.on("expose-tp-reponse-soumise", handle);
    return () => {
      s.off("expose-tp-reponse-soumise", handle);
    };
  }, [socket, charger]);

  const moyenne =
    rows.length > 0 && rows.some((r) => r.nET !== null)
      ? Math.round(
          (rows
            .map((r) => r.nET)
            .filter((v): v is number => v !== null)
            .reduce((a, b) => a + b, 0) /
            rows.filter((r) => r.nET !== null).length) *
            100,
        ) / 100
      : null;

  return (
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Notes du lot — {lot.libelle}</DialogTitle>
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
                  r.nET === null
                    ? "text-slate-600"
                    : r.nET >= 10
                      ? "text-emerald-300"
                      : "text-red-400"
                }`}
              >
                {r.nET !== null ? `${r.nET} / 20` : "—"}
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

/**
 * Modale de suivi d'un lot d'exposés/TP (côté enseignant) : affiche les
 * thèmes lancés et, pour chacun, le groupe qui l'a choisi (prénom et numéro
 * de chaque membre). Se met à jour en direct quand un élève choisit ou
 * envoie sa production.
 */
function SujetsLotDialog({
  lot,
  socket,
  onClose,
}: {
  lot: LotExposeTp;
  socket?: Socket | null;
  onClose: () => void;
}) {
  // sujetId -> membres du groupe (ids)
  const [groupes, setGroupes] = useState<Record<string, string[]>>({});
  const [rowsSujet, setRowsSujet] = useState<Record<string, string[]>>({});
  // Thème en attente de confirmation de libération
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // Noms des membres par thème (résolus par l'API : prénom + numéro)
  const [loading, setLoading] = useState(true);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const ids = lot.sujets.map((s) => s.sujetId).join(",");
      const data = await getJson<
        {
          id: string;
          questionId: string;
          contenu: string;
          numeros?: string[];
          membres?: { id: string; prenom: string; numero: string }[];
        }[]
      >(
        `/api/expose-tp?type=${encodeURIComponent(lot.type)}&sujetIds=${encodeURIComponent(ids)}`,
        [],
      );
      const map: Record<string, string[]> = {};
      const rowsParSujet: Record<string, string[]> = {};
      for (const row of data) {
        // L'API résout les numeros en prénom + numéro ; on retombe sur les
        // ids bruts si un membre n'a pas été trouvé.
        const membres = (row.membres ?? []).map(
          (m) => `${m.prenom} — N° ${m.numero}`,
        );
        if (membres.length === 0) {
          const bruts = Array.isArray(row.numeros)
            ? row.numeros.map((n) => String(n))
            : [];
          if (bruts.length === 0) continue;
          map[row.questionId] = [
            ...new Set([...(map[row.questionId] ?? []), ...bruts]),
          ];
        } else {
          map[row.questionId] = [
            ...new Set([...(map[row.questionId] ?? []), ...membres]),
          ];
        }
        rowsParSujet[row.questionId] = [
          ...new Set([...(rowsParSujet[row.questionId] ?? []), row.id]),
        ];
      }
      setGroupes(map);
      setRowsSujet(rowsParSujet);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [lot.sujets, lot.type]);

  useEffect(() => {
    void charger();
  }, [charger]);

  // Mise à jour en direct : un groupe choisit un sujet ou envoie sa production
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handle = (data: { lotId?: string; sujetId?: string }) => {
      if (lot.lotId && data?.lotId && data.lotId !== lot.lotId) return;
      void charger();
    };
    s.on("expose-tp-sujet-choisi", handle);
    s.on("expose-tp-reponse-soumise", handle);
    return () => {
      s.off("expose-tp-sujet-choisi", handle);
      s.off("expose-tp-reponse-soumise", handle);
    };
  }, [socket, charger, lot.lotId]);

  // Libère un thème : le choix du groupe est supprimé et le thème
  // redevient disponible pour les autres élèves (temps réel).
  async function liberer(sujetId: string) {
    setConfirmId(null);
    const ids = rowsSujet[sujetId] ?? [];
    if (ids.length === 0) return;
    try {
      for (const id of ids) {
        const res = await fetch(`/api/expose-tp/${id}`, {
          method: "DELETE",
          credentials: "include",
        });
        if (!res.ok) {
          throw new Error(`Échec de la suppression (${res.status})`);
        }
      }
      const s = socket;
      if (s?.connected) {
        s.emit("sujet-expose-tp-libere", { lotId: lot.lotId, sujetId });
      }
      toast.success("Thème libéré.");
      void charger();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const nbChoisis = lot.sujets.filter((s) => groupes[s.sujetId]).length;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Thèmes du lot — {lot.libelle}</DialogTitle>
          <DialogDescription>
            {nbChoisis} / {lot.sujets.length} sujet(s) choisi(s) — le groupe qui
            a choisi chaque thème s'affiche en direct.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <LoadingSpinner className="h-40 w-full" label="Chargement…" />
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto">
            {lot.sujets.map((sujet) => {
              const membres = groupes[sujet.sujetId] ?? [];
              return (
                <div
                  key={sujet.sujetId}
                  className="rounded-lg border border-slate-800 bg-slate-900/40 p-3"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className="border-indigo-500/20 bg-indigo-500/10 text-indigo-300"
                    >
                      P{sujet.periode ?? lot.periode ?? "—"}
                    </Badge>
                    {membres.length > 0 ? (
                      <Badge className="bg-emerald-500/10 text-emerald-300">
                        Choisi — {membres.length} membre(s)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-slate-500">
                        Disponible
                      </Badge>
                    )}
                    {/* Libération d'un thème : Trash2 puis le groupe
                        Confirmer (CheckCircle) / Annuler (X) */}
                    {membres.length > 0 &&
                      (confirmId === sujet.sujetId ? (
                        <div className="ml-auto flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/5 px-2 py-1">
                          <span className="mr-1 text-[11px] text-red-300">
                            Libérer ?
                          </span>
                          <Tooltip content="Confirmer la libération">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 text-[#34d399] hover:text-[#6ee7b7]"
                              onClick={() => void liberer(sujet.sujetId)}
                              aria-label="Confirmer la libération"
                            >
                              <CheckCircle className="h-4 w-4" />
                            </Button>
                          </Tooltip>
                          <Tooltip content="Annuler la libération">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 text-slate-400 hover:text-slate-200"
                              onClick={() => setConfirmId(null)}
                              aria-label="Annuler la libération"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </Tooltip>
                        </div>
                      ) : (
                        <Tooltip content="Libérer ce thème" className="ml-auto">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-red-500 hover:text-red-400"
                            onClick={() => setConfirmId(sujet.sujetId)}
                            aria-label="Libérer ce thème"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </Tooltip>
                      ))}
                  </div>
                  <p className="mb-2 whitespace-pre-wrap text-sm text-white">
                    {sujet.label ?? sujet.sujetId}
                  </p>

                  {/* Groupe ayant choisi ce thème */}
                  <div className="border-t border-slate-800/60 pt-2">
                    {membres.length === 0 ? (
                      <p className="text-xs italic text-slate-500">
                        Aucun groupe pour l'instant
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {membres.map((membre) => (
                          <span
                            key={membre}
                            className="inline-flex items-center gap-1 rounded-md bg-[#0072CE]/15 px-2 py-1 text-xs text-[#9fd8ff]"
                          >
                            {membre}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ExposeTpFormDialog({
  item,
  mode,
  classes = [],
  sujets = [],
  notes = [],
  enseignantInfo,
  socket,
  allElevesLookup,
  onClose,
  onSaved,
}: {
  item: ExposeTp | null;
  mode: DialogMode;
  classes: ClasseRef[];
  sujets: SujetExposeTp[];
  notes: NoteRef[];
  enseignantInfo: {
    nom?: string;
    prenom?: string;
    sessionLabel?: string | null;
    sessionId?: string | null;
  } | null;
  socket?: Socket | null;
  allElevesLookup?: Record<string, { prenom: string; numero: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = mode === "edit";
  const socketRef = useRef<Socket | null | undefined>(socket);
  socketRef.current = socket;
  const [questionId, setQuestionId] = useState<string>(item?.questionId ?? "");
  const [numeros, setNumeros] = useState<string[]>(
    Array.isArray(item?.numeros) ? item.numeros.map(String) : [],
  );
  // En édition, on pré-sélectionne une classe correspondant au classeType du sujet
  const initialClasseId = useMemo(() => {
    if (!isEdit || !item) return NONE;
    const match = classes.find(
      (c) => c.classeTypeId && c.classeTypeId === item.question.classeTypeId,
    );
    return match?.id ?? NONE;
  }, [isEdit, item, classes]);
  const [classeId, setClasseId] = useState(initialClasseId);
  const [type, setType] = useState<(typeof TYPE_OPTIONS)[number]["value"]>(
    item?.type ?? "EXPOS",
  );
  const [note, setNote] = useState(
    item?.note !== null && item?.note !== undefined ? String(item.note) : "",
  );
  const [savingNote, setSavingNote] = useState(false);

  // En édition : charger la note tnET déjà enregistrée pour cet exposé
  useEffect(() => {
    if (!isEdit || !item?.id) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/notes?exposeTpId=${encodeURIComponent(item.id)}`,
          { credentials: "include" },
        );
        if (!res.ok || !alive) return;
        const data = (await res.json()) as { nET: number | null }[];
        const existante = data.find(
          (n) => n.nET !== null && n.nET !== undefined,
        );
        if (existante && alive) setNote(String(existante.nET));
      } catch {
        // silencieux : on garde la valeur du champ ExposeTp.note
      }
    })();
    return () => {
      alive = false;
    };
  }, [isEdit, item?.id]);

  const [date, setDate] = useState(
    item?.date ? new Date(item.date).toISOString().split("T")[0] : "",
  );
  const [eleves, setEleves] = useState<
    { id: string; firstname: string; numero: string; classeId: string }[]
  >([]);
  const eleveLookup = useMemo(() => {
    const lookup: Record<string, string> = {};
    for (const eleve of eleves) {
      if (eleve.firstname && eleve.numero) {
        lookup[eleve.id] = eleve.firstname + " - " + eleve.numero;
      }
    }
    return lookup;
  }, [eleves]);

  // Repli : élèves de toutes les classes du prof — les participants peuvent
  // appartenir à une autre classe du même classeType que celle sélectionnée
  const allElevesLookupMap = useMemo(() => {
    const lookup: Record<string, string> = {};
    for (const [id, info] of Object.entries(allElevesLookup ?? {})) {
      if (info.prenom || info.numero) {
        lookup[id] = `${info.prenom} - ${info.numero}`;
      }
    }
    return lookup;
  }, [allElevesLookup]);
  const [submitting, setSubmitting] = useState(false);

  // classeTypeId dérivé de la classe sélectionnée
  const classeTypeId = useMemo(() => {
    const classe = classes.find((c) => c.id === classeId);
    return classe?.classeTypeId ?? null;
  }, [classes, classeId]);

  // Sujets filtrés par classeType et date, rechargés quand les filtres changent
  const [filteredSujets, setFilteredSujets] = useState<
    { id: string; label: string }[]
  >([]);
  const [sujetsLoading, setSujetsLoading] = useState(false);

  useEffect(() => {
    if (!classeTypeId) {
      setFilteredSujets([]);
      return;
    }
    let alive = true;
    (async () => {
      setSujetsLoading(true);
      const params = new URLSearchParams();
      params.set("classeTypeId", classeTypeId);
      if (date) params.set("date", date);
      const data = await getJson<{ items: { id: string; label: string }[] }>(
        `/api/sujet-expose-tp?${params.toString()}`,
        { items: [] },
      );
      if (!alive) return;
      const items = Array.isArray(data.items) ? data.items : [];
      setFilteredSujets(items);
      setQuestionId((prev) => (items.some((s) => s.id === prev) ? prev : ""));
      setSujetsLoading(false);
    })();
    return () => {
      alive = false;
    };
    // Le type déclenche un rafraîchissement de la liste
  }, [classeTypeId, date, type]);

  // Récupère tous les élèves du prof (triés ensuite selon la classe choisie)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/eleves", { credentials: "include" });
        if (!res.ok) return;
        const data = await res.json();
        if (!alive) return;
        setEleves(
          data
            .map(
              (eleve: {
                id: string;
                firstname: string | null;
                numero: string | null;
                classeId: string | null;
              }) => ({
                id: eleve.id,
                firstname: eleve.firstname ?? "",
                numero: eleve.numero ?? "",
                classeId: eleve.classeId ?? "",
              }),
            )
            .filter(
              (eleve: {
                id: string;
                firstname: string;
                numero: string;
                classeId: string;
              }) => eleve.firstname !== "" && eleve.numero !== "",
            ),
        );
      } catch (err) {
        console.error("Error fetching eleves:", err);
        if (alive) setEleves([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Libellés de classes (pour repérer les élèves des autres classes)
  const classeLabelMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of classes) {
      m[c.id] = c.label;
    }
    return m;
  }, [classes]);

  // Tri : élèves de la classe sélectionnée d'abord, puis les autres (par n° puis prénom)
  const elevesTries = useMemo(() => {
    const classeActive = classeId && classeId !== NONE ? classeId : null;
    const collator = new Intl.Collator("fr");
    return [...eleves].sort((a, b) => {
      const aSel = classeActive && a.classeId === classeActive ? 0 : 1;
      const bSel = classeActive && b.classeId === classeActive ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
      const byNumero = collator.compare(a.numero, b.numero);
      if (byNumero !== 0) return byNumero;
      return collator.compare(a.firstname, b.firstname);
    });
  }, [eleves, classeId]);

  const addNumero = (eleveId: string) => {
    setNumeros((prev) => {
      // Avoid duplicates
      if (!prev.includes(eleveId)) {
        return [...prev, eleveId];
      }
      return prev;
    });
  };
  const removeNumero = (idx: number) => {
    setNumeros((prev) => prev.filter((_, i) => i !== idx));
  };

  // Enregistre la note de l'exposé/TP comme Note (typeNote tnET, note nET,
  // élèves concernés dans numeros)
  const enregistrerNoteET = async (id: string) => {
    setSavingNote(true);
    try {
      const res = await fetch("/api/notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          typeNote: "tnET",
          exposeTpId: id,
          numeros,
          note: note.trim(),
          date,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Erreur lors de l'enregistrement");
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingNote(false);
    }
  };

  async function handleSubmit() {
    if (!classeId || classeId === NONE) {
      toast.error("Veuillez sélectionner une classe.");
      return;
    }
    if (!questionId) {
      toast.error("Veuillez sélectionner un sujet.");
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        questionId,
        numeros: numeros.map((n) => n.trim()).filter(Boolean),
        classeId,
        classeTypeId: classeTypeId || undefined,
        type,
        note: note === NONE ? null : Number(note),
        date: date || null,
        sessionId: enseignantInfo?.sessionId ?? null,
      };
      let savedId: string | null = null;
      if (isEdit && item) {
        await api(`/api/expose-tp/${item.id}`, "PATCH", payload);
        socketRef.current?.emit("expose-tp-updated", { id: item.id });
        savedId = item.id;
        toast.success("Élément mis à jour.");
      } else {
        const created = await api<{ id?: string }>(
          "/api/expose-tp",
          "POST",
          payload,
        );
        socketRef.current?.emit("expose-tp-updated", {
          id: created?.id ?? null,
        });
        savedId = created?.id ?? null;
        toast.success("Élément ajouté.");
      }

      // Note de l'exposé/TP (tnET) avec la liste des participants
      if (savedId) {
        await enregistrerNoteET(savedId);
      }
      onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Modifier" : "Nouvel exposé / TP"}
          </DialogTitle>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          <div className="flex items-center gap-2 w-full">
            <div className="w-full">
              <Label className="mb-2 block text-slate-300">Type</Label>
              <Select
                value={type}
                onValueChange={(v) => setType(v as typeof type)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un type" />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_OPTIONS.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full">
              <Label className="mb-2 block text-slate-300">Classe</Label>
              <Select value={classeId} onValueChange={setClasseId}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner une classe" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>—</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full">
              <Label className="mb-2 block text-slate-300">Date</Label>
              <VoiceInput
                type="date"
                value={date}
                onValueChange={(v) => setDate(v)}
              />
            </div>
          </div>

          <div>
            <Label className="mb-2 block text-slate-300">Sujet</Label>
            <Select
              value={questionId}
              onValueChange={setQuestionId}
              disabled={sujetsLoading || filteredSujets.length === 0}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    sujetsLoading
                      ? "Chargement des sujets..."
                      : filteredSujets.length === 0
                        ? "Aucun sujet pour cette classe et cette date"
                        : "Sélectionner un sujet..."
                  }
                />
              </SelectTrigger>
              <SelectContent className="max-h-60 overflow-y-auto">
                {filteredSujets.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="mb-2 block text-slate-300">
              Numéros des participants
            </Label>
            <div className="space-y-2">
              <div className="relative">
                <Select
                  value=""
                  onValueChange={addNumero}
                  disabled={elevesTries.length === 0}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Sélectionner un élève..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60 overflow-y-auto">
                    {elevesTries.length === 0 ? (
                      <SelectItem value={NONE} disabled>
                        Chargement des élèves...
                      </SelectItem>
                    ) : (
                      elevesTries.map((eleve) => {
                        const autreClasse =
                          classeId &&
                          classeId !== NONE &&
                          eleve.classeId !== classeId
                            ? classeLabelMap[eleve.classeId]
                            : null;
                        return (
                          <SelectItem key={eleve.id} value={eleve.id}>
                            {eleve.firstname} - {eleve.numero}
                            {autreClasse ? ` (${autreClasse})` : ""}
                          </SelectItem>
                        );
                      })
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-x-2 flex-wrap">
                {numeros.map((numId, idx) => {
                  const numero =
                    eleveLookup[numId] ?? allElevesLookupMap[numId] ?? numId;
                  return (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2 py-1 mt-1 bg-slate-700/50 rounded text-sm"
                    >
                      <span className="text-slate-300">{numero}</span>
                      <X
                        size={12}
                        onClick={() => removeNumero(idx)}
                        className="cursor-pointer text-red-400 hover:text-red-300"
                      />
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mb-2">
            <Label className="mb-2 block text-slate-300">
              Note associée (sur 20)
            </Label>
            <VoiceInput
              type="number"
              min="0"
              max="20"
              step="0.1"
              value={note === NONE ? "" : note}
              onValueChange={(v) => {
                const value = v;
                if (value === "" || !isNaN(Number(value))) {
                  setNote(value === "" ? NONE : value);
                }
                // Ignore invalid input
              }}
              placeholder="Ex: 15.5"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting
              ? "Enregistrement…"
              : isEdit
                ? "Enregistrer"
                : "Ajouter"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
