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
import { Users, BookOpen, Search, HelpCircle } from "lucide-react";
import { usePresence } from "@/hooks/use-presence";
import { ChatWidget } from "@/components/chat-widget";
import { BlocPresence } from "@/components/bloc-presence";
import { AbreviationsDialog } from "@/components/ui/abbreviations-modal";
import { AideModal } from "@/components/ui/aide-modal";
import { ConclusionModal } from "@/components/ui/conclusion-modal";
import { RechercheFullscreenModal } from "@/components/recherche/recherche-fullscreen-modal";

type NavItem = {
  id: string;
  label: string;
  icon: string;
};

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Tableau de bord", icon: "📊" },
  { id: "cahier_texte", label: "Leçons", icon: "📖" },
  { id: "medias", label: "Médiathèque", icon: "🎥" },
  { id: "exercices", label: "Exercices", icon: "📄" },
  { id: "expose_tp", label: "Exposés et TP", icon: "🧪" },
  { id: "quiz", label: "Quiz", icon: "❓" },
  { id: "examens", label: "Examens", icon: "📝" },
  { id: "repartitions", label: "Répartitions", icon: "📋" },
  { id: "emploi_du_temps", label: "Emploi du temps", icon: "📅" },
  { id: "calendrier", label: "Calendrier", icon: "📆" },
  { id: "eleves", label: "Élèves", icon: "🎓" },
  { id: "notes", label: "Notes", icon: "🏆" },
  { id: "fiche_presence", label: "Fiche de présence", icon: "✅" },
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
  const [activeTab, setActiveTab] = useState(initialActiveTab ?? "dashboard");
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [presenceOpen, setPresenceOpen] = useState(false);
  const [abreviationsOpen, setAbreviationsOpen] = useState(false);
  const [aideOpen, setAideOpen] = useState(false);
  const [conclusionOpen, setConclusionOpen] = useState(false);
  const [aideSection, setAideSection] = useState<string | null>(null);
  const [rechercheOpen, setRechercheOpen] = useState(false);
  const [rechercheMinimized, setRechercheMinimized] = useState(false);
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
          NAV_ITEMS.some((item) => item.id === data.activeTab)
        ) {
          setActiveTab(data.activeTab);
        }
      } catch {}
      if (alive) setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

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
          🎓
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
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-[6px] text-left text-sm transition-colors duration-200 ${
              activeTab === item.id
                ? "bg-[#0072CE] text-[#eef9ff]"
                : "text-[#d6d5de] hover:bg-[#1e293b]"
            }`}
          >
            <div className="text-base w-5 text-center" aria-hidden>
              {item.icon}
            </div>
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
          <span aria-hidden>🚪</span> Se déconnecter
        </button>
      </div>
    </div>
  );

  const activeLabel =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? "Tableau de bord";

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
          <header className="z-30 flex items-center justify-between gap-3 border-b border-[#1e293b] bg-[#111827]/95 px-4 py-3 backdrop-blur lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="rounded-xl border border-[#1e293b] p-2 text-[#d6d5de] lg:hidden"
                aria-label="Ouvrir le menu"
              >
                ☰
              </button>
              <h1 className="text-sm font-semibold text-[#f9f6f9]">
                {activeLabel}
              </h1>
            </div>
            <div className="relative">
              <button
                id="presence-button"
                type="button"
                onClick={() => setPresenceOpen((v) => !v)}
                className="relative rounded-[0.75rem] border border-[#1e293b] p-2 text-[#0072CE] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0] mr-2"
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
              <button
                type="button"
                onClick={() => setAbreviationsOpen(true)}
                className="rounded-[0.75rem] border border-[#1e293b] p-2 text-[#7c3aed] transition-colors hover:border-[#7c3aed] hover:text-[#a78bfa]"
                aria-label="Abréviations"
                title="Sigles et abréviations"
              >
                <BookOpen className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRechercheMinimized(false);
                  setRechercheOpen(true);
                }}
                className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#059669] transition-colors hover:border-[#059669] hover:text-[#34d399]"
                aria-label="Recherche"
              >
                <Search className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => ouvrirAide(activeTab)}
                className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#d97706] transition-colors hover:border-[#d97706] hover:text-[#fbbf24]"
                aria-label="Aide"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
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
      />
      <AbreviationsDialog
        open={abreviationsOpen}
        onOpenChange={setAbreviationsOpen}
      />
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
    </EnseignantNavContext.Provider>
  );
}
