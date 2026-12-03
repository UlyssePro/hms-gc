"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BookOpen,
  ClipboardList,
  GraduationCap,
  HelpCircle,
  KeyRound,
  ListChecks,
  School,
  Trophy,
  Users,
} from "lucide-react";
import { useAdminNav } from "./admin-shell";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { getClasseColor } from "@/lib/badge-colors";
import { formaterDate } from "@/lib/calendrier";

type DashboardData = {
  kpis: {
    eleves: number;
    enseignants: number;
    classes: number;
    matieres: number;
    notes: number;
    moyenne: number | null;
  };
  pointage: {
    total: number;
    fait: number;
    nonFait: number;
    verrouille: number;
  };
  quiz: {
    totalQuiz: number;
    reponses: number;
    correctes: number;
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
  classes: { id: string; label: string; elevesCount: number }[];
};

const KPI_CARDS = [
  { id: "eleves", label: "Élèves", icon: GraduationCap, clef: "eleves" },
  { id: "enseignants", label: "Enseignants", icon: Users, clef: "enseignants" },
  { id: "structure", label: "Classes", icon: School, clef: "classes" },
  { id: "structure", label: "Matières", icon: BookOpen, clef: "matieres" },
  { id: "notes", label: "Notes", icon: Trophy, clef: "notes" },
  { id: "utilisateurs", label: "Utilisateurs", icon: KeyRound, clef: "utilisateurs" },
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

export function AdminDashboardView() {
  const { setActiveTab } = useAdminNav();
  const [data, setData] = useState<DashboardData | null>(null);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/dashboard", {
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
    eleves: 0,
    enseignants: 0,
    classes: 0,
    matieres: 0,
    notes: 0,
    moyenne: null,
  };

  const pointagePercent = data?.pointage.total
    ? Math.round((data.pointage.fait / data.pointage.total) * 100)
    : 0;

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Tableau de bord</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">Espace administration</div>
        </div>
        <div className="flex flex-col gap-3 justify-end sm:flex-row sm:items-end h-[2.25rem]">
          Vue d&apos;ensemble
          <p className="mt-1 text-sm text-[#94a3b8]">
            Activité et statistiques du système HMS-GC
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
                    key={`${id}-${clef}`}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className="group rounded-2xl border border-[#1e293b] bg-[#111827]/60 p-4 text-left transition-colors duration-200 hover:border-[#0072CE] hover:bg-[#0f172a]"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0072CE]/15 text-[#00A3E0] transition-colors group-hover:bg-[#0072CE] group-hover:text-white">
                      <Icone className="h-4 w-4" />
                    </span>
                    <div className="mt-3 text-2xl font-bold tracking-tight text-white">
                      {clef === "utilisateurs"
                        ? kpis.eleves + kpis.enseignants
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
                  <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/60 p-5">
                    <div className="mb-4 flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0072CE]/15 text-[#00A3E0]">
                        <School className="h-4 w-4" />
                      </span>
                      <h3 className="text-sm font-semibold text-[#f9f6f9]">
                        Administration
                      </h3>
                    </div>
                    <div className="space-y-3">
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-[#94a3b8]">Élèves</span>
                        <span className="font-medium text-white">
                          {kpis.eleves}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-[#94a3b8]">Enseignants</span>
                        <span className="font-medium text-white">
                          {kpis.enseignants}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-[#94a3b8]">Classes</span>
                        <span className="font-medium text-white">
                          {kpis.classes}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-[#94a3b8]">Matières</span>
                        <span className="font-medium text-white">
                          {kpis.matieres}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-[#94a3b8]">Notes saisies</span>
                        <span className="font-medium text-white">
                          {kpis.notes}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-[#94a3b8]">Moyenne générale</span>
                        <span className="font-medium text-white">
                          {kpis.moyenne !== null
                            ? kpis.moyenne.toFixed(2)
                            : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  <Widget
                    titre="Pointage des séances"
                    icon={<ListChecks className="h-4 w-4" />}
                    action={
                      <span className="text-xs text-[#94a3b8]">
                        {data?.pointage.total ?? 0} créneaux
                      </span>
                    }
                  >
                    <div className="space-y-3">
                      <div>
                        <div className="mb-1 flex justify-between text-sm">
                          <span className="text-[#94a3b8]">
                            Séances validées
                          </span>
                          <span className="text-white">
                            {data?.pointage.fait ?? 0}/
                            {data?.pointage.total ?? 0}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#1f2937]">
                          <div
                            className="h-full rounded-full bg-[#1488fc]"
                            style={{ width: `${pointagePercent}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#94a3b8]">En attente</span>
                        <span className="font-medium text-[#f59e0b]">
                          {data?.pointage.nonFait ?? 0}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#94a3b8]">Clôturées</span>
                        <span className="font-medium text-[#94a3b8]">
                          {data?.pointage.verrouille ?? 0}
                        </span>
                      </div>
                    </div>
                  </Widget>

                  <Widget
                    titre="Quiz et réponses"
                    icon={<HelpCircle className="h-4 w-4" />}
                    action={
                      <span className="text-xs text-[#94a3b8]">
                        {data?.quiz.totalQuiz ?? 0} quiz
                      </span>
                    }
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#94a3b8]">Réponses</span>
                        <span className="text-white">
                          {data?.quiz.reponses ?? 0}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#94a3b8]">Correctes</span>
                        <span className="text-white">
                          {data?.quiz.correctes ?? 0}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-[#94a3b8]">
                          Taux de réussite
                        </span>
                        <span className="font-medium text-white">
                          {data?.quiz.tauxReussite !== null &&
                          data?.quiz.tauxReussite !== undefined
                            ? `${data.quiz.tauxReussite}%`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  </Widget>

                  <Widget
                    titre="Classes et effectifs"
                    icon={<Users className="h-4 w-4 text-red-400" />}
                    action={
                      <span className="text-xs text-[#94a3b8]">
                        {kpis.eleves} élèves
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
