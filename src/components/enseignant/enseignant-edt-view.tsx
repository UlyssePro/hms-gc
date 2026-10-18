"use client";

import { Fragment, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ExportPdfButton } from "@/components/ui/export-pdf-button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { FileText, FileUp, ClipboardCheck } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EdtPrimitifModal } from "@/components/enseignant/edt-primitif-modal";
import { convertDayToLetter } from "@/lib/fpj.utils";
import { getClasseColorRgb } from "@/lib/badge-colors";
import { getSignatureRandomization } from "@/lib/signature-randomization";
import {
  couleurMatiere,
  creneauxParSection,
  libelleHoraire,
  type HoraireLike,
} from "@/lib/edt";
import {
  CoursDialog,
  type CoursEdt,
  type EnseignantRef,
} from "@/components/admin/edt-cours-dialog";
import { useEnseignantNav } from "./enseignant-shell";
import HeadCardPage from "../HeadCardPage";
import { CalendrierScolaire } from "@/lib/calendrier";

function parseLocalDate(value: string | Date): Date {
  const raw = value instanceof Date ? value.toISOString() : value;
  const dateStr = raw.slice(0, 10);
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function semaineAujourdhuiEdt(
  semaines: Array<{ id: string; debut: string | Date; fin: string | Date }>,
  fallbackId?: string | null,
): string | null {
  const now = new Date();
  const nowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const semaine of semaines) {
    if (
      nowDate >= parseLocalDate(semaine.debut) &&
      nowDate <= parseLocalDate(semaine.fin)
    ) {
      return semaine.id;
    }
  }
  const avant = semaines.filter((s) => parseLocalDate(s.debut) <= nowDate);
  if (avant.length > 0) return avant[avant.length - 1].id;
  return fallbackId ?? null;
}

function nombreEnLettres(nombre: number): string {
  if (nombre === 0) return "zéro";
  if (nombre > 999) return String(nombre);
  const unite = [
    "",
    "un",
    "deux",
    "trois",
    "quatre",
    "cinq",
    "six",
    "sept",
    "huit",
    "neuf",
    "dix",
    "onze",
    "douze",
    "treize",
    "quatorze",
    "quinze",
    "seize",
    "dix-sept",
    "dix-huit",
    "dix-neuf",
  ];
  const dizaine = [
    "",
    "",
    "vingt",
    "trente",
    "quarante",
    "cinquante",
    "soixante",
    "soixante",
    "quatre-vingt",
    "quatre-vingt",
  ];
  if (nombre < 20) return unite[nombre];
  if (nombre < 100) {
    const d = Math.floor(nombre / 10);
    const u = nombre % 10;
    if (d === 7 || d === 9) {
      return `${dizaine[d]}-${unite[10 + u]}`;
    }
    if (u === 1 && d !== 8) {
      return `${dizaine[d]}-et-un`;
    }
    return `${dizaine[d]}${u ? "-" + unite[u] : ""}`;
  }
  const c = Math.floor(nombre / 100);
  const r = nombre % 100;
  if (c === 1) {
    return `cent${r ? " " + nombreEnLettres(r) : ""}`;
  }
  return `${unite[c]} cents${r ? " " + nombreEnLettres(r) : ""}`;
}

type Jour = { valeur: number; label: string };
type Horaire = {
  id: string;
  saisonId: string;
  position: number;
  debut: string;
  fin: string;
  type: string;
};
type Semaine = {
  id: string;
  numero: number;
  debut: string;
  fin: string;
  reference: boolean;
  /** Nombre de cours saisis dans cette semaine (0 = semaine vide). */
  nbCours?: number;
};
type Saison = { id: string; label: string; periode: string };
type Ref = { id: string; label: string };

type EdtData = {
  jours: Jour[];
  saisons: Saison[];
  saisonActiveId: string | null;
  saisonId: string | null;
  horaires: Horaire[];
  tousHoraires: Horaire[];
  semainesEdt: Semaine[];
  edtSemaineId: string | null;
  grilles: CoursEdt[];
  classes: Ref[];
  enseignants: EnseignantRef[];
  matieres: Ref[];
  lieux: Ref[];
};

const EMPTY: EdtData = {
  jours: [],
  saisons: [],
  saisonActiveId: null,
  saisonId: null,
  horaires: [],
  tousHoraires: [],
  semainesEdt: [],
  edtSemaineId: null,
  grilles: [],
  classes: [],
  enseignants: [],
  matieres: [],
  lieux: [],
};

async function loadEdt(query = "") {
  const res = await fetch(`/api/edt?scope=mine${query}`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error("EDT load failed");
  return (await res.json()) as Promise<EdtData>;
}

function CoursePill({
  course,
  onOpen,
  draggedId,
  onDragStart,
  onDragEnd,
}: {
  course: CoursEdt;
  onOpen: () => void;
  draggedId: string | null;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
}) {
  const classeRgb = course.classe?.label
    ? getClasseColorRgb(course.classe.label)
    : null;
  const background = classeRgb
    ? `rgb(${classeRgb[0]} ${classeRgb[1]} ${classeRgb[2]} / 0.35)`
    : "rgb(30 41 59 / 0.45)";
  const borderColor = classeRgb
    ? `rgb(${classeRgb[0]} ${classeRgb[1]} ${classeRgb[2]} / 0.55)`
    : "rgb(30 41 59 / 0.7)";
  const draggable = course.statut !== "VERROUILLE";
  const taskItems = useMemo(() => {
    if (!course.task) return [];
    try {
      const parsed = JSON.parse(course.task);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item: any) => item && (item.type || item.id))
          .map((item: any) => ({
            label: item.label || item.id,
            type: item.type,
          }));
      }
      return [];
    } catch {
      return [];
    }
  }, [course.task]);
  const taskLabels = taskItems.map((item) => item.label).join(", ");
  return (
    <button
      type="button"
      onClick={(event) => {
        if (draggedId) {
          event.preventDefault();
          return;
        }
        onOpen();
      }}
      draggable={draggable}
      onDragStart={(event) => {
        if (!draggable) return;
        onDragStart(course.id);
        event.dataTransfer.setData("text/plain", course.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={onDragEnd}
      className="group h-[2.6rem] w-full rounded-md border px-1.5 py-1 text-left transition duration-150 hover:brightness-[1.35]"
      style={{
        background,
        borderColor,
        color: "#ffffff",
        opacity: draggedId === course.id ? 0.5 : 1,
      }}
      title="Modifier ce cours"
    >
      <span className="flex h-2 items-center gap-1.5 px-2">
        <span className="min-w-0 flex-1 truncate text-[10px] font-semibold leading-tight">
          {course.classe?.label ?? "Classe"}
        </span>
        {course.task && (
          <ClipboardCheck className="h-3 w-3 shrink-0 text-slate-300" />
        )}
        {course.statut === "VERROUILLE" && (
          <span className="ml-auto shrink-0 text-[14px]">🔒</span>
        )}
        {course.statut === "FAIT" && (
          <span className="ml-auto shrink-0 text-[14px] text-emerald-400">
            ✓
          </span>
        )}
      </span>
      {(taskLabels || course.lieuEcole?.label) && (
        <div className="flex min-w-0 items-center justify-between gap-1 text-[9px] leading-tight opacity-80 mt-1 px-2">
          <span className="min-w-0 truncate">
            {taskLabels || course.lieuEcole?.label || "Salle —"}
          </span>
        </div>
      )}
    </button>
  );
}

export function EnseignantEdtView() {
  const [data, setData] = useState<EdtData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saisonId, setSaisonId] = useState<string>("");
  const [semaineId, setSemaineId] = useState<string | null>(null);
  const [initialLoad, setInitialLoad] = useState(true);
  const [coursOuvert, setCoursOuvert] = useState<CoursEdt | null>(null);
  const [modalOuvert, setModalOuvert] = useState(false);
  const [modalJour, setModalJour] = useState<number>(1);
  const [modalPosition, setModalPosition] = useState<number>(1);
  const [edtModalKey, setEdtModalKey] = useState<string | null>(null);
  const [edtModalLoaded, setEdtModalLoaded] = useState(false);
  const [toutesClasses, setToutesClasses] = useState<Ref[]>([]);
  const [toutesSalles, setToutesSalles] = useState<Ref[]>([]);
  const nav = useEnseignantNav();

  const [edtPdfUrl, setEdtPdfUrl] = useState<string | null>(null);
  const [edtPdfModalOpen, setEdtPdfModalOpen] = useState(false);

  const [fpjPdfUrl, setFpjPdfUrl] = useState<string | null>(null);
  const [fpjModalOpen, setFpjModalOpen] = useState(false);

  const [edtPrimitifOpen, setEdtPrimitifOpen] = useState(false);
  const [edtPrimitifClasseId, setEdtPrimitifClasseId] = useState<string | null>(
    null,
  );
  const [edtPrimitifData, setEdtPrimitifData] = useState<
    Record<
      string,
      {
        id?: string;
        classeId?: string | null;
        matiereId?: string | null;
        enseignantId?: string | null;
        lieuId?: string | null;
        horaireId?: string | null;
      }
    >
  >({});
  const [repartitions, setRepartitions] = useState<
    Array<{ id: string; date: string; classeId: string; position: number }>
  >([]);
  const [importingEdt, setImportingEdt] = useState(false);
  const [edtPrimitifCount, setEdtPrimitifCount] = useState(0);
  const [coursDraggedId, setCoursDraggedId] = useState<string | null>(null);

  const semaine = data.semainesEdt.find((item) => item.id === semaineId);

  const defaultEnseignantId = nav.user?.profile?.id ?? null;
  const defaultMatiereId = useMemo(() => {
    if (!defaultEnseignantId) return null;
    return (
      data.enseignants.find((e) => e.id === defaultEnseignantId)?.matiere?.id ??
      null
    );
  }, [defaultEnseignantId, data.enseignants]);

  useEffect(() => {
    let savedSaison: string | undefined;
    try {
      savedSaison = localStorage.getItem("edt-saison-prof") ?? undefined;
    } catch {
      // ignore
    }
    void refresh(undefined, savedSaison);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const refSemaine = data.semainesEdt.find((s) => s.reference);
        if (!refSemaine) {
          if (alive) setEdtPrimitifCount(0);
          return;
        }
        const res = await fetch(
          `/api/enseignant/edt-primitif?edtSemaineId=${encodeURIComponent(refSemaine.id)}`,
          { credentials: "include" },
        );
        if (!res.ok) return;
        const payload = (await res.json().catch(() => ({}))) as {
          items?: any[];
        };
        if (alive && Array.isArray(payload.items)) {
          setEdtPrimitifCount(payload.items.length);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      alive = false;
    };
  }, [data.semainesEdt]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [classesRes, lieuxRes] = await Promise.all([
          fetch("/api/classes?scope=all", { credentials: "include" }),
          fetch("/api/lieux", { credentials: "include" }),
        ]);
        if (!classesRes.ok || !lieuxRes.ok) return;
        const [classesJson, lieuxJson] = await Promise.all([
          classesRes.json().catch(() => []),
          lieuxRes.json().catch(() => []),
        ]);
        if (alive) {
          setToutesClasses(classesJson as Ref[]);
          setToutesSalles(lieuxJson as Ref[]);
        }
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!edtModalLoaded || loading || data.grilles.length === 0) return;
    if (modalOuvert) return;
    if (!edtModalKey) return;

    if (edtModalKey.includes("-")) {
      const [jourStr, positionStr] = edtModalKey.split("-");
      const jour = Number(jourStr);
      const position = Number(positionStr);
      if (Number.isFinite(jour) && Number.isFinite(position)) {
        ouvrirCellule(jour, position);
      }
    } else {
      const cours = data.grilles.find((c) => c.id === edtModalKey) ?? null;
      if (cours) {
        ouvrirCellule(cours.jour, cours.position, cours);
      }
    }
  }, [
    edtModalLoaded,
    loading,
    data.grilles,
    edtModalKey,
    modalOuvert,
    ouvrirCellule,
  ]);

  useEffect(() => {
    if (!edtModalLoaded) return;
    try {
      void fetch("/api/state-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ edtModal: edtModalKey }),
      });
    } catch {}
  }, [edtModalKey, edtModalLoaded]);

  useEffect(() => {
    if (!edtPrimitifOpen) return;
    let alive = true;
    (async () => {
      try {
        if (!toutesClasses.length || !toutesSalles.length) {
          const [classesRes, lieuxRes] = await Promise.all([
            fetch("/api/classes?scope=all", { credentials: "include" }),
            fetch("/api/lieux", { credentials: "include" }),
          ]);
          if (!classesRes.ok || !lieuxRes.ok) return;
          const [classesJson, lieuxJson] = await Promise.all([
            classesRes.json().catch(() => []),
            lieuxRes.json().catch(() => []),
          ]);
          if (alive) {
            setToutesClasses(classesJson as Ref[]);
            setToutesSalles(lieuxJson as Ref[]);
          }
        }
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, [edtPrimitifOpen, toutesClasses.length, toutesSalles.length]);

  useEffect(() => {
    if (!edtPrimitifOpen) return;
    let alive = true;
    (async () => {
      try {
        const refSemaine = data.semainesEdt.find((s) => s.reference);
        if (!refSemaine) return;
        const res = await fetch(
          `/api/enseignant/edt-primitif?edtSemaineId=${encodeURIComponent(refSemaine.id)}`,
          { credentials: "include" },
        );
        if (!res.ok) return;
        const payload = (await res.json().catch(() => ({}))) as {
          items?: any[];
        };
        if (!alive || !Array.isArray(payload.items)) return;
        const map: Record<
          string,
          {
            id?: string;
            classeId?: string | null;
            matiereId?: string | null;
            enseignantId?: string | null;
            lieuId?: string | null;
            horaireId?: string | null;
          }
        > = {};
        const defaultEnseignantId = nav.user?.profile?.id ?? null;
        for (const item of payload.items) {
          const key = `${item.jour}:${item.position}`;
          map[key] = {
            id: item.id,
            classeId: item.classe?.id ?? null,
            matiereId: item.matiere?.id ?? null,
            enseignantId: item.enseignant?.id ?? defaultEnseignantId,
            lieuId: item.lieuEcole?.id ?? null,
            horaireId: (item as any)?.horaire?.id ?? null,
          };
        }
        setEdtPrimitifData(map);
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, [edtPrimitifOpen, data.semainesEdt]);

  useEffect(() => {
    if (!edtPrimitifOpen) return;
    let alive = true;
    (async () => {
      try {
        const refSemaine = data.semainesEdt.find((s) => s.reference);
        if (!refSemaine) return;
        const start = new Date(refSemaine.debut);
        const end = new Date(refSemaine.fin);
        start.setHours(0, 0, 0, 0);
        end.setHours(23, 59, 59, 999);
        const res = await fetch(
          `/api/repartitions?dateFrom=${encodeURIComponent(start.toISOString().slice(0, 10))}&dateTo=${encodeURIComponent(end.toISOString().slice(0, 10))}`,
          { credentials: "include" },
        );
        if (!res.ok) return;
        const items = (await res.json().catch(() => [])) as any[];
        if (!alive) return;
        setRepartitions(
          items.map((item) => ({
            id: item.id,
            date: item.date,
            classeId: item.classeId,
            position: item.position,
          })),
        );
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, [edtPrimitifOpen, data.semainesEdt]);

  const saison =
    data.saisons.find((item) => item.id === saisonId) ?? data.saisons[0];
  const creneaux = useMemo(
    () =>
      data.tousHoraires
        .filter((item) => item.saisonId === saison?.id)
        .sort((a, b) => a.position - b.position),
    [data.tousHoraires, saison?.id],
  );
  const sections = useMemo(
    () => creneauxParSection(creneaux as unknown as HoraireLike[]),
    [creneaux],
  );
  const jourActuel = new Date().getDay();
  const parCellule = useMemo(() => {
    const cells = new Map<string, CoursEdt[]>();
    for (const course of data.grilles) {
      const key = `${course.jour}:${course.position}`;
      cells.set(key, [...(cells.get(key) ?? []), course]);
    }
    return cells;
  }, [data.grilles]);

  const semaineNumero = semaine?.numero;

  const calendrierEdt: CalendrierScolaire = useMemo(
    () => ({
      periodes: [],
      vacances: [],
      semaines: data.semainesEdt.map((s) => ({
        n: s.numero,
        lundi: s.debut,
        jours: 5,
        periodes: [],
        joursOuvres: [1, 2, 3, 4, 5],
      })),
      nbSemaines: data.semainesEdt.length,
      debut: data.semainesEdt[0]?.debut ?? null,
      fin: data.semainesEdt[data.semainesEdt.length - 1]?.fin ?? null,
      joursDeCours: 0,
      joursParPeriode: {},
    }),
    [data.semainesEdt],
  );

  const semaineCourante = useMemo(() => {
    if (!data.semainesEdt.length) return null;
    const now = new Date();
    const nowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // Comparaison en dates locales : les dates EDT sont stockées en UTC,
    // une comparaison brute décale d'un jour et masque la semaine courante.
    const current = data.semainesEdt.find(
      (s) =>
        nowDate >= parseLocalDate(s.debut) && nowDate <= parseLocalDate(s.fin),
    );
    if (current) return current.numero;
    // Hors période (week-end, vacances) : dernière semaine déjà commencée,
    // comme le fait semaineAujourdhuiEdt pour le chargement initial.
    const avant = data.semainesEdt.filter(
      (s) => parseLocalDate(s.debut) <= nowDate,
    );
    return avant.length > 0 ? avant[avant.length - 1].numero : null;
  }, [data.semainesEdt]);

  const handleSetSemaine = (n: number | null) => {
    if (n === null) return;
    const s = data.semainesEdt.find((item) => item.numero === n);
    if (s) void refresh(s.id, saisonId);
  };

  const canExportEdtPdf = edtPrimitifCount > 0;

  const canExportFpjPdf = useMemo(() => {
    if (!semaineId) return false;
    const semaine = data.semainesEdt.find((s) => s.id === semaineId);
    if (!semaine) return false;
    const moisCourant = new Date(semaine.debut).getMonth();
    return data.grilles.some((g) => {
      if (g.edtSemaineId !== semaineId) return false;
      if (!g.task) return false;
      const date = g.date ? new Date(g.date) : null;
      if (!date) return false;
      return date.getMonth() === moisCourant;
    });
  }, [data.grilles, data.semainesEdt, semaineId]);

  const positionsCours = useMemo(
    () =>
      data.tousHoraires
        .filter((c) => c.type !== "PAUSE")
        .map((c) => c.position),
    [data.tousHoraires],
  );

  async function refresh(nextSemaineId?: string, nextSaisonId?: string) {
    setLoading(true);
    const params = new URLSearchParams();
    const effectiveSemaineId = nextSemaineId ?? semaineId ?? undefined;
    if (effectiveSemaineId) params.set("edtSemaineId", effectiveSemaineId);
    if (nextSaisonId) params.set("saisonId", nextSaisonId);
    const result = await loadEdt(
      params.toString() ? `&${params.toString()}` : "",
    );

    const semaineAvecDonnees = result.semainesEdt.find((s) => s.reference);
    const semaineAujourdId = semaineAujourdhuiEdt(result.semainesEdt);

    // Repli : si la semaine courante ne contient aucun cours, on prend la
    // dernière semaine remplie (la plus proche dans le passé). Sinon le select
    // pointerait une semaine vide alors que l'emploi du temps existe.
    const semaineAvecCours = (id: string | null) =>
      result.semainesEdt.find(
        (s) => s.id === id && ((s.nbCours ?? 0) > 0 || s.reference),
      ) ?? null;

    let cible: string | null = semaineAvecCours(semaineAujourdId)?.id ?? null;
    if (!cible) {
      const indexAujourd = result.semainesEdt.findIndex(
        (s) => s.id === semaineAujourdId,
      );
      const avant = (
        indexAujourd >= 0
          ? result.semainesEdt.slice(0, indexAujourd + 1)
          : result.semainesEdt
      )
        .filter((s) => (s.nbCours ?? 0) > 0 || s.reference)
        .reverse();
      cible = avant[0]?.id ?? semaineAvecDonnees?.id ?? null;
    }

    const targetSemaineId =
      (initialLoad ? cible : semaineAujourdId) ??
      result.semainesEdt.find((s) => s.id === result.edtSemaineId)?.id ??
      result.semainesEdt[0]?.id ??
      null;

    // Au premier chargement on affiche une semaine réellement remplie ; la
    // semaine courante reste signalée par l'astérisque rouge du select.
    const finalSemaineId =
      nextSemaineId ??
      (initialLoad
        ? (targetSemaineId ?? result.edtSemaineId)
        : result.edtSemaineId) ??
      null;

    if (finalSemaineId && finalSemaineId !== result.edtSemaineId) {
      const reloadParams = new URLSearchParams();
      reloadParams.set("edtSemaineId", finalSemaineId);
      if (nextSaisonId) reloadParams.set("saisonId", nextSaisonId);
      const reloadResult = await loadEdt(`&${reloadParams.toString()}`);
      setData(reloadResult);
      setSemaineId(finalSemaineId);
      setSaisonId(reloadResult.saisonId ?? reloadResult.saisonActiveId ?? "");
    } else {
      setData(result);
      setSemaineId(finalSemaineId);
      setSaisonId(result.saisonId ?? result.saisonActiveId ?? "");
    }

    if (initialLoad) setInitialLoad(false);
    setLoading(false);
  }

  async function refreshEdtPrimitif() {
    const refSemaine = data.semainesEdt.find((s) => s.reference);
    if (!refSemaine) return;
    const res = await fetch(
      `/api/enseignant/edt-primitif?edtSemaineId=${encodeURIComponent(refSemaine.id)}`,
      { credentials: "include" },
    );
    if (!res.ok) return;
    const payload = (await res.json().catch(() => ({}))) as {
      items?: any[];
    };
    if (!Array.isArray(payload.items)) return;
    const map: Record<
      string,
      {
        id?: string;
        classeId?: string | null;
        matiereId?: string | null;
        enseignantId?: string | null;
        lieuId?: string | null;
        horaireId?: string | null;
      }
    > = {};
    const defaultEnseignantId = nav.user?.profile?.id ?? null;
    for (const item of payload.items) {
      const key = `${item.jour}:${item.position}`;
      map[key] = {
        id: item.id,
        classeId: item.classe?.id ?? null,
        matiereId: item.matiere?.id ?? null,
        enseignantId: item.enseignant?.id ?? defaultEnseignantId,
        lieuId: item.lieuEcole?.id ?? null,
        horaireId: (item as any)?.horaire?.id ?? null,
      };
    }
    setEdtPrimitifData(map);
  }

  function ouvrirCellule(
    jour: number,
    position: number,
    cours?: CoursEdt | null,
  ) {
    setCoursOuvert(cours ?? null);
    setModalJour(jour);
    setModalPosition(position);
    setEdtModalKey(cours?.id ?? `${jour}-${position}`);
    setModalOuvert(true);
  }

  async function deplacerCours(
    coursId: string,
    jourCible: number,
    positionCible: number,
  ) {
    if (!semaineId) return;
    const existant = data.grilles.find((g) => g.id === coursId);
    if (!existant) return;
    if (existant.statut === "VERROUILLE") {
      toast.error("Ce cours est verrouillé.");
      return;
    }
    try {
      const res = await fetch(`/api/edt/grilles/${coursId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          jour: jourCible,
          position: positionCible,
          edtSemaineId: semaineId,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "move_failed");
      await refresh(semaineId, saisonId);
    } catch (error) {
      toast.error((error as Error).message || "Erreur lors du déplacement");
    }
  }

  async function importerReference() {
    const refSemaine = data.semainesEdt.find((s) => s.reference);
    if (!refSemaine) {
      toast.info("Aucune semaine de référence EDT trouvée.");
      return;
    }
    const semaineIdValide =
      semaineId && data.semainesEdt.some((s) => s.id === semaineId)
        ? semaineId
        : refSemaine.id;
    const cibleId = semaineIdValide;
    if (!cibleId) {
      toast.info("Aucune semaine cible sélectionnée.");
      return;
    }
    setImportingEdt(true);
    try {
      const res = await fetch("/api/edt/reference/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edtSemaineId: cibleId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        importees?: number;
        ignorees?: number;
        primitives?: number;
        message?: string;
      };
      if (!res.ok) throw new Error(json.error || "import_failed");
      if ((json.primitives ?? 0) === 0) {
        toast.info(json.message || "Aucune donnée EDT primitif à importer.");
      } else {
        toast.success(
          `EDT primitif importé : ${json.importees ?? 0} ligne(s) ajoutée(s), ${json.ignorees ?? 0} ignorée(s)`,
        );
      }
      await refresh(cibleId, saisonId);
    } catch (error) {
      toast.error((error as Error).message || "Erreur lors de l'import");
    } finally {
      setImportingEdt(false);
    }
  }

  const handleExportEdt = async () => {
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const doc = new jsPDF("l", "mm", "a4");

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      try {
        const logoRes = await fetch("/uploads/logos/logo-memo.png");
        if (logoRes.ok) {
          const logoBlob = await logoRes.blob();
          const logoUrl = URL.createObjectURL(logoBlob);
          doc.addImage(logoUrl, "PNG", 14, 8, 18, 18);
          URL.revokeObjectURL(logoUrl);
        }
      } catch {
        // ignore logo error
      }

      doc.setFontSize(8);
      doc.text("COLLEGE PRIVE", 34, 14);
      doc.text("HOUSSEN MEMORIAL SCHOOL", 34, 18);
      doc.text("B.P 284 - TEL 034 77 401 49", 34, 22);

      doc.setFontSize(21);
      doc.text("EMPLOI DU TEMPS", 130, 19);
      doc.setDrawColor(0, 0, 0);
      doc.line(131, 21, pageWidth - 100, 21);

      doc.setFontSize(10);
      const enseignantNom = nav.user?.name ?? "";
      if (enseignantNom) {
        doc.text(`ENSEIGNANT : ${enseignantNom}`, 14, 36);
      }

      const connectedEnseignant =
        data.enseignants.find((e) => e.id === nav.user?.profile?.id) ??
        data.enseignants.find(
          (e) =>
            `${e.prenom ?? ""} ${e.nom ?? ""}`.trim().toLowerCase() ===
            enseignantNom.trim().toLowerCase(),
        );
      const matiereLabel = connectedEnseignant?.matiere?.label ?? "";

      // Calcul de la session au format standard "YYYY-YYYY" (ex: 2026-2027)
      const sessionValeur = (() => {
        const profSess = nav.user?.profile?.profSess?.trim();
        if (profSess && /^\d{4}-\d{4}$/.test(profSess)) {
          return profSess;
        }
        const ref =
          data.semainesEdt.find((s) => s.id === semaineId) ??
          data.semainesEdt.find((s) => s.reference) ??
          data.semainesEdt[0];
        if (ref?.debut) {
          const d = new Date(ref.debut);
          if (!isNaN(d.getTime())) {
            const year = d.getFullYear();
            const month = d.getMonth();
            if (month >= 7) return `${year}-${year + 1}`;
            return `${year - 1}-${year}`;
          }
        }
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();
        return month >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
      })();

      if (matiereLabel) {
        doc.text(`MATIERE : ${matiereLabel}`, 14, 40);
      }
      if (sessionValeur) {
        doc.text(
          `ANNEE SCOLAIRE : ${sessionValeur}`,
          14,
          matiereLabel ? 44 : 40,
        );
      }

      const profPrenom =
        connectedEnseignant?.prenom ||
        nav.user?.profile?.prenom ||
        enseignantNom;
      const matiereAbrev =
        connectedEnseignant?.matiere?.abrev ||
        connectedEnseignant?.matiere?.label ||
        nav.user?.profile?.matiere ||
        "";

      const pdfTitle = `EDT - ${profPrenom} - ${matiereAbrev} - ${sessionValeur}`;

      doc.setProperties({
        title: pdfTitle,
        subject: "Emploi du temps",
        author: enseignantNom || profPrenom || "HMS",
      });

      const tableStartY = enseignantNom
        ? matiereLabel
          ? sessionValeur
            ? 48
            : 44
          : 40
        : 36;

      // Récupération des cours de la table EdtPrimitif du professeur connecté
      // (EdtPrimitif est stocké sur la semaine de référence)
      const refSemaine = data.semainesEdt.find((s) => s.reference);
      const targetSemaineId =
        refSemaine?.id ?? semaineId ?? data.semainesEdt[0]?.id;

      let edtPrimitifItems: any[] = [];
      if (targetSemaineId) {
        try {
          const edtPrimitifRes = await fetch(
            `/api/enseignant/edt-primitif?edtSemaineId=${encodeURIComponent(targetSemaineId)}`,
            { credentials: "include" },
          );
          if (edtPrimitifRes.ok) {
            const payload = await edtPrimitifRes
              .json()
              .catch(() => ({ items: [] }));
            if (Array.isArray(payload.items) && payload.items.length > 0) {
              edtPrimitifItems = payload.items;
            }
          }
        } catch {
          // ignore
        }
      }

      if (
        edtPrimitifItems.length === 0 &&
        semaineId &&
        semaineId !== targetSemaineId
      ) {
        try {
          const fallbackRes = await fetch(
            `/api/enseignant/edt-primitif?edtSemaineId=${encodeURIComponent(semaineId)}`,
            { credentials: "include" },
          );
          if (fallbackRes.ok) {
            const payload = await fallbackRes
              .json()
              .catch(() => ({ items: [] }));
            if (Array.isArray(payload.items)) {
              edtPrimitifItems = payload.items;
            }
          }
        } catch {
          // ignore
        }
      }

      const possibleEnseignantIds = new Set(
        [nav.user?.profile?.id, connectedEnseignant?.id, nav.user?.id].filter(
          Boolean,
        ),
      );

      const positionsSaison = new Set(
        (data.tousHoraires && data.tousHoraires.length > 0
          ? data.tousHoraires.filter(
              (c) =>
                c.type !== "PAUSE" && (!saison?.id || c.saisonId === saison.id),
            )
          : []
        ).map((c) => c.position),
      );

      const grillesSaison = edtPrimitifItems
        .filter((item: any) => {
          if (positionsSaison.size > 0 && !positionsSaison.has(item.position)) {
            return false;
          }
          if (possibleEnseignantIds.size === 0) return true;
          const matchId =
            (item.enseignantId &&
              possibleEnseignantIds.has(item.enseignantId)) ||
            (item.enseignant?.id &&
              possibleEnseignantIds.has(item.enseignant.id));
          if (matchId) return true;
          if (!item.enseignantId && !item.enseignant) return true;
          if (
            enseignantNom &&
            item.enseignant?.nom &&
            `${item.enseignant.prenom ?? ""} ${item.enseignant.nom ?? ""}`
              .trim()
              .toLowerCase() === enseignantNom.trim().toLowerCase()
          ) {
            return true;
          }
          return false;
        })
        .map((item: any) => ({
          id: item.id,
          jour: item.jour,
          position: item.position,
          classeId: item.classeId,
          classe: item.classe
            ? { id: item.classe.id, label: item.classe.label }
            : data.classes.find((c) => c.id === item.classeId)
              ? {
                  id: item.classeId,
                  label: data.classes.find((c) => c.id === item.classeId)!
                    .label,
                }
              : null,
          enseignantId: item.enseignantId ?? item.enseignant?.id,
          matiereId: item.matiereId,
          matiere: item.matiere
            ? { id: item.matiere.id, label: item.matiere.label }
            : null,
          lieuId: item.lieuId,
          lieuEcole: item.lieuEcole
            ? { id: item.lieuEcole.id, label: item.lieuEcole.label }
            : null,
          horaireId: item.horaireId,
        }));

      const cells = new Map<string, typeof grillesSaison>();
      for (const course of grillesSaison) {
        const key = `${course.jour}:${course.position}`;
        cells.set(key, [...(cells.get(key) ?? []), course]);
      }

      const joursList =
        data.jours && data.jours.length > 0
          ? data.jours
          : [
              { valeur: 1, label: "Lundi" },
              { valeur: 2, label: "Mardi" },
              { valeur: 3, label: "Mercredi" },
              { valeur: 4, label: "Jeudi" },
              { valeur: 5, label: "Vendredi" },
              { valeur: 6, label: "Samedi" },
            ];

      const header = [
        "Créneau",
        ...joursList.map((j) => convertDayToLetter(j.valeur)),
      ];
      const rows: any[] = [header];

      const sectionsSaison =
        sections.filter((section) =>
          section.horaires.some(
            (h) => !saison?.id || h.saisonId === saison?.id,
          ),
        ).length > 0
          ? sections.filter((section) =>
              section.horaires.some(
                (h) => !saison?.id || h.saisonId === saison?.id,
              ),
            )
          : sections.length > 0
            ? sections
            : creneauxParSection(data.tousHoraires as unknown as HoraireLike[]);

      for (const section of sectionsSaison) {
        if (section.label !== "Matin") {
          rows.push([`${section.label.toUpperCase()}`, "", "", "", "", "", ""]);
        }

        for (const creneau of section.horaires) {
          if (creneau.type === "PAUSE") {
            rows.push(["RÉCRÉATION", "", "", "", "", "", ""]);
            continue;
          }

          const row: any[] = [libelleHoraire(creneau.debut, creneau.fin)];
          for (const jour of joursList) {
            const entries =
              cells.get(`${jour.valeur}:${creneau.position}`) ?? [];
            const premiereClasse = entries[0]?.classe?.label ?? "";
            row.push(premiereClasse);
          }
          rows.push(row);
        }
      }

      const totalEntries = grillesSaison.length;

      const classColorMap = new Map<string, [number, number, number]>();

      autoTable(doc, {
        head: [rows[0]],
        body: rows.slice(1),
        startY: tableStartY,
        theme: "grid",
        didParseCell: (cell: any) => {
          const raw = cell.cell.raw || "";
          if (raw === "RÉCRÉATION" || raw === "APRÈS-MIDI") {
            cell.cell.styles.fillColor = [230, 230, 230];
            cell.cell.styles.textColor = [30, 30, 20];
            return;
          }
          if (cell.row.section === "head" || raw === "MATIN") {
            cell.cell.styles.fillColor = [173, 216, 230];
            cell.cell.styles.textColor = [0, 0, 0];
            return;
          }
          if (cell.column.index >= 1) {
            const label = cell.cell.raw || "";
            if (!label) return;
            let rgb = classColorMap.get(label);
            if (!rgb) {
              const next = getClasseColorRgb(label);
              if (next) {
                rgb = next;
                classColorMap.set(label, rgb);
              }
            }
            if (rgb) {
              cell.cell.styles.fillColor = rgb;
              const luminance =
                (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
              cell.cell.styles.textColor =
                luminance < 0.55 ? [255, 255, 255] : [30, 30, 20];
            }
          }
        },
        didDrawCell: (cell: any) => {
          const raw = cell.cell.raw || "";
          if (raw === "RÉCRÉATION" || raw === "APRÈS-MIDI") {
            doc.setFillColor(230, 230, 230);
            doc.rect(
              cell.cell.x,
              cell.cell.y,
              cell.cell.width,
              cell.cell.height,
              "F",
            );
            doc.setTextColor(30, 30, 20);
            doc.text(
              raw,
              cell.cell.x + cell.cell.width / 2,
              cell.cell.y + cell.cell.height / 2,
              { align: "center" },
            );
          }
        },
        styles: {
          fontSize: 16,
          cellPadding: { top: 3, bottom: 3 },
          halign: "center",
          valign: "middle",
          textColor: [30, 30, 20],
          lineColor: [180, 180, 180],
          lineWidth: 0.2,
          minCellHeight: 4.23,
        },
        headStyles: {
          fontSize: 13,
          fillColor: [173, 216, 230],
          textColor: [0, 0, 0],
          fontStyle: "bold",
          halign: "center",
          valign: "middle",
        },
        columnStyles: {
          0: { halign: "center", valign: "middle", cellWidth: 47 },
          1: { halign: "center", valign: "middle", cellWidth: 37 },
          2: { halign: "center", valign: "middle", cellWidth: 37 },
          3: { halign: "center", valign: "middle", cellWidth: 37 },
          4: { halign: "center", valign: "middle", cellWidth: 37 },
          5: { halign: "center", valign: "middle", cellWidth: 37 },
          6: { halign: "center", valign: "middle", cellWidth: 37 },
        },
        showHead: "firstPage",
      });

      const finalY = (doc as any).lastAutoTable.finalY || tableStartY;
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text(`TOTAL HEURES : ${totalEntries}`, pageWidth - 14, finalY + 8, {
        align: "right",
      });
      doc.setFont("helvetica", "normal");

      doc.setFontSize(7);
      doc.setTextColor(180, 180, 180);
      (doc as any).setFontStyle?.("italic") ??
        doc.setFont("helvetica", "italic");
      doc.text(
        `Andlys's Creations - ${new Date().getFullYear()}`,
        pageWidth + 22,
        pageHeight - 4,
        {
          align: "right",
          angle: 90,
        },
      );
      (doc as any).setFontStyle?.("normal") ??
        doc.setFont("helvetica", "normal");

      const pdfBytes = doc.output("arraybuffer");
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const blobUrl = URL.createObjectURL(blob);
      setEdtPdfUrl(blobUrl);
      setEdtPdfModalOpen(true);
    } catch (error) {
      console.error("EDT export error:", error);
      toast.error("Erreur lors de la génération de l'EDT");
    }
  };

  const handleExportFpj = async () => {
    try {
      const semaineEdt =
        data.semainesEdt.find((s) => s.id === semaineId) ?? null;
      const debutRef = semaineEdt ? new Date(semaineEdt.debut) : new Date();
      const debutMois = new Date(
        debutRef.getFullYear(),
        debutRef.getMonth(),
        1,
      );
      const finMois = new Date(
        debutRef.getFullYear(),
        debutRef.getMonth() + 1,
        0,
        23,
        59,
        59,
        999,
      );
      const dateFrom = debutMois.toISOString().slice(0, 10);
      const dateTo = finMois.toISOString().slice(0, 10);

      const res = await fetch(
        `/api/edt/fait-mois?dateFrom=${encodeURIComponent(dateFrom)}&dateTo=${encodeURIComponent(dateTo)}`,
        {
          credentials: "include",
        },
      );
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`API EDT ${res.status}: ${text || res.statusText}`);
      }
      const payload = (await res.json().catch((e) => {
        throw new Error(`JSON parse error: ${e.message}`);
      })) as { grilles?: any[] };
      const grilles = Array.isArray(payload.grilles) ? payload.grilles : [];
      const grillesFait = grilles.filter((g) => {
        const statut =
          typeof g.statut === "string" ? g.statut.trim().toUpperCase() : "";
        return statut === "FAIT";
      });

      const horaireParId = new Map(
        (data.tousHoraires || []).map((h: any) => [
          h.id,
          `${h.debut} - ${h.fin}`,
        ]),
      );

      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const doc = new jsPDF("p", "mm", "a4");

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      try {
        const logoRes = await fetch("/uploads/logos/logo-memo.png");
        if (logoRes.ok) {
          const logoBlob = await logoRes.blob();
          const logoUrl = URL.createObjectURL(logoBlob);
          doc.addImage(logoUrl, "PNG", 14, 8, 18, 18);
          URL.revokeObjectURL(logoUrl);
        }
      } catch {
        // ignore logo error
      }

      doc.setFontSize(8);
      doc.text("COLLEGE PRIVE", 34, 11);
      doc.text("HOUSSEN MEMORIAL SCHOOL", 34, 15);
      doc.text("B.P 284 - TEL 034 77 401 49", 34, 19);

      doc.setFontSize(12);
      doc.text(
        "FICHE DE PRESENCE JOURNALIERE DES FORMATEURS VACATAIRES",
        pageWidth / 2,
        25,
        { align: "center" },
      );
      doc.setDrawColor(0, 0, 0);
      doc.line(34, 26, pageWidth - 33, 26);

      const moisLabel = debutMois
        .toLocaleDateString("fr-FR", { month: "long" })
        .replace(/^\p{L}/u, (match) => match.toUpperCase());
      doc.setFontSize(10);
      doc.text(`MOIS DE : ${moisLabel} / ${debutMois.getFullYear()}`, 14, 33);

      const enseignantNom = nav.user?.name ?? "";
      if (enseignantNom) {
        doc.text(`ENSEIGNANT : ${enseignantNom}`, 14, 37);
      }

      const connectedEnseignant =
        data.enseignants.find((e) => e.id === nav.user?.profile?.id) ??
        data.enseignants.find(
          (e) =>
            `${e.prenom ?? ""} ${e.nom ?? ""}`.trim().toLowerCase() ===
            enseignantNom.trim().toLowerCase(),
        );

      const profPrenom =
        connectedEnseignant?.prenom ||
        nav.user?.profile?.prenom ||
        enseignantNom;

      const fpjTitle = `FPJ - ${moisLabel} ${debutMois.getFullYear()}${profPrenom ? ` - ${profPrenom}` : ""}`;
      doc.setProperties({
        title: fpjTitle,
        subject: "Fiche de présence journalière des formateurs vacataires",
        author: enseignantNom || "HMS",
      });

      const matiereLabel = connectedEnseignant?.matiere?.label ?? "";
      const enseignantContact = connectedEnseignant?.contact ?? "";

      if (enseignantContact) {
        doc.text(`TEL : ${enseignantContact}`, 110, 37);
      }

      if (matiereLabel) {
        doc.text(`MATIERE : ${matiereLabel}`, 14, 41);
      }

      const tableStartY = enseignantNom ? (matiereLabel ? 45 : 41) : 37;

      let signatureUrl: string | null = null;
      const userName = nav.user?.name ?? "";
      const signatureBaseName = userName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9 ]/g, "")
        .trim();
      const candidates = signatureBaseName
        ? [
            `/uploads/signatures/Signat-${encodeURIComponent(userName)}.png`,
            `/uploads/signatures/Signat-${encodeURIComponent(signatureBaseName)}.png`,
            ...(() => {
              const parts = signatureBaseName.split(" ").filter(Boolean);
              if (parts.length >= 2) {
                const rotated = [
                  parts[parts.length - 1],
                  ...parts.slice(0, parts.length - 1),
                ].join(" ");
                return [
                  `/uploads/signatures/Signat-${encodeURIComponent(rotated)}.png`,
                ];
              }
              return [];
            })(),
          ]
        : [];
      try {
        for (const url of candidates) {
          const signatureRes = await fetch(url);
          if (signatureRes.ok) {
            const signatureBlob = await signatureRes.blob();
            signatureUrl = URL.createObjectURL(signatureBlob);
            break;
          }
        }
      } catch {
        // ignore
      }

      const body: any[] = [];
      const totalHours = grillesFait.length;

      const sorted = [...grillesFait].sort((a, b) => {
        const dateA = a.date ? new Date(a.date).getTime() : 0;
        const dateB = b.date ? new Date(b.date).getTime() : 0;
        if (dateA !== dateB) return dateA - dateB;
        return (a.position || 0) - (b.position || 0);
      });

      for (const g of sorted) {
        const d = g.date ? new Date(g.date) : null;
        const dayLabel = d ? convertDayToLetter(d.getDay()) : "";
        const dateLabel = d
          ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`
          : "";
        const horaireLabel = g.horaireId
          ? horaireParId.get(g.horaireId) || "-"
          : "-";
        const classeLabel = g.classe?.label || "-";

        body.push([dayLabel, dateLabel, horaireLabel, classeLabel, "1H", ""]);
      }

      if (!body.length) {
        toast.info("Aucune donnée à exporter pour le mois sélectionné");
        return;
      }

      const mergeCells: any[] = [];
      for (const col of [0, 1]) {
        let i = 0;
        while (i < body.length) {
          let j = i + 1;
          while (
            j < body.length &&
            body[j][col] === body[i][col] &&
            body[i][col] !== ""
          ) {
            j++;
          }
          const count = j - i;
          if (count > 1) {
            mergeCells.push({ row: i + 1, col, rowSpan: count });
            for (let k = i + 1; k < j; k++) {
              body[k][col] = "-";
            }
          }
          i = j;
        }
      }

      autoTable(doc, {
        head: [
          ["JOURS", "DATES", "HORAIRES", "CLASSES", "DUREES", "OBSERVATIONS"],
        ],
        body,
        startY: tableStartY,
        theme: "grid",
        ...(mergeCells.length ? { mergeCells } : {}),
        styles: {
          fontSize: 10,
          cellPadding: { top: 1.2, bottom: 0.6 },
          halign: "center",
          valign: "middle",
          textColor: [30, 30, 20],
          lineColor: [180, 180, 180],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [255, 255, 255],
          textColor: [0, 0, 0],
          fontStyle: "bold",
          halign: "center",
          valign: "middle",
        },
        columnStyles: {
          0: { halign: "center", valign: "middle", cellWidth: 22 },
          1: { halign: "center", valign: "middle", cellWidth: 28 },
          2: { halign: "center", valign: "middle", cellWidth: 50 },
          3: { halign: "center", valign: "middle", cellWidth: 22 },
          4: { halign: "center", valign: "middle", cellWidth: 20 },
          5: { halign: "center", valign: "middle", cellWidth: 40 },
        },
        foot: [
          [
            {
              content: "TOTAL",
              colSpan: 4,
              styles: { halign: "right", fontStyle: "bold", cellPadding: 4 },
            },
            {
              content: `${totalHours}H`,
              styles: { halign: "center", fontStyle: "bold" },
            },
            { content: "", styles: { halign: "center" } },
          ],
        ],
        footStyles: {
          fillColor: [255, 255, 255],
          textColor: [0, 0, 0],
          fontStyle: "bold",
          halign: "center",
          valign: "middle",
        },
        showHead: "firstPage",
        showFoot: "lastPage",
        didDrawCell: (cellData: any) => {
          if (
            cellData.column.index === 5 &&
            cellData.cell &&
            cellData.cell.section === "body" &&
            signatureUrl
          ) {
            try {
              const randomization = getSignatureRandomization();
              const cellHeight = cellData.cell.height || 8;
              const cellWidth = cellData.cell.width || 30;
              const baseWidth = Math.max(
                10,
                Math.min(cellWidth * 0.65, cellHeight * 0.85),
              );
              const baseHeight = Math.max(6, baseWidth * 0.6);
              const imgWidth = baseWidth * randomization.widthFactor;
              const imgHeight = baseHeight * randomization.heightFactor;
              const x =
                cellData.cell.x +
                (cellWidth - imgWidth) / 2 +
                randomization.offsetX;
              const y =
                cellData.cell.y +
                (cellHeight - imgHeight) / 2 +
                randomization.offsetY;

              // doc.addImage(signatureUrl, "PNG", x, y, imgWidth, imgHeight);
            } catch {
              // ignore
            }
          }
        },
        didDrawPage: (data: any) => {
          doc.setFontSize(8);
          doc.setTextColor(150, 150, 150);
          doc.text(
            `HMS - FPJ-${moisLabel}-${debutMois.getFullYear()}`,
            pageWidth - 14,
            pageHeight - 10,
            { align: "right" },
          );
          if (data.pageNumber > 1) {
            doc.text("Suite", pageWidth / 2, 10, { align: "center" });
          }
        },
      });

      const finalY = (doc as any).lastAutoTable?.finalY ?? tableStartY + 20;
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      doc.text(
        `Arrêtée la liste des heures effectuées au nombre de ${nombreEnLettres(totalHours)} (${totalHours}).`,
        14,
        finalY + 8,
      );

      const totalPages =
        (doc.internal as any).getNumberOfPages?.() ||
        doc.internal.pages?.length ||
        1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i}/${totalPages}`, 14, pageHeight - 10, {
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

      const pdfBytes = doc.output("arraybuffer");
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const blobUrl = URL.createObjectURL(blob);
      if (signatureUrl) URL.revokeObjectURL(signatureUrl);
      setFpjPdfUrl(blobUrl);
      setFpjModalOpen(true);
    } catch (error) {
      console.error("FPJ export error:", error);
      const message =
        error instanceof Error
          ? error.message
          : "Erreur lors de la génération du FPJ";
      toast.error(message);
    }
  };

  return (
    <div className="animate-fadeIn">
      <HeadCardPage
        subLabel="Mon EDT"
        total={data.grilles.length}
        setSemaine={
          handleSetSemaine as React.Dispatch<
            React.SetStateAction<number | null | undefined>
          >
        }
        semaineActive={semaineNumero}
        calendrier={calendrierEdt}
        semaineCourante={semaineCourante}
        handleExportPdf={handleExportEdt}
        filtres={data.grilles as any}
        exportingPdf={false}
        enseignantLoading={loading}
        labelCount="EDT"
        hasEdtPrimitifData={canExportEdtPdf}
        enseignantInfo={
          nav.user?.profile
            ? {
                nom: nav.user.profile.nom,
                prenom: nav.user.profile.prenom,
                matiere: nav.user.profile.matiere
                  ? { label: nav.user.profile.matiere }
                  : null,
              }
            : null
        }
        edtPrimitifOnClick={() => setEdtPrimitifOpen(true)}
        saisonId={saisonId}
        onSaisonChange={(value) => {
          try {
            localStorage.setItem("edt-saison-prof", value);
          } catch {
            // ignore
          }
          void refresh(semaineId ?? undefined, value);
        }}
        saisons={data.saisons.map((item) => ({
          id: item.id,
          label: item.label,
          periode: item.periode,
        }))}
        importerDisabled={
          !semaine || loading || importingEdt || data.grilles.length > 0
        }
        importerLoading={importingEdt}
        onImporter={() => void importerReference()}
        onExportFpj={handleExportFpj}
        fpjDisabled={!canExportFpjPdf}
      />

      <div className="mt-2 h-[calc(100vh-12.4rem)] rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2">
        {loading ? (
          <LoadingSpinner className="h-64 w-full" label="Chargement..." />
        ) : data.grilles.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center gap-1 text-center text-slate-400">
            <span className="text-sm font-medium text-slate-300">
              Aucun cours cette semaine
            </span>
            <span className="text-xs">
              {semaineNumero
                ? `La semaine S${semaineNumero} ne contient aucun cours dans votre EDT.`
                : "Aucune donnée trouvée."}
            </span>
            <span className="text-xs text-slate-500">
              Utilisez les flèches ‹ › ou le select pour changer de semaine.
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5">
              <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[11px] uppercase tracking-wide text-slate-500">
                {loading
                  ? ""
                  : data.saisons.length === 0 || creneaux.length === 0
                    ? "Horaire"
                    : "Horaire"}
              </div>
              {data.jours.map((jour) => (
                <div
                  key={jour.valeur}
                  className={`flex items-center justify-center rounded-lg px-2 py-2 text-center text-xs font-semibold ${jour.valeur === jourActuel ? "bg-[#0072CE]/25 text-[#8fd0ff] ring-1 ring-[#0072CE]/50" : "bg-[#0f172a] text-slate-300"}`}
                >
                  {jour.label}
                  {jour.valeur === jourActuel && (
                    <span className="ml-1 text-[10px] font-normal opacity-80">
                      (auj.)
                    </span>
                  )}
                </div>
              ))}
            </div>
            {sections.map((section) => (
              <Fragment key={section.section}>
                {section.label !== "Matin" && (
                  <div className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5">
                    <div className="col-span-7 rounded-lg border-l-2 border-[#0072CE] bg-[#0f172a]/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#8fd0ff]">
                      {section.label}
                    </div>
                  </div>
                )}
                {section.horaires.map((creneau) =>
                  creneau.type === "PAUSE" ? (
                    <div
                      key={creneau.id}
                      className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5"
                    >
                      <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[10px] text-slate-400">
                        {libelleHoraire(creneau.debut, creneau.fin)}
                      </div>
                      <div className="col-span-6 flex items-center justify-center rounded-lg border border-dashed border-[#1e293b] bg-[repeating-linear-gradient(45deg,rgba(30,41,59,0.35)_0_6px,transparent_6px_12px)] px-2 text-[11px] text-slate-500">
                        Récréation
                      </div>
                    </div>
                  ) : (
                    <div
                      key={creneau.id}
                      className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5"
                    >
                      <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[10px] text-slate-500">
                        <span className="font-medium text-slate-400">
                          {libelleHoraire(creneau.debut, creneau.fin)}
                        </span>
                      </div>
                      {data.jours.map((jour) => {
                        const cellCourses =
                          parCellule.get(
                            `${jour.valeur}:${creneau.position}`,
                          ) ?? [];
                        const premiereClasse = cellCourses[0]?.classe?.label;
                        const classeRgb = premiereClasse
                          ? getClasseColorRgb(premiereClasse)
                          : null;
                        const cellBackground = classeRgb
                          ? `rgb(${classeRgb[0]} ${classeRgb[1]} ${classeRgb[2]} / 0.18)`
                          : undefined;
                        const cellBorder = classeRgb
                          ? `rgb(${classeRgb[0]} ${classeRgb[1]} ${classeRgb[2]} / 0.35)`
                          : undefined;
                        const isDragOver = false;
                        return (
                          <div
                            key={jour.valeur}
                            className={`group flex h-[2.8rem] flex-col gap-1 rounded-lg border p-1 transition-colors hover:border-[#334155] ${jour.valeur === jourActuel ? "border-[#0072CE]/25" : ""} ${isDragOver ? "border-white/70 bg-white/5" : ""}`}
                            style={
                              cellBackground
                                ? {
                                    backgroundColor: cellBackground,
                                    borderColor: cellBorder,
                                  }
                                : jour.valeur === jourActuel
                                  ? {}
                                  : { borderColor: "rgb(30 41 59 / 1)" }
                            }
                            onDragOver={(event) => {
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                            }}
                            onDragLeave={() => {}}
                            onDrop={async (event) => {
                              event.preventDefault();
                              const id =
                                event.dataTransfer.getData("text/plain");
                              if (!id || !semaineId) return;
                              await deplacerCours(
                                id,
                                jour.valeur,
                                creneau.position,
                              );
                              setCoursDraggedId(null);
                            }}
                          >
                            {cellCourses.map((course) => (
                              <CoursePill
                                key={course.id}
                                course={course}
                                draggedId={coursDraggedId}
                                onDragStart={(id) => setCoursDraggedId(id)}
                                onDragEnd={() => setCoursDraggedId(null)}
                                onOpen={() =>
                                  ouvrirCellule(
                                    jour.valeur,
                                    creneau.position,
                                    course,
                                  )
                                }
                              />
                            ))}
                            {cellCourses.length === 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  ouvrirCellule(jour.valeur, creneau.position)
                                }
                                className="flex h-[2.8rem] w-full items-center justify-center rounded-md text-lg text-slate-700 opacity-0 transition-opacity hover:bg-[#1e293b]/60 hover:text-[#8fd0ff] group-hover:opacity-100"
                                aria-label={`Placer un cours ${jour.label} ${libelleHoraire(creneau.debut, creneau.fin)}`}
                              >
                                +
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ),
                )}
              </Fragment>
            ))}
            {!loading && (
              <div className="mt-6 flex items-center justify-between text-xs text-slate-500">
                <span className="flex flex-wrap items-center gap-x-3">
                  <span>{data.grilles.length} cours affiché(s)</span>
                  {(() => {
                    const fait = data.grilles.filter(
                      (g) => g.statut === "FAIT",
                    ).length;
                    const nonFait = data.grilles.filter(
                      (g) => g.statut === "NON_FAIT",
                    ).length;
                    const verrouille = data.grilles.filter(
                      (g) => g.statut === "VERROUILLE",
                    ).length;
                    return (
                      <span className="flex flex-wrap items-center gap-x-3">
                        {fait > 0 && (
                          <span className="text-emerald-400">
                            {fait} fait(s)
                          </span>
                        )}
                        {nonFait > 0 && (
                          <span className="text-red-400">
                            {nonFait} non fait(s)
                          </span>
                        )}
                        {verrouille > 0 && (
                          <span className="text-orange-400">
                            {verrouille} verrouillé(s)
                          </span>
                        )}
                      </span>
                    );
                  })()}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void refresh(semaineId ?? undefined, saisonId)}
                >
                  Actualiser
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {modalOuvert && (
        <CoursDialog
          key={edtModalKey ?? "empty"}
          cours={coursOuvert}
          jour={modalJour}
          position={modalPosition}
          creneaux={creneaux as unknown as HoraireLike[]}
          classes={toutesClasses}
          enseignants={data.enseignants}
          matieres={data.matieres}
          salles={toutesSalles}
          edtSemaineId={semaineId || (coursOuvert?.edtSemaineId ?? null)}
          edtSemaineNumero={
            data.semainesEdt.find((item) => item.id === semaineId)?.numero ??
            null
          }
          defaultEnseignantId={defaultEnseignantId}
          defaultMatiereId={defaultMatiereId}
          semainesEdt={data.semainesEdt}
          onClose={() => {
            setModalOuvert(false);
            setCoursOuvert(null);
            setEdtModalKey(null);
          }}
          onSaved={async () => {
            await refresh(semaineId ?? undefined, saisonId);
          }}
        />
      )}

      {edtPdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div className="relative flex-1 overflow-hidden bg-white">
            <button
              onClick={() => {
                setEdtPdfModalOpen(false);
                setEdtPdfUrl((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return null;
                });
              }}
              className="absolute top-1 right-1 z-10 rounded bg-black/60 text-red-500 hover:bg-black/80 w-5 h-5 flex items-center justify-center cursor-pointer"
            >
              X
            </button>
            {edtPdfUrl && (
              <iframe
                src={edtPdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation EDT"
              />
            )}
          </div>
        </div>
      )}

      {fpjModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div className="relative flex-1 overflow-hidden bg-white">
            <button
              onClick={() => {
                setFpjModalOpen(false);
                setFpjPdfUrl((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return null;
                });
              }}
              className="absolute top-1 right-1 z-10 rounded bg-black/60 text-red-500 hover:bg-black/80 w-5 h-5 flex items-center justify-center cursor-pointer"
            >
              X
            </button>
            {fpjPdfUrl && (
              <iframe
                src={fpjPdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation FPJ"
              />
            )}
          </div>
        </div>
      )}

      <EdtPrimitifModal
        open={edtPrimitifOpen}
        onOpenChange={setEdtPrimitifOpen}
        semainesEdt={data.semainesEdt}
        grilles={data.grilles}
        jours={data.jours}
        tousHoraires={data.tousHoraires}
        saisonId={saison?.id}
        edtPrimitifData={edtPrimitifData}
        onRefresh={refreshEdtPrimitif}
        repartitions={repartitions}
        classes={toutesClasses}
        defaultEnseignantId={defaultEnseignantId}
        defaultMatiereId={defaultMatiereId}
      />
    </div>
  );
}
