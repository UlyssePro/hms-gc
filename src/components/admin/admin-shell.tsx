"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Boxes,
  CalendarRange,
  ChartNoAxesCombined,
  Database,
  GraduationCap,
  Images,
  ListChecks,
  LogOut,
  Medal,
  Menu,
  MessagesSquare,
  NotebookText,
  School,
  ScrollText,
  ShieldUser,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { usePresence } from "@/hooks/use-presence";
import { useStatePage } from "@/hooks/use-state-page";
import { BlocPresence } from "@/components/bloc-presence";
import { ConclusionModal } from "@/components/ui/conclusion-modal";
import { Tooltip } from "@/components/ui/tooltip";

export type AdminRole = "admin" | "prof" | "eleve";

export type AdminUser = {
  id: string;
  name: string;
  role: AdminRole;
  photo?: string | null;
};

type MenuItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  roles: AdminRole[];
  available?: boolean;
};

// `id` values match the tabs expected by AdminDashboardView.onNavigate
const MENU_ITEMS: MenuItem[] = [
  {
    id: "dashboard",
    label: "Tableau de bord",
    icon: ChartNoAxesCombined,
    roles: ["admin", "prof", "eleve"],
    available: true,
  },
  {
    id: "structure",
    label: "Classes & Matières",
    icon: Boxes,
    roles: ["admin"],
    available: false,
  },

  { id: "enseignants", label: "Enseignants", icon: UserRound, roles: ["admin"], available: false },
  {
    id: "emploi_du_temps",
    label: "Emploi du temps",
    icon: CalendarRange,
    roles: ["prof"],
    available: false,
  },
  {
    id: "cahier_texte",
    label: "Cahier de texte",
    icon: NotebookText,
    roles: ["prof"],
    available: false,
  },
  {
    id: "repartitions",
    label: "Répartitions",
    icon: ListChecks,
    roles: ["prof"],
    available: false,
  },
  {
    id: "quiz",
    label: "Quiz & Exercices",
    icon: ScrollText,
    roles: ["prof"],
    available: false,
  },
  { id: "eleves", label: "Élèves", icon: GraduationCap, roles: ["admin", "prof"], available: true },

  { id: "notes", label: "Notes", icon: Medal, roles: ["prof"], available: true },
  { id: "medias", label: "Médiathèque", icon: Images, roles: ["prof"], available: false },
  { id: "chat", label: "Chat", icon: MessagesSquare, roles: ["prof", "eleve"], available: false },
  {
    id: "utilisateurs",
    label: "Utilisateurs",
    icon: ShieldUser,
    roles: ["admin"],
    available: true,
  },
];

type NavContextValue = {
  activeTab: string;
  setActiveTab: (id: string) => void;
};

const AdminNavContext = createContext<NavContextValue | null>(null);

export function useAdminNav(): NavContextValue {
  const ctx = useContext(AdminNavContext);
  if (!ctx) {
    throw new Error("useAdminNav doit être utilisé dans <AdminShell>");
  }
  return ctx;
}

const ROLE_LABEL: Record<AdminRole, string> = {
  admin: "Administrateur",
  prof: "Enseignant",
  eleve: "Élève",
};

export function AdminShell({
  user,
  children,
  initialActiveTab,
}: {
  user: AdminUser;
  children: ReactNode;
  initialActiveTab?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const enabledTabs = MENU_ITEMS.filter((m) => m.roles.includes(user.role) && m.available !== false).map((m) => m.id);
  const initial = urlTab && enabledTabs.includes(urlTab) ? urlTab : (initialActiveTab ?? "dashboard");
  const initialTab = enabledTabs.includes(initial) ? initial : "dashboard";
  const { activeTab, setActiveTab, loaded } = useStatePage({
    userId: user.id,
    initialTab,
    enabledTabs,
  });
  const [open, setOpen] = useState(false);
  const [presenceOpen, setPresenceOpen] = useState(false);
  const [conclusionOpen, setConclusionOpen] = useState(false);
  const presence = usePresence({
    ...user,
    genre: null,
    numero: null,
    classeLabel: null,
    matiere: null,
  });

  useEffect(() => {
    if (!loaded) return;
    router.replace(`?tab=${activeTab}`, { scroll: false });
  }, [activeTab, loaded, router]);

  useEffect(() => {
    if (!presenceOpen) return;
    const handleClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      const dropdown = document.getElementById("presence-dropdown");
      const button = document.getElementById("presence-button");
      if (
        dropdown &&
        !dropdown.contains(target) &&
        button &&
        !button.contains(target)
      ) {
        setPresenceOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [presenceOpen]);

  const handleNavigate = (id: string) => {
    setActiveTab(id);
    setOpen(false);
  };

  const items = MENU_ITEMS.filter((m) => m.roles.includes(user.role) && m.available !== false);
  const activeItem = items.find((item) => item.id === activeTab);
  const ActiveIcon = activeItem?.icon ?? ChartNoAxesCombined;

  const handleLogout = async () => {
    try {
      await fetch("/api/backup", { method: "POST", credentials: "include" }).catch(() => {});
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      toast.success("Déconnexion réussie");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Erreur lors de la déconnexion");
    }
  };

  function capitalize(str: string) {
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  }

  const sidebar = (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="flex items-center gap-2 px-2">
        <button
          type="button"
          onClick={() => setConclusionOpen(true)}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0072CE] text-lg"
          aria-label="Conclusion de l'application"
        >
          <School className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="leading-tight">
          <div className="text-sm font-bold text-[#f9f6f9]">HMS-GC</div>
          <div className="text-[11px] text-[#94a3b8]">Gestion des cours</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {items.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`flex w-full items-center gap-3 rounded-[0.75rem] px-3 py-[6px] text-[13px] transition-colors duration-200 ${
                active
                  ? "bg-[#0072CE] text-[#eef9ff]"
                  : "text-[#d6d5de] hover:bg-[#1e293b]"
              }`}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-[#1e293b] pt-4">
        <div className="flex items-center gap-3 px-2">
          <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-[#1e293b] text-sm font-semibold text-[#00A3E0]">
            {user.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={
                  user.photo.startsWith("/")
                    ? user.photo
                    : `/uploads/users/${user.photo}`
                }
                alt={user.name}
                className="h-full w-full object-cover"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.src = "/uploads/users/default-prof.png";
                }}
              />
            ) : (
              user.name.charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-medium text-[#f9f6f9]">
              {capitalize(user.name)}
            </div>
            <div className="text-[11px] text-[#94a3b8]">
              {ROLE_LABEL[user.role]}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-[0.75rem] border border-[#1e293b] bg-[#0f172a] px-3 py-2 text-sm text-[#d6d5de] transition-colors duration-200 hover:border-[#ef4444]/50 hover:text-[#f87171]"
        >
          <LogOut className="h-4 w-4" /> Se déconnecter
        </button>
      </div>
    </div>
  );

  return (
    <AdminNavContext.Provider value={{ activeTab, setActiveTab }}>
      <div className="flex min-h-screen overflow-hidden text-[#f9f6f9]">
        {/* Sidebar — desktop */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-[#1e293b] bg-[#111827] lg:block">
          {sidebar}
        </aside>

        {/* Sidebar — mobile drawer */}
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="absolute inset-0 bg-black/60"
              onClick={() => setOpen(false)}
            />
            <aside className="absolute left-0 top-0 h-full w-64 border-r border-[#1e293b] bg-[#111827]">
              {sidebar}
            </aside>
          </div>
        )}

        {/* Main column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#1e293b] bg-[#111827]/95 px-4 py-3 backdrop-blur lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="rounded-[0.75rem] border border-[#1e293b] p-2 text-[#d6d5de] lg:hidden"
                aria-label="Ouvrir le menu"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <h1 className="flex items-center gap-2 text-sm font-semibold capitalize text-[#f9f6f9]">
                <ActiveIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{activeItem?.label ?? "Tableau de bord"}</span>
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative">
                <Tooltip content="Utilisateurs connectés" position="bottom">
                  <button
                    id="presence-button"
                    type="button"
                    onClick={() => setPresenceOpen((v) => !v)}
                    className="relative rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                    aria-label="Utilisateurs connectés"
                  >
                    <Users className="h-4 w-4" />
                    {presence.onlineUsers.filter((u) => u.userId !== user.id)
                      .length > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#0072CE] text-[10px] font-semibold text-white">
                        {
                          presence.onlineUsers.filter(
                            (u) => u.userId !== user.id,
                          ).length
                        }
                      </span>
                    )}
                  </button>
                </Tooltip>
                {presenceOpen && (
                  <BlocPresence
                    onlineUsers={presence.onlineUsers}
                    currentUserId={user.id}
                  />
                )}
                <Tooltip content="Sauvegarder la base de données" position="bottom">
                  <button
                    type="button"
                    onClick={() =>
                      void fetch("/api/backup", {
                        method: "POST",
                        credentials: "include",
                      })
                        .then(() => toast.success("Sauvegarde effectuée"))
                        .catch(() => toast.error("Erreur de sauvegarde"))
                    }
                    className="rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                    aria-label="Sauvegarder la base"
                  >
                    <Database className="h-4 w-4" />
                  </button>
                </Tooltip>
              </div>
            </div>
          </header>

          <main className="flex-1 overflow-auto pl-4 pr-4 pt-4">
            {children}
          </main>
        </div>
      </div>
      <ConclusionModal
        open={conclusionOpen}
        onClose={() => setConclusionOpen(false)}
      />
    </AdminNavContext.Provider>
  );
}
