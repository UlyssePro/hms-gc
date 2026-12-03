"use client";

import { useEnseignantNav } from "@/components/enseignant/enseignant-shell";
import { DashboardView } from "@/components/enseignant/dashboard-view";
import { EnseignantCalendrierView } from "@/components/enseignant/enseignant-calendrier-view";
import { EnseignantEdtView } from "@/components/enseignant/enseignant-edt-view";
import { EnseignantQuizView } from "@/components/enseignant/enseignant-quiz-view";
import { EnseignantEvaluationsView } from "@/components/enseignant/enseignant-evaluations-view";
import { ChampionView } from "@/components/enseignant/champion-view";
import { ElevesView } from "@/components/admin/eleves-view";
import { NotesView } from "@/components/admin/notes-view";
import { MediathequeView } from "@/components/mediatheque-view";
import { RepartitionCalendarView } from "@/components/enseignant/repartition-calendar-view";
import { ExamensView } from "@/components/enseignant/examens-view";
import { EnseignantLeconsView } from "@/components/enseignant/enseignant-lecons-view";
import { EnseignantExercicesView } from "@/components/enseignant/enseignant-exercices-view";
import { FichePresenceView } from "@/components/enseignant/fiche-presence-view";
import { ExposeTpView } from "@/components/enseignant/expose-tp-view";
import { usePresence } from "@/hooks/use-presence";

function ComingSoon({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 rounded-2xl border border-[#1e293b] bg-[#111827]/60 p-10 text-center">
      <span className="text-4xl" aria-hidden>
        🚧
      </span>
      <h2 className="text-lg font-semibold text-[#f9f6f9]">
        Module en préparation
      </h2>
      <p className="max-w-md text-sm text-[#94a3b8]">
        Le module « {label} » sera disponible dans votre espace enseignant.
      </p>
      <button
        type="button"
        onClick={onBack}
        className="mt-2 rounded-xl bg-[#0072CE] px-4 py-2 text-sm font-medium text-[#eef9ff] transition hover:brightness-110"
      >
        Retour au tableau de bord
      </button>
    </div>
  );
}

export default function EnseignantPage() {
  const { activeTab, setActiveTab, user } = useEnseignantNav();
  const { socket } = usePresence(user);

  if (activeTab === "calendrier") {
    return <EnseignantCalendrierView />;
  }

  if (activeTab === "emploi_du_temps") {
    return <EnseignantEdtView />;
  }

  if (activeTab === "cahier_texte") {
    return <EnseignantLeconsView socket={socket} />;
  }

  if (activeTab === "repartitions") {
    return <RepartitionCalendarView />;
  }

  if (activeTab === "exercices") {
    return <EnseignantExercicesView socket={socket} />;
  }

  if (activeTab === "expose_tp") {
    return <ExposeTpView role="prof" socket={socket} />;
  }

  if (activeTab === "quiz") {
    return <EnseignantQuizView socket={socket} />;
  }

  if (activeTab === "champion") {
    return <ChampionView socket={socket} />;
  }

  if (activeTab === "evaluations") {
    return <EnseignantEvaluationsView socket={socket} />;
  }

  if (activeTab === "eleves") {
    return <ElevesView scope="mine" />;
  }

  if (activeTab === "notes") {
    return (
      <NotesView
        scope="mine"
        profId={user.profile?.id}
        profLabel={`${user.profile?.prenom ?? ""} ${user.profile?.nom ?? ""}`.trim()}
        teacherMatiereId={user.profile?.matiereId ?? undefined}
      />
    );
  }

  if (activeTab === "fiche_presence") {
    return <FichePresenceView />;
  }

  if (activeTab === "examens") {
    return <ExamensView socket={socket} />;
  }

  if (activeTab === "medias") {
    return <MediathequeView userRole="enseignant" socket={socket} />;
  }

  if (activeTab !== "dashboard") {
    const labels: Record<string, string> = {
      emploi_du_temps: "Emploi du temps",
      cahier_texte: "Leçons",
      repartitions: "Répartitions",
      exercices: "Exercices",
      expose_tp: "Exposés et TP",
       quiz: "Quiz",
       champion: "Question pour un champion",
       evaluations: "Évaluations",
      eleves: "Élèves",
      notes: "Notes",
      examens: "Examens",
      fiche_presence: "Fiche de présence",
      chat: "Chat",
    };
    return (
      <ComingSoon
        label={labels[activeTab] ?? activeTab}
        onBack={() => setActiveTab("dashboard")}
      />
    );
  }

  return <DashboardView />;
}
