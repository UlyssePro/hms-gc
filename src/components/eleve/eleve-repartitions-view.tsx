import { useCallback, useEffect, useMemo, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { Info } from "lucide-react";
import { ExportPdfButton } from "../ui/export-pdf-button";

import {
  libelleSemaine,
  libelleSemaineEtendu,
  type CalendrierScolaire,
} from "@/lib/repartition";
import HeadCardPage from "../HeadCardPage";
import { getClasseBadgeClass } from "@/lib/badge-colors";

type ContentItem = {
  id: string;
  type: "lecon" | "exercice" | "quiz" | "examen";
  titre: string;
  date: string | null;
  classeTypeId: string;
  categorie: string;
  niveau: string;
  ordre: number;
};

type ApiResponse = {
  seances: Seance[];
  calendrier: CalendrierScolaire | null;
  semaineCourante: number;
};

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

type Seance = {
  id: string;
  date: string;
  classeId: string;
  position: number | null;
  leconId: string | null;
  exerciceId: string | null;
  quizId: string | null;
  examenId: string | null;
  contenu: string | null;
  lecon?: { id: string; titre: string } | null;
  exercice?: { id: string; titre: string } | null;
  quiz?: { id: string; titre: string } | null;
  examen?: { id: string; titre: string } | null;
};

const NONE = "__none__";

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

function SeanceModal({
  seance,
  onClose,
}: {
  seance: Seance;
  onClose: () => void;
}) {
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Détail de la séance</DialogTitle>
      </DialogHeader>
      <div className="space-y-2 text-sm text-slate-200">
        <p className="text-xs text-slate-400">{formatDate(seance.date)}</p>
        {seance.position != null && (
          <p className="text-xs text-slate-400">Créneau {seance.position}</p>
        )}
        {seance.contenu && (
          <p className="whitespace-pre-wrap text-slate-300">{seance.contenu}</p>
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

export function EleveRepartitionsView() {
  const [loading, setLoading] = useState(true);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [items, setItems] = useState<ContentItem[]>([]);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState(1);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);

  const [seanceModal, setSeanceModal] = useState<Seance | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      if (semaine != null) params.set("semaine", String(semaine));
      const qs = params.toString();

      const [calRes, leconsRes, exercicesRes, quizRes, examensRes] =
        await Promise.all([
          fetch("/api/periode-scolaire", { credentials: "include" }),
          fetch(`/api/eleves/me/lecons${qs ? `?${qs}` : ""}`, {
            credentials: "include",
          }),
          fetch(`/api/eleves/me/exercices${qs ? `?${qs}` : ""}`, {
            credentials: "include",
          }),
          fetch(`/api/eleves/me/quiz${qs ? `?${qs}` : ""}`, {
            credentials: "include",
          }),
          fetch(`/api/eleves/me/examens${qs ? `?${qs}` : ""}`, {
            credentials: "include",
          }),
        ]);

      const calData = calRes.ok ? await calRes.json() : null;
      const leconsData = leconsRes.ok ? await leconsRes.json() : null;
      const exercicesData = exercicesRes.ok ? await exercicesRes.json() : null;
      const quizData = quizRes.ok ? await quizRes.json() : null;
      const examensData = examensRes.ok ? await examensRes.json() : null;

      if (calData) {
        setCalendrier({
          periodes: calData.periodes ?? [],
          vacances: calData.vacances ?? [],
          semaines: [],
          nbSemaines: 0,
          debut: null,
          fin: null,
          joursDeCours: 0,
          joursParPeriode: {},
        });
      }

      const mergedClasseTypes =
        leconsData?.classeTypes ??
        exercicesData?.classeTypes ??
        quizData?.classeTypes ??
        examensData?.classeTypes ??
        [];
      setClasseTypes(mergedClasseTypes);

      const mergedCalendrier =
        leconsData?.calendrier ??
        exercicesData?.calendrier ??
        quizData?.calendrier ??
        examensData?.calendrier ??
        null;
      if (mergedCalendrier) {
        setCalendrier((prev) => ({
          ...(prev ?? {
            periodes: [],
            vacances: [],
            semaines: [],
            nbSemaines: 0,
            debut: null,
            fin: null,
            joursDeCours: 0,
            joursParPeriode: {},
          }),
          ...mergedCalendrier,
        }));
      }

      const mergedSemaineCourante =
        leconsData?.semaineCourante ??
        exercicesData?.semaineCourante ??
        quizData?.semaineCourante ??
        examensData?.semaineCourante ??
        1;
      setSemaineCourante(mergedSemaineCourante);

      const lecons = leconsData?.lecons ?? [];
      const exercices = exercicesData?.exercices ?? [];
      const quizItems = quizData?.quiz ?? [];
      const examens = examensData?.examens ?? [];

      const mapped: ContentItem[] = [
        ...lecons.map((l: any) => ({
          id: l.id,
          type: "lecon" as const,
          titre: l.titre,
          date: l.date ?? null,
          classeTypeId: l.classeTypeId,
          categorie: l.categorie,
          niveau: l.niveau,
          ordre: l.ordre,
        })),
        ...exercices.map((e: any) => ({
          id: e.id,
          type: "exercice" as const,
          titre: e.titre,
          date: e.date ?? null,
          classeTypeId: e.classeTypeId,
          categorie: e.categorie,
          niveau: e.niveau,
          ordre: e.ordre,
        })),
        ...quizItems.map((q: any) => ({
          id: q.id,
          type: "quiz" as const,
          titre: q.titre,
          date: q.date ?? null,
          classeTypeId: q.classeTypeId,
          categorie: q.categorie,
          niveau: q.niveau,
          ordre: q.ordre,
        })),
        ...examens.map((e: any) => ({
          id: e.id,
          type: "examen" as const,
          titre: e.titre,
          date: e.date ?? null,
          classeTypeId: e.classeTypeId,
          categorie: e.categorie,
          niveau: e.niveau,
          ordre: e.ordre,
        })),
      ];

      setItems(mapped);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [classeTypeId, semaine]);

  useEffect(() => {
    void load();
  }, [load]);

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante);

  const filtres = useMemo(() => {
    const q = query.trim().toLowerCase();
    const lundiSemaine = calendrier?.semaines.find(
      (s) => s.n === semaineActive,
    )?.lundi;
    const debut = lundiSemaine ? new Date(lundiSemaine) : null;
    const fin = debut
      ? new Date(debut.getTime() + 6 * 24 * 60 * 60 * 1000)
      : null;

    return items.filter((item) => {
      if (classeTypeId !== NONE && item.classeTypeId !== classeTypeId) {
        return false;
      }
      if (debut && fin && item.date) {
        const d = new Date(item.date);
        if (d < debut || d > fin) return false;
      }
      if (!q) return true;
      const haystack = [item.titre, item.categorie, item.niveau]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, query, classeTypeId, semaineActive, calendrier]);

  return (
    <div className="animate-fadeIn">
      <HeadCardPage
        subLabel={"Mes répartitions"}
        labelCount={"répartition"}
        total={filtres.length}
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
              Aucune répartition pour ce périmètre.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtres.map((item, i) => (
                <div
                  key={`${item.type}-${item.id}`}
                  className="rounded-2xl border border-[#1e293b] bg-[#0f172a]/50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={getClasseBadgeClass(`#${i + 1}`)}
                      >
                        #{i + 1}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[11px] ${getClasseBadgeClass(
                          item.date
                            ? new Date(item.date).toLocaleDateString("fr-FR")
                            : "",
                        )}`}
                      >
                        {item.date
                          ? new Date(item.date).toLocaleDateString("fr-FR")
                          : "—"}
                      </Badge>
                      <Badge variant="secondary">
                        {item.type.toUpperCase()}
                      </Badge>
                    </div>
                    <Tooltip content="Voir les détails de la séance">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-[#a52bca] hover:text-[#c352e6]"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSeanceModal({
                            id: item.id,
                            date: item.date ?? new Date().toISOString(),
                            classeId: "",
                            position: null,
                            leconId: null,
                            exerciceId: null,
                            quizId: null,
                            examenId: null,
                            contenu: item.titre,
                            lecon:
                              item.type === "lecon"
                                ? { id: item.id, titre: item.titre }
                                : null,
                            exercice:
                              item.type === "exercice"
                                ? { id: item.id, titre: item.titre }
                                : null,
                            quiz:
                              item.type === "quiz"
                                ? { id: item.id, titre: item.titre }
                                : null,
                            examen:
                              item.type === "examen"
                                ? { id: item.id, titre: item.titre }
                                : null,
                          });
                        }}
                        aria-label="Voir les détails de la séance"
                      >
                        <Info className="h-4 w-4" />
                      </Button>
                    </Tooltip>
                  </div>
                  <p className="mt-2 text-sm font-medium text-white line-clamp-2">
                    {item.titre}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-300">
                    <Badge
                      variant="outline"
                      className={getClasseBadgeClass(item.niveau)}
                    >
                      {item.niveau}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={getClasseBadgeClass(item.categorie)}
                    >
                      {item.categorie}
                    </Badge>
                  </div>
                </div>
               ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={!!seanceModal}
        onOpenChange={(open) => !open && setSeanceModal(null)}
      >
        {seanceModal && (
          <SeanceModal
            seance={seanceModal}
            onClose={() => setSeanceModal(null)}
          />
        )}
      </Dialog>
    </div>
  );
}
