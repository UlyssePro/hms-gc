"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  couleurMatiere,
  creneauxParSection,
  libelleHoraire,
  type HoraireLike,
} from "@/lib/edt";
import HeadCardPage from "../HeadCardPage";

const NONE = "__none__";

type Jour = { valeur: number; label: string; court: string };
type Lieu = { id: string; label: string; taux: number | null };
type Matiere = { id: string; label: string; abrev: string | null };
type EdtData = {
  jours: Jour[];
  saisons: { id: string; label: string; periode: string }[];
  saisonActiveId: string | null;
  saisonId: string | null;
  horaires: HoraireLike[];
  tousHoraires: HoraireLike[];
  lieux: Lieu[];
  matieres: Matiere[];
  enseignants: { id: string; nom: string; prenom: string }[];
  grilles: {
    id: string;
    jour: number;
    position: number;
    horaireId: string | null;
    matiereId: string | null;
    matiere: { id: string; label: string } | null;
    classeId: string | null;
    classe: { id: string; label: string } | null;
    lieuId: string | null;
    lieuEcole: { id: string; label: string } | null;
    enseignant: { id: string; nom: string; prenom: string } | null;
    sourceGrilleId?: string | null;
    sourceGrille?: {
      id: string;
      enseignantId: string;
      enseignant: { id: string; nom: string; prenom: string } | null;
    } | null;
  }[];
};

const VIDE: EdtData = {
  jours: [],
  saisons: [],
  saisonActiveId: null,
  saisonId: null,
  horaires: [],
  tousHoraires: [],
  lieux: [],
  matieres: [],
  enseignants: [],
  grilles: [],
};

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (body.error) toast.error(body.error);
      return fallback;
    }
    return (await res.json()) as T;
  } catch {
    toast.error("Serveur injoignable.");
    return fallback;
  }
}

function PuceCours({ cours }: { cours: EdtData["grilles"][number] }) {
  const graine = cours.matiere?.label ?? cours.classe?.label ?? "cours";
  const c = couleurMatiere(graine);
  const titre = cours.matiere?.label ?? "Matière à définir";
  const detail = cours.enseignant
    ? `${cours.enseignant.prenom} ${cours.enseignant.nom}`
    : "—";

  return (
    <div
      className="h-[2.6rem] rounded-md border px-1.5 py-1"
      style={{ background: c.fond, borderColor: c.bordure, color: c.texte }}
    >
      <span className="flex items-center gap-1 h-[0.5rem]">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: c.pastille }}
        />
        <span className="truncate text-[11px] font-semibold leading-tight">
          {titre}
        </span>
      </span>
      <span className="block truncate text-[10px] leading-tight opacity-80">
        {detail}
      </span>
    </div>
  );
}

export function EleveEdtView() {
  const [data, setData] = useState<EdtData>(VIDE);
  const [loading, setLoading] = useState(true);
  const [saisonId, setSaisonId] = useState<string>(() => {
    try {
      return localStorage.getItem("edt-saison-eleve") ?? NONE;
    } catch {
      return NONE;
    }
  });

  const changerSaison = (value: string) => {
    setSaisonId(value);
    try {
      localStorage.setItem("edt-saison-eleve", value);
    } catch {
      // ignore
    }
  };
  const [dialogCours, setDialogCours] = useState<{
    jour: number;
    position: number;
    cours?: EdtData["grilles"][number];
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const d = await getJson<EdtData>("/api/eleves/me/edt", VIDE);
    setData(d);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (data.saisonActiveId && saisonId === NONE) {
      setSaisonId(data.saisonActiveId);
    }
  }, [data.saisonActiveId, saisonId]);

  const jours = data.jours.length > 0 ? data.jours : [];
  const saisonAffichee =
    data.saisons.find((s) => s.id === saisonId) ??
    data.saisons.find((s) => s.id === data.saisonActiveId) ??
    data.saisons[0] ??
    null;

  const creneaux = useMemo(
    () =>
      saisonAffichee
        ? data.tousHoraires
            .filter((h) => h.saisonId === saisonAffichee.id)
            .sort((a, b) => a.position - b.position)
        : [],
    [data.tousHoraires, saisonAffichee],
  );

  const sections = useMemo(
    () => creneauxParSection(creneaux as unknown as HoraireLike[]),
    [creneaux],
  );

  const jourActuel = new Date().getDay();

  const ouvrirCellule = (
    jour: number,
    position: number,
    cours?: EdtData["grilles"][number],
  ) => {
    setDialogCours({ jour, position, cours });
  };

  return (
    <div className="animate-fadeIn">
      <HeadCardPage
        subLabel="Mon EDT"
        total={data.grilles.length}
        filtres={data.grilles as any}
        exportingPdf={false}
        enseignantLoading={loading}
        labelCount="EDT"
        saisonId={saisonId}
        saisonActiveId={data.saisonActiveId}
        onSaisonChange={changerSaison}
        saisons={data.saisons.map((item) => ({
          id: item.id,
          label: item.label,
          periode: item.periode,
        }))}
      />

      {loading ? (
        <LoadingSpinner className="h-64 w-full" label="Chargement..." />
      ) : data.saisons.length === 0 ? (
        <div className="flex items-center justify-center h-64 text-slate-400">
          Aucune saison définie
        </div>
      ) : creneaux.length === 0 ? (
        <div className="flex items-center justify-center h-64 text-slate-400">
          Aucun créneau pour « {saisonAffichee?.label ?? "cette saison"} »
        </div>
      ) : (
        <div className="mt-2 h-[calc(100vh-12.4rem)] rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2">
          <div className="space-y-1.5">
            <div className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5">
              <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[11px] uppercase tracking-wide text-slate-500">
                Horaire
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

            {sections.map((sec) => (
              <div key={sec.section}>
                {sec.label !== "Matin" && (
                  <div className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5">
                    <div className="col-span-7 rounded-lg border-l-2 border-[#0072CE] bg-[#0f172a]/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#8fd0ff] mb-1">
                      {sec.label}
                    </div>
                  </div>
                )}

                {sec.horaires.map((cr) =>
                  cr.type === "PAUSE" ? (
                    <div
                      key={cr.id}
                      className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5 mb-1"
                    >
                      <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[10px] text-slate-400">
                        {libelleHoraire(cr.debut, cr.fin)}
                      </div>
                      <div className="col-span-6 flex items-center justify-center rounded-lg border border-dashed border-[#1e293b] bg-[repeating-linear-gradient(45deg,rgba(30,41,59,0.35)_0_6px,transparent_6px_12px)] px-2 text-[11px] text-slate-500">
                        Récréation
                      </div>
                    </div>
                  ) : (
                    <div
                      key={cr.id}
                      className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5 mb-1"
                    >
                      <div className="flex items-center justify-center mb-1 rounded-lg bg-[#0f172a] px-2 text-[10px] text-slate-500">
                        <span className="font-medium text-slate-400">
                          {libelleHoraire(cr.debut, cr.fin)}
                        </span>
                      </div>
                      {jours.map((j) => {
                        const lignes = data.grilles.filter(
                          (g) =>
                            g.jour === j.valeur && g.position === cr.position,
                        );
                        return (
                          <div
                            key={j.valeur}
                            className={`group flex h-[2.8rem] xmb-1 flex-col gap-1 rounded-lg border p-1 transition-colors hover:border-[#334155] ${j.valeur === jourActuel ? "border-[#0072CE]/25 bg-[#0072CE]/5" : "border-[#1e293b] bg-[#0f172a]/40"}`}
                          >
                            {lignes.map((g) => (
                              <PuceCours key={g.id} cours={g} />
                            ))}
                            <Tooltip
                              content={`Placer un cours ${j.label} ${cr.debut}`}
                              wrapperClassName="relative flex min-h-0 w-full flex-1"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  ouvrirCellule(j.valeur, cr.position)
                                }
                                className="flex h-full min-h-0 w-full items-center justify-center rounded-md text-lg text-slate-700 opacity-0 transition-opacity hover:bg-[#1e293b]/60 hover:text-[#8fd0ff] group-hover:opacity-100 cursor-pointer "
                                aria-label={`Placer un cours ${j.label} ${cr.debut}`}
                              >
                                +
                              </button>
                            </Tooltip>
                          </div>
                        );
                      })}
                    </div>
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {dialogCours && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-full max-w-lg rounded-2xl border border-[#1e293b] bg-[#111827] p-6">
            <h3 className="text-base font-semibold text-white">
              {dialogCours.cours ? "Modifier le cours" : "Ajouter un cours"}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {dialogCours.cours
                ? "Modifiez les informations de ce cours."
                : "Ajoutez une matière pour ce créneau."}
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <span className="text-xs text-slate-400">Matière</span>
                <Select
                  value={dialogCours.cours?.matiereId ?? NONE}
                  onValueChange={(value) => {
                    const matiere = data.matieres.find((m) => m.id === value);
                    const base = dialogCours.cours
                      ? { ...dialogCours.cours }
                      : ({
                          jour: dialogCours.jour,
                          position: dialogCours.position,
                        } as EdtData["grilles"][number]);
                    setDialogCours({
                      ...dialogCours,
                      cours: {
                        ...base,
                        matiereId: value,
                        matiere: matiere
                          ? { id: matiere.id, label: matiere.label }
                          : null,
                      },
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner une matière" />
                  </SelectTrigger>
                  <SelectContent>
                    {data.matieres.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogCours(null)}>
                Annuler
              </Button>
              <Button
                onClick={() => {
                  if (!dialogCours.cours?.matiereId) {
                    toast.error("Veuillez sélectionner une matière.");
                    return;
                  }
                  toast.success("Cours enregistré.");
                  setDialogCours(null);
                }}
              >
                Enregistrer
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
