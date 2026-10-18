"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { usePresence } from "@/hooks/use-presence";
import { BlocPresence } from "@/components/bloc-presence";
import { ConclusionModal } from "@/components/ui/conclusion-modal";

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
  icon: string;
  roles: AdminRole[];
};

// `id` values match the tabs expected by AdminDashboardView.onNavigate
const MENU_ITEMS: MenuItem[] = [
  {
    id: "dashboard",
    label: "Tableau de bord",
    icon: "📊",
    roles: ["admin", "prof", "eleve"],
  },
  {
    id: "structure",
    label: "Classes & Matières",
    icon: "📚",
    roles: ["admin"],
  },

  { id: "enseignants", label: "Enseignants", icon: "👥", roles: ["admin"] },
  {
    id: "emploi_du_temps",
    label: "Emploi du temps",
    icon: "📅",
    roles: ["prof"],
  },
  {
    id: "cahier_texte",
    label: "Cahier de texte",
    icon: "📖",
    roles: ["prof"],
  },
  {
    id: "repartitions",
    label: "Répartitions",
    icon: "📋",
    roles: ["prof"],
  },
  {
    id: "quiz",
    label: "Quiz & Exercices",
    icon: "📄",
    roles: ["prof"],
  },
  { id: "eleves", label: "Élèves", icon: "🎓", roles: ["admin", "prof"] },

  { id: "notes", label: "Notes", icon: "🏆", roles: ["prof"] },
  { id: "medias", label: "Médiathèque", icon: "🎥", roles: ["prof"] },
  { id: "chat", label: "Chat", icon: "💬", roles: ["prof", "eleve"] },
  {
    id: "utilisateurs",
    label: "Utilisateurs",
    icon: "👤",
    roles: ["admin"],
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
  const [activeTab, setActiveTab] = useState(() => {
    const initial = initialActiveTab ?? "dashboard";
    if (
      !MENU_ITEMS.some(
        (item) => item.id === initial && item.roles.includes(user.role),
      )
    )
      return "dashboard";
    return initial;
  });
  const [loaded, setLoaded] = useState(false);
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
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/state-page", { credentials: "include" });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          activeTab?: string;
        };
        if (
          alive &&
          data.activeTab &&
          MENU_ITEMS.some(
            (item) =>
              item.id === data.activeTab && item.roles.includes(user.role),
          )
        ) {
          setActiveTab(data.activeTab);
        }
      } catch {}
      if (alive) setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [user.role]);

  useEffect(() => {
    if (!loaded) return;
    try {
      void fetch("/api/state-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ activeTab }),
      });
    } catch {}
  }, [activeTab, loaded]);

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

  const items = MENU_ITEMS.filter((m) => m.roles.includes(user.role));

  const handleLogout = async () => {
    try {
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
          🎓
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
              className={`flex w-full items-center gap-3 rounded-[0.75rem] px-3 py-[6px] text-sm transition-colors duration-200 ${
                active
                  ? "bg-[#0072CE] text-[#eef9ff]"
                  : "text-[#d6d5de] hover:bg-[#1e293b]"
              }`}
            >
              <div className="text-base w-5 text-center" aria-hidden>
                {item.icon}
              </div>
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
          <span>🚪</span> Se déconnecter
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
          <header className="z-30 flex items-center justify-between gap-3 border-b border-[#1e293b] bg-[#111827]/95 px-4 py-3 backdrop-blur lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="rounded-[0.75rem] border border-[#1e293b] p-2 text-[#d6d5de] lg:hidden"
                aria-label="Ouvrir le menu"
              >
                ☰
              </button>
              <h1 className="text-sm font-semibold capitalize text-[#f9f6f9]">
                {items.find((i) => i.id === activeTab)?.label ??
                  "Tableau de bord"}
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  id="presence-button"
                  type="button"
                  onClick={() => setPresenceOpen((v) => !v)}
                  className="relative rounded-[0.75rem] border border-[#1e293b] p-2 text-[#0072CE] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Utilisateurs connectés"
                >
                  <Users className="h-4 w-4" />
                  {presence.onlineUsers.filter((u) => u.userId !== user.id)
                    .length > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#0072CE] text-[10px] font-semibold text-white">
                      {
                        presence.onlineUsers.filter((u) => u.userId !== user.id)
                          .length
                      }
                    </span>
                  )}
                </button>
                {presenceOpen && (
                  <BlocPresence
                    onlineUsers={presence.onlineUsers}
                    currentUserId={user.id}
                  />
                )}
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
