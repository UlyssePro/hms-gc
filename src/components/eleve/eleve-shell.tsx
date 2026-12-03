"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Users,
  Lock,
  Minus,
  Plus,
  Maximize,
  Backpack,
  BadgeCheck,
  BookCheck,
  BookOpen,
  Brain,
  CalendarCog,
  ClipboardCheck,
  ClipboardSignature,
  FileStack,
  GalleryVerticalEnd,
  HelpCircle,
  LibraryBig,
  LogOut,
  Menu,
  Microscope,
  PanelsTopLeft,
  Search,
  Database,
  type LucideIcon,
} from "lucide-react";
import { usePresence } from "@/hooks/use-presence";
import { useStatePage } from "@/hooks/use-state-page";
import { Button } from "@/components/ui/button";
import { BlocPresence } from "@/components/bloc-presence";
import { ChatWidget } from "@/components/chat-widget";
import { AbreviationsDialog } from "@/components/ui/abbreviations-modal";
import { AideModal } from "@/components/ui/aide-modal";
import { ConclusionModal } from "@/components/ui/conclusion-modal";
import { Tooltip } from "@/components/ui/tooltip";
import { RechercheFullscreenModal } from "@/components/recherche/recherche-fullscreen-modal";
import type { Socket } from "socket.io-client";

export type EleveShellUser = {
  id: string;
  eleveId?: string | null;
  name: string;
  role: string;
  photo?: string | null;
  genre?: string | null;
  numero?: string | null;
  classeId?: string | null;
  classeLabel?: string | null;
};

export type ExerciceDuLot = {
  exerciceId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  ordre?: number;
  periode?: number;
  date?: string | null;
};

// Les exercices sont lances par lot (ceux d une periode).
export type LaunchExerciceEvent = {
  exercices: ExerciceDuLot[];
  lanceurNom?: string;
};

// Les quiz sont lances par lot (ceux d une periode).
export type QuizDuLot = {
  quizId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  ordre?: number;
  periode?: number;
  date?: string | null;
  reponse?: string;
  choix?: unknown[];
};

export type LaunchQuizEvent = {
  quiz: QuizDuLot[];
  lanceurNom?: string;
};

// Sujet d'un lot d'exposés/TP (les sujets d'une période).
export type SujetDuLot = {
  sujetId: string;
  label?: string;
  classeTypeId?: string;
  periode?: number | null;
  date?: string | null;
};

// Les exposés/TP sont lancés par lot (les sujets d'une période).
export type LaunchExposeTpEvent = {
  lotId?: string;
  sujets: SujetDuLot[];
  type: "EXPOS" | "TP";
  periode?: number | null;
  classeTypeId?: string | null;
  date?: string | null;
  lanceurNom?: string;
};

export type ExamenDuLot = {
  examenId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  periode?: number;
  ordre?: number;
};

// Les examens sont lancés par lot (les questions d'une période).
export type LaunchExamenEvent = {
  examens: ExamenDuLot[];
  lanceurNom?: string;
};

export type LaunchEvaluationEvent = {
  evaluationId: string;
  classeTypeId: string;
  classeIds: string[];
  quizIds: string[];
  dureeMinutes: number;
  titre: string;
  startedAt: string;
  lanceurNom?: string;
};

export type LaunchLeconEvent = {
  leconId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  ordre?: number;
  date?: string | null;
  lanceurNom?: string;
};

type NavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
};

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Tableau de bord", icon: PanelsTopLeft },
  { id: "emploi_du_temps", label: "Emploi du temps", icon: CalendarCog },
  { id: "cahier_texte", label: "Leçons", icon: LibraryBig },
  { id: "medias", label: "Médiathèque", icon: GalleryVerticalEnd },
  { id: "exercices", label: "Exercices", icon: FileStack },
  { id: "expose_tp", label: "Exposés et TP", icon: Microscope },
  { id: "quiz", label: "Quiz", icon: Brain },
  { id: "champion", label: "Question pour un champion", icon: BadgeCheck },
  { id: "evaluations", label: "Évaluations", icon: ClipboardCheck },
  { id: "examens", label: "Examens", icon: ClipboardSignature },
  // { id: "repartitions", label: "Répartitions", icon: "📋" },
  { id: "notes", label: "Notes", icon: BookCheck },
];

type EleveNavContextValue = {
  activeTab: string;
  setActiveTab: (id: string) => void;
  user: EleveShellUser;
  ouvrirAide: (sectionId?: string) => void;
  socket: Socket | null;
  exerciceLance: LaunchExerciceEvent | null;
  quizLance: LaunchQuizEvent | null;
  evaluationLance: LaunchEvaluationEvent | null;
  exposeTpLance: LaunchExposeTpEvent | null;
  examenLance: LaunchExamenEvent | null;
  leconLance: LaunchLeconEvent | null;
};

export const EleveNavContext = createContext<EleveNavContextValue | null>(null);

export function useEleveNav(): EleveNavContextValue {
  const ctx = useContext(EleveNavContext);
  if (!ctx) {
    throw new Error("useEleveNav doit être utilisé dans <EleveShell>");
  }
  return ctx;
}

type BroadcastData = {
  url: string;
  name: string;
  mediaType?: "image" | "video";
};

export function EleveShell({
  user,
  children,
  initialActiveTab,
}: {
  user: EleveShellUser;
  children: ReactNode;
  initialActiveTab?: string;
}) {
  const router = useRouter();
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
  const [aideOpen, setAideOpen] = useState(false);
  const [conclusionOpen, setConclusionOpen] = useState(false);
  const [aideSection, setAideSection] = useState<string | null>(null);
  const [rechercheOpen, setRechercheOpen] = useState(false);
  const [rechercheMinimized, setRechercheMinimized] = useState(false);
  const qpcLaunched = useRef(false);
  const presence = usePresence({
    ...user,
    genre: user.genre ?? null,
    numero: user.numero ?? null,
    classeLabel: user.classeLabel ?? null,
    matiere: null,
  });
  const [chatClasses, setChatClasses] = useState<
    { id: string; libelle: string }[]
  >([]);

  // Exercice lancé par l'enseignant (websocket)
  const [exerciceLance, setExerciceLance] =
    useState<LaunchExerciceEvent | null>(null);

  // Quiz lancé par l'enseignant (websocket)
  const [quizLance, setQuizLance] = useState<LaunchQuizEvent | null>(null);
  const [evaluationLance, setEvaluationLance] =
    useState<LaunchEvaluationEvent | null>(null);

  // Exposé / TP lancé par l'enseignant (websocket)
  const [exposeTpLance, setExposeTpLance] =
    useState<LaunchExposeTpEvent | null>(null);

  // Examen lancé par l'enseignant (websocket)
  const [examenLance, setExamenLance] = useState<LaunchExamenEvent | null>(
    null,
  );

  // Leçon lancée par l'enseignant (websocket)
  const [leconLance, setLeconLance] = useState<LaunchLeconEvent | null>(null);

  // État de diffusion WebSocket
  const [broadcastData, setBroadcastData] = useState<BroadcastData | null>(
    null,
  );
  const [isOverlayVisible, setIsOverlayVisible] = useState(false);
  const [overlayZoom, setOverlayZoom] = useState(1);
  const [overlayPan, setOverlayPan] = useState({ x: 0, y: 0 });
  const [glissementOverlay, setGlissementOverlay] = useState(false);
  const glisserOverlayRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const overlayMediaRef = useRef<HTMLDivElement | null>(null);
  const overlayZoneRef = useRef<HTMLDivElement | null>(null);
  const transitionTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleNewImage = (data: {
      url: string;
      name?: string;
      mediaType?: "image" | "video";
    }) => {
      console.log("[EleveShell] Received new-lecon-image:", data);

      // 1. Élève se retrouve d'abord sur l'onglet Médiathèque
      setActiveTab("medias");
      setOverlayZoom(1);
      setOverlayPan({ x: 0, y: 0 });

      const isVideo = data.mediaType === "video";
      toast.info("Diffusion en direct", {
        description: `L'enseignant partage : ${data.name || (isVideo ? "Vidéo" : "Illustration")}`,
        duration: 3500,
      });

      // 2. Puis le media s'affiche après une brève transition (350ms)
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = setTimeout(() => {
        setBroadcastData({
          url: data.url,
          name:
            data.name ||
            (isVideo ? "Vidéo pédagogique" : "Illustration pédagogique"),
          mediaType: data.mediaType ?? "image",
        });
        setIsOverlayVisible(true);
      }, 350);
    };

    const handleStop = () => {
      console.log("[EleveShell] Received stop-lecon-image");
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      setIsOverlayVisible(false);
      setBroadcastData(null);
      setOverlayZoom(1);
      setOverlayPan({ x: 0, y: 0 });
      toast.success("Diffusion terminée", {
        description:
          "L'enseignant a mis fin à la diffusion. Vous reprenez la main.",
      });
    };

    socket.on("new-lecon-image", handleNewImage);
    socket.on("stop-lecon-image", handleStop);

    return () => {
      socket.off("new-lecon-image", handleNewImage);
      socket.off("stop-lecon-image", handleStop);
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    };
  }, [presence.socket, setActiveTab]);

  // Écoute du lancement / arrêt d'exercice par l'enseignant
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleLaunch = (data: LaunchExerciceEvent) => {
      if (!Array.isArray(data?.exercices) || data.exercices.length === 0) return;
      console.log(
        "[EleveShell] Received launch-exercice (lot):",
        data.exercices.length,
        "exercices",
      );
      setActiveTab("exercices");
      setExerciceLance({
        exercices: data.exercices,
        lanceurNom: data.lanceurNom,
      });
    };

    const handleStop = () => {
      console.log("[EleveShell] Received stop-exercice");
      setExerciceLance(null);
    };

    socket.on("launch-exercice", handleLaunch);
    socket.on("stop-exercice", handleStop);

    return () => {
      socket.off("launch-exercice", handleLaunch);
      socket.off("stop-exercice", handleStop);
    };
  }, [presence.socket]);

  // Écoute du lancement / arrêt de quiz par l'enseignant
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleLaunch = (data: LaunchQuizEvent) => {
      if (!Array.isArray(data?.quiz) || data.quiz.length === 0) return;
      console.log(
        "[EleveShell] Received launch-quiz (lot):",
        data.quiz.length,
        "quiz",
      );
      setActiveTab("quiz");
      setQuizLance({
        quiz: data.quiz,
        lanceurNom: data.lanceurNom,
      });
    };

    const handleStop = () => {
      console.log("[EleveShell] Received stop-quiz");
      setQuizLance(null);
    };

    socket.on("launch-quiz", handleLaunch);
    socket.on("stop-quiz", handleStop);

    return () => {
      socket.off("launch-quiz", handleLaunch);
      socket.off("stop-quiz", handleStop);
    };
  }, [presence.socket]);

  // Écoute des évaluations chronométrées ciblées sur la classe de l'élève.
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleLaunch = (data: LaunchEvaluationEvent) => {
      if (
        !user.classeId ||
        !data?.classeIds?.includes(user.classeId) ||
        !Array.isArray(data.quizIds) ||
        data.quizIds.length === 0
      ) {
        return;
      }
      setActiveTab("evaluations");
      setEvaluationLance(data);
    };

    const handleStop = (data: { evaluationId?: string }) => {
      setEvaluationLance((current) =>
        !data.evaluationId || current?.evaluationId === data.evaluationId
          ? null
          : current,
      );
    };

    socket.on("launch-evaluation", handleLaunch);
    socket.on("stop-evaluation", handleStop);
    return () => {
      socket.off("launch-evaluation", handleLaunch);
      socket.off("stop-evaluation", handleStop);
    };
  }, [presence.socket, setActiveTab, user.classeId]);

  // Écoute du lancement / arrêt d'une partie champion
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleLaunch = (data: any) => {
      if (!data?.partieId) return;
      // Ne basculer que les élèves de la classe ciblée
      if (data.classeId && (!user.classeId || data.classeId !== user.classeId)) return;
      console.log("[EleveShell] Received launch-champion:", data.partieId);
      qpcLaunched.current = true;
      setActiveTab("champion");
    };

    const handleStop = () => {
      console.log("[EleveShell] Received stop-champion");
    };

    socket.on("launch-champion", handleLaunch);
    socket.on("stop-champion", handleStop);

    return () => {
      socket.off("launch-champion", handleLaunch);
      socket.off("stop-champion", handleStop);
    };
  }, [presence.socket]);

  // Écoute du lancement / arrêt d'exposé-TP par l'enseignant
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleLaunch = (data: LaunchExposeTpEvent) => {
      const lot = Array.isArray(data?.sujets) ? data.sujets : [];
      if (lot.length === 0) return;
      console.log("[EleveShell] Received launch-expose-tp (lot):", lot.length, "sujets");
      setActiveTab("expose_tp");
      setExposeTpLance(data);
    };

    const handleStop = () => {
      console.log("[EleveShell] Received stop-expose-tp");
      setExposeTpLance(null);
    };

    socket.on("launch-expose-tp", handleLaunch);
    socket.on("stop-expose-tp", handleStop);

    return () => {
      socket.off("launch-expose-tp", handleLaunch);
      socket.off("stop-expose-tp", handleStop);
    };
  }, [presence.socket]);

  // Écoute du lancement / arrêt d'examen par l'enseignant
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleLaunch = (data: LaunchExamenEvent) => {
      // Nouveau format : un lot d'examens (les questions d'une période)
      if (Array.isArray(data?.examens)) {
        if (data.examens.length === 0) return;
        console.log(
          "[EleveShell] Received launch-examen (lot):",
          data.examens.length,
          "examens",
        );
        setActiveTab("examens");
        setExamenLance({
          examens: data.examens,
          lanceurNom: data.lanceurNom,
        });
      }
    };

    const handleStop = () => {
      console.log("[EleveShell] Received stop-examen");
      setExamenLance(null);
    };

    socket.on("launch-examen", handleLaunch);
    socket.on("stop-examen", handleStop);

    return () => {
      socket.off("launch-examen", handleLaunch);
      socket.off("stop-examen", handleStop);
    };
  }, [presence.socket]);

  // Écoute du lancement / arrêt de leçon par l'enseignant
  useEffect(() => {
    const socket = presence.socket;
    if (!socket) return;

    const handleLaunch = (data: LaunchLeconEvent) => {
      if (!data?.leconId) return;
      console.log("[EleveShell] Received launch-lecon:", data);
      setActiveTab("cahier_texte");
      setLeconLance(data);
    };

    const handleStop = (data: { leconId: string }) => {
      console.log("[EleveShell] Received stop-lecon:", data);
      setLeconLance((current) => {
        if (current && data?.leconId && current.leconId !== data.leconId) {
          return current;
        }
        return null;
      });
    };

    socket.on("launch-lecon", handleLaunch);
    socket.on("stop-lecon", handleStop);

    return () => {
      socket.off("launch-lecon", handleLaunch);
      socket.off("stop-lecon", handleStop);
    };
  }, [presence.socket]);

  // Recentrer quand le zoom revient à 1
  useEffect(() => {
    if (overlayZoom <= 1) {
      setOverlayPan({ x: 0, y: 0 });
    }
  }, [overlayZoom]);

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
          !qpcLaunched.current &&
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
        const res = await fetch("/api/classes", { credentials: "include" });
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

  const zoomerMoletteOverlay = (e: ReactWheelEvent) => {
    if (e.deltaY === 0) return;
    const delta = -e.deltaY * 0.0015;
    setOverlayZoom((z) =>
      Math.min(3, Math.max(1, Number((z + delta).toFixed(2)))),
    );
  };

  const startGlisserOverlay = (e: ReactMouseEvent) => {
    if (overlayZoom <= 1) return;
    e.preventDefault();
    glisserOverlayRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      panX: overlayPan.x,
      panY: overlayPan.y,
    };
    setGlissementOverlay(true);
  };

  const glisserOverlay = (e: ReactMouseEvent) => {
    const drag = glisserOverlayRef.current;
    if (!drag) return;
    e.preventDefault();
    let maxX = 10000;
    let maxY = 10000;
    const media = overlayMediaRef.current;
    const zone = overlayZoneRef.current;
    if (media && zone) {
      maxX =
        Math.max(0, (media.offsetWidth * overlayZoom - zone.clientWidth) / 2) +
        20;
      maxY =
        Math.max(
          0,
          (media.offsetHeight * overlayZoom - zone.clientHeight) / 2,
        ) + 20;
    }
    setOverlayPan({
      x: Math.min(maxX, Math.max(-maxX, drag.panX + (e.clientX - drag.startX))),
      y: Math.min(maxY, Math.max(-maxY, drag.panY + (e.clientY - drag.startY))),
    });
  };

  const finGlisserOverlay = () => {
    glisserOverlayRef.current = null;
    setGlissementOverlay(false);
  };

  const navigate = (id: string) => {
    if (isOverlayVisible) return; // Bloqué en lecture seule pendant la diffusion
    setActiveTab(id);
    setOpen(false);
  };

  const ouvrirAide = (sectionId?: string) => {
    setAideSection(sectionId ?? null);
    setAideOpen(true);
  };

  const photoSrc =
    user.photo ||
    (user.genre === "F"
      ? "/uploads/eleves/default-eleve-f.png"
      : user.genre === "M"
        ? "/uploads/eleves/default-eleve-g.png"
        : null);

  const logout = async () => {
    if (isOverlayVisible) return;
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
          <Backpack className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="leading-tight">
          <div className="text-sm font-bold text-[#f9f6f9]">HMS-GC</div>
          <div className="text-[11px] text-[#94a3b8]">Espace élève</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={isOverlayVisible}
            onClick={() => navigate(item.id)}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-[6px] text-left text-[13px] transition-colors duration-200 ${
              isOverlayVisible ? "opacity-50 cursor-not-allowed" : ""
            } ${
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
            {photoSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoSrc}
                alt={user.name}
                className="h-full w-full object-cover"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  const fallback =
                    user.genre === "F"
                      ? "/uploads/eleves/default-eleve-f.png"
                      : user.genre === "M"
                        ? "/uploads/eleves/default-eleve-g.png"
                        : "/uploads/eleves/default-eleve.png";
                  target.src = fallback;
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
            <div className="text-[11px] text-[#94a3b8]">
              Élève
              {user.classeLabel ? ` - ${user.classeLabel}` : ""}
              {user.numero ? ` - ${user.numero}` : ""}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isOverlayVisible}
          onClick={() => void logout()}
          className={`flex w-full items-center justify-center gap-2 rounded-xl border border-[#1e293b] bg-[#0f172a] px-3 py-2 text-sm text-[#d6d5de] transition-colors duration-200 hover:border-[#ef4444]/50 hover:text-[#f87171] ${
            isOverlayVisible ? "opacity-50 cursor-not-allowed" : ""
          }`}
        >
          <LogOut className="h-4 w-4" /> Se déconnecter
        </button>
      </div>
    </div>
  );

  const activeItem = NAV_ITEMS.find((item) => item.id === activeTab) ?? {
    label: "Tableau de bord",
    icon: PanelsTopLeft,
  };
  const ActiveIcon = activeItem.icon;

  return (
    <EleveNavContext.Provider
      value={{
        activeTab,
        setActiveTab,
        user,
        ouvrirAide,
        socket: presence.socket,
        exerciceLance,
        quizLance,
        evaluationLance,
        exposeTpLance,
        examenLance,
        leconLance,
      }}
    >
      {/* Overlay plein écran bloquant en lecture seule pendant la diffusion */}
      {isOverlayVisible && broadcastData && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-between bg-slate-950/92 backdrop-blur-xl p-4 sm:p-6 select-none animate-fadeIn"
          style={{ touchAction: "none" }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Effets de halo ambiants */}
          <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-40 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-blue-600/10 blur-3xl" />

          {/* En-tête haut de l'overlay */}
          <div className="relative z-10 flex w-full max-w-5xl items-center justify-between gap-4 rounded-2xl border border-white/10 bg-slate-900/80 px-5 py-3 shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-3">
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" />
              </span>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-red-400">
                  Diffusion enseignant en direct
                </span>
                <h2 className="text-sm font-semibold text-white truncate max-w-md sm:max-w-xl">
                  {broadcastData.name}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-slate-800/80 p-0.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setOverlayZoom((z) =>
                      Math.max(1, Number((z - 0.5).toFixed(1))),
                    )
                  }
                  className="h-7 w-7 p-0 text-slate-300 hover:text-white"
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <span className="w-10 text-center text-[11px] font-semibold text-slate-300">
                  {Math.round(overlayZoom * 100)}%
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setOverlayZoom((z) =>
                      Math.min(3, Number((z + 0.5).toFixed(1))),
                    )
                  }
                  className="h-7 w-7 p-0 text-slate-300 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setOverlayZoom(1)}
                  className="h-7 w-7 p-0 text-slate-300 hover:text-white"
                >
                  <Maximize className="h-3.5 w-3.5" />
                </Button>
              </div>

              <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 text-xs text-amber-300 font-medium">
                <Lock className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  Mode lecture seule actif
                </span>
              </div>
            </div>
          </div>

          {/* Corps centré avec le média */}
          <div
            ref={overlayZoneRef}
            className="relative z-10 flex-1 w-full max-w-6xl flex items-center justify-center p-2 sm:p-4 min-h-0"
            onWheel={zoomerMoletteOverlay}
          >
            <div className="relative flex items-center justify-center max-h-[72vh] max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-black/60 shadow-2xl shadow-cyan-950/40 ring-1 ring-white/10 p-2">
              <div
                ref={overlayMediaRef}
                className={`flex items-center justify-center origin-center ${
                  glissementOverlay
                    ? "cursor-grabbing"
                    : overlayZoom > 1
                      ? "cursor-grab"
                      : ""
                } ${glissementOverlay ? "" : "transition-transform duration-200 ease-out"}`}
                style={{
                  transform: `translate(${overlayPan.x}px, ${overlayPan.y}px) scale(${overlayZoom})`,
                }}
                onMouseDown={startGlisserOverlay}
                onMouseMove={glisserOverlay}
                onMouseUp={finGlisserOverlay}
                onMouseLeave={finGlisserOverlay}
              >
                {broadcastData.mediaType === "video" ? (
                  <video
                    src={broadcastData.url}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="max-h-[68vh] w-auto max-w-full rounded-xl select-none pointer-events-none"
                  />
                ) : (
                  <img
                    src={broadcastData.url}
                    alt={broadcastData.name}
                    className="max-h-[68vh] w-auto max-w-full object-contain rounded-xl select-none pointer-events-none"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Bannière basse informative */}
          <div className="relative z-10 flex w-full max-w-2xl items-center justify-center text-center">
            <div className="flex items-center gap-2.5 rounded-full border border-slate-800 bg-slate-900/90 px-5 py-2 text-xs text-slate-300 shadow-lg backdrop-blur-md">
              <Lock className="h-3.5 w-3.5 text-cyan-400" />
              <span>
                Votre écran est synchronisé avec l'enseignant. Vous reprendrez
                la main dès la fin de la diffusion.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Arrière-plan de la page élève (verrouillé en lecture seule si diffusion active) */}
      <div
        className={`flex min-h-screen overflow-hidden text-[#f9f6f9] transition-all duration-300 ${
          isOverlayVisible
            ? "pointer-events-none select-none filter blur-[1px]"
            : ""
        }`}
      >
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
                disabled={isOverlayVisible}
                onClick={() => setOpen(true)}
                className="rounded-xl border border-[#1e293b] p-2 text-[#d6d5de] lg:hidden"
                aria-label="Ouvrir le menu"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <h1 className="flex items-center gap-2 text-sm font-semibold text-[#f9f6f9]">
                <ActiveIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{activeItem.label}</span>
              </h1>
            </div>
            <div className="relative">
              <Tooltip content="Utilisateurs connectés" position="bottom">
                <button
                  id="presence-button"
                  type="button"
                  disabled={isOverlayVisible}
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
              <Tooltip content="Aide" position="bottom">
                <button
                  type="button"
                  onClick={() => ouvrirAide(activeTab)}
                  className="ml-2 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#94a3b8] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                  aria-label="Aide"
                >
                  <HelpCircle className="h-4 w-4" />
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
        userRole="eleve"
        classes={chatClasses}
        defaultClasseId={user.classeId ?? undefined}
        studentClasseId={user.classeId ?? undefined}
        userImage={user.photo ?? null}
        userNumero={user.numero ?? null}
        userGenre={user.genre ?? null}
        socket={presence.socket}
      />
      <AbreviationsDialog
        open={abreviationsOpen}
        onOpenChange={setAbreviationsOpen}
      />
      <AideModal
        open={aideOpen}
        onOpenChange={setAideOpen}
        userRole="eleve"
        sectionInitiale={aideSection}
      />
      <RechercheFullscreenModal
        open={rechercheOpen}
        minimized={rechercheMinimized}
        onMinimizedChange={setRechercheMinimized}
        onOpenChange={setRechercheOpen}
      />
      <ConclusionModal
        open={conclusionOpen}
        onClose={() => setConclusionOpen(false)}
      />
    </EleveNavContext.Provider>
  );
}
