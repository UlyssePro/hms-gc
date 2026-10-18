import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Socket } from "socket.io-client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
DialogDescription,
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
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { VoiceTextarea } from "@/components/ui/voice-textarea";
import { Lock, Send } from "lucide-react";

import {
  type CalendrierScolaire,
} from "@/lib/repartition";
import { similarite, mentionPour } from "@/lib/notation-exercice";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import HeadCardPage from "../HeadCardPage";
import {
  useEleveNav,
  type EleveShellUser,
  type LaunchExerciceEvent,
} from "./eleve-shell";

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
  reponseEleve: string | null;
  ordre: number;
  categorie: string;
  niveau: string;
  periode: number | null;
  date: string | null;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  exercices: ExerciceRow[];
  reponses: { exerciceId: string; reponseEleve: string | null }[];
};

const NONE = "__none__";

function ExerciceTraitementModal({
  exercice,
  reponseEleve,
  onReponseChange,
  saving,
  onSubmit,
}: {
  exercice: ExerciceRow;
  reponseEleve: string;
  onReponseChange: (value: string) => void;
  saving: boolean;
  onSubmit: () => void;
}) {
  const mention = reponseEleve.trim()
    ? mentionPour(similarite(exercice.reponse ?? "", reponseEleve))
    : null;
  return (
    <DialogContent
      className="sm:max-w-xl [&>button]:hidden"
      onEscapeKeyDown={(e) => e.preventDefault()}
      onPointerDownOutside={(e) => e.preventDefault()}
      onInteractOutside={(e) => e.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#0072CE]" />
          Exercice lancé par l&apos;enseignant
        </DialogTitle>
      </DialogHeader>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{exercice.categorie}</Badge>
          <Badge variant="outline">{exercice.niveau}</Badge>
          {exercice.date && (
            <Badge variant="outline" className="text-[11px]">
              {new Date(exercice.date).toLocaleDateString("fr-FR")}
            </Badge>
          )}
        </div>
        <p className="whitespace-pre-wrap text-sm text-slate-200">
          {exercice.titre || "Exercice sans titre"}
        </p>
        <div className="grid gap-2">
          <Label htmlFor="reponse-eleve">Votre réponse</Label>
          <VoiceTextarea
            id="reponse-eleve"
            value={reponseEleve}
            onValueChange={(v) => onReponseChange(v)}
            placeholder="Saisissez votre réponse ici..."
            rows={6}
            className="resize-none"
          />
        </div>
        {mention && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 px-3 py-2">
            <span className="text-xs text-slate-400">Évaluation</span>
            <Badge variant={mention.variant} className="text-[11px]">
              {mention.label} · {mention.pourcentage}%
            </Badge>
          </div>
        )}
      </div>
      <div className="mt-4 flex justify-end">
        <Button onClick={onSubmit} disabled={saving || !reponseEleve.trim()}>
          <Send className="h-4 w-4" />
          {saving ? "Envoi..." : "Envoyer ma réponse"}
        </Button>
      </div>
    </DialogContent>
  );
}

export function EleveExercicesView({
  socket,
  user,
}: {
  socket?: Socket | null;
  user?: EleveShellUser | null;
}) {
  const [loading, setLoading] = useState(true);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [exercices, setExercices] = useState<ExerciceRow[]>([]);
  // Toutes les réponses déjà faites par l'élève (hors filtre semaine),
  // utilisées pour pré-remplir la modale de lot.
  const [reponsesEleve, setReponsesEleve] = useState<
    Record<string, string>
  >({});
  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(
    null,
  );
  const [semaineCourante, setSemaineCourante] = useState<number | null>(
    null,
  );
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [query, setQuery] = useState("");

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  // Exercice lancé par l'enseignant (via le contexte du shell)
  const { exerciceLance: launchEvent } = useEleveNav();

  // Lancement d'un lot d'exercices par l'enseignant (websocket)
  const [lotLance, setLotLance] = useState<
    {
      id: string;
      titre: string | null;
      categorie: string;
      niveau: string;
      ordre: number;
      reponseEleve: string | null;
      periode?: number;
    }[]
    | null
  >(null);
  const [reponsesLot, setReponsesLot] = useState<Record<string, string>>({});
  const [savingLot, setSavingLot] = useState(false);

  const socketRef = useRef<Socket | null | undefined>(socket);
  socketRef.current = socket;
  const userRef = useRef<EleveShellUser | null | undefined>(user);
  userRef.current = user;
  const prevLanceIdRef = useRef<LaunchExerciceEvent | null | undefined>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      if (semaine != null) params.set("semaine", String(semaine));
      const qs = params.toString();
      const res = await fetch(
        `/api/eleves/me/exercices${qs ? `?${qs}` : ""}`,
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
      const map: Record<string, string> = {};
      for (const r of data.reponses ?? []) {
        if (r.exerciceId && r.reponseEleve) map[r.exerciceId] = r.reponseEleve;
      }
      setReponsesEleve(map);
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

  // Suppression d'une réponse par l'enseignant : on rafraîchit la liste
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handleSupprimee = (data: { exerciceId?: string; eleveId?: string }) => {
      console.log("[EleveExercices] Received exercice-reponse-supprimee:", data);
      toast.info("Réponse supprimée", {
        description:
          "L'enseignant a supprimé une réponse. La liste des exercices a été actualisée.",
        duration: 4000,
      });
      loadRef.current();
    };
    s.on("exercice-reponse-supprimee", handleSupprimee);
    return () => {
      s.off("exercice-reponse-supprimee", handleSupprimee);
    };
  }, [socket]);

  // Résolution du lot lancé (contexte du shell).
  // Le lot envoyé par le prof contient TOUS les exercices de la période :
  // c'est lui qu'on affiche, sans dépendre de la liste chargée (qui n'est
  // filtrée que sur la semaine courante et les Répartitions).
  useEffect(() => {
    const lotPayload = Array.isArray(launchEvent?.exercices)
      ? launchEvent.exercices
      : [];
    if (lotPayload.length === 0) {
      setLotLance(null);
      setReponsesLot({});
      prevLanceIdRef.current = null;
      return;
    }

    // Enrichissement avec ce que l'élève a déjà répondu : les réponses
    // connues (toutes périodes/semaines confondues) pré-remplissent la
    // modale, la liste chargée ne servant qu'aux métadonnées d'affichage.
    const connus = new Map(exercices.map((e) => [e.id, e]));
    const lot = lotPayload
      .map((item) => {
        const connu = connus.get(item.exerciceId);
        const dejaFaite = reponsesEleve[item.exerciceId];
        return {
          id: item.exerciceId,
          titre: item.titre ?? connu?.titre ?? null,
          categorie: item.categorie ?? connu?.categorie ?? "",
          niveau: item.niveau ?? connu?.niveau ?? "",
          ordre: item.ordre ?? connu?.ordre ?? 0,
          periode: item.periode ?? connu?.periode ?? undefined,
          reponseEleve:
            dejaFaite ?? connu?.reponseEleve ?? null,
        };
      })
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));

    if (prevLanceIdRef.current !== launchEvent) {
      prevLanceIdRef.current = launchEvent;
      toast.info("Exercices lancés", {
        description: `${lot.length} exercice(s) · période ${
          lotPayload[0]?.periode ?? "—"
        }`,
        duration: 4000,
      });
    }
    setLotLance(lot);
    setReponsesLot((prev) => {
      const next: Record<string, string> = {};
      for (const ex of lot) next[ex.id] = prev[ex.id] ?? ex.reponseEleve ?? "";
      return next;
    });
  }, [launchEvent, exercices, reponsesEleve]);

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

  // Envoi du lot complet : le serveur scanne chaque exercice, calcule la
  // note du lot (somme sur 20) et l'enregistre dans la table Note.
  const envoyerLot = useCallback(async () => {
    if (!lotLance) return;
    setSavingLot(true);
    try {
      // Le lot part entier : les exercices sans réponse comptent pour 0
      const reponses = lotLance.map((ex) => ({
        exerciceId: ex.id,
        reponseEleve: (reponsesLot[ex.id] ?? "").trim(),
      }));
      if (reponses.every((r) => r.reponseEleve === "")) {
        toast.error("Saisissez au moins une réponse.");
        return;
      }
      const nbRepondues = reponses.filter((r) => r.reponseEleve !== "").length;

      const res = await fetch("/api/eleves/me/exercices/lot/reponse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          periode: lotLance[0]?.periode,
          reponses,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Échec de l'envoi");
      }
      const result = (await res.json()) as {
        total: number;
        exercices: { exerciceId: string; score: number; note: number }[];
      };

      // Notification temps réel à l'enseignant (une par exercice répondu)
      const s = socketRef.current;
      if (s?.connected) {
        for (const r of reponses) {
          if (r.reponseEleve === "") continue;
          s.emit("submit-exercice-reponse", {
            exerciceId: r.exerciceId,
            eleveId: userRef.current?.id ?? "",
            eleveName: userRef.current?.name ?? "",
          });
        }
      }

      setExercices((prev) =>
        prev.map((e) => {
          const envoyee = reponses.find((r) => r.exerciceId === e.id);
          return envoyee && envoyee.reponseEleve !== ""
            ? { ...e, reponseEleve: envoyee.reponseEleve }
            : e;
        }),
      );
      // Mémorise les réponses envoyées pour pré-remplir une prochaine modale
      setReponsesEleve((prev) => {
        const next = { ...prev };
        for (const r of reponses) {
          if (r.reponseEleve !== "") next[r.exerciceId] = r.reponseEleve;
        }
        return next;
      });
      setLotLance(null);
      setReponsesLot({});
      toast.success("Réponses envoyées.", {
        description: `Note obtenue : ${result.total} / 20 (${nbRepondues} exercice(s) corrigé(s) sur ${result.exercices.length})`,
        duration: 6000,
      });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingLot(false);
    }
  }, [lotLance, reponsesLot]);

  return (
    <div className="animate-fadeIn">
      <div className={lotLance ? "pointer-events-none select-none" : ""}>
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
                Aucun exercice trouvé.
              </div>
            ) : (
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
                        {exercice.reponseEleve != null && (
                          <Badge
                            variant="outline"
                            className="text-[11px] text-[#34d399] border-[#34d399]/40"
                          >
                            Répondu
                          </Badge>
                        )}
                      </div>
                      <p className="mt-2 text-xs font-medium text-white line-clamp-2">
                        {exercice.titre || "Exercice sans titre"}
                      </p>
                      {exercice.reponseEleve != null &&
                        (() => {
                          const mention = mentionPour(
                            similarite(
                              exercice.reponse ?? "",
                              exercice.reponseEleve ?? "",
                            ),
                          );
                          return (
                            <div className="mt-2 space-y-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] font-semibold text-[#67c7f5]">
                                  Votre réponse
                                </p>
                                <Badge
                                  variant={mention.variant}
                                  className="text-[11px]"
                                >
                                  {mention.label} · {mention.pourcentage}%
                                </Badge>
                              </div>
                              <p className="whitespace-pre-wrap text-slate-300">
                                {exercice.reponseEleve}
                              </p>
                              {exercice.reponse && (
                                <div className="border-t border-[#1e293b] pt-2">
                                  <p className="text-[11px] font-semibold text-[#a52bca]">
                                    Réponse
                                  </p>
                                  <p className="mt-0.5 whitespace-pre-wrap text-slate-300">
                                    {exercice.reponse}
                                  </p>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                    </div>
                  ))}
                  {filtres.length === 0 && (
                    <p className="col-span-full text-sm text-slate-400">
                      Aucun exercice trouvé.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bandeau fixe pendant le lot d'exercices lancé */}
      {lotLance && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center">
          <div className="mt-2 flex items-center gap-2 rounded-full border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-1.5 text-xs font-medium text-[#67c7f5] shadow-lg">
            <Lock className="h-3.5 w-3.5" />
            Exercices en cours — page en lecture seule
          </div>
        </div>
      )}

      <Dialog open={!!lotLance} onOpenChange={() => {}}>
        {lotLance && (
          <DialogContent
            className="max-h-[85vh] overflow-y-auto sm:max-w-2xl"
            showCloseButton={false}
            onEscapeKeyDown={(e) => e.preventDefault()}
            onPointerDownOutside={(e) => e.preventDefault()}
            onInteractOutside={(e) => e.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#0072CE]" />
                Exercices — {lotLance[0]?.periode != null ? `période ${lotLance[0].periode} · ` : ""}
                {lotLance.length} exercice(s)
              </DialogTitle>
              <DialogDescription>
                Répondez à chaque exercice, puis envoyez en une fois.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {lotLance.map((exercice, idx) => (
                <div
                  key={exercice.id}
                  className="space-y-2 rounded-lg border border-[#1e293b] bg-slate-900/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-white">
                      {idx + 1}. {exercice.titre}
                    </p>
                    {exercice.reponseEleve != null && (
                      <Badge
                        variant="outline"
                        className="shrink-0 text-[11px] text-[#34d399] border-[#34d399]/40"
                      >
                        Répondu
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="secondary" className="text-[11px]">
                      {exercice.categorie}
                    </Badge>
                    <Badge variant="outline" className="text-[11px]">
                      {exercice.niveau}
                    </Badge>
                  </div>
                  <VoiceTextarea
                    value={reponsesLot[exercice.id] ?? ""}
                    onValueChange={(v) =>
                      setReponsesLot((prev) => ({
                        ...prev,
                        [exercice.id]: v,
                      }))
                    }
                    placeholder="Saisissez votre réponse ici..."
                    rows={4}
                    className="resize-none"
                  />
                </div>
              ))}
            </div>

            <div className="mt-4 flex justify-end">
              <Button
                onClick={() => void envoyerLot()}
                disabled={
                  savingLot ||
                  Object.values(reponsesLot).every(
                    (v) => (v ?? "").trim() === "",
                  )
                }
              >
                <Send className="h-4 w-4" />
                {savingLot ? "Envoi..." : "Envoyer mes réponses"}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
