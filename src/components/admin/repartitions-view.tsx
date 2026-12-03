"use client";

// ---------------------------------------------------------------------------
// Module « Répartitions » — progression planifiée ET cahier de texte réalisé,
// fusionnés : une ligne = une séance, qui porte à la fois ce qui était prévu
// (semaine S1…S36, créneau de l'emploi du temps) et ce qui a été fait (date
// précise, contenu couvert, devoir, observation).
//
// Le contenu d'une séance est une jonction : plusieurs leçons / exercices par
// séance, chacun avec son propre état. C'est ce qui alimente la couverture du
// programme affichée en tête.
//
// Toutes les séances du périmètre (classe + matière) sont chargées d'un coup :
// la navigation d'une semaine à l'autre est instantanée, sans nouvel appel.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { RepartitionsAnnee } from "@/components/admin/repartitions-annee";
import {
  SeanceDialog,
  type PresetSeance,
} from "@/components/admin/cahier-texte-seance-dialog";
import { AddButton } from "@/components/ui/add-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowActions } from "@/components/ui/row-actions";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SearchInput } from "@/components/ui/search-input";
import { Info } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { JOURS_EDT, libelleHoraire } from "@/lib/edt";
import {
  DONNEES_VIDES,
  JOUR_MS,
  dateDe,
  ecartProgression,
  formaterDate,
  formaterIntervalle,
  libelleItem,
  libelleSemaine,
  libelleSemaineEtendu,
  semaineDuCalendrier,
  vacancesDe,
  vacancesDeSemaine,
  type DonneesRepartitions,
  type RepartitionAffichee,
} from "@/lib/repartition";
import { showConfirmToast } from "@/lib/toast.actions";

const NONE = "__none__";
const ALL = "__all__";

async function api<T>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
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

type Dialogue = { seance: RepartitionAffichee | null; preset?: PresetSeance };

/**
 * Colonne d'un jour dans la vue hebdomadaire. Type explicite : `JOURS_EDT` est
 * `as const`, donc ses valeurs sont des littéraux (1|2|…|6) qui interdisent
 * d'ajouter un groupe hors grille sans élargir le type.
 */
type GroupeJour = {
  jour: number;
  label: string;
  /** Date réelle du jour dans la semaine affichée. */
  date: Date | null;
  /** Jour travaillé selon le calendrier : faux pendant les vacances. */
  travaille: boolean;
  /** Libellé des vacances couvrant ce jour, `null` si l'on travaille. */
  vacances: string | null;
  lignes: RepartitionAffichee[];
};

export function RepartitionsView({
  scope = "all",
}: {
  scope?: "all" | "mine";
}) {
  const [data, setData] = useState<DonneesRepartitions>(DONNEES_VIDES);
  const [loading, setLoading] = useState(true);
  const [classeId, setClasseId] = useState<string>(NONE);
  const [matiereId, setMatiereId] = useState<string>(ALL);
  const [semaine, setSemaine] = useState<number | null>(null);
  const [statutFiltre, setStatutFiltre] = useState<string>(ALL);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<Dialogue | null>(null);
  const [initialise, setInitialise] = useState(false);

  const semaineActive = semaine ?? data.semaineCourante ?? 1;

  const load = useCallback(
    async (classe: string, matiere: string) => {
      setLoading(true);
      const params = new URLSearchParams();
      if (scope === "mine") params.set("scope", "mine");
      if (classe !== NONE) params.set("classeId", classe);
      if (matiere !== ALL) params.set("matiereId", matiere);
      const qs = params.toString();
      try {
        const res = await fetch(`/api/repartitions${qs ? `?${qs}` : ""}`, {
          credentials: "include",
        });
        const json = (await res.json()) as DonneesRepartitions & {
          error?: string;
        };
        if (!res.ok) {
          toast.error(json.error ?? "Erreur lors du chargement.");
          setData(DONNEES_VIDES);
        } else {
          setData(json);
          setSemaine((s) => s ?? json.semaineCourante);
        }
      } catch {
        toast.error("Serveur injoignable.");
        setData(DONNEES_VIDES);
      } finally {
        setLoading(false);
      }
    },
    [scope],
  );

  const recharger = useCallback(() => {
    void load(classeId, matiereId);
  }, [load, classeId, matiereId]);

  // Premier chargement, puis à chaque changement de périmètre.
  useEffect(() => {
    void load(classeId, matiereId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classeId, matiereId]);

  // Sélectionne la première classe au premier chargement : sans périmètre, le
  // programme et la couverture ne peuvent pas être calculés.
  useEffect(() => {
    if (initialise || loading || data.classes.length === 0) return;
    if (classeId === NONE) {
      setInitialise(true);
      setClasseId(data.classes[0].id);
    }
  }, [initialise, loading, data.classes, classeId]);

  // -------------------------------------------------------------------------
  // Séances filtrées (semaine, statut, recherche) — tout est local
  // -------------------------------------------------------------------------
  const seancesSemaine = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.seances.filter((s) => {
      if (s.semaine !== semaineActive) return false;
      if (statutFiltre !== ALL && s.statut !== statutFiltre) return false;
      if (q === "") return true;
      const haystack = [
        s.matiere?.label ?? "",
        s.classe?.label ?? "",
        s.enseignant ? `${s.enseignant.prenom} ${s.enseignant.nom}` : "",
        s.task ?? "",
        s.devoir ?? "",
        s.observation ?? "",
        s.numItem ?? "",
        ...s.items.map((i) => libelleItem(i)),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [data.seances, semaineActive, statutFiltre, query]);

  /** Séances groupées par jour, dans l'ordre de l'emploi du temps. */
  const groupes = useMemo<GroupeJour[]>(() => {
    const sm = semaineDuCalendrier(semaineActive, data.calendrier);
    const lundi = sm ? dateDe(sm.lundi) : null;
    const dateDuJour = (jour: number): Date | null =>
      lundi ? new Date(lundi.getTime() + (jour - 1) * JOUR_MS) : null;

    const parJour: GroupeJour[] = JOURS_EDT.map((j) => {
      const date = dateDuJour(j.valeur);
      return {
        jour: j.valeur,
        label: j.label,
        date,
        travaille: sm?.joursOuvres.includes(j.valeur) ?? false,
        vacances: date ? vacancesDe(date, data.calendrier) : null,
        lignes: seancesSemaine
          .filter((s) => s.jour === j.valeur)
          .sort((a, b) => a.position - b.position),
      };
    });
    return parJour;
  }, [seancesSemaine, semaineActive, data.calendrier]);

  /**
   * Résumé calendaire de la semaine affichée. Sert au bandeau de vacances et à
   * l'en-tête : c'est lui qui explique pourquoi la génération depuis l'EDT n'a
   * rien créé certains jours.
   */
  const semaineInfo = useMemo(() => {
    const sm = semaineDuCalendrier(semaineActive, data.calendrier);
    return {
      jours: sm?.jours ?? 0,
      periodes: sm?.periodes ?? [],
      lundi: sm ? dateDe(sm.lundi) : null,
      conges: vacancesDeSemaine(semaineActive, data.calendrier),
    };
  }, [semaineActive, data.calendrier]);

  // -------------------------------------------------------------------------
  // Couverture du programme et retard
  // -------------------------------------------------------------------------
  const synthese = useMemo(() => {
    let totalLecons = 0;
    let leconsFaites = 0;
    let totalExos = 0;
    let exosFaits = 0;
    for (const c of data.couverture) {
      totalLecons += c.lecons.total;
      leconsFaites += c.lecons.fait;
      totalExos += c.exercices.total;
      exosFaits += c.exercices.fait;
    }
    const ecart = ecartProgression(
      semaineActive,
      totalLecons,
      leconsFaites,
      data.calendrier,
    );
    const seances = data.seances.filter((s) => s.semaine <= semaineActive);
    return {
      totalLecons,
      leconsFaites,
      totalExos,
      exosFaits,
      pourcent:
        totalLecons > 0 ? Math.round((leconsFaites / totalLecons) * 100) : 0,
      ...ecart,
      seancesFaites: seances.filter((s) => s.statut === "FAIT").length,
      seancesTotal: seances.length,
    };
  }, [data.couverture, data.seances, semaineActive, data.calendrier]);

  const couvertureFiltree = useMemo(() => {
    const periodesSemaine = new Set(semaineInfo.periodes);
    return data.couverture.filter((c) => periodesSemaine.has(c.code));
  }, [data.couverture, semaineInfo.periodes]);

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  async function supprimer(s: RepartitionAffichee) {
    const ok = await showConfirmToast({
      title: "Supprimer cette séance ?",
      description:
        "Le contenu de cette séance sera définitivement supprimé.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`/api/repartitions/${s.id}`, "DELETE");
      toast.success("Séance supprimée.");
      recharger();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const badgeStatut = (statut: string) =>
    data.statuts.find((s) => s.valeur === statut)?.badge ?? "secondary";
  const libelleStatutLocal = (statut: string) =>
    data.statuts.find((s) => s.valeur === statut)?.label ?? statut;

  const perimetre = classeId !== NONE;

  return (
    <div className="flex flex-col">
      {/* Barre d'outils */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between mb-3">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <SearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="Rechercher dans les séances…"
            className="sm:w-64"
          />
          <div className="sm:w-40">
            <Select value={classeId} onValueChange={setClasseId}>
              <SelectTrigger>
                <SelectValue placeholder="Classe" />
              </SelectTrigger>
              <SelectContent>
                {data.classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:w-44">
            <Select value={matiereId} onValueChange={setMatiereId}>
              <SelectTrigger>
                <SelectValue placeholder="Matière" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Toutes les matières</SelectItem>
                {data.matieres.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:w-40">
            <Select value={statutFiltre} onValueChange={setStatutFiltre}>
              <SelectTrigger>
                <SelectValue placeholder="Statut" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les statuts</SelectItem>
                {data.statuts.map((s) => (
                  <SelectItem key={s.valeur} value={s.valeur}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() =>
              setDialog({
                seance: null,
                preset: {
                  classeId,
                  matiereId: matiereId === ALL ? undefined : matiereId,
                  semaine: semaineActive,
                },
              })
            }
          >
            + Nouvelle séance
          </Button>
        </div>
      </div>

      {!loading && data.calendrier.nbSemaines === 0 && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 mb-3">
          Aucun calendrier scolaire n'est chargé pour la session courante : les
          semaines ne peuvent pas être numérotées. Lance{" "}
          <code className="rounded bg-black/30 px-1 py-0.5">
            npx tsx prisma/seed-calendrier.ts
          </code>{" "}
          puis recharge la page.
        </div>
      )}

      {/* Navigation par semaine */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#1e293b] bg-[#0f172a]/60 p-3 lg:flex-row lg:items-center lg:justify-between mb-3">
        <div className="flex items-center gap-2">
          <Tooltip content="Semaine précédente">
            <Button
              variant="outline"
              size="icon"
              disabled={semaineActive <= 1}
              onClick={() => setSemaine(semaineActive - 1)}
              aria-label="Semaine précédente"
            >
              ‹
            </Button>
          </Tooltip>
          <div className="w-72">
            <Select
              value={String(semaineActive)}
              onValueChange={(v) => setSemaine(Number(v))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.calendrier.semaines.map((s) => (
                  <SelectItem key={s.n} value={String(s.n)}>
                    {libelleSemaineEtendu(s)}
                    {s.n === data.semaineCourante ? " · en cours" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Tooltip content="Semaine suivante">
            <Button
              variant="outline"
              size="icon"
              disabled={semaineActive >= data.calendrier.nbSemaines}
              onClick={() => setSemaine(semaineActive + 1)}
              aria-label="Semaine suivante"
            >
              ›
            </Button>
          </Tooltip>
          {semaineActive !== data.semaineCourante && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSemaine(data.semaineCourante)}
            >
              Aujourd'hui ({libelleSemaine(data.semaineCourante)})
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <Badge variant="outline">{libelleSemaine(semaineActive)}</Badge>
          {semaineInfo.lundi && (
            <span className="text-slate-500">
              du {formaterDate(semaineInfo.lundi)} · {semaineInfo.jours} jour(s)
              de cours
            </span>
          )}
          {semaineInfo.periodes.length > 0 && (
            <Badge variant="secondary">
              {semaineInfo.periodes.join(" + ")}
            </Badge>
          )}
          <span>
            {synthese.seancesFaites} / {synthese.seancesTotal} séance(s)
            faite(s) à ce jour
          </span>
          {synthese.totalLecons > 0 && (
            <Badge variant={synthese.enRetard ? "warning" : "success"}>
              {synthese.enRetard
                ? `Retard : ${synthese.ecart} leçon(s)`
                : `À jour (${synthese.pourcent} % du programme)`}
            </Badge>
          )}
        </div>
      </div>

      {semaineInfo.conges.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 mb-3">
          <span className="font-semibold">
            {semaineInfo.jours > 0
              ? `Semaine écourtée — ${semaineInfo.jours} jour(s) de cours`
              : "Semaine hors calendrier"}
          </span>
          {semaineInfo.conges.map((v) => (
            <Badge key={v.label} variant="warning">
              {v.label} · {formaterIntervalle(v.debut, v.fin)}
            </Badge>
          ))}
        </div>
      )}

      <div className="h-[calc(100vh-14.5rem)] flex-col overflow-hidden animate-fadeIn">
        <div className="h-full overflow-y-auto custom-scrollbar-hide">
          {/* Couverture du programme, période par période */}
          {perimetre && couvertureFiltree.length > 0 && (
            <div className="flex-1 mb-3">
              <div className="grid grid-cols-1 gap-3">
                {couvertureFiltree.map((c) => (
                  <div
                    key={c.periodeId}
                    className="w-full rounded-2xl border border-[#1e293b] bg-[#0f172a]/60 p-3"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-200">
                        {c.code} — {c.nom}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {c.seancesFaites}/{c.seancesPrevues} séances
                      </span>
                    </div>
                    <div className="mt-2 flex gap-3">
                      <div className="flex-1">
                        <Barre
                          label={`Leçons ${c.lecons.fait}/${c.lecons.total}`}
                          pourcent={c.lecons.pourcent}
                        />
                      </div>
                      <div className="flex-1">
                        <Barre
                          label={`Exercices ${c.exercices.fait}/${c.exercices.total}`}
                          pourcent={c.exercices.pourcent}
                          teinte="emerald"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Corps */}
          {loading ? (
            <LoadingSpinner className="h-72 w-full" label="Chargement..." />
          ) : !perimetre ? (
            <Vide
              titre="Choisissez une classe"
              texte="La progression et le cahier de texte sont organisés par classe et par matière. Sélectionnez un périmètre pour commencer."
            />
          ) : (
            <div className="space-y-3 mb-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-300">
                  {libelleSemaine(semaineActive)} ·{" "}
                  {seancesSemaine.length === 0
                    ? "aucune séance"
                    : `${seancesSemaine.length} séance(s)`}
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setDialog({
                      seance: null,
                      preset: {
                        classeId,
                        matiereId: matiereId === ALL ? undefined : matiereId,
                        semaine: semaineActive,
                      },
                    })
                  }
                >
                  + Ajouter une séance
                </Button>
              </div>

              {groupes.map((g) =>
                g.lignes.length === 0 ? null : (
                  <div
                    key={g.jour}
                    className="overflow-hidden rounded-2xl border border-[#1e293b] bg-[#0f172a]/40"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#1e293b] bg-[#0f172a] px-3 py-1">
                      <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-300">
                        {g.label}
                        {!g.travaille && (
                          <Badge variant="warning">
                            {g.vacances ?? "hors calendrier"}
                          </Badge>
                        )}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {g.date ? formaterDate(g.date) : "séances non datées"}
                      </span>
                    </div>

                    {g.lignes.length === 0 ? (
                      <div className="flex items-center justify-between gap-2 px-3 pt-3 text-xs text-slate-600">
                        <span>
                          {g.travaille
                            ? "Aucune séance ce jour."
                            : `Pas de cours — ${g.vacances ?? "jour hors calendrier"}.`}
                        </span>
                        <button
                          type="button"
                          className="text-[#8fd0ff] transition hover:underline"
                          onClick={() =>
                            setDialog({
                              seance: null,
                              preset: {
                                classeId,
                                matiereId:
                                  matiereId === ALL ? undefined : matiereId,
                                semaine: semaineActive,
                                jour: g.jour,
                              },
                            })
                          }
                        >
                          + Ajouter
                        </button>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#1e293b]">
                        {g.lignes.map((s) => {
                          const fromProgramme = s.periodeId != null;
                          return (
                            <SeanceLigne
                              key={s.id}
                              seance={s}
                              heure={
                                data.horaires.find(
                                  (h) =>
                                    h.position === s.position &&
                                    h.type === "COURS",
                                ) ?? null
                              }
                              badgeStatut={badgeStatut(s.statut)}
                              libelleStatut={libelleStatutLocal(s.statut)}
                              onEdit={fromProgramme ? undefined : () => setDialog({ seance: s })}
                              onDelete={fromProgramme ? undefined : () => void supprimer(s)}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                ),
              )}
            </div>
          )}

          {/* Progression annuelle */}
          {perimetre && !loading && (
            <RepartitionsAnnee
              seances={data.seances}
              calendrier={data.calendrier}
              semaineCourante={data.semaineCourante}
              onOuvrir={(n) => setSemaine(n)}
            />
          )}

          {dialog && (
            <SeanceDialog
              key={dialog.seance?.id ?? "nouvelle"}
              seance={dialog.seance}
              preset={dialog.preset}
              onClose={() => setDialog(null)}
              onSaved={() => {
                setDialog(null);
                recharger();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sous-composants
// ---------------------------------------------------------------------------

/** Une séance : créneau, matière, enseignant, contenu couvert. */
function SeanceLigne({
  seance,
  heure,
  badgeStatut,
  libelleStatut,
  onEdit,
  onDelete,
}: {
  seance: RepartitionAffichee;
  heure: { debut: string; fin: string } | null;
  badgeStatut: "secondary" | "success" | "warning";
  libelleStatut: string;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 px-3 py-2.5 lg:flex-row lg:items-start">
      <div className="w-28 shrink-0">
        <div className="text-xs font-medium text-slate-200">
          {seance.position > 0 ? `P${seance.position}` : "Hors créneau"}
        </div>
        <div className="text-[11px] text-slate-500">
          {heure ? libelleHoraire(heure.debut, heure.fin) : "—"}
        </div>
        {seance.date && (
          <div className="text-[11px] text-slate-600">
            {formaterDate(seance.date)}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-white">
            {seance.matiere?.label ?? "Matière"}
          </span>
          {seance.numItem && (
            <span className="text-[11px] text-slate-500">
              n° {seance.numItem}
            </span>
          )}
          <Badge variant={badgeStatut}>{libelleStatut}</Badge>
          {seance.sourceGrilleId && <Badge variant="outline">EDT</Badge>}
          {seance.enseignant && (
            <span className="text-[11px] text-slate-400">
              {seance.enseignant.prenom} {seance.enseignant.nom}
            </span>
          )}
          {seance.lieuEcole && (
            <span className="text-[11px] text-slate-500">
              · {seance.lieuEcole.label}
            </span>
          )}
        </div>

        {seance.items.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {seance.items.map((i) => (
              <span
                key={i.id}
                className={`rounded-full border px-2 py-0.5 text-[11px] ${
                  i.fait
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-[#1e293b] bg-[#0f172a] text-slate-400"
                }`}
              >
                {i.fait ? "✓ " : ""}
                {libelleItem(i)}
                {i.lecon?.explication && (
                  <InfoLeconButton
                    titre={`Leçon ${i.lecon.numero} — ${i.lecon.titre}`}
                    explication={i.lecon.explication}
                  />
                )}
              </span>
            ))}
          </div>
        )}

        {seance.task && <p className="text-xs text-slate-400">{seance.task}</p>}
        {seance.devoir && (
          <p className="text-[11px] text-slate-500">
            <span className="text-slate-400">Devoir : </span>
            {seance.devoir}
          </p>
        )}
        {seance.observation && (
          <p className="text-[11px] text-slate-500">
            <span className="text-slate-400">Observation : </span>
            {seance.observation}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {(onEdit || onDelete) && (
          <RowActions
            actions={[
              ...(onEdit ? [{ label: "Modifier", onClick: onEdit }] : []),
              ...(onDelete
                ? [{ label: "Supprimer", onClick: onDelete, destructive: true }]
                : []),
            ]}
          />
        )}
      </div>
    </div>
  );
}

/** Barre de progression compacte. */
function Barre({
  label,
  pourcent,
  teinte = "sky",
}: {
  label: string;
  pourcent: number;
  teinte?: "sky" | "emerald";
}) {
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>{label}</span>
        <span>{pourcent} %</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#1e293b]">
        <div
          className={`h-full rounded-full transition-all ${
            teinte === "emerald" ? "bg-emerald-500" : "bg-[#0072CE]"
          }`}
          style={{ width: `${Math.min(100, Math.max(0, pourcent))}%` }}
        />
      </div>
    </div>
  );
}

function Vide({ titre, texte }: { titre: string; texte: string }) {
  return (
    <div className="flex min-h-[30vh] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#1e293b] bg-[#0f172a]/40 p-8 text-center">
      <span className="text-3xl">📚</span>
      <h3 className="text-sm font-semibold text-slate-200">{titre}</h3>
      <p className="max-w-md text-xs text-slate-500">{texte}</p>
    </div>
  );
}

function InfoLeconButton({
  titre,
  explication,
}: {
  titre: string;
  explication: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip content="Informations sur la leçon">
        <Button
          variant="ghost"
          size="icon"
          className="ml-1 h-4 w-4 p-0 text-slate-400 hover:text-[#67c7f5]"
          onClick={() => setOpen(true)}
          aria-label="Informations sur la leçon"
        >
          <Info className="h-3 w-3" />
        </Button>
      </Tooltip>
      <Dialog open={open} onOpenChange={(o) => !o && setOpen(false)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{titre}</DialogTitle>
          </DialogHeader>
          <div className="text-sm leading-relaxed text-slate-300 whitespace-pre-wrap">
            {explication || "Aucune explication disponible."}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
