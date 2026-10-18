import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { Info, Lock, Send } from "lucide-react";
import { ExportPdfButton } from "../ui/export-pdf-button";

import {
  libelleSemaine,
  libelleSemaineEtendu,
  type CalendrierScolaire,
} from "@/lib/repartition";
import HeadCardPage from "../HeadCardPage";
import type { EleveShellUser, LaunchExamenEvent } from "./eleve-shell";
import type { Socket } from "socket.io-client";
import { getClasseBadgeClass } from "@/lib/badge-colors";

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

type ExamenRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  periode: number;
  categorie: string;
  titre: string;
  reponse: string;
  reponseEleve: string | null;
  createdAt: string;
  updatedAt: string;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  examens: ExamenRow[];
};

const NONE = "__none__";

function ExamenModal({
  examen,
  masquerReponse = false,
  lance = false,
  reponseEleve = null,
  onReponseChange,
  saving = false,
  onSubmit,
}: {
  examen: ExamenRow;
  masquerReponse?: boolean;
  lance?: boolean;
  reponseEleve?: string | null;
  onReponseChange?: (value: string) => void;
  saving?: boolean;
  onSubmit?: () => void;
  onClose?: () => void;
}) {
  const avecSaisie = lance && !!onReponseChange && !!onSubmit;
  return (
    <DialogContent
      showCloseButton={false}
      onEscapeKeyDown={(e) => e.preventDefault()}
      onPointerDownOutside={(e) => e.preventDefault()}
      onInteractOutside={(e) => e.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {lance && <Lock className="h-4 w-4 text-[#0072CE]" />}
          {examen.titre}
        </DialogTitle>
      </DialogHeader>
      <div className="space-y-3 text-sm text-slate-200">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{examen.categorie}</Badge>
          <Badge variant="outline">{examen.niveau}</Badge>
          <Badge variant="outline">Période {examen.periode}</Badge>
        </div>
        {examen.reponse && !masquerReponse && (
          <div className="mt-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
            <p className="text-xs font-semibold text-[#67c7f5]">Réponse</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-300">
              {examen.reponse}
            </p>
          </div>
        )}
        {avecSaisie && (
          <div className="grid gap-2">
            <Label htmlFor="reponse-examen">Votre réponse</Label>
            <VoiceTextarea
              id="reponse-examen"
              value={reponseEleve ?? ""}
              onValueChange={(v) => onReponseChange?.(v)}
              placeholder="Saisissez votre réponse ici..."
              rows={6}
              className="resize-none"
            />
            <div className="mt-2 flex justify-end">
              <Button
                onClick={onSubmit}
                disabled={saving || !(reponseEleve ?? "").trim()}
              >
                <Send className="h-4 w-4" />
                {saving ? "Envoi..." : "Envoyer ma réponse"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </DialogContent>
  );
}

export function EleveExamensView({
  launchEvent,
  socket,
  user,
}: {
  launchEvent?: LaunchExamenEvent | null;
  socket?: Socket | null;
  user?: EleveShellUser | null;
}) {
  const [loading, setLoading] = useState(true);
  const [examens, setExamens] = useState<ExamenRow[]>([]);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);

  const classeLabelOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const ct of classeTypes) {
      m.set(ct.id, ct.label);
    }
    return m;
  }, [classeTypes]);

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  const [examenModal, setExamenModal] = useState<ExamenRow | null>(null);

  // Examen lancé par l'enseignant (websocket)
  const [examenLance, setExamenLance] = useState<ExamenRow | null>(null);
  const prevExamenLanceRef = useRef<LaunchExamenEvent | null | undefined>(null);
  const [reponseExamen, setReponseExamen] = useState("");
  // Lot d'examens lancé (les questions d'une période)
  const [lotLance, setLotLance] = useState<ExamenRow[] | null>(null);
  const [reponsesLot, setReponsesLot] = useState<Record<string, string>>({});
  const [savingLot, setSavingLot] = useState(false);
  const [savingReponse, setSavingReponse] = useState(false);
  const socketRef = useRef<Socket | null | undefined>(socket);
  socketRef.current = socket;
  const userRef = useRef<EleveShellUser | null | undefined>(user);
  userRef.current = user;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      if (semaine != null) params.set("semaine", String(semaine));
      const qs = params.toString();
      const res = await fetch(`/api/eleves/me/examens${qs ? `?${qs}` : ""}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Non autorisé");
      const data = (await res.json()) as ApiResponse & {
        calendrier?: CalendrierScolaire | null;
        semaineCourante?: number;
      };
      setExamens(data.examens ?? []);
      setClasseTypes(data.classeTypes ?? []);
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

  // Résolution du lot lancé (websocket) contre la liste chargée
  useEffect(() => {
    const ev = launchEvent;
    const ids = Array.isArray(ev?.examens)
      ? ev.examens.map((x) => x.examenId).filter(Boolean)
      : [];
    if (ids.length === 0) {
      setLotLance(null);
      setReponsesLot({});
      prevExamenLanceRef.current = null;
      return;
    }
    // On ne garde que les questions que cet élève possède
    const lot = examens
      .filter((e) => ids.includes(e.id))
      .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
    if (lot.length === 0) {
      // Liste pas encore chargée ou examen non concerné pour cet élève
      return;
    }
    if (prevExamenLanceRef.current !== ev) {
      prevExamenLanceRef.current = ev;
      const periode = lot[0]?.periode;
      toast.info("Examen lancé", {
        description: `${lot.length} question(s)${
          periode ? ` · période ${periode}` : ""
        }`,
        duration: 4000,
      });
    }
    setLotLance(lot);
    setReponsesLot((prev) => {
      const next: Record<string, string> = {};
      for (const q of lot) {
        next[q.id] = prev[q.id] ?? q.reponseEleve ?? "";
      }
      return next;
    });
  }, [launchEvent, examens]);

  const modalExamen = examenLance ?? examenModal;

  const loadRef = useRef(load);
  loadRef.current = load;

  // Suppression d'une réponse par l'enseignant : on rafraîchit la liste
  useEffect(() => {
    const s = socket;
    if (!s) return;
    const handleSupprimee = (data: { examenId?: string }) => {
      console.log("[EleveExamens] Received examen-reponse-supprimee:", data);
      toast.info("Réponse supprimée", {
        description:
          "L'enseignant a supprimé une réponse. La liste des examens a été actualisée.",
        duration: 4000,
      });
      loadRef.current();
    };
    s.on("examen-reponse-supprimee", handleSupprimee);
    return () => {
      s.off("examen-reponse-supprimee", handleSupprimee);
    };
  }, [socket]);

  // Envoi du lot complet : le serveur scanne chaque question et calcule le total
  const envoyerLot = useCallback(async () => {
    if (!lotLance) return;
    setSavingLot(true);
    try {
      const reponses = lotLance
        .map((q) => ({
          examenId: q.id,
          reponseEleve: (reponsesLot[q.id] ?? "").trim(),
        }))
        .filter((r) => r.reponseEleve !== "");
      if (reponses.length === 0) {
        toast.error("Saisissez au moins une réponse.");
        return;
      }

      const res = await fetch("/api/eleves/me/examens/lot/reponse", {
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
        questions: { examenId: string; score: number; note: number }[];
      };

      // Notification temps réel à l'enseignant (une par question traitée)
      const s = socketRef.current;
      if (s?.connected) {
        for (const q of result.questions) {
          s.emit("submit-examen-reponse", {
            examenId: q.examenId,
            eleveId: userRef.current?.id ?? "",
            eleveName: userRef.current?.name ?? "",
          });
        }
      }

      setExamens((prev) =>
        prev.map((e) => {
          const envoyee = reponses.find((r) => r.examenId === e.id);
          return envoyee ? { ...e, reponseEleve: envoyee.reponseEleve } : e;
        }),
      );
      setLotLance(null);
      setReponsesLot({});
      toast.success("Réponses envoyées.", {
        description: `Note obtenue : ${result.total} / 20 (${result.questions.length} question(s) corrigée(s))`,
        duration: 6000,
      });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingLot(false);
    }
  }, [lotLance, reponsesLot]);

  const filtres = useMemo(() => {
    const term = query.trim().toLowerCase();
    return examens.filter((e) => {
      if (classeTypeId !== NONE && e.classeTypeId !== classeTypeId) {
        return false;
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
  }, [examens, query, classeTypeId, classeLabelOf]);

  const totalExamens = filtres.length;

  return (
    <div
      className={
        lotLance ? "pointer-events-none select-none" : "animate-fadeIn"
      }
    >
      <HeadCardPage
        subLabel={"Banque d'examens"}
        labelCount={"examen"}
        total={totalExamens}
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
              Aucun examen trouvé.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtres.map((examen, i) => (
                  <div
                    key={examen.id}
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
                        className={getClasseBadgeClass(examen.niveau)}
                      >
                        {examen.niveau}
                      </Badge>
                      <Badge
                        variant="secondary"
                        className={getClasseBadgeClass(examen.categorie)}
                      >
                        {examen.categorie}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={getClasseBadgeClass(`P${examen.periode}`)}
                      >
                        Période {examen.periode}
                      </Badge>
                      {examen.reponseEleve != null && (
                        <Badge
                          variant="outline"
                          className="text-[11px] text-[#34d399] border-[#34d399]/40"
                        >
                          Répondu
                        </Badge>
                      )}
                    </div>
                    <p className="mt-2 text-xs font-medium text-white line-clamp-2">
                      {examen.titre}
                    </p>
                    {examen.reponseEleve != null && (
                      <div className="mt-2 space-y-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
                        <p className="text-xs font-semibold text-[#67c7f5]">
                          Votre réponse
                        </p>
                        <p className="whitespace-pre-wrap text-slate-300">
                          {examen.reponseEleve}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bandeau fixe pendant l'examen lancé */}
      {examenLance && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center">
          <div className="mt-2 flex items-center gap-2 rounded-full border border-[#0072CE]/40 bg-[#0f172a]/95 px-4 py-1.5 text-xs font-medium text-[#67c7f5] shadow-lg">
            <Lock className="h-3.5 w-3.5" />
            Examen en cours — page en lecture seule
          </div>
        </div>
      )}

      <Dialog
        open={!!modalExamen}
        onOpenChange={(open) => {
          if (!open && !examenLance) setExamenModal(null);
        }}
      >
        {/* Examen lancé par lot : toutes les questions de la période */}
        {lotLance && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) return;
            }}
          >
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
                  Examen —{" "}
                  {lotLance[0]?.periode
                    ? `période ${lotLance[0].periode} · `
                    : ""}
                  {lotLance.length} question(s)
                </DialogTitle>
                <DialogDescription>
                  Répondez à chaque question, puis envoyez en une fois.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {lotLance.map((question, idx) => (
                  <div
                    key={question.id}
                    className="space-y-2 rounded-lg border border-[#1e293b] bg-slate-900/60 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">
                        {idx + 1}. {question.titre}
                      </p>
                      {question.reponseEleve != null && (
                        <Badge
                          variant="outline"
                          className="shrink-0 text-xs text-[#34d399] border-[#34d399]/40"
                        >
                          Répondu
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary" className="text-xs">
                        {question.categorie}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {question.niveau}
                      </Badge>
                    </div>
                    <VoiceTextarea
                      value={reponsesLot[question.id] ?? ""}
                      onValueChange={(v) =>
                        setReponsesLot((prev) => ({
                          ...prev,
                          [question.id]: v,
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
          </Dialog>
        )}

        {/* Consultation simple d'un examen (hors lancement) */}
        {modalExamen && !lotLance && (
          <ExamenModal
            examen={modalExamen}
            masquerReponse={false}
            lance={false}
            onClose={() => setExamenModal(null)}
          />
        )}
      </Dialog>
    </div>
  );
}
