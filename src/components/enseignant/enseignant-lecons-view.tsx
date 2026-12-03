"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import { VoiceTextarea } from "@/components/ui/voice-textarea";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  Play,
  Sparkles,
  Square,
  X,
  Zap,
} from "lucide-react";
import { RowActions } from "@/components/ui/row-actions";
import { ExportPdfButton } from "../ui/export-pdf-button";
import type { MediaItem } from "../mediatheque-view";
import {
  normalizeForMatch,
  rankRelatedMedia,
  type MediaLike,
} from "@/lib/media-relevance";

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

type LeconRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  categorie: string;
  titre: string;
  explication: string;
  date: string | null;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  lecons: LeconRow[];
  calendrier: {
    semaines: { n: number; lundi: string }[];
    nbSemaines: number;
    vacances: { debut: string; fin: string }[];
  } | null;
  semaineCourante: number;
};

const NONE = "__none__";

function LeconModal({
  lecon,
  medias,
  onClose,
}: {
  lecon: LeconRow;
  medias: MediaLike[];
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<MediaItem | null>(null);
  const [tagged, setTagged] = useState<MediaItem[]>([]);
  const [mediaQuery, setMediaQuery] = useState("");
  const [pendingSrcs, setPendingSrcs] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/enseignant/lecons/${encodeURIComponent(lecon.id)}/medias`,
          { credentials: "include" },
        );
        if (!res.ok) return;
        const data = (await res.json()) as { medias?: MediaItem[] };
        if (alive) {
          setTagged(data.medias ?? []);
          setMediaQuery("");
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      alive = false;
    };
  }, [lecon.id]);

  const taggedSet = useMemo(() => new Set(tagged.map((t) => t.src)), [tagged]);

  const suggestions = useMemo(
    () =>
      rankRelatedMedia(medias, lecon.titre, lecon.categorie).filter(
        (m) => !taggedSet.has(m.src),
      ),
    [medias, lecon.titre, lecon.categorie, taggedSet],
  );

  const searchResults = useMemo(() => {
    const q = normalizeForMatch(mediaQuery);
    if (!q) return [];
    return medias
      .filter(
        (m) =>
          normalizeForMatch(m.title).includes(q) ||
          normalizeForMatch(m.category ?? "").includes(q),
      )
      .sort((a, b) => a.title.localeCompare(b.title, "fr"));
  }, [medias, mediaQuery]);

  const toggleMedia = async (media: MediaItem) => {
    const isTagged = taggedSet.has(media.src);
    setPendingSrcs((prev) => new Set(prev).add(media.src));
    try {
      const url = `/api/enseignant/lecons/${encodeURIComponent(
        lecon.id,
      )}/medias`;
      if (isTagged) {
        const res = await fetch(url, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ src: media.src }),
        });
        if (!res.ok) throw new Error();
        setTagged((prev) => prev.filter((t) => t.src !== media.src));
      } else {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            src: media.src,
            title: media.title,
            type: media.type,
          }),
        });
        if (!res.ok) throw new Error();
        setTagged((prev) =>
          prev.some((t) => t.src === media.src) ? prev : [...prev, media],
        );
      }
    } catch {
      toast.error("Impossible de mettre à jour les médias.");
    } finally {
      setPendingSrcs((prev) => {
        const next = new Set(prev);
        next.delete(media.src);
        return next;
      });
    }
  };

  const renderMediaCard = (media: MediaItem, linked: boolean) => {
    const pending = pendingSrcs.has(media.src);
    return (
      <div
        key={media.src}
        className="group relative flex flex-col overflow-hidden rounded-lg border border-[#1e293b] bg-[#0f172a] transition hover:border-[#0072CE]/60"
      >
        <button
          type="button"
          onClick={() => setPreview(media)}
          title={`${media.title} — aperçu`}
          className="relative block aspect-4/3 w-full overflow-hidden bg-slate-900/80 text-left"
        >
          {media.type === "video" ? (
            <>
              <video
                src={media.src}
                className="h-full w-full object-cover"
                preload="metadata"
                muted
              />
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-black/60">
                  <Play className="h-3.5 w-3.5 translate-x-0.5 fill-current text-white" />
                </span>
              </span>
            </>
          ) : (
            <img
              src={media.src}
              alt={media.title}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
          )}
        </button>
        <Tooltip
          content={
            pending
              ? "Mise à jour de la liaison…"
              : linked
                ? "Délier de la leçon"
                : "Lier à la leçon"
          }
          position="left"
          wrapperClassName="absolute inline-flex top-1.5 right-1.5 z-10"
        >
          <button
            type="button"
            onClick={() => void toggleMedia(media)}
            aria-label={
              pending
                ? "Mise à jour de la liaison"
                : linked
                  ? "Délier de la leçon"
                  : "Lier à la leçon"
            }
            className={`flex h-6 w-6 items-center justify-center rounded-full bg-black/70 backdrop-blur-sm transition cursor-pointer ${
              linked
                ? "text-[#00A3E0] hover:text-[#67c7f5]"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {pending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Link2
                className={`h-3.5 w-3.5 ${linked ? "fill-current" : ""}`}
              />
            )}
          </button>
        </Tooltip>
        <span className="p-1.5">
          <span className="line-clamp-2 text-[11px] font-medium text-slate-300 transition-colors group-hover:text-white">
            {media.title}
          </span>
        </span>
      </div>
    );
  };

  return (
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>{lecon.titre}</DialogTitle>
      </DialogHeader>
      <div className="space-y-3 text-sm text-slate-200">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{lecon.categorie}</Badge>
          <Badge variant="outline">{lecon.niveau}</Badge>
        </div>
        {lecon.explication && (
          <>
            <p className="whitespace-pre-wrap text-slate-300">
              {lecon.explication}
            </p>
            <SpeechPlayer text={lecon.explication} />
          </>
        )}
      </div>

      <div className="mt-2 border-t border-[#1e293b] pt-3">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-[#67c7f5]" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Médias liés à la leçon
          </h4>
          <span className="rounded-full bg-[#1e293b] px-1.5 py-0.5 text-[10px] font-bold text-[#64748b]">
            {tagged.length}
          </span>
        </div>
        {tagged.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            Aucun média lié. Cochez une suggestion ou recherchez dans la
            médiathèque.
          </p>
        ) : (
          <div className="mt-2 grid max-h-44 grid-cols-3 gap-2 overflow-y-auto custom-scrollbar-hide sm:grid-cols-4">
            {tagged.map((media) => renderMediaCard(media, true))}
          </div>
        )}

        {suggestions.length > 0 && (
          <>
            <div className="mt-3 flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[#a78bfa]" />
              <h5 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Suggestions ({suggestions.length})
              </h5>
            </div>
            <div className="mt-2 grid max-h-44 grid-cols-3 gap-2 overflow-y-auto custom-scrollbar-hide sm:grid-cols-4">
              {suggestions.map((media) => renderMediaCard(media, false))}
            </div>
          </>
        )}

        <div className="mt-3">
          <SearchInput
            value={mediaQuery}
            onValueChange={setMediaQuery}
            placeholder="Rechercher dans la médiathèque..."
            className="w-full"
          />
        </div>
        {mediaQuery.trim() !== "" && (
          <div className="mt-2 grid max-h-44 grid-cols-3 gap-2 overflow-y-auto custom-scrollbar-hide sm:grid-cols-4">
            {searchResults.length === 0 ? (
              <p className="col-span-full text-xs text-slate-500">
                Aucun média trouvé dans la médiathèque.
              </p>
            ) : (
              searchResults.map((media) =>
                renderMediaCard(media, taggedSet.has(media.src)),
              )
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex justify-end">
        <Button variant="outline" onClick={onClose}>
          Fermer
        </Button>
      </div>

      {preview &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex flex-col bg-black/90 backdrop-blur-sm"
            onClick={() => setPreview(null)}
          >
            <Tooltip
              content="Fermer"
              position="left"
              wrapperClassName="absolute inline-flex top-3 right-3 z-10"
            >
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label="Fermer"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </Tooltip>
            <div
              className="flex flex-1 items-center justify-center p-6"
              onClick={(e) => e.stopPropagation()}
            >
              {preview.type === "video" ? (
                <video
                  src={preview.src}
                  controls
                  autoPlay
                  className="max-h-[80vh] max-w-full rounded-lg"
                />
              ) : (
                <img
                  src={preview.src}
                  alt={preview.title}
                  className="max-h-[80vh] max-w-full rounded-lg object-contain"
                />
              )}
            </div>
            <p className="pb-4 text-center text-xs text-slate-400">
              {preview.title}
            </p>
          </div>,
          document.body,
        )}
    </DialogContent>
  );
}

type LeconForm = {
  titre: string;
  explication: string;
  niveau: string;
  categorie: string;
  ordre: number;
  classeTypeId: string;
};

function LeconEditModal({
  lecon,
  classeTypes,
  onClose,
  onSaved,
}: {
  lecon: LeconRow;
  classeTypes: ClasseTypeRow[];
  onClose: () => void;
  onSaved: (updated: LeconRow) => void;
}) {
  const [form, setForm] = useState<LeconForm>({
    titre: lecon.titre,
    explication: lecon.explication,
    niveau: lecon.niveau,
    categorie: lecon.categorie,
    ordre: lecon.ordre,
    classeTypeId: lecon.classeTypeId,
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/enseignant/lecons/${lecon.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Échec de la mise à jour");
      }
      const updated = (await res.json()) as LeconRow;
      onSaved(updated);
      onClose();
      toast.success("Leçon modifiée.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Modifier la leçon</DialogTitle>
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
          <Label>Explication</Label>
          <VoiceTextarea
            value={form.explication}
            onValueChange={(v) => setForm((f) => ({ ...f, explication: v }))}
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

export function EnseignantLeconsView({ socket }: { socket?: Socket | null }) {
  const [loading, setLoading] = useState(true);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [lecons, setLecons] = useState<LeconRow[]>([]);
  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);
  const [periodeFilter, setPeriodeFilter] = useState<string>(NONE);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [query, setQuery] = useState("");

  const [leconLanceId, setLeconLanceId] = useState<string | null>(null);
  const [leconLotLance, setLeconLotLance] = useState<{
    ids: string[];
    periode: number | null;
    classeTypeId: string | null;
    libelle: string;
  } | null>(null);
  const [leconLotDialogOpen, setLeconLotDialogOpen] = useState(false);
  const [leconLotPeriode, setLeconLotPeriode] = useState<string>(NONE);
  const leconLotPeriodeInitialisee = useRef(false);
  const [leconLotClasseTypeId, setLeconLotClasseTypeId] = useState<string>(NONE);
  const socketRef = useRef<Socket | null | undefined>(socket);
  socketRef.current = socket;

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  // Périodes disponibles dans le calendrier scolaire
  const periodesDisponibles = useMemo(() => {
    const set = new Set<number>();
    if (calendrier?.periodes) {
      calendrier.periodes.forEach((_p, i) => set.add(i + 1));
    }
    return [...set].sort((a, b) => a - b);
  }, [calendrier]);
  const periodeCourante = periodeDeDate(new Date(), calendrier);

  useEffect(() => {
    if (leconLotPeriodeInitialisee.current) return;
    if (leconLotPeriode !== NONE) {
      leconLotPeriodeInitialisee.current = true;
      return;
    }
    if (
      periodeCourante === null ||
      !periodesDisponibles.includes(periodeCourante)
    ) {
      return;
    }

    setLeconLotPeriode(String(periodeCourante));
    leconLotPeriodeInitialisee.current = true;
  }, [leconLotPeriode, periodesDisponibles, periodeCourante]);

  // Libelles des classes (utilises dans le lot lance)
  const classeLabelOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const ct of classeTypes) m.set(ct.id, ct.label);
    return m;
  }, [classeTypes]);

  const [leconModal, setLeconModal] = useState<LeconRow | null>(null);
  const [leconEdit, setLeconEdit] = useState<LeconRow | null>(null);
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
  const [medias, setMedias] = useState<MediaLike[]>([]);

  const openEdit = (lecon: LeconRow) => setLeconEdit(lecon);

  const handleSaved = (updated: LeconRow) => {
    setLecons((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  };

  const lancerLecon = useCallback(
    (lecon: LeconRow) => {
      if (!socketRef.current?.connected) {
        toast.error("Connexion au serveur de diffusion indisponible.");
        return;
      }
      socketRef.current.emit("launch-lecon", {
        leconId: lecon.id,
        titre: lecon.titre,
        categorie: lecon.categorie,
        niveau: lecon.niveau,
        classeTypeId: lecon.classeTypeId,
        ordre: lecon.ordre,
        date: lecon.date,
        lanceurNom: enseignantInfo
          ? `${enseignantInfo.prenom ?? ""} ${enseignantInfo.nom ?? ""}`.trim()
          : undefined,
      });
      setLeconLanceId(lecon.id);
      setLeconLotLance(null);
      toast.success(`Leçon lancée : ${lecon.titre}`);
    },
    [enseignantInfo],
  );

  const arreterLancement = useCallback(() => {
    setLeconLanceId((current) => {
      if (current && socketRef.current?.connected) {
        socketRef.current.emit("stop-lecon", { leconId: current });
      }
      return null;
    });
    setLeconLotLance(null);
    toast.info("Lancement arrêté.");
  }, []);

  // Lancement par lot : les leçons d'une période partent ensemble.
  const lancerLeconLot = useCallback(
    async (periode: number, classeTypeIdLot: string | null) => {
      if (!socketRef.current?.connected) {
        toast.error("Connexion au serveur de diffusion indisponible.");
        return;
      }
      let lot: LeconRow[] = [];
      try {
        const params = new URLSearchParams({ periode: String(periode) });
        if (classeTypeIdLot) params.set("classeTypeId", classeTypeIdLot);
        const res = await fetch(
          `/api/enseignant/lecons?${params.toString()}`,
          { credentials: "include" },
        );
        if (res.ok) {
          const data = await res.json();
          lot = data.lecons ?? [];
        }
      } catch {
        // repli sur les leçons déjà chargées
      }
      if (lot.length === 0) {
        lot = lecons.filter(
          (l) =>
            (!classeTypeIdLot || l.classeTypeId === classeTypeIdLot),
        );
      }
      if (lot.length === 0) {
        toast.error("Aucune leçon trouvée pour cette période.");
        return;
      }

      const libelle = `${lot.length} leçon(s) - période ${periode}${
        classeTypeIdLot
          ? ` - ${classeLabelOf.get(classeTypeIdLot) ?? classeTypeIdLot}`
          : ""
      }`;

      socketRef.current.emit("launch-lecon-lot", {
        lecons: lot.map((l) => ({
          leconId: l.id,
          titre: l.titre,
          categorie: l.categorie,
          niveau: l.niveau,
          classeTypeId: l.classeTypeId ?? undefined,
          ordre: l.ordre,
          date: l.date,
        })),
        lanceurNom: enseignantInfo
          ? `${enseignantInfo.prenom ?? ""} ${enseignantInfo.nom ?? ""}`.trim()
          : undefined,
      });

      setLeconLotLance({
        ids: lot.map((l) => l.id),
        periode,
        classeTypeId: classeTypeIdLot,
        libelle,
      });
      setLeconLanceId(null);
      setLeconLotDialogOpen(false);
      toast.success(`Lot de leçons lancé : ${libelle}`);
    },
    [lecons, classeLabelOf, enseignantInfo],
  );

  const arreterLeconLot = useCallback(() => {
    setLeconLotLance((current) => {
      if (current && socketRef.current?.connected) {
        socketRef.current.emit("stop-lecon-lot", {
          lotIds: current.ids,
        });
      }
      return null;
    });
    toast.info("Lancement de lot arrêté.");
  }, []);

  // Arrête automatiquement le lancement si le prof quitte l'onglet
  const leconLanceRef = useRef(leconLanceId);
  leconLanceRef.current = leconLanceId;
  useEffect(() => {
    return () => {
      if (leconLanceRef.current && socketRef.current?.connected) {
        socketRef.current.emit("stop-lecon", {
          leconId: leconLanceRef.current,
        });
      }
    };
  }, [socket]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      if (periodeFilter !== NONE) {
        const p = calendrier?.periodes[Number(periodeFilter) - 1];
        if (p) {
          params.set("dateFrom", String(p.debut));
          params.set("dateTo", String(p.fin));
        }
      }
      if (semaine === null) {
        // "Toutes les semaines" : aucun filtre de date
      } else if (semaine != null) {
        params.set("semaine", String(semaine));
      } else if (semaineCourante != null) {
        params.set("semaine", String(semaineCourante));
      }
      const qs = params.toString();
      const res = await fetch(`/api/enseignant/lecons${qs ? `?${qs}` : ""}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Non autorisé");
      const data = (await res.json()) as ApiResponse & {
        calendrier?: CalendrierScolaire | null;
        semaineCourante?: number;
      };
      setClasseTypes(data.classeTypes ?? []);
      setLecons(data.lecons ?? []);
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
  }, [classeTypeId, periodeFilter, semaine, semaineCourante]);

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
        if (alive)     setEnseignantLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Notifications de réponses élèves (websocket) pour les leçons lancées
  useEffect(() => {
    if (!socket) return;
    const handleSoumise = (data: {
      leconId: string;
      eleveId: string;
      eleveName?: string;
    }) => {
      toast.info("Réponse reçue", {
        description: `${data.eleveName || "Un élève"} a répondu à la leçon.`,
        duration: 4000,
      });
    };
    socket.on("lecon-reponse-soumise", handleSoumise);
    return () => {
      socket.off("lecon-reponse-soumise", handleSoumise);
    };
  }, [socket]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/mediatheque", { credentials: "include" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          categories?: { name: string; items: MediaItem[] }[];
          videoCategories?: { name: string; items: MediaItem[] }[];
        };
        const items: MediaLike[] = [
          ...(data.categories ?? []).flatMap((c) =>
            c.items.map((item) => ({ ...item, category: c.name })),
          ),
          ...(data.videoCategories ?? []).flatMap((c) =>
            c.items.map((item) => ({ ...item, category: c.name })),
          ),
        ];
        if (alive) setMedias(items);
      } catch {
        // ignore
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
    return lecons.filter((lecon) => {
      if (classeTypeId !== NONE && lecon.classeTypeId !== classeTypeId)
        return false;
      if (!q) return true;
      const haystack = [
        lecon.titre,
        lecon.categorie,
        lecon.niveau,
        lecon.explication,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [lecons, classeTypeId, query]);

  const total = filtres.length;

  const handleExportLeconsPdf = async () => {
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
        ? `Liste des leçons - ${classeText ? `${classeText} - ` : ""}${semaineText}`
        : "Liste des leçons (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Liste des leçons",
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
      doc.text("LISTE DES LEÇONS", pageWidth / 2, 25, { align: "center" });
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
        .map((lecon) => {
          const classeLabel = classeLabelMap.get(lecon.classeTypeId) ?? "-";
          return [
            String(lecon.ordre),
            classeLabel,
            lecon.categorie || "-",
            lecon.titre || "-",
            lecon.explication || "-",
          ];
        });

      autoTable(doc, {
        startY: tableStartY,
        head: [["#", "Classe", "Catégorie", "Titre", "Explication"]],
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
        subLabel={"Banque de leçons"}
        labelCount={"leçon"}
        total={total}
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
        handleExportPdf={handleExportLeconsPdf}
        headerActions={
          <div className="flex items-center gap-2">
            <Button
              className="rounded-xl bg-[#22c55e] font-semibold text-white hover:bg-[#16a34a]"
              onClick={() => setLeconLotDialogOpen(true)}
              disabled={!!socket && !socket.connected}
              title={
                leconLotLance
                  ? "Un lot de leçons est déjà en cours"
                  : "Lancer les leçons d'une période"
              }
            >
              <Zap className="h-4 w-4" />
            </Button>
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
              {classeTypeId === NONE
                ? "Sélectionnez un niveau pour voir les leçons."
                : "Aucune leçon disponible pour ce périmètre."}
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              {leconLanceId && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-2 text-xs font-medium text-[#67c7f5]">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                    </span>
                    Lancement en cours :{" "}
                    {lecons.find((l) => l.id === leconLanceId)?.titre ??
                      "Leçon"}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={arreterLancement}
                  >
                    Arrêter
                  </Button>
                </div>
              )}
              {leconLotLance && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-2 text-xs font-medium text-[#67c7f5]">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                    </span>
                    Lot de leçons en cours : {leconLotLance.libelle}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={arreterLeconLot}
                  >
                    Arrêter le lot
                  </Button>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtres.map((lecon, i) => (
                  <div
                    key={lecon.id}
                    className="relative rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-4 text-left transition hover:border-[#67c7f5]/40 hover:bg-[#111827]"
                  >
                    <div className="flex flex-wrap gap-2">
                      <Badge
                        variant="outline"
                        className={getClasseBadgeClass(`#${i + 1}`)}
                      >
                        #{i + 1}
                      </Badge>
                      {lecon.date && (
                        <Badge
                          variant="outline"
                          className={`text-[11px] ${getClasseBadgeClass(
                            new Date(lecon.date).toLocaleDateString("fr-FR"),
                          )}`}
                        >
                          {new Date(lecon.date).toLocaleDateString("fr-FR")}
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={getClasseBadgeClass(lecon.niveau)}
                      >
                        {lecon.niveau}
                      </Badge>
                      <Badge
                        variant="secondary"
                        className={getClasseBadgeClass(lecon.categorie)}
                      >
                        {lecon.categorie}
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs font-medium text-white line-clamp-2">
                      {lecon.titre}
                    </p>
                    <RowActions
                      className="absolute top-3 right-2"
                      actions={[
                        {
                          label:
                            leconLanceId === lecon.id
                              ? "Arrêter le lancement"
                              : "Lancer",
                          icon:
                            leconLanceId === lecon.id ? (
                              <Square className="h-4 w-4" />
                            ) : (
                              <Zap className="h-4 w-4" />
                            ),
                          onClick: () => {
                            if (leconLanceId === lecon.id) {
                              arreterLancement();
                            } else {
                              lancerLecon(lecon);
                            }
                          },
                        },
                        {
                          label: "Modifier",
                          onClick: () => openEdit(lecon),
                        },
                        {
                          label: "Voir",
                          icon: <Info className="h-4 w-4" />,
                          onClick: () => setLeconModal(lecon),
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
        open={!!leconModal}
        onOpenChange={(open) => !open && setLeconModal(null)}
      >
        {leconModal && (
          <LeconModal
            lecon={leconModal}
            medias={medias}
            onClose={() => setLeconModal(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={!!leconEdit}
        onOpenChange={(open) => !open && setLeconEdit(null)}
      >
        {leconEdit && (
          <LeconEditModal
            lecon={leconEdit}
            classeTypes={classeTypes}
            onClose={() => setLeconEdit(null)}
            onSaved={handleSaved}
          />
        )}
      </Dialog>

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
                title="Prévisualisation Leçons"
              />
            )}
          </div>
        </div>
      )}

      {/* Dialogue : choix de la période à lancer (lot de leçons) */}
      {leconLotDialogOpen && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setLeconLotDialogOpen(false);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Lancer les leçons</DialogTitle>
              <DialogDescription>
                Les leçons de la période choisie seront envoyées aux élèves en
                une seule fois.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <Label htmlFor="lot-periode-lecon">Période</Label>
                <Select
                  value={leconLotPeriode}
                  onValueChange={setLeconLotPeriode}
                >
                  <SelectTrigger
                    id="lot-periode-lecon"
                    className="mt-1 w-full"
                  >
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
                <Label htmlFor="lot-classe-lecon">Niveau (optionnel)</Label>
                <Select
                  value={leconLotClasseTypeId}
                  onValueChange={setLeconLotClasseTypeId}
                >
                  <SelectTrigger
                    id="lot-classe-lecon"
                    className="mt-1 w-full"
                  >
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
              <Button variant="outline" onClick={() => setLeconLotDialogOpen(false)}>
                Annuler
              </Button>
              <Button
                disabled={leconLotPeriode === NONE || !socket?.connected}
                onClick={() => {
                  const periode = Number(leconLotPeriode);
                  if (Number.isNaN(periode)) return;
                  void lancerLeconLot(
                    periode,
                    leconLotClasseTypeId === NONE ? null : leconLotClasseTypeId,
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
    </div>
  );
}
