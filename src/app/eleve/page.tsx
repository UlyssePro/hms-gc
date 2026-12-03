"use client";

import { useEleveNav } from "@/components/eleve/eleve-shell";
import { EleveDashboardView } from "@/components/eleve/eleve-dashboard-view";
import { EleveNotesView } from "@/components/eleve/eleve-notes-view";
import { EleveEdtView } from "@/components/eleve/eleve-edt-view";
import { EleveLeconsView } from "@/components/eleve/eleve-lecons-view";
import { EleveExercicesView } from "@/components/eleve/eleve-exercices-view";
import { EleveQuizView } from "@/components/eleve/eleve-quiz-view";
import { ChampionView } from "@/components/eleve/champion-view";
import { EleveExamensView } from "@/components/eleve/eleve-examens-view";
import { EleveEvaluationsView } from "@/components/eleve/eleve-evaluations-view";
import { EleveRepartitionsView } from "@/components/eleve/eleve-repartitions-view";
import { MediathequeView } from "@/components/mediatheque-view";
import { ExposeTpView } from "@/components/enseignant/expose-tp-view";

export default function EleveDashboard() {
  const {
    activeTab,
    setActiveTab,
    socket,
    user,
    exposeTpLance,
    examenLance,
    evaluationLance,
    leconLance,
  } = useEleveNav();

  if (activeTab === "notes") {
    return <EleveNotesView />;
  }

  if (activeTab === "emploi_du_temps") {
    return <EleveEdtView />;
  }

  if (activeTab === "cahier_texte") {
    return <EleveLeconsView launchEvent={leconLance} />;
  }

  if (activeTab === "repartitions") {
    return <EleveRepartitionsView />;
  }

  if (activeTab === "exercices") {
    return <EleveExercicesView socket={socket} user={user} />;
  }

  if (activeTab === "expose_tp") {
    return (
      <ExposeTpView
        role="eleve"
        launchEvent={exposeTpLance}
        socket={socket}
        user={user}
      />
    );
  }

  if (activeTab === "quiz") {
    return <EleveQuizView />;
  }

  if (activeTab === "champion") {
    return <ChampionView socket={socket} user={user} />;
  }

  if (activeTab === "evaluations") {
    return (
      <EleveEvaluationsView
        launchEvent={evaluationLance}
        socket={socket}
      />
    );
  }

  if (activeTab === "examens") {
    return <EleveExamensView
      launchEvent={examenLance}
      socket={socket}
      user={user}
    />;
  }

  if (activeTab === "medias") {
    return <MediathequeView userRole="eleve" />;
  }

  if (activeTab !== "dashboard") {
    const labels: Record<string, string> = {
      emploi_du_temps: "Emploi du temps",
      cahier_texte: "Cahier de texte",
      repartitions: "Répartitions",
      exercices: "Exercices",
      expose_tp: "Exposés et TP",
       quiz: "Quiz & Exercices",
       champion: "Question pour un champion",
      examens: "Examens",
      medias: "Médiathèque",
      chat: "Chat",
    };
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 rounded-2xl border border-[#1e293b] bg-[#111827]/60 p-10 text-center">
        <span className="text-4xl" aria-hidden>
          🚧
        </span>
        <h2 className="text-lg font-semibold text-[#f9f6f9]">
          Module en préparation
        </h2>
        <p className="max-w-md text-sm text-[#94a3b8]">
          Le module « {labels[activeTab] ?? activeTab} » sera disponible dans
          votre espace élève.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab("dashboard")}
          className="mt-2 rounded-xl bg-[#0072CE] px-4 py-2 text-sm font-medium text-[#eef9ff] transition hover:brightness-110"
        >
          Retour au tableau de bord
        </button>
      </div>
    );
  }

  return <EleveDashboardView />;
}
