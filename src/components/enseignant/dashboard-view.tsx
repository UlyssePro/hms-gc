"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BookOpen,
  CalendarClock,
  ClipboardList,
  FileText,
  GraduationCap,
  HelpCircle,
  ListChecks,
  Trophy,
  Users,
} from "lucide-react";
import { useEnseignantNav } from "./enseignant-shell";
import { CardProfil } from "@/components/for-dash/enseignant/CardProfil";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { getClasseColor } from "@/lib/badge-colors";
import { formaterDate } from "@/lib/calendrier";

type DashboardData = {
  profile: {
    nom: string;
    prenom: string;
    matiereLabel: string | null;
    sessionLabel: string | null;
  } | null;
  classes: { id: string; label: string; elevesCount: number }[];
  kpis: {
    lecons: number;
    exercices: number;
    quiz: number;
    examens: number;
    eleves: number;
    moyenne: number | null;
  };
  seances: { total: number; faites: number };
  quizStats: {
    totalQuiz: number;
    parDifficulte: { difficulte: string; count: number }[];
    tauxReussite: number | null;
  };
  leconsRecentes: {
    id: string;
    titre: string;
    categorie: string;
    niveau: string;
    classeTypeLabel: string | null;
    date: string | null;
  }[];
  examensAvenir: {
    id: string;
    titre: string;
    periode: number;
    niveau: string;
    classeTypeLabel: string | null;
    date: string | null;
  }[];
  prochainCours: {
    id: string;
    jour: number;
    jourLabel: string;
    position: number;
    date: string | null;
    classeLabel: string | null;
    matiereLabel: string | null;
    horaire: string | null;
  } | null;
};

const KPI_CARDS = [
  { id: "cahier_texte", label: "Leçons", icon: BookOpen, clef: "lecons" },
  { id: "exercices", label: "Exercices", icon: FileText, clef: "exercices" },
  { id: "quiz", label: "Quiz", icon: HelpCircle, clef: "quiz" },
  { id: "examens", label: "Examens", icon: ClipboardList, clef: "examens" },
  { id: "eleves", label: "Élèves", icon: GraduationCap, clef: "eleves" },
  { id: "notes", label: "Moyenne", icon: Trophy, clef: "moyenne" },
] as const;

function Widget({
  titre,
  icon,
  children,
  action,
}: {
  titre: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/60 p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0072CE]/15 text-[#00A3E0]">
            {icon}
          </span>
          <h3 className="text-sm font-semibold text-[#f9f6f9]">{titre}</h3>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function LigneVide({ message }: { message: string }) {
  return (
    <p className="rounded-xl border border-dashed border-[#1e293b] px-3 py-4 text-center text-sm text-[#64748b]">
      {message}
    </p>
  );
}

export function DashboardView() {
  const { setActiveTab, user } = useEnseignantNav();
  const [data, setData] = useState<DashboardData | null>(null);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/enseignant/dashboard", {
          credentials: "include",
        });
        if (!res.ok) throw new Error("Erreur de chargement");
        const json = (await res.json()) as DashboardData;
        if (alive) setData(json);
      } catch {
        if (alive) toast.error("Erreur de chargement du tableau de bord");
      } finally {
        if (alive) setChargement(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const kpis = data?.kpis ?? {
    lecons: 0,
    exercices: 0,
    quiz: 0,
    examens: 0,
    eleves: 0,
    moyenne: null,
  };

  const seancesPercent = data?.seances.total
    ? Math.round((data.seances.faites / data.seances.total) * 100)
    : 0;

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Tableau de bord</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">Espace enseignant</div>
        </div>
        <div className="flex flex-col gap-3 justify-end sm:flex-row sm:items-end h-[2.25rem]">
          Bonjour {user.profile?.prenom ?? user.name}
          <p className="mt-1 text-sm text-[#94a3b8]">
            {data?.profile?.matiereLabel
              ? `Matière : ${data.profile.matiereLabel}`
              : "Voici l'activité de vos classes"}
            {data?.profile?.sessionLabel
              ? ` · Session ${data.profile.sessionLabel}`
              : ""}
          </p>
        </div>
      </div>
      <div className="space-y-4 animate-fadeIn rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {chargement && !data ? (
            <div className="flex items-center justify-center py-16">
              <LoadingSpinner />
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6 mb-6">
                {KPI_CARDS.map(({ id, label, icon: Icone, clef }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className="group rounded-2xl border border-[#1e293b] bg-[#111827]/60 p-4 text-left transition-colors duration-200 hover:border-[#0072CE] hover:bg-[#0f172a]"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0072CE]/15 text-[#00A3E0] transition-colors group-hover:bg-[#0072CE] group-hover:text-white">
                      <Icone className="h-4 w-4" />
                    </span>
                    <div className="mt-3 text-2xl font-bold tracking-tight text-white">
                      {clef === "moyenne"
                        ? kpis.moyenne !== null
                          ? kpis.moyenne.toFixed(1)
                          : "—"
                        : kpis[clef]}
                    </div>
                    <div className="mt-1 text-xs font-medium text-[#94a3b8]">
                      {label}
                    </div>
                  </button>
                ))}
              </div>

              <div className="grid gap-6 xl:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]">
                <div>
                  <CardProfil
                    id={user.profile?.id ?? "current"}
                    nom={user.profile?.nom ?? "Profil"}
                    prenom={user.profile?.prenom ?? "enseignant"}
                    photo={user.profile?.photo ?? null}
                    contact={user.profile?.contact ?? null}
                    adresse={user.profile?.adresse ?? null}
                    dpservice={user.profile?.dpservice ?? null}
                    profSess={user.profile?.profSess ?? null}
                    matiere={user.profile?.matiere}
                  />
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  <Widget
                    titre="Prochain cours"
                    icon={<CalendarClock className="h-4 w-4" />}
                  >
                    {data?.prochainCours ? (
                      <div className="space-y-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-lg font-semibold text-white">
                            {data.prochainCours.jourLabel}
                            {data.prochainCours.date
                              ? ` ${formaterDate(data.prochainCours.date)}`
                              : ""}
                          </span>
                          {data.prochainCours.horaire && (
                            <Badge variant="default">
                              {data.prochainCours.horaire}
                            </Badge>
                          )}
                        </div>
                        <div className="space-y-1 text-sm">
                          {data.prochainCours.matiereLabel && (
                            <p className="text-[#d6d5de]">
                              <span className="text-[#94a3b8]">Matière : </span>
                              {data.prochainCours.matiereLabel}
                            </p>
                          )}
                          {data.prochainCours.classeLabel && (
                            <p className="text-[#d6d5de]">
                              <span className="text-[#94a3b8]">Classe : </span>
                              {data.prochainCours.classeLabel}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <LigneVide message="Aucun cours prévu" />
                    )}
                  </Widget>

                  <Widget
                    titre="Progression des séances"
                    icon={<ListChecks className="h-4 w-4" />}
                  >
                    <div className="space-y-3">
                      <div>
                        <div className="mb-1 flex justify-between text-sm">
                          <span className="text-[#94a3b8]">
                            Séances pointées
                          </span>
                          <span className="text-white">
                            {data?.seances.faites ?? 0}/
                            {data?.seances.total ?? 0}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#1f2937]">
                          <div
                            className="h-full rounded-full bg-[#1488fc]"
                            style={{ width: `${seancesPercent}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#94a3b8]">
                          Taux de réussite quiz
                        </span>
                        <span className="font-medium text-white">
                          {data?.quizStats.tauxReussite !== null &&
                          data?.quizStats.tauxReussite !== undefined
                            ? `${data.quizStats.tauxReussite}%`
                            : "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#94a3b8]">
                          Moyenne des notes
                        </span>
                        <span className="font-medium text-white">
                          {kpis.moyenne !== null
                            ? kpis.moyenne.toFixed(2)
                            : "—"}
                        </span>
                      </div>
                    </div>
                  </Widget>

                  <Widget
                    titre="Classes et élèves"
                    icon={<Users className="h-4 w-4 text-red-400" />}
                    action={
                      <span className="text-xs text-[#94a3b8]">
                        {kpis.eleves} élève{kpis.eleves > 1 ? "s" : ""}
                      </span>
                    }
                  >
                    {data && data.classes.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {data.classes.map((classe) => (
                          <Badge
                            key={classe.id}
                            className={`${getClasseColor(classe.label)} px-2 py-1 rounded-lg text-xs font-medium`}
                          >
                            {classe.label} ({classe.elevesCount})
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <LigneVide message="Aucune classe" />
                    )}
                  </Widget>

                  <Widget
                    titre="Quiz par niveau"
                    icon={<HelpCircle className="h-4 w-4" />}
                    action={
                      <span className="text-xs text-[#94a3b8]">
                        {data?.quizStats.totalQuiz ?? 0} total
                      </span>
                    }
                  >
                    {data && data.quizStats.parDifficulte.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {data.quizStats.parDifficulte.map((d) => (
                          <Badge
                            key={d.difficulte}
                            className="bg-[#1f2937] text-white border border-[#374151]"
                          >
                            {d.difficulte} : {d.count}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <LigneVide message="Aucun quiz" />
                    )}
                  </Widget>

                  <Widget
                    titre="Leçons récentes"
                    icon={<BookOpen className="h-4 w-4 text-orange-400" />}
                  >
                    {data && data.leconsRecentes.length > 0 ? (
                      <ul className="space-y-2">
                        {data.leconsRecentes.map((lecon) => (
                          <li
                            key={lecon.id}
                            className="flex items-start justify-between gap-2 rounded-xl bg-[#0f172a] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#f9f6f9]">
                                {lecon.titre}
                              </p>
                              <p className="mt-0.5 text-xs text-[#94a3b8]">
                                {lecon.classeTypeLabel ?? lecon.categorie}
                                {lecon.niveau ? ` · ${lecon.niveau}` : ""}
                              </p>
                            </div>
                            {lecon.date && (
                              <span className="shrink-0 text-xs text-[#64748b]">
                                {formaterDate(lecon.date)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <LigneVide message="Aucune leçon" />
                    )}
                  </Widget>

                  <Widget
                    titre="Examens à venir"
                    icon={<ClipboardList className="h-4 w-4 text-amber-400" />}
                  >
                    {data && data.examensAvenir.length > 0 ? (
                      <ul className="space-y-2">
                        {data.examensAvenir.map((examen) => (
                          <li
                            key={examen.id}
                            className="flex items-start justify-between gap-2 rounded-xl bg-[#0f172a] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#f9f6f9]">
                                {examen.titre}
                              </p>
                              <p className="mt-0.5 text-xs text-[#94a3b8]">
                                {examen.classeTypeLabel ?? ""}
                                {` Épreuve ${examen.periode}`}
                                {examen.niveau ? ` · ${examen.niveau}` : ""}
                              </p>
                            </div>
                            {examen.date && (
                              <span className="shrink-0 text-xs text-[#64748b]">
                                {formaterDate(examen.date)}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <LigneVide message="Aucun examen prévu" />
                    )}
                  </Widget>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
