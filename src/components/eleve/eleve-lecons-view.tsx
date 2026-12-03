import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchInput } from "@/components/ui/search-input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Image as ImageIcon, Info, Lock, Play, X } from "lucide-react";
import { RowActions } from "@/components/ui/row-actions";

import {
  libelleSemaine,
  libelleSemaineEtendu,
  type CalendrierScolaire,
} from "@/lib/repartition";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import HeadCardPage from "../HeadCardPage";
import type { LaunchLeconEvent } from "./eleve-shell";
import type { MediaItem } from "../mediatheque-view";
import MiniSpeechPlayer from "../speech/MiniSpeechPlayer";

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
};

const NONE = "__none__";

function LeconModal({
  lecon,
  lance = false,
  onClose,
}: {
  lecon: LeconRow;
  lance?: boolean;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<MediaItem | null>(null);
  const [medias, setMedias] = useState<MediaItem[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/eleves/me/lecons/${encodeURIComponent(lecon.id)}/medias`,
          { credentials: "include" },
        );
        if (!res.ok) return;
        const data = (await res.json()) as { medias?: MediaItem[] };
        if (alive) setMedias(data.medias ?? []);
      } catch {
        // ignore
      }
    })();
    return () => {
      alive = false;
    };
  }, [lecon.id]);

  return (
    <DialogContent
      className="max-w-2xl"
      showCloseButton={!lance}
      onEscapeKeyDown={lance ? (e) => e.preventDefault() : undefined}
      onPointerDownOutside={lance ? (e) => e.preventDefault() : undefined}
      onInteractOutside={lance ? (e) => e.preventDefault() : undefined}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {lance && <Lock className="h-4 w-4 text-[#0072CE]" />}
          {lecon.titre}
        </DialogTitle>
      </DialogHeader>
      <div className="space-y-3 text-sm text-slate-200">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{lecon.categorie}</Badge>
          <Badge variant="outline">{lecon.niveau}</Badge>
        </div>
        {lecon.explication && (
          <div>
            <p className="whitespace-pre-wrap mb-4 text-slate-300">
              {lecon.explication}
            </p>
            <MiniSpeechPlayer text={lecon.titre + "\n" + lecon.explication} />
          </div>
        )}
      </div>

      <div className="mt-2 border-t border-[#1e293b] pt-3">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-[#67c7f5]" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Médias liés à la leçon
          </h4>
          <span className="rounded-full bg-[#1e293b] px-1.5 py-0.5 text-[10px] font-bold text-[#64748b]">
            {medias.length}
          </span>
        </div>
        {medias.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            Aucun média lié à cette leçon.
          </p>
        ) : (
          <div className="mt-2 grid max-h-56 grid-cols-3 gap-2 overflow-y-auto custom-scrollbar-hide sm:grid-cols-4">
            {medias.map((media) => (
              <button
                key={media.src}
                type="button"
                onClick={() => setPreview(media)}
                title={media.title}
                className="group relative flex flex-col overflow-hidden rounded-lg border border-[#1e293b] bg-[#0f172a] text-left transition hover:border-[#0072CE]/60 cursor-pointer"
              >
                <span className="relative block aspect-4/3 w-full overflow-hidden bg-slate-900/80">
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
                </span>
                <span className="p-1.5">
                  <span className="line-clamp-2 text-[11px] font-medium text-slate-300 transition-colors group-hover:text-white">
                    {media.title}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {!lance && (
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
        </div>
      )}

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

export function EleveLeconsView({
  launchEvent,
}: {
  launchEvent?: LaunchLeconEvent | null;
}) {
  const [loading, setLoading] = useState(true);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [lecons, setLecons] = useState<LeconRow[]>([]);
  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [query, setQuery] = useState("");

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  const [leconModal, setLeconModal] = useState<LeconRow | null>(null);

  // Leçon lancée par l'enseignant (websocket)
  const [leconLance, setLeconLance] = useState<LeconRow | null>(null);
  const prevLeconLanceRef = useRef<LaunchLeconEvent | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      if (semaine != null) params.set("semaine", String(semaine));
      const qs = params.toString();
      const res = await fetch(`/api/eleves/me/lecons${qs ? `?${qs}` : ""}`, {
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
  }, [classeTypeId, semaine]);

  useEffect(() => {
    void load();
  }, [load]);

  // Résolution de la leçon lancée (websocket) contre la liste chargée
  useEffect(() => {
    const ev = launchEvent;
    if (!ev?.leconId) {
      setLeconLance(null);
      prevLeconLanceRef.current = null;
      return;
    }
    const local = lecons.find((l) => l.id === ev.leconId);
    if (!local) {
      // Liste pas encore chargée ou leçon non concernée pour cet élève
      return;
    }
    if (prevLeconLanceRef.current !== ev) {
      prevLeconLanceRef.current = ev;
      toast.info("Leçon lancée", {
        description: `L'enseignant a lancé : ${local.titre}`,
        duration: 4000,
      });
    }
    setLeconLance(local);
  }, [launchEvent, lecons]);

  const modalLecon = leconLance ?? leconModal;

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

  return (
    <div
      className={
        leconLance ? "pointer-events-none select-none" : "animate-fadeIn"
      }
    >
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
              {classeTypeId === NONE
                ? "Sélectionnez un niveau pour voir les leçons."
                : "Aucune leçon disponible pour ce périmètre."}
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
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

      {/* Bandeau fixe pendant la leçon lancée */}
      {leconLance && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center">
          <div className="mt-2 flex items-center gap-2 rounded-full border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-1.5 text-xs font-medium text-[#67c7f5] shadow-lg">
            <Lock className="h-3.5 w-3.5" />
            Leçon en cours — page en lecture seule
          </div>
        </div>
      )}

      <Dialog
        open={!!modalLecon}
        onOpenChange={(open) => {
          if (!open && !leconLance) setLeconModal(null);
        }}
      >
        {modalLecon && (
          <LeconModal
            lecon={modalLecon}
            lance={!!leconLance}
            onClose={() => setLeconModal(null)}
          />
        )}
      </Dialog>
    </div>
  );
}
