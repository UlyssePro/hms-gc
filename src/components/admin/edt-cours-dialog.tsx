"use client";

// ---------------------------------------------------------------------------
// Modale de placement d'un cours dans la grille.
//
// Une ligne est repérée par (semaine EDT, jour, position) + classe. Les heures
// affichées viennent du jeu de créneaux de la saison courante. Les positions de
// type PAUSE (récréation) ne sont pas
// proposées — le serveur les refuse aussi.
//
// `statut = VERROUILLE` fige la ligne : seule la modification du statut reste
// autorisée, ce qui permet de la déverrouiller.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Textarea } from "@/components/ui/textarea";
import { JOURS_EDT, libelleHoraire, type HoraireLike } from "@/lib/edt";
import BtnSave from "../ui/BtnSave";

const NONE = "__none__";

export type RefSimple = { id: string; label: string; classeTypeId?: string | null };

export type EnseignantRef = {
  id: string;
  nom: string;
  prenom: string;
  contact?: string | null;
  matiere: { id: string; label: string; abrev: string | null } | null;
};

export type CoursEdt = {
  id: string;
  edtSemaineId: string | null;
  jour: number;
  position: number;
  statut: string;
  task: string | null;
  annee: string | null;
  date: string | null;
  horaireId: string | null;
  classeId: string;
  classe: (RefSimple & { classeType?: RefSimple | null }) | null;
  enseignantId: string;
  enseignant: { id: string; nom: string; prenom: string } | null;
  matiereId: string | null;
  matiere: { id: string; label: string; abrev: string | null } | null;
  lieuId: string | null;
  lieuEcole: (RefSimple & { taux?: number | null }) | null;
};

const STATUTS = [
  { valeur: "NON_FAIT", label: "Non fait" },
  { valeur: "FAIT", label: "Fait" },
  { valeur: "VERROUILLE", label: "Verrouillé" },
];

type Reponse = {
  status: number;
  data: Record<string, unknown> & {
    error?: string;
    avertissements?: string[];
  };
};

type ProgrammeCoursRow = {
  id: string;
  date: string;
  jour: number;
  position: number | null;
  type: string;
  contenu: string | null;
  classeTypeId: string;
  matiereId: string;
  enseignantId: string;
  periodeId: string | null;
  objectifId: string | null;
  exerciceId: string | null;
};

type ExerciceRow = {
  id: string;
  type: string;
  titre: string | null;
  contenu: string | null;
  duree: string | null;
  periode: string | null;
  classeTypeId: string | null;
  ordre: number;
};

type QuizRow = {
  id: string;
  numero: number;
  question: string;
  choix: string | number | boolean | null | Record<string, unknown> | unknown[];
  bonne_reponse: string;
  periode: string | null;
  classeTypeId: string | null;
};

type ExamenRow = {
  id: string;
  contenu: string;
  reponse: string | null;
  periode: string | null;
  classeId: string | null;
  matiereId: string | null;
  createdAt: string;
  updatedAt: string;
};

async function envoi(
  url: string,
  method: string,
  body?: unknown,
): Promise<Reponse> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data: data as Reponse["data"] };
}

type Props = {
  /** null = création d'un nouveau cours. */
  cours: CoursEdt | null;
  jour: number;
  position: number;
  /** Créneaux du jeu de saison affiché — sert à lister les positions. */
  creneaux: HoraireLike[];
  classes: RefSimple[];
  enseignants: EnseignantRef[];
  matieres: RefSimple[];
  salles: RefSimple[];
  edtSemaineId: string | null;
  edtSemaineNumero: number | null;
  defaultEnseignantId?: string | null;
  defaultMatiereId?: string | null;
  /** Semaines EDT pour calculer automatiquement date/annee/horaireId */
  semainesEdt?: Array<{ id: string; debut: string | Date; fin: string | Date }>;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

export function CoursDialog({
  cours,
  jour: jourInitial,
  position: positionInitiale,
  creneaux,
  classes,
  enseignants,
  matieres,
  salles,
  edtSemaineId,
  edtSemaineNumero,
  defaultEnseignantId,
  defaultMatiereId,
  semainesEdt,
  onClose,
  onSaved,
}: Props) {
  const [jour, setJour] = useState(cours?.jour ?? jourInitial);
  const [position, setPosition] = useState(cours?.position ?? positionInitiale);
  const [classeId, setClasseId] = useState(cours?.classeId ?? NONE);
  const [enseignantId, setEnseignantId] = useState(
    cours?.enseignantId ?? defaultEnseignantId ?? NONE,
  );
  const [matiereId, setMatiereId] = useState(
    cours?.matiereId ?? defaultMatiereId ?? NONE,
  );
  const [lieuId, setLieuId] = useState(cours?.lieuId ?? NONE);
  const [taskItems, setTaskItems] = useState<Array<{ type: string; id: string; label?: string }>>([]);
  const [statut, setStatut] = useState(cours?.statut ?? "NON_FAIT");
  const [busy, setBusy] = useState(false);
  const [avertissements, setAvertissements] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [ressourceType, setRessourceType] = useState<string | null>(null);
  const [ressources, setRessources] = useState<{
    lecons: any[];
    exercices: any[];
    quiz: any[];
    examens: any[];
  }>({ lecons: [], exercices: [], quiz: [], examens: [] });
  const [loadingRessources, setLoadingRessources] = useState(false);

  const verrouille = cours?.statut === "VERROUILLE";
  const fige = Boolean(cours) && verrouille;

  useEffect(() => {
    if (!cours?.task) {
      setTaskItems([]);
      return;
    }
    try {
      const parsed = JSON.parse(cours.task);
      if (Array.isArray(parsed)) {
        setTaskItems(
          parsed
            .filter((item: any) => item && (item.type || item.id))
            .map((item: any) => ({
              type: String(item.type ?? ""),
              id: String(item.id),
              label: item.label ? String(item.label) : undefined,
            })),
        );
      } else {
        setTaskItems([]);
      }
    } catch {
      setTaskItems([]);
    }
  }, [cours?.task]);

  const taskText = useMemo(
    () => taskItems.map((item) => item.label || item.id).join(", "),
    [taskItems],
  );

  const addTaskItem = (type: string, id: string, label?: string) => {
    setTaskItems((prev) => {
      const exists = prev.some((item) => item.type === type && item.id === id);
      if (exists) return prev;
      return [...prev, { type, id, label }];
    });
  };

  const removeTaskItem = (index: number) => {
    setTaskItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const semaineEdt = semainesEdt?.find((s) => s.id === edtSemaineId) ?? null;
  const debutSemaine = semaineEdt ? new Date(semaineEdt.debut) : null;
  const autoDate = useMemo(() => {
    if (cours?.date) return cours.date.slice(0, 10);
    if (!debutSemaine || !jour) return null;
    const d = new Date(debutSemaine);
    d.setDate(d.getDate() + (jour - 1));
    return d.toISOString().slice(0, 10);
  }, [debutSemaine, jour, cours?.date]);
  const autoAnnee = useMemo(
    () => (autoDate ? String(new Date(autoDate).getFullYear()) : ""),
    [autoDate],
  );
  const autoHoraireId = useMemo(() => {
    const c = creneaux.find((h) => h.position === position);
    return c?.id ?? null;
  }, [creneaux, position]);

  // Seules les positions de type COURS peuvent accueillir un cours.
  const positionsUtiles = useMemo(
    () =>
      creneaux
        .filter((c) => c.type !== "PAUSE")
        .sort((a, b) => a.position - b.position),
    [creneaux],
  );

  const creneau = creneaux.find((c) => c.position === position) ?? null;
  const libelleJour =
    JOURS_EDT.find((j) => j.valeur === jour)?.label ?? `Jour ${jour}`;

  // La position initiale peut être une récréation (cellule cliquée) : on
  // rebascule alors sur la première position de cours disponible.
  useEffect(() => {
    if (positionsUtiles.length === 0) return;
    if (!positionsUtiles.some((p) => p.position === position)) {
      setPosition(positionsUtiles[0].position);
    }
  }, [positionsUtiles, position]);

  function choisirEnseignant(id: string) {
    setEnseignantId(id);
    if (id === NONE || (matiereId !== NONE && matiereId !== "")) return;
    const prof = enseignants.find((e) => e.id === id);
    if (prof?.matiere?.id) setMatiereId(prof.matiere.id);
  }

  const classeTypeId = useMemo(() => {
    if (classeId === NONE) return null;
    const classe = classes.find((c) => c.id === classeId);
    return classe?.classeTypeId ?? null;
  }, [classeId, classes]);

  useEffect(() => {
    if (!classeTypeId) {
      setRessources({ lecons: [], exercices: [], quiz: [], examens: [] });
      return;
    }
    let alive = true;
    setLoadingRessources(true);
    const params = new URLSearchParams({ classeTypeId });
    if (!cours && autoDate) {
      const semaine = new Date(autoDate);
      params.set("dateFrom", semaine.toISOString().slice(0, 10));
      params.set("dateTo", semaine.toISOString().slice(0, 10));
    }
    Promise.all([
      fetch(`/api/enseignant/lecons?${params.toString()}`, { credentials: "include" }).then((r) => r.ok ? r.json() : Promise.reject(new Error("failed"))).catch(() => ({ lecons: [] })),
      fetch(`/api/enseignant/exercices?${params.toString()}`, { credentials: "include" }).then((r) => r.ok ? r.json() : Promise.reject(new Error("failed"))).catch(() => ({ exercices: [] })),
      fetch(`/api/enseignant/quiz?${params.toString()}`, { credentials: "include" }).then((r) => r.ok ? r.json() : Promise.reject(new Error("failed"))).catch(() => ({ quiz: [] })),
      fetch(`/api/enseignant/examens?${params.toString()}`, { credentials: "include" }).then((r) => r.ok ? r.json() : Promise.reject(new Error("failed"))).catch(() => ({ examens: [] })),
    ])
      .then(([leconsData, exercicesData, quizData, examensData]) => {
        if (!alive) return;
        const base = {
          lecons: Array.isArray(leconsData?.lecons) ? leconsData.lecons : [],
          exercices: Array.isArray(exercicesData?.exercices) ? exercicesData.exercices : [],
          quiz: Array.isArray(quizData?.quiz) ? quizData.quiz : [],
          examens: Array.isArray(examensData?.examens) ? examensData.examens : [],
        };
        setRessources(base);
      })
      .catch(() => {
        if (alive) {
          setRessources({ lecons: [], exercices: [], quiz: [], examens: [] });
        }
      })
      .finally(() => {
        if (alive) setLoadingRessources(false);
      });
    return () => {
      alive = false;
    };
  }, [classeTypeId, autoDate]);

  function appliquerItemPedagogique(type: string, id: string, label: string) {
    addTaskItem(type, id, label);
  }

  async function enregistrer() {
    setAvertissements([]);

    if (!jour || !position) {
      toast.error("Le jour et le créneau sont requis.");
      return;
    }

    if (
      classeId === NONE ||
      enseignantId === NONE ||
      matiereId === NONE ||
      lieuId === NONE
    ) {
      toast.error(
        "La classe, l'enseignant, la matière et la salle sont requis.",
      );
      return;
    }

    const payload: Record<string, unknown> = {
      edtSemaineId,
      jour,
      position,
      classeId,
      enseignantId,
      matiereId,
      lieuId,
      task: taskItems.length > 0 ? JSON.stringify(taskItems) : null,
      date: autoDate || undefined,
      annee: autoAnnee || undefined,
      horaireId: autoHoraireId || undefined,
    };
    // Une ligne verrouillée n'accepte QUE le changement de statut,
    // sauf si on la déverrouille en changeant la situation.
    if (fige && statut === "VERROUILLE") {
      delete payload.jour;
      delete payload.position;
      delete payload.classeId;
      delete payload.enseignantId;
      delete payload.matiereId;
      delete payload.lieuId;
      delete payload.task;
      delete payload.date;
      delete payload.annee;
      delete payload.horaireId;
    }
    payload.statut = statut;

    setBusy(true);
    try {
      const res = cours
        ? await envoi(`/api/edt/grilles/${cours.id}`, "PATCH", payload)
        : await envoi("/api/edt/grilles", "POST", payload);

      if (res.status >= 400) {
        throw new Error(res.data.error ?? `Erreur ${res.status}`);
      }

      const warns = res.data.avertissements ?? [];
      if (warns.length > 0) toast.info(warns[0]);
      toast.success(cours ? "Cours mis à jour" : "Cours placé dans la grille");

      await onSaved();
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function supprimer() {
    if (!cours || !confirmDelete) return;
    setBusy(true);
    try {
      const res = await envoi(`/api/edt/grilles/${cours.id}`, "DELETE");
      if (res.status >= 400) {
        throw new Error(res.data.error ?? `Erreur ${res.status}`);
      }
      await onSaved();
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const availableRessources = [
    { id: "lecons", label: "Leçons" },
    { id: "exercices", label: "Exercices" },
    { id: "quiz", label: "Quiz" },
    { id: "examens", label: "Examens" },
  ];

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {cours ? "Modifier le cours" : "Placer un cours"}
            {verrouille && <Badge variant="warning">Verrouillé</Badge>}
          </DialogTitle>
          <DialogDescription>
            {libelleJour}
            {creneau
              ? ` · ${libelleHoraire(creneau.debut, creneau.fin)}`
              : ` · créneau P${position}`}
          </DialogDescription>
        </DialogHeader>

        {/* {cours && (
          <div className="rounded-lg border border-[#1e293b] bg-[#0f172a] px-3 py-2 text-xs text-slate-300">
            {cours.task ?? "Aucune note pour ce cours."}
          </div>
        )} */}

        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          {fige && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
              Ce cours est verrouillé : seule sa situation peut être changée.
              Passez le statut sur « Non fait » ou « Fait » pour pouvoir le
              modifier à nouveau.
            </p>
          )}

          {avertissements.length > 0 && (
            <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
              {avertissements.map((a) => (
                <p key={a} className="text-xs text-amber-300/90">
                  {a}
                </p>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5 space-y-1.5">
            <div className="w-full">
              <Label className="mb-1">Classe</Label>
              <Select
                value={classeId}
                onValueChange={setClasseId}
                disabled={fige || busy}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>À définir</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full">
              <Label className="mb-1">Salle</Label>
              <Select
                value={lieuId}
                onValueChange={setLieuId}
                disabled={fige || busy}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Aucune</SelectItem>
                  {salles.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full">
              <Label className="mb-1">Situation</Label>
              <Select value={statut} onValueChange={setStatut} disabled={busy}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUTS.map((s) => (
                    <SelectItem key={s.valeur} value={s.valeur}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {classeTypeId && (
            <div className="flex flex-col gap-2">
              <Label>Contenu pédagogique</Label>
              <div className="flex flex-wrap gap-1.5">
                {availableRessources.map((tab) => {
                  const count =
                    tab.id === "lecons"
                      ? ressources.lecons.length
                      : tab.id === "exercices"
                        ? ressources.exercices.length
                        : tab.id === "quiz"
                          ? ressources.quiz.length
                          : ressources.examens.length;
                  return (
                    <Button
                      key={tab.id}
                      type="button"
                      size="sm"
                      variant={ressourceType === tab.id ? "default" : "outline"}
                      onClick={() => setRessourceType(ressourceType === tab.id ? null : tab.id)}
                      disabled={fige || busy || !classeTypeId}
                    >
                      {tab.label} ({count})
                    </Button>
                  );
                })}
              </div>
              {ressourceType && classeTypeId && (
                <div className="mt-1">
                  {loadingRessources ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <LoadingSpinner className="h-4 w-4" />
                      Chargement...
                    </div>
                  ) : (
                      <Select
                        value={NONE}
                        onValueChange={(v) => {
                          if (v === NONE) return;
                          const items = ressources[ressourceType as keyof typeof ressources] as any[];
                          const item = items.find((r) => r.id === v);
                          if (!item) return;
                          const label =
                            item.titre ||
                            item.question ||
                            item.contenu?.slice(0, 50) ||
                            v;
                          appliquerItemPedagogique(ressourceType, v, label);
                        }}
                        disabled={fige || busy}
                      >
                      <SelectTrigger>
                        <SelectValue placeholder={`Sélectionner ${ressourceType === "lecons" ? "une leçon" : ressourceType === "exercices" ? "un exercice" : ressourceType === "quiz" ? "un quiz" : "un examen"}…`} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>—</SelectItem>
                        {ressourceType === "lecons" &&
                          ressources.lecons.map((r: any) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.titre}
                            </SelectItem>
                          ))}
                        {ressourceType === "exercices" &&
                          ressources.exercices.map((r: any) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.titre}
                            </SelectItem>
                          ))}
                        {ressourceType === "quiz" &&
                          ressources.quiz.map((r: any) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.titre}
                            </SelectItem>
                          ))}
                        {ressourceType === "examens" &&
                          ressources.examens.map((r: any) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.titre}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}
            </div>
            )}
            {taskItems.length > 0 && (
              <div className="space-y-1.5">
                <Label>Contenu pédagogique</Label>
                <div className="flex flex-wrap gap-1.5">
                  {taskItems.map((item, index) => (
                    <Badge
                      key={`${item.type}-${item.id}-${index}`}
                      variant="secondary"
                      className="flex items-center gap-1.5"
                    >
                      <span>{item.label || item.id}</span>
                      <Tooltip content={`Retirer ${item.label || item.id}`}>
                        <button
                          type="button"
                          onClick={() => removeTaskItem(index)}
                          aria-label={`Retirer ${item.label || item.id}`}
                          className="text-slate-400 hover:text-slate-200"
                        >
                          ×
                        </button>
                      </Tooltip>
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>

        <DialogFooter className="gap-2 sm:justify-between">
          {cours ? (
            confirmDelete ? (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => setConfirmDelete(false)}
                  disabled={busy}
                >
                  Annuler
                </Button>
                <Button
                  variant="destructive"
                  onClick={supprimer}
                  disabled={busy}
                >
                  Valider
                </Button>
              </div>
            ) : (
              <Button
                variant="destructive"
                onClick={() => setConfirmDelete(true)}
                disabled={busy || verrouille}
                title={
                  verrouille
                    ? "Déverrouillez le cours avant de le retirer"
                    : undefined
                }
              >
                Retirer
              </Button>
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Annuler
            </Button>
            <BtnSave enregistrer={enregistrer} busy={busy} newData={cours} />
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
