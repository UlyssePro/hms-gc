"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { JOURS_EDT } from "@/lib/edt";
import {
  DONNEES_VIDES,
  formaterDate,
  libelleItem,
  libelleSemaineEtendu,
  type DonneesRepartitions,
  type RepartitionAffichee,
} from "@/lib/repartition";

const NONE = "__none__";
const ALL = "__all__";

type JourCours = {
  cle: string;
  date: string | null;
  semaine: number;
  jour: number;
  seances: RepartitionAffichee[];
};

async function charger(
  classeId: string,
  matiereId: string,
  scope: "all" | "mine",
) {
  const params = new URLSearchParams();
  if (scope === "mine") params.set("scope", "mine");
  if (classeId !== NONE) params.set("classeId", classeId);
  if (matiereId !== ALL) params.set("matiereId", matiereId);

  const query = params.toString();
  const res = await fetch(`/api/repartitions${query ? `?${query}` : ""}`, {
    credentials: "include",
  });
  const data = (await res.json().catch(() => ({}))) as DonneesRepartitions & {
    error?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Erreur lors du chargement.");
  return data;
}

function jourLabel(jour: number): string {
  return (
    JOURS_EDT.find((item) => item.valeur === jour)?.label ?? "Jour inconnu"
  );
}

function cleJour(seance: RepartitionAffichee): string {
  return seance.date ?? `${seance.semaine}-${seance.jour}`;
}

export function RepartitionsPlanningView({
  scope = "all",
}: {
  scope?: "all" | "mine";
}) {
  const [data, setData] = useState<DonneesRepartitions>(DONNEES_VIDES);
  const [classeId, setClasseId] = useState(NONE);
  const [matiereId, setMatiereId] = useState(ALL);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [initialise, setInitialise] = useState(false);

  const load = useCallback(
    async (classe: string, matiere: string) => {
      setLoading(true);
      try {
        setData(await charger(classe, matiere, scope));
      } catch (error) {
        toast.error((error as Error).message);
        setData(DONNEES_VIDES);
      } finally {
        setLoading(false);
      }
    },
    [scope],
  );

  useEffect(() => {
    void load(classeId, matiereId);
  }, [classeId, matiereId, load]);

  useEffect(() => {
    if (initialise || loading || data.classes.length === 0) return;
    setInitialise(true);
    setClasseId(data.classes[0].id);
  }, [data.classes, initialise, loading]);

  async function importerProgramme() {
    if (classeId === NONE || matiereId === ALL) return;
    setImporting(true);
    try {
      const res = await fetch("/api/repartitions/repartir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ classeId, matiereId }),
      });
      const result = (await res.json().catch(() => ({}))) as {
        error?: string;
        items?: number;
        creees?: number;
        reutilisees?: number;
        restants?: string[];
        tronques?: string[];
      };
      if (!res.ok) throw new Error(result.error ?? "Importation impossible.");
      await load(classeId, matiereId);
      const alertes = [
        `${result.items ?? 0} contenu(s) importé(s) dans ${
          (result.creees ?? 0) + (result.reutilisees ?? 0)
        } séance(s).`,
      ];
      if ((result.restants?.length ?? 0) > 0) {
        alertes.push(
          `${result.restants!.length} contenu(s) sans créneau libre.`,
        );
      }
      if ((result.tronques?.length ?? 0) > 0) {
        alertes.push(
          `${result.tronques!.length} contenu(s) partiellement réparti(s).`,
        );
      }
      toast.success(alertes.join(" "));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const semaines = useMemo(
    () =>
      data.calendrier.semaines.map((semaine) => ({
        ...semaine,
        cours: data.seances.filter((s) => s.semaine === semaine.n),
      })),
    [data.calendrier.semaines, data.seances],
  );

  const jours = useMemo<JourCours[]>(() => {
    const groupes = new Map<string, JourCours>();
    for (const seance of data.seances) {
      if (seance.jour < 1 || seance.jour > 6) continue;
      const cle = cleJour(seance);
      const existant = groupes.get(cle);
      if (existant) {
        existant.seances.push(seance);
        continue;
      }
      groupes.set(cle, {
        cle,
        date: seance.date,
        semaine: seance.semaine,
        jour: seance.jour,
        seances: [seance],
      });
    }
    return [...groupes.values()].sort((a, b) => {
      if (a.date && b.date) return a.date.localeCompare(b.date);
      if (a.semaine !== b.semaine) return a.semaine - b.semaine;
      return a.jour - b.jour;
    });
  }, [data.seances]);

  const programmeDebut = data.calendrier.semaines[0];
  const programmeFin = data.calendrier.semaines.at(-1);
  const classe = data.classes.find((item) => item.id === classeId);
  const matiere = data.matieres.find((item) => item.id === matiereId);
  const totalCours = jours.reduce(
    (total, jour) => total + jour.seances.length,
    0,
  );

  return (
    <div className="w-full  space-y-5">
      <div className="w-full flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#00a3e0]">
            Programmation annuelle
          </p>
          <div className="w-full flex items-center justify-between">
            <div>
              <h2 className="mt-1 text-2xl font-semibold text-[#f9f6f9]">
                Répartitions
              </h2>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-slate-400">
              <Badge variant="outline">{totalCours} cours importés</Badge>
              <Badge variant="secondary">{jours.length} jours</Badge>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-[#1e293b] bg-[#0f172a]/60 p-3 sm:flex-row sm:items-center">
        <div className="min-w-52 flex-1">
          <Select value={classeId} onValueChange={setClasseId}>
            <SelectTrigger aria-label="Classe">
              <SelectValue placeholder="Choisir une classe" />
            </SelectTrigger>
            <SelectContent>
              {data.classes.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-52 flex-1">
          <Select value={matiereId} onValueChange={setMatiereId}>
            <SelectTrigger aria-label="Matière">
              <SelectValue placeholder="Toutes les matières" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Toutes les matières</SelectItem>
              {data.matieres.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={
            importing || classeId === NONE || matiereId === ALL || loading
          }
          onClick={() => void importerProgramme()}
          title="Importe les leçons et exercices sur les créneaux libres de l'EDT sans toucher aux séances faites ou verrouillées"
        >
          {importing ? "Importation…" : "Importer le programme"}
        </Button>
      </div>

      <div className="h-[calc(100vh-16.5rem)] flex-col overflow-hidden animate-fadeIn">
        <div className="h-full overflow-y-auto custom-scrollbar-hide">
          {!loading && data.calendrier.nbSemaines === 0 && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 mb-3">
              Aucun calendrier scolaire n'est chargé pour la session courante.
            </div>
          )}

          {!loading && data.calendrier.nbSemaines > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#1e293b] bg-[#111827]/60 px-4 py-3 text-xs text-slate-400 mb-3">
              <span className="font-semibold text-slate-200">
                {classe?.label ?? "Toutes les classes"}
                {matiere ? ` · ${matiere.label}` : ""}
              </span>
              <span>
                du {programmeDebut ? formaterDate(programmeDebut.lundi) : "—"}{" "}
                au {programmeFin ? formaterDate(programmeFin.lundi) : "—"}
              </span>
              <span>
                {data.calendrier.joursDeCours} jours de cours au calendrier
              </span>
            </div>
          )}

          {loading ? (
            <LoadingSpinner className="h-72 w-full" label="Chargement..." />
          ) : data.seances.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#334155] bg-[#0f172a]/40 px-5 py-12 text-center">
              <h3 className="text-base font-semibold text-slate-200">
                Aucun cours importé dans les répartitions
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm text-slate-500">
                Générez d'abord les séances depuis l'EDT dans le module Cahier
                de texte. Cette page affichera ensuite chaque jour de cours dans
                l'ordre du programme.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {jours.map((jour) => (
                <section
                  key={jour.cle}
                  className="overflow-hidden rounded-2xl border border-[#1e293b] bg-[#0f172a]/50"
                >
                  <div className="flex flex-col gap-2 border-b border-[#1e293b] bg-[#111827] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-semibold text-slate-100">
                        {jour.date
                          ? formaterDate(jour.date)
                          : jourLabel(jour.jour)}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {jourLabel(jour.jour)} ·{" "}
                        {jour.semaine ? libelleSemaineEtendu(semaines[jour.semaine - 1]) : "—"}
                      </p>
                    </div>
                    <Badge variant="outline">
                      {jour.seances.length} cours ce jour
                    </Badge>
                  </div>

                  <div className="divide-y divide-[#1e293b]">
                    {jour.seances
                      .sort((a, b) => a.position - b.position)
                      .map((seance) => {
                        return (
                          <div
                            key={seance.id}
                            className="grid gap-3 px-4 py-3 md:grid-cols-[8rem_minmax(0,1fr)_auto] md:items-center"
                          >
                            <div className="text-sm font-medium text-slate-200">
                              Créneau P{seance.position}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-[#8fd0ff]">
                                {seance.matiere?.label ?? "Matière non définie"}
                                {seance.classe
                                  ? ` · ${seance.classe.label}`
                                  : ""}
                              </div>
                              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                                <span>
                                  {seance.enseignant
                                    ? `${seance.enseignant.prenom} ${seance.enseignant.nom}`
                                    : "Enseignant non défini"}
                                </span>
                                {seance.lieuEcole && (
                                  <span>{seance.lieuEcole.label}</span>
                                )}
                                {seance.items.length > 0 && (
                                  <span>
                                    {seance.items.map(libelleItem).join(" · ")}
                                  </span>
                                )}
                              </div>
                            </div>
                            <Badge
                              variant={
                                seance.statut === "FAIT"
                                  ? "success"
                                  : seance.statut === "VERROUILLE"
                                    ? "warning"
                                    : "secondary"
                              }
                            >
                              {seance.statut === "FAIT"
                                ? "Fait"
                                : seance.statut === "VERROUILLE"
                                  ? "Verrouillé"
                                  : "Prévu"}
                            </Badge>
                          </div>
                        );
                      })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
