"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { toast } from "sonner";
import {
  Radio,
  Square,
  Eye,
  Image as ImageIcon,
  Film,
  Minus,
  Plus,
  Maximize,
  Pencil,
  Trash2,
  HelpCircle,
} from "lucide-react";
import { Socket } from "socket.io-client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SearchInput } from "@/components/ui/search-input";
import { computeAbbreviations } from "@/lib/abbreviations";
import { useAide } from "@/hooks/use-aide";
import { VoiceInput } from "@/components/ui/voice-input";

export type MediaItemType = "image" | "video";

export type MediaItem = {
  src: string;
  title: string;
  type: MediaItemType;
};

export type Category = {
  name: string;
  items: MediaItem[];
};

type ApiResponse = {
  categories: Category[];
  videoCategories: Category[];
};

type MediathequeViewProps = {
  userRole?: string;
  socket?: Socket | null;
};

type Tab = "images" | "videos";

export function MediathequeView({ userRole, socket }: MediathequeViewProps) {
  const { ouvrirAide } = useAide();
  const [loading, setLoading] = useState(true);
  const [imageCategories, setImageCategories] = useState<Category[]>([]);
  const [videoCategories, setVideoCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("images");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [ajoutOpen, setAjoutOpen] = useState(false);
  const [ajoutFile, setAjoutFile] = useState<File | null>(null);
  const [ajoutCategorie, setAjoutCategorie] = useState("");
  const [ajoutTitre, setAjoutTitre] = useState("");
  const [ajoutEnCours, setAjoutEnCours] = useState(false);
  const [renommerMode, setRenommerMode] = useState(false);
  const [renomCategorie, setRenomCategorie] = useState("");
  const [renomTitre, setRenomTitre] = useState("");
  const [actionEnCours, setActionEnCours] = useState(false);
  const [supprimerConfirm, setSupprimerConfirm] = useState(false);
  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [glissement, setGlissement] = useState(false);
  const glisserRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const mediaRef = useRef<HTMLDivElement | null>(null);
  const zonePreviewRef = useRef<HTMLDivElement | null>(null);
  const [broadcastingItem, setBroadcastingItem] = useState<MediaItem | null>(
    null,
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const isBroadcastingRef = useRef(false);
  isBroadcastingRef.current = !!broadcastingItem;

  // Arrêter automatiquement la diffusion si le prof quitte l'onglet
  useEffect(() => {
    return () => {
      if (
        userRole === "enseignant" &&
        isBroadcastingRef.current &&
        socket?.connected
      ) {
        socket.emit("stop-lecon-image", {});
      }
    };
  }, [userRole, socket]);

  // Recentrer quand le zoom revient à 1
  useEffect(() => {
    if (previewZoom <= 1) {
      setPreviewPan({ x: 0, y: 0 });
    }
  }, [previewZoom]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/mediatheque", { credentials: "include" });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as ApiResponse;
        if (alive) {
          setImageCategories(data.categories ?? []);
          setVideoCategories(data.videoCategories ?? []);
        }
      } catch {
        toast.error("Impossible de charger la médiathèque.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const categories = activeTab === "images" ? imageCategories : videoCategories;

  const abbreviations = useMemo(
    () => computeAbbreviations(categories.map((c) => c.name)),
    [categories],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return categories;
    return categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            item.title.toLowerCase().includes(term) ||
            cat.name.toLowerCase().includes(term),
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [categories, search]);

  const activeCategoryObj = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.find((c) => c.name === activeCategory) ?? filtered[0];
  }, [filtered, activeCategory]);

  const totalImages = useMemo(
    () => imageCategories.reduce((acc, c) => acc + c.items.length, 0),
    [imageCategories],
  );
  const totalVideos = useMemo(
    () => videoCategories.reduce((acc, c) => acc + c.items.length, 0),
    [videoCategories],
  );

  const isBroadcastingPreview =
    userRole === "enseignant" &&
    broadcastingItem?.src === previewItem?.src;

  const startBroadcast = (item: MediaItem) => {
    if (!socket?.connected) {
      toast.error("Connexion au serveur de diffusion indisponible.");
      return;
    }
    socket.emit("broadcast-lecon-image", {
      url: item.src,
      name: item.title,
      mediaType: item.type,
    });
    setBroadcastingItem(item);
    toast.success(`Diffusion lancée : "${item.title}"`);
  };

  const stopBroadcast = () => {
    if (socket?.connected) {
      socket.emit("stop-lecon-image", {});
    }
    setBroadcastingItem(null);
    toast.info("Diffusion arrêtée.");
  };

  const handleCardClick = (item: MediaItem) => {
    setPreviewItem(item);
    setPreviewZoom(1);
    setPreviewPan({ x: 0, y: 0 });
    setRenommerMode(false);
    setSupprimerConfirm(false);
  };

  const handleCloseDialog = (open: boolean) => {
    if (!open) {
      setPreviewItem(null);
      setPreviewZoom(1);
      setPreviewPan({ x: 0, y: 0 });
      setRenommerMode(false);
      setSupprimerConfirm(false);
    }
  };

  const recharger = async () => {
    try {
      const res = await fetch("/api/mediatheque", { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json()) as ApiResponse;
      setImageCategories(data.categories ?? []);
      setVideoCategories(data.videoCategories ?? []);
    } catch {
      // ignore
    }
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setAjoutFile(f);
    if (f && !ajoutTitre) {
      setAjoutTitre(
        f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
      );
    }
  };

  const submitAjout = async () => {
    if (!ajoutFile) {
      toast.error("Sélectionnez un fichier.");
      return;
    }
    const categorie = ajoutCategorie.trim();
    if (activeTab === "images" && !categorie) {
      toast.error("La catégorie est requise pour une image.");
      return;
    }
    const titre = ajoutTitre.trim() || ajoutFile.name.replace(/\.[^.]+$/, "");
    const fd = new FormData();
    fd.append("file", ajoutFile);
    fd.append("categorie", categorie);
    fd.append("titre", titre);
    setAjoutEnCours(true);
    try {
      const res = await fetch("/api/mediatheque", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Échec de l'ajout du média.");
      }
      toast.success("Média ajouté à la médiathèque.");
      setAjoutOpen(false);
      setAjoutFile(null);
      setAjoutCategorie("");
      setAjoutTitre("");
      await recharger();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setAjoutEnCours(false);
    }
  };

  const startGlisser = (e: ReactMouseEvent) => {
    if (previewZoom <= 1) return;
    e.preventDefault();
    glisserRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      panX: previewPan.x,
      panY: previewPan.y,
    };
    setGlissement(true);
  };

  const glisser = (e: ReactMouseEvent) => {
    const drag = glisserRef.current;
    if (!drag) return;
    e.preventDefault();
    let maxX = 10000;
    let maxY = 10000;
    const media = mediaRef.current;
    const zone = zonePreviewRef.current;
    if (media && zone) {
      maxX =
        Math.max(
          0,
          (media.offsetWidth * previewZoom - zone.clientWidth) / 2,
        ) + 20;
      maxY =
        Math.max(
          0,
          (media.offsetHeight * previewZoom - zone.clientHeight) / 2,
        ) + 20;
    }
    setPreviewPan({
      x: Math.min(
        maxX,
        Math.max(-maxX, drag.panX + (e.clientX - drag.startX)),
      ),
      y: Math.min(
        maxY,
        Math.max(-maxY, drag.panY + (e.clientY - drag.startY)),
      ),
    });
  };

  const finGlisser = () => {
    glisserRef.current = null;
    setGlissement(false);
  };

  const zoomerMolette = (e: ReactWheelEvent) => {
    if (e.deltaY === 0) return;
    const delta = -e.deltaY * 0.0015;
    setPreviewZoom((z) =>
      Math.min(3, Math.max(1, Number((z + delta).toFixed(2)))),
    );
  };

  const startRenom = () => {
    if (!previewItem) return;
    setRenomTitre(previewItem.title);
    const cat = categories.find((c) =>
      c.items.some((i) => i.src === previewItem.src),
    );
    setRenomCategorie(cat?.name ?? "");
    setRenommerMode(true);
  };

  const submitRenom = async () => {
    if (!previewItem) return;
    const titre = renomTitre.trim();
    if (!titre) {
      toast.error("Le titre est requis.");
      return;
    }
    setActionEnCours(true);
    try {
      const res = await fetch("/api/mediatheque", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          src: previewItem.src,
          categorie: renomCategorie.trim(),
          titre,
        }),
        credentials: "include",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Échec de la mise à jour.");
      }
      toast.success("Média mis à jour.");
      setRenommerMode(false);
      setPreviewItem(null);
      setPreviewZoom(1);
      await recharger();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setActionEnCours(false);
    }
  };

  const confirmerSuppression = async () => {
    if (!previewItem) return;
    setActionEnCours(true);
    try {
      const res = await fetch("/api/mediatheque", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ src: previewItem.src }),
        credentials: "include",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Échec de la suppression.");
      }
      toast.success("Média supprimé.");
      const etaitEnDiffusion =
        broadcastingItem?.src === previewItem.src;
      setRenommerMode(false);
      setSupprimerConfirm(false);
      setPreviewItem(null);
      setPreviewZoom(1);
      if (etaitEnDiffusion) {
        stopBroadcast();
      }
      await recharger();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setActionEnCours(false);
    }
  };

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Médiathèque pédagogique</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">
            {totalImages + totalVideos} élément(s)
          </div>
        </div>
        <div className="flex justify-between">
          <div className="flex items-center gap-2">
            <SearchInput
              value={search}
              onValueChange={setSearch}
              placeholder="Rechercher..."
            />
            {ouvrirAide && (
              <button
                type="button"
                onClick={() => ouvrirAide("medias")}
                className="shrink-0 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#d6d5de] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                aria-label="Aide"
                title="Aide sur la médiathèque"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => setActiveTab("images")}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 cursor-pointer ${
                activeTab === "images"
                  ? "bg-[#0072CE] text-white shadow-md shadow-[#0072CE]/30"
                  : "border border-[#1e293b] text-[#94a3b8] hover:border-[#0072CE]/50 hover:text-[#67c7f5]"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Images
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeTab === "images" ? "bg-white/20 text-white" : "bg-[#1e293b] text-[#64748b]"}`}
              >
                {totalImages}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("videos")}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 cursor-pointer ${
                activeTab === "videos"
                  ? "bg-[#7c3aed] text-white shadow-md shadow-[#7c3aed]/30"
                  : "border border-[#1e293b] text-[#94a3b8] hover:border-[#7c3aed]/50 hover:text-[#a78bfa]"
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Vidéos
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeTab === "videos" ? "bg-white/20 text-white" : "bg-[#1e293b] text-[#64748b]"}`}
              >
                {totalVideos}
              </span>
            </button>
            {userRole === "enseignant" && (
              <button
                type="button"
                onClick={() => setAjoutOpen(true)}
                className="flex items-center gap-1.5 rounded-lg border border-[#0072CE]/50 bg-[#0072CE]/15 px-3.5 py-1.5 text-xs font-semibold text-[#67c7f5] transition-all duration-200 cursor-pointer hover:bg-[#0072CE] hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="bg-[#111827]/40 flex h-[2rem] overflow-x-auto">
          {filtered.map((category) => (
            <section key={category.name}>
              <h2
                onClick={() => setActiveCategory(category.name)}
                title={category.name}
                className={`text-xs font-semibold xuppercase tracking-wide rounded flex items-center px-3 py-2 mr-1 cursor-pointer transition ${
                  category.name === activeCategoryObj?.name
                    ? "bg-[#0072CE] text-white"
                    : "text-slate-400 bg-gray-800/70 hover:bg-gray-700/70"
                }`}
              >
                {abbreviations.get(category.name) ?? category.name} (
                {category.items.length})
              </h2>
            </section>
          ))}
        </div>
      </div>

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto ">
        <div className="h-[calc(100vh-16.9rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucune média trouvée.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              {userRole === "enseignant" && broadcastingItem && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-gradient-to-r from-red-950/40 via-red-900/20 to-slate-900/80 p-4 shadow-lg shadow-red-950/30 backdrop-blur-md">
                  <div className="flex items-center gap-3">
                    <span className="relative flex h-3.5 w-3.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                      <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-red-500" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-red-400">
                          Diffusion en cours
                        </span>
                        <span className="text-[11px] text-slate-400">
                          • {broadcastingItem.type === "video" ? "🎬" : "🖼️"}{" "}
                          Écrans élèves verrouillés
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-white">
                        {broadcastingItem.title}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewItem(broadcastingItem)}
                      className="border-slate-700 bg-slate-800/80 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      <Eye className="mr-1.5 h-3.5 w-3.5 text-cyan-400" />
                      Voir la projection
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={stopBroadcast}
                      className="bg-red-600 font-medium text-white hover:bg-red-700 shadow-md shadow-red-950"
                    >
                      <Square className="mr-1.5 h-3.5 w-3.5 fill-current" />
                      Arrêter la diffusion
                    </Button>
                  </div>
                </div>
              )}

              {/* Grille de médias */}
              {filtered.length === 0 ? (
                <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 text-center text-sm text-[#94a3b8] rounded-2xl border border-dashed border-[#1e293b] p-8">
                  {activeTab === "images" ? (
                    <ImageIcon className="h-10 w-10 text-slate-600 mb-1" />
                  ) : (
                    <Film className="h-10 w-10 text-slate-600 mb-1" />
                  )}
                  <p className="font-medium text-slate-300">
                    {activeTab === "images"
                      ? "Aucune illustration trouvée."
                      : "Aucune vidéo trouvée."}
                  </p>
                  <p className="text-xs text-slate-500">
                    Essayez d'ajuster votre recherche.
                  </p>
                </div>
              ) : (
                <div className="space-y-8">
                  {activeCategoryObj && (
                    <section
                      key={activeCategoryObj.name}
                      className="space-y-3.5"
                    >
                      <div className="flex items-center justify-between border-b border-[#1e293b]/60 pb-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${activeTab === "videos" ? "bg-[#a78bfa]" : "bg-[#00A3E0]"}`}
                          />
                          <h3
                            className={`text-sm font-bold uppercase tracking-wider ${activeTab === "videos" ? "text-[#a78bfa]" : "text-[#67c7f5]"}`}
                          >
                            {activeCategoryObj.name}
                          </h3>
                        </div>
                        <span className="text-xs text-[#94a3b8]">
                          {activeCategoryObj.items.length}{" "}
                          {activeTab === "images" ? "illustration" : "vidéo"}
                          {activeCategoryObj.items.length > 1 ? "s" : ""}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                        {activeCategoryObj.items.map((item) => {
                          const isCurrentBroadcast =
                            userRole === "enseignant" &&
                            broadcastingItem?.src === item.src;

                          return (
                            <button
                              key={item.src}
                              type="button"
                              onClick={() => handleCardClick(item)}
                              className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all duration-200 cursor-pointer ${
                                isCurrentBroadcast
                                  ? "border-red-500 ring-2 ring-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.35)] scale-[1.02]"
                                  : activeTab === "videos"
                                    ? "border-[#1e293b] bg-[#111827] hover:border-[#7c3aed] hover:shadow-[0_4px_16px_rgba(124,58,237,0.15)] hover:scale-[1.01]"
                                    : "border-[#1e293b] bg-[#111827] hover:border-[#0072CE] hover:shadow-[0_4px_16px_rgba(0,114,206,0.15)] hover:scale-[1.01]"
                              }`}
                            >
                              {/* Badge EN DIRECT */}
                              {isCurrentBroadcast && (
                                <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white shadow-lg animate-pulse">
                                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                                  EN DIRECT
                                </div>
                              )}

                              {/* Vignette */}
                              <div className="relative aspect-4/3 w-full overflow-hidden bg-slate-900/80">
                                {item.type === "video" ? (
                                  <>
                                    <video
                                      src={item.src}
                                      className="h-full w-full object-cover"
                                      preload="metadata"
                                      muted
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                                    {/* Icône play */}
                                    <div className="absolute inset-0 flex items-center justify-center">
                                      <div
                                        className={`flex h-9 w-9 items-center justify-center rounded-full bg-black/60 transition-all duration-200 group-hover:scale-110 ${isCurrentBroadcast ? "border border-red-400" : "border border-white/30"}`}
                                      >
                                        <svg
                                          viewBox="0 0 24 24"
                                          fill="currentColor"
                                          className="h-4 w-4 translate-x-0.5 text-white"
                                        >
                                          <path d="M8 5v14l11-7z" />
                                        </svg>
                                      </div>
                                    </div>
                                    {/* Badge Hover Diffuser */}
                                    {userRole === "enseignant" &&
                                      !isCurrentBroadcast && (
                                        <div className="absolute inset-0 flex items-end justify-center pb-3 bg-black/40 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                                          <span className="flex items-center gap-1.5 rounded-lg bg-[#7c3aed] px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
                                            <Radio className="h-3.5 w-3.5" />
                                            Diffuser
                                          </span>
                                        </div>
                                      )}
                                  </>
                                ) : (
                                  <>
                                    <img
                                      src={item.src}
                                      alt={item.title}
                                      loading="lazy"
                                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                                    {userRole === "enseignant" &&
                                      !isCurrentBroadcast && (
                                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                                          <span className="flex items-center gap-1.5 rounded-lg bg-[#0072CE] px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
                                            <Radio className="h-3.5 w-3.5" />
                                            Diffuser
                                          </span>
                                        </div>
                                      )}
                                  </>
                                )}
                              </div>

                              <div className="p-2.5">
                                <p
                                  className="line-clamp-2 text-xs font-medium text-slate-200 group-hover:text-white transition-colors"
                                  title={item.title}
                                >
                                  {item.title}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal */}
      <Dialog open={previewItem !== null} onOpenChange={handleCloseDialog}>
        <DialogContent className="h-[90vh] max-h-[90vh] w-[90vw] max-w-[90vw] sm:max-w-[90vw] border border-[#1e293b] bg-[#0f172a]/95 backdrop-blur-xl p-0 overflow-hidden shadow-2xl">
          {previewItem && (
            <div className="flex h-[90vh] flex-col">
              {/* En-tête modal */}
              <div className="flex items-center justify-between gap-4 border-b border-[#1e293b] px-6 py-4 bg-[#111827]/80">
                <div className="flex min-w-0 items-center gap-3 pr-6">
                  {isBroadcastingPreview ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-0.5 text-[11px] font-bold text-red-400 border border-red-500/30">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                      </span>
                      EN DIRECT • Diffusé aux élèves
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0072CE]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#67c7f5] border border-[#0072CE]/30">
                      {previewItem.type === "video" ? "🎬" : "🖼️"} Support de
                      cours
                    </span>
                  )}
                  <h3 className="truncate text-base font-semibold text-white">
                    {previewItem.title}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 pr-8">
                    <div className="flex items-center gap-1 rounded-lg border border-[#1e293b] bg-[#0f172a] p-0.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setPreviewZoom((z) =>
                            Math.max(1, Number((z - 0.5).toFixed(1))),
                          )
                        }
                        className="h-7 w-7 p-0 text-slate-300 hover:text-white"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-10 text-center text-[11px] font-semibold text-slate-300">
                        {Math.round(previewZoom * 100)}%
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setPreviewZoom((z) =>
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
                        onClick={() => setPreviewZoom(1)}
                        className="h-7 w-7 p-0 text-slate-300 hover:text-white"
                      >
                        <Maximize className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    {userRole === "enseignant" && (
                      <>
                        {isBroadcastingPreview ? (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={stopBroadcast}
                        className="bg-red-600 hover:bg-red-700 text-white font-medium shadow-md shadow-red-950"
                      >
                        <Square className="mr-1.5 h-3.5 w-3.5 fill-current" />
                        Arrêter la diffusion
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() =>
                          previewItem && startBroadcast(previewItem)
                        }
                        className="bg-[#7c3aed] hover:bg-[#6d28d9] text-white font-medium shadow-md shadow-[#7c3aed]/30"
                      >
                        <Radio className="mr-1.5 h-3.5 w-3.5" />
                        Diffuser
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={startRenom}
                      className="border-slate-700 bg-slate-800/80 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      <Pencil className="mr-1.5 h-3.5 w-3.5" />
                      Renommer
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSupprimerConfirm(true)}
                      className="border-red-500/40 bg-red-950/30 text-xs text-red-300 hover:bg-red-900/40"
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Supprimer
                    </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Contenu */}
              <div
                ref={zonePreviewRef}
                className="flex-1 min-h-0 overflow-hidden p-4 flex items-center justify-center bg-black/40"
                onWheel={zoomerMolette}
              >
                <div
                  ref={mediaRef}
                  className={`flex h-full max-w-full items-center justify-center origin-center ${
                    glissement
                      ? "cursor-grabbing"
                      : previewZoom > 1
                        ? "cursor-grab"
                        : ""
                  } ${glissement ? "" : "transition-transform duration-200 ease-out"}`}
                  style={{
                    transform: `translate(${previewPan.x}px, ${previewPan.y}px) scale(${previewZoom})`,
                  }}
                  onMouseDown={startGlisser}
                  onMouseMove={glisser}
                  onMouseUp={finGlisser}
                  onMouseLeave={finGlisser}
                >
                  {previewItem.type === "video" ? (
                    <video
                      ref={videoRef}
                      src={previewItem.src}
                      controls={!isBroadcastingPreview}
                      autoPlay={isBroadcastingPreview}
                      className="max-h-full w-auto max-w-full rounded-lg shadow-2xl border border-slate-800"
                      style={{
                        pointerEvents: isBroadcastingPreview
                          ? "none"
                          : "auto",
                      }}
                    />
                  ) : (
                    <img
                      src={previewItem.src}
                      alt={previewItem.title}
                      className="max-h-full w-auto max-w-full rounded-lg object-contain shadow-2xl border border-slate-800"
                    />
                  )}
                </div>
              </div>

              {/* Pied de page */}
              {userRole === "enseignant" ? (
                renommerMode ? (
                  <div className="flex flex-wrap items-end gap-3 border-t border-[#1e293b] px-6 py-3.5 bg-[#111827]/80">
                    <div className="min-w-[10rem] flex-1 space-y-1.5">
                      <label className="text-xs font-medium text-slate-300">
                        Titre
                      </label>
                      <VoiceInput
                        type="text"
                        value={renomTitre}
                        onValueChange={(v) => setRenomTitre(v)}
                        className="w-full rounded-lg border border-[#1e293b] bg-[#111827] px-3 py-2 text-xs text-white focus:border-[#0072CE] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-[8rem] flex-1 space-y-1.5">
                      <label className="text-xs font-medium text-slate-300">
                        Catégorie
                      </label>
                      <VoiceInput
                        type="text"
                        value={renomCategorie}
                        onValueChange={(v) => setRenomCategorie(v)}
                        list="mediatheque-categories-renom"
                        placeholder={
                          previewItem?.type === "video"
                            ? "vide = Général"
                            : "Requise"
                        }
                        className="w-full rounded-lg border border-[#1e293b] bg-[#111827] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#0072CE] focus:outline-none"
                      />
                      <datalist id="mediatheque-categories-renom">
                        {categories.map((c) => (
                          <option key={c.name} value={c.name} />
                        ))}
                      </datalist>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setRenommerMode(false)}
                        disabled={actionEnCours}
                      >
                        Annuler
                      </Button>
                      <Button
                        size="sm"
                        onClick={submitRenom}
                        disabled={actionEnCours}
                      >
                        {actionEnCours ? "Enregistrement..." : "Enregistrer"}
                      </Button>
                    </div>
                  </div>
                ) : supprimerConfirm ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1e293b] px-6 py-3.5 bg-[#111827]/80">
                    <p className="text-xs font-medium text-red-300">
                      Supprimer définitivement « {previewItem?.title} » de la
                      médiathèque ?
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSupprimerConfirm(false)}
                        disabled={actionEnCours}
                      >
                        Non
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={confirmerSuppression}
                        disabled={actionEnCours}
                      >
                        {actionEnCours ? "Suppression..." : "Oui, supprimer"}
                      </Button>
                    </div>
                  </div>
                ) : isBroadcastingPreview ? (
                  <div className="flex items-center border-t border-[#1e293b] px-6 py-3.5 bg-[#111827]/80">
                    <p className="text-xs text-slate-400">
                      🔒 L'interface de tous les élèves est verrouillée sur ce{" "}
                      {previewItem.type === "video" ? "clip" : "visuel"}.
                    </p>
                  </div>
                ) : null
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog d'ajout de média */}
      <Dialog
        open={ajoutOpen}
        onOpenChange={(open) => {
          setAjoutOpen(open);
          if (!open) {
            setAjoutFile(null);
            setAjoutCategorie("");
            setAjoutTitre("");
          }
        }}
      >
        <DialogContent className="border border-[#1e293b] bg-[#0f172a]/95 backdrop-blur-xl">
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-white">
                Ajouter un {activeTab === "images" ? "visuel" : "clip"}
              </h3>
              <p className="text-xs text-slate-400">
                {activeTab === "images"
                  ? "Images JPG, PNG, GIF ou WEBP (max 10 Mo), rangée dans la catégorie choisie."
                  : "Vidéos MP4, WEBM, OGG ou MOV (max 200 Mo), rangée dans la catégorie choisie."}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Fichier
              </label>
              <input
                type="file"
                accept={
                  activeTab === "images"
                    ? "image/jpeg,image/png,image/gif,image/webp"
                    : "video/mp4,video/webm,video/ogg,video/quicktime"
                }
                onChange={onFileChange}
                className="w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0072CE] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white file:cursor-pointer"
              />
              {ajoutFile && (
                <p className="text-[11px] text-slate-400">
                  {ajoutFile.name} (
                  {(ajoutFile.size / 1024 / 1024).toFixed(1)} Mo)
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Catégorie
              </label>
              <VoiceInput
                type="text"
                value={ajoutCategorie}
                onValueChange={(v) => setAjoutCategorie(v)}
                placeholder={
                  activeTab === "images"
                    ? "Ex. Informatique"
                    : "Ex. Informatique (vide = Général)"
                }
                list="mediatheque-categories"
                className="w-full rounded-lg border border-[#1e293b] bg-[#111827] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#0072CE] focus:outline-none"
              />
              <datalist id="mediatheque-categories">
                {categories.map((c) => (
                  <option key={c.name} value={c.name} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Titre
              </label>
              <VoiceInput
                type="text"
                value={ajoutTitre}
                onValueChange={(v) => setAjoutTitre(v)}
                placeholder="Titre affiché dans la médiathèque"
                className="w-full rounded-lg border border-[#1e293b] bg-[#111827] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#0072CE] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAjoutOpen(false)}
              >
                Annuler
              </Button>
              <Button
                size="sm"
                onClick={submitAjout}
                disabled={ajoutEnCours || !ajoutFile}
              >
                {ajoutEnCours ? "Ajout..." : "Ajouter"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
