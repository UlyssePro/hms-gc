"use client";

import dynamic from "next/dynamic";
import { AdminDashboardView } from "@/components/admin/admin-dashboard-view";
import { useAdminNav } from "@/components/admin/admin-shell";

const ModuleLoading = () => (
  <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
);

const StructureView = dynamic(() => import("@/components/admin/eleves-view").then((module) => module.ElevesView), { loading: ModuleLoading });
const ElevesView = dynamic(() => import("@/components/admin/eleves-view").then((module) => module.ElevesView), { loading: ModuleLoading });
const NotesView = dynamic(() => import("@/components/admin/notes-view").then((module) => module.NotesView), { loading: ModuleLoading });
const RepartitionsView = dynamic(() => import("@/components/admin/repartitions-view").then((module) => module.RepartitionsView), { loading: ModuleLoading });
const RepartitionsPlanningView = dynamic(() => import("@/components/admin/repartitions-planning-view").then((module) => module.RepartitionsPlanningView), { loading: ModuleLoading });
const UsersView = dynamic(() => import("@/components/admin/users-view").then((module) => module.UsersView), { loading: ModuleLoading });

export default function AdminPage() {
  const { activeTab, setActiveTab } = useAdminNav();

  if (activeTab === "dashboard") {
    return <AdminDashboardView />;
  }

  if (activeTab === "eleves") {
    return <ElevesView />;
  }

  if (activeTab === "notes") {
    return <NotesView />;
  }

  if (activeTab === "cahier_texte") {
    return <RepartitionsView />;
  }

  if (activeTab === "repartitions") {
    return <RepartitionsPlanningView />;
  }

  if (activeTab === "utilisateurs") {
    return <UsersView />;
  }

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 rounded-2xl border border-[#1e293b] bg-[#111827]/60 p-10 text-center">
      <span className="text-4xl">🚧</span>
      <h2 className="text-lg font-semibold text-[#f9f6f9]">
        Module en construction
      </h2>
      <p className="max-w-md text-sm text-[#94a3b8]">
        Le module «&nbsp;{activeTab}&nbsp;» n'est pas encore disponible. Nous le
        construirons pas à pas, une fois les modèles Prisma correspondants en
        place.
      </p>
      <button
        type="button"
        onClick={() => setActiveTab("dashboard")}
        className="mt-2 rounded-[0.75rem] bg-[#0072CE] px-4 py-2 text-sm font-medium text-[#eef9ff] transition hover:brightness-110"
      >
        ← Retour au tableau de bord
      </button>
    </div>
  );
}
