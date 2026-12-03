"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Award,
  BookOpen,
  BookOpenCheck,
  Bookmark,
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  ChartNoAxesGantt,
  Clapperboard,
  ClipboardCheck,
  ClipboardClock,
  ContactRound,
  Database,
  FileCheck2,
  FileQuestion,
  FlaskConical,
  Gauge,
  CircleHelp,
  LogOut,
  LayoutGrid,
  LifeBuoy,
  NotebookTabs,
  Search,
  Users,
  type LucideIcon,
} from "lucide-react";
import { usePresence } from "@/hooks/use-presence";
import { useStatePage } from "@/hooks/use-state-page";
import { ChatWidget } from "@/components/chat-widget";
import { BlocPresence } from "@/components/bloc-presence";
import { AbreviationsDialog } from "@/components/ui/abbreviations-modal";
import { LivreCompletModal } from "@/components/ui/livre-complet-modal";
import { AideModal } from "@/components/ui/aide-modal";
import { ConclusionModal } from "@/components/ui/conclusion-modal";
import { RechercheFullscreenModal } from "@/components/recherche/recherche-fullscreen-modal";
import { EnseignantWidgetsDialog } from "@/components/enseignant/enseignant-widgets-dialog";
import { Tooltip } from "@/components/ui/tooltip";

type NavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
};

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Tableau de bord", icon: Gauge },
  { id: "cahier_texte", label: "Leçons", icon: BookOpenCheck },
  { id: "medias", label: "Médiathèque", icon: Clapperboard },
  { id: "exercices", label: "Exercices", icon: FileQuestion },
  { id: "expose_tp", label: "Exposés et TP", icon: FlaskConical },
  { id: "quiz", label: "Quiz", icon: CircleHelp },
  { id: "champion", label: "Question pour un champion", icon: Award },
  { id: "evaluations", label: "Évaluations", icon: ClipboardCheck },
  { id: "examens", label: "Examens", icon: FileCheck2 },
  { id: "repartitions", label: "Répartitions", icon: ChartNoAxesGantt },
  { id: "emploi_du_temps", label: "Emploi du temps", icon: CalendarDays },
  { id: "calendrier", label: "Calendrier", icon: CalendarClock },
  { id: "eleves", label: "Élèves", icon: ContactRound },
  { id: "notes", label: "Notes", icon: NotebookTabs },
  { id: "fiche_presence", label: "Fiche de présence", icon: ClipboardClock },
];

export type EnseignantShellUser = {
  id: string;
  name: string;
  role: string;
  photo?: string | null;
  profile?: {
    id: string;
    nom: string;
    prenom: string;
    photo: string | null;
    contact: string | null;
    adresse: string | null;
    dpservice: string | null;
    profSess: string | null;
    matiere?: string;
    matiereId?: string;
  } | null;
};

type EnseignantNavContextValue = {
  activeTab: string;
  setActiveTab: (id: string) => void;
  user: EnseignantShellUser;
  ouvrirAide: (sectionId?: string) => void;
};

export const EnseignantNavContext =
  createContext<EnseignantNavContextValue | null>(null);

export function useEnseignantNav(): EnseignantNavContextValue {
  const context = useContext(EnseignantNavContext);
  if (!context) {
    throw new Error(
      "useEnseignantNav doit être utilisé dans <EnseignantShell>",
    );
  }
  return context;
}

export function EnseignantShell({
  user,
  children,
  initialActiveTab,
}: {
  user: EnseignantShellUser;
  children: ReactNode;
  initialActiveTab?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isFullscreen = pathname?.includes("champion-ecran") ?? false;
  const qpcResync = useRef(false);
  const enabledTabs = NAV_ITEMS.map((item) => item.id);
  const initialTab = enabledTabs.includes(initialActiveTab ?? "dashboard")
    ? (initialActiveTab ?? "dashboard")
    : "dashboard";
  const { activeTab, setActiveTab, loaded } = useStatePage({
    userId: user.id,
    initialTab,
    enabledTabs,
    skipRestore: true,
  });
  const [open, setOpen] = useState(false);
  const [presenceOpen, setPresenceOpen] = useState(false);
  const [abreviationsOpen, setAbreviationsOpen] = useState(false);
  const [livreOpen, setLivreOpen] = useState(false);
  const [aideOpen, setAideOpen] = useState(false);
  const [conclusionOpen, setConclusionOpen] = useState(false);
  const [aideSection, setAideSection] = useState<string | null>(null);
  const [rechercheOpen, setRechercheOpen] = useState(false);
  const [rechercheMinimized, setRechercheMinimized] = useState(false);
  const [widgetsOpen, setWidgetsOpen] = useState(false);
  const presence = usePresence({
    ...user,
    genre: null,
    numero: null,
    classeLabel: null,
    matiere: user.profile?.matiere ?? null,
  });
  const [chatClasses, setChatClasses] = useState<
    { id: string; libelle: string }[]
  >([]);

  // Partie QPC en cours après un rafraîchissement : on revient sur l'onglet QPC
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;
    const onResync = (d: { partieId?: string; resync?: boolean }) => {
      if (d?.resync && d.partieId) {
        qpcResync.current = true;
        setActiveTab("champion");
      }
    };
    socket.on("launch-champion", onResync);
    return () => {
      socket.off("launch-champion", onResync);
    };
  }, [presence.socket]);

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
          !qpcResync.current &&
          data.activeTab &&
          NAV_ITEMS.some((item) => item.id === data.activeTab)
        ) {
          setActiveTab(data.activeTab);
        }
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/classes?scope=mine", {
          credentials: "include",
        });
        if (!res.ok) return;
        const data = (await res.json()) as Array<{ id: string; label: string }>;
        if (alive) {
          setChatClasses(data.map((c) => ({ id: c.id, libelle: c.label })));
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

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

  const navigate = (id: string) => {
    setActiveTab(id);
    setOpen(false);
  };

  const ouvrirAide = (sectionId?: string) => {
    setAideSection(sectionId ?? null);
    setAideOpen(true);
  };

  const logout = async () => {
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

  const sidebar = (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="flex items-center gap-2 px-2">
        <button
          type="button"
          onClick={() => setConclusionOpen(true)}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0072CE] text-lg"
          aria-label="Conclusion de l'application"
        >
          <BriefcaseBusiness className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="leading-tight">
          <div className="text-sm font-bold text-[#f9f6f9]">HMS-GC</div>
          <div className="text-[11px] text-[#94a3b8]">Espace enseignant</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.id)}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-[6px] text-left text-[13px] transition-colors duration-200 ${
              activeTab === item.id
                ? "bg-[#0072CE] text-[#eef9ff]"
                : "text-[#d6d5de] hover:bg-[#1e293b]"
            }`}
          >
            <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </button>
        ))}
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
              {user.name}
            </div>
            <div className="text-[11px] text-[#94a3b8]">Enseignant</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#1e293b] bg-[#0f172a] px-3 py-2 text-sm text-[#d6d5de] transition-colors duration-200 hover:border-[#ef4444]/50 hover:text-[#f87171]"
        >
          <LogOut className="h-4 w-4" /> Se déconnecter
        </button>
      </div>
    </div>
  );

  const activeItem = NAV_ITEMS.find((item) => item.id === activeTab) ?? {
    label: "Tableau de bord",
    icon: Gauge,
  };
  const ActiveIcon = activeItem.icon;

  if (isFullscreen) {
    return (
      <EnseignantNavContext.Provider
        value={{ activeTab, setActiveTab, user, ouvrirAide }}
      >
        <div className="min-h-screen bg-[#0b1220]">{children}</div>
      </EnseignantNavContext.Provider>
    );
  }

  return (
    <EnseignantNavContext.Provider
      value={{ activeTab, setActiveTab, user, ouvrirAide }}
    >
      <div className="flex min-h-screen overflow-hidden text-[#f9f6f9]">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-[#1e293b] bg-[#111827] lg:block">
          {sidebar}
        </aside>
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
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#1e293b] bg-[#111827]/95 px-4 py-3 backdrop-blur lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="rounded-xl border border-[#1e293b] p-2 text-[#d6d5de] lg:hidden"
                aria-label="Ouvrir le menu"
              >
                ☰
              </button>
              <h1 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#f9f6f9]">
                <span className="text-[#00A3E0]">
                  <ActiveIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                </span>
                <span className="truncate">{activeItem.label}</span>
              </h1>
            </div>
            <div className="relative">
              <Tooltip content="Utilisateurs connectés" position="bottom">
                <button
                  id="presence-button"
                  type="button"
                  onClick={() => setPresenceOpen((v) => !v)}
                  className="relative mr-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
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
              <Tooltip content="Sigles et abréviations" position="bottom">
                <button
                  type="button"
                  onClick={() => setAbreviationsOpen(true)}
                  className="rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Abréviations"
                >
                  <Bookmark className="h-4 w-4" />
                </button>
              </Tooltip>
              <Tooltip content="Livre complet" position="bottom">
                <button
                  type="button"
                  onClick={() => setLivreOpen(true)}
                  className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Livre complet"
                >
                  <BookOpen className="h-4 w-4" />
                </button>
              </Tooltip>
              <Tooltip content="Recherche" position="bottom">
                <button
                  type="button"
                  onClick={() => {
                    setRechercheMinimized(false);
                    setRechercheOpen(true);
                  }}
                  className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Recherche"
                >
                  <Search className="h-4 w-4" />
                </button>
              </Tooltip>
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
                  className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Sauvegarder la base"
                >
                  <Database className="h-4 w-4" />
                </button>
              </Tooltip>
              <Tooltip content="Aide" position="bottom">
                <button
                  type="button"
                  onClick={() => ouvrirAide(activeTab)}
                  className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Aide"
                >
                  <LifeBuoy className="h-4 w-4" />
                </button>
              </Tooltip>
              <Tooltip content="Widgets" position="bottom">
                <button
                  type="button"
                  onClick={() => setWidgetsOpen(true)}
                  className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Widgets"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </Tooltip>
              {presenceOpen && (
                <BlocPresence
                  onlineUsers={presence.onlineUsers}
                  currentUserId={user.id}
                />
              )}
            </div>
          </header>
          <main className="flex-1 overflow-auto pl-4 pr-4 pt-4">
            {children}
          </main>
        </div>
      </div>
      <ChatWidget
        userId={user.id}
        userName={user.name}
        userRole="prof"
        classes={chatClasses}
        userImage={user.photo ?? null}
        userNumero={null}
        userGenre={null}
        socket={presence.socket}
      />
      <AbreviationsDialog
        open={abreviationsOpen}
        onOpenChange={setAbreviationsOpen}
      />
      <LivreCompletModal open={livreOpen} onOpenChange={setLivreOpen} />
      <AideModal
        open={aideOpen}
        onOpenChange={setAideOpen}
        userRole="enseignant"
        sectionInitiale={aideSection}
      />
      <ConclusionModal
        open={conclusionOpen}
        onClose={() => setConclusionOpen(false)}
      />
      <RechercheFullscreenModal
        open={rechercheOpen}
        minimized={rechercheMinimized}
        onMinimizedChange={setRechercheMinimized}
        onOpenChange={setRechercheOpen}
      />
      <EnseignantWidgetsDialog
        open={widgetsOpen}
        onOpenChange={setWidgetsOpen}
      />
    </EnseignantNavContext.Provider>
  );
}
