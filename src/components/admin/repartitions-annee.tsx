"use client";

// ---------------------------------------------------------------------------
// Progression annuelle : une ligne par semaine de l'année scolaire, avec ses
// dates, son nombre de jours de cours, le nombre de séances planifiées, celles
// qui sont faites et le contenu couvert.
//
// Deux sortes de lignes composent la frise :
//   - les semaines de cours S1…Sn (38 pour 2026-2027), cliquables ;
//   - les semaines entièrement fermées (5 pour 2026-2027), qui ne portent pas de
//     numéro et affichent le congé correspondant. Sans elles, S14 (14/12)
//     jouxterait S15 (04/01) et les vacances de Noël seraient invisibles.
//
// C'est la vue « progression » du module : elle répond à la question « où en
// suis-je dans l'année ? », tandis que la vue hebdomadaire répond à « que fait-on
// cette semaine ? ». Cliquer une semaine de cours bascule sur le détail.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  estSemaineEcourtee,
  formaterDate,
  formaterIntervalle,
  libelleSemaine,
  semainesHorsCalendrier,
  vacancesDeSemaine,
  type CalendrierScolaire,
  type RepartitionAffichee,
} from "@/lib/repartition";

/** Semaine de cours numérotée : la seule qui puisse porter des séances. */
type LigneCours = {
  type: "cours";
  /** Timestamp du lundi — sert uniquement à trier la frise. */
  cle: number;
  semaine: number;
  lundi: string;
  /** Congés qui mordent sur la semaine, laquelle reste une semaine de cours. */
  vacances: string;
  jours: number;
  seances: number;
  faites: number;
  verrouillees: number;
  lecons: number;
  exercices: number;
  matieres: string[];
};

/** Semaine entièrement fermée : pas de numéro, pas de séance, un congé. */
type LigneConges = {
  type: "conges";
  cle: number;
  lundi: string;
  label: string;
  /** S(n) encadrant le trou, pour le situer dans la frise. */
  avant: number | null;
  apres: number | null;
};

type LigneAnnee = LigneCours | LigneConges;

export function RepartitionsAnnee({
  seances,
  calendrier,
  semaineCourante,
  onOuvrir,
}: {
  seances: RepartitionAffichee[];
  calendrier: CalendrierScolaire;
  semaineCourante: number;
  onOuvrir: (semaine: number) => void;
}) {
  const [ouvert, setOuvert] = useState(false);

  const lignes = useMemo<LigneAnnee[]>(() => {
    const parSemaine = new Map<number, RepartitionAffichee[]>();
    for (const s of seances) {
      const liste = parSemaine.get(s.semaine);
      if (liste) liste.push(s);
      else parSemaine.set(s.semaine, [s]);
    }

    const cours: LigneCours[] = calendrier.semaines.map((sm) => {
      const duLot = parSemaine.get(sm.n) ?? [];
      const matieres = [
        ...new Set(
          duLot
            .map((s) => s.matiere?.label)
            .filter((m): m is string => Boolean(m)),
        ),
      ];
      return {
        type: "cours",
        cle: Date.parse(sm.lundi),
        semaine: sm.n,
        lundi: formaterDate(sm.lundi),
        vacances: vacancesDeSemaine(sm.n, calendrier)
          .map((v) => v.label)
          .join(", "),
        jours: sm.jours,
        seances: duLot.length,
        faites: duLot.filter((s) => s.statut === "FAIT").length,
        verrouillees: duLot.filter((s) => s.statut === "VERROUILLE").length,
        lecons: duLot.reduce(
          (total, s) =>
            total + s.items.filter((i) => i.leconId && i.fait).length,
          0,
        ),
        exercices: duLot.reduce(
          (total, s) =>
            total + s.items.filter((i) => i.exerciceId && i.fait).length,
          0,
        ),
        matieres,
      };
    });

    // Semaines que le calendrier ne numérote pas, car aucun jour n'y est
    // travaillé : elles sont intercalées à leur place chronologique.
    const conges: LigneConges[] = semainesHorsCalendrier(calendrier).map(
      (h) => ({
        type: "conges",
        cle: Date.parse(h.lundi),
        lundi: formaterDate(h.lundi),
        label: h.vacances?.label ?? "Semaine hors période",
        avant: h.avant,
        apres: h.apres,
      }),
    );

    return [...cours, ...conges].sort((a, b) => a.cle - b.cle);
  }, [seances, calendrier]);

  const planifiees = lignes.filter(
    (l) => l.type === "cours" && l.seances > 0,
  ).length;
  const ecourtees = calendrier.semaines.filter(estSemaineEcourtee).length;
  const fermees = lignes.filter((l) => l.type === "conges").length;

  function ouvrir(n: number) {
    onOuvrir(n);
    // La vue hebdomadaire est au-dessus : on y ramène le regard.
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#1e293b] bg-[#0f172a]/40">
      <div className="flex items-center justify-between gap-2 border-b border-[#1e293b] bg-[#0f172a] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
            Progression annuelle
          </span>
          <Badge variant="outline">
            {planifiees} / {calendrier.nbSemaines} semaines planifiées
          </Badge>
          {calendrier.joursDeCours > 0 && (
            <Badge variant="secondary">
              {calendrier.joursDeCours} jours de cours
            </Badge>
          )}
          {Object.entries(calendrier.joursParPeriode).map(([code, jours]) => (
            <Badge key={code} variant="outline">
              {code}: {jours} jours
            </Badge>
          ))}
          {ecourtees > 0 && (
            <Badge variant="warning">{ecourtees} écourtées</Badge>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOuvert((o) => !o)}
          aria-expanded={ouvert}
        >
          {ouvert ? "Masquer" : "Afficher"}
        </Button>
      </div>

      {calendrier.vacances.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#1e293b] bg-[#0f172a]/60 px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Vacances
          </span>
          {calendrier.vacances.map((v) => (
            <Badge key={v.label} variant="outline">
              {v.label} · {formaterIntervalle(v.debut, v.fin)}
            </Badge>
          ))}
          {fermees > 0 && (
            <span className="text-[11px] text-slate-500">
              dont {fermees} semaine(s) entière(s) sans cours
            </span>
          )}
        </div>
      )}

      {ouvert && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 p-2">
          {lignes.map((l) =>
            l.type === "conges" ? (
              <div
                key={l.cle}
                className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-2"
              >
                <div className="flex items-center gap-1.5">
                  <Badge variant="warning">Fermée</Badge>
                  <span className="text-xs font-medium text-amber-200">
                    {l.label}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {l.avant !== null && l.apres !== null
                    ? `entre ${libelleSemaine(l.avant)} et ${libelleSemaine(l.apres)}`
                    : formaterDate(l.lundi)}
                </div>
              </div>
            ) : (
              <button
                key={l.cle}
                type="button"
                onClick={() => ouvrir(l.semaine)}
                className="rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-2 text-left transition hover:border-[#8fd0ff]/40"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-xs font-semibold text-white">
                    {libelleSemaine(l.semaine)}
                    {l.semaine === semaineCourante && (
                      <Badge variant="default" className="text-[10px]">
                        en cours
                      </Badge>
                    )}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {l.lundi ? formaterDate(l.lundi) : "—"}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span
                    className={
                      l.jours >= 6
                        ? "text-[11px] text-slate-300"
                        : "text-[11px] text-amber-300"
                    }
                  >
                    {l.jours} j
                  </span>
                  {l.vacances && (
                    <Badge variant="warning" className="text-[10px]">
                      {l.vacances.length > 22
                        ? `${l.vacances.slice(0, 22)}…`
                        : l.vacances}
                    </Badge>
                  )}
                </div>

                <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
                  <div>
                    <span className="text-slate-500">Séances </span>
                    <span className="text-slate-300">
                      {l.seances > 0 ? l.faites / l.seances : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Leçons </span>
                    <span className="text-slate-300">
                      {l.lecons > 0 ? l.lecons : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Exercices </span>
                    <span className="text-slate-300">
                      {l.exercices > 0 ? l.exercices : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Verrou. </span>
                    {l.verrouillees > 0 ? (
                      <Badge variant="warning" className="text-[10px]">
                        {l.verrouillees}
                      </Badge>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </div>
                </div>

                {l.matieres.length > 0 && (
                  <div className="mt-1.5 text-[11px] text-slate-400">
                    {l.matieres.slice(0, 2).join(", ")}
                    {l.matieres.length > 2 &&
                      ` +${l.matieres.length - 2}`}
                  </div>
                )}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
