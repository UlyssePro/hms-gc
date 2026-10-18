"use client";

import { useEffect, useMemo, useState } from "react";

import { SearchInput } from "@/components/ui/search-input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { LoadingSpinner } from "../ui/loading-spinner";
import { computeAbbreviations } from "@/lib/abbreviations";
import MiniSpeechPlayer from "../speech/MiniSpeechPlayer";

const IMAGE_EXTS = /\.(jpg|jpeg|png|gif|webp|svg)$/i;
const VIDEO_EXTS = /\.(mp4|webm|ogg|mov)$/i;
const AUDIO_EXTS = /\.(mp3|wav|m4a|ogg)$/i;

type SearchResult = {
  table: string;
  id: string;
  titre?: string | null;
  contenu?: string | null;
  reponse?: string | null;
  choix?: string | null;
  question?: string | null;
  abrev?: string | null;
  def_us?: string | null;
  def_fr?: string | null;
  date?: string | null;
  categorie?: string | null;
  niveau?: string | null;
};

type DetailRow = {
  label: string;
  value: string | null;
};

function MediaPreview({ src, title }: { src: string; title?: string | null }) {
  if (IMAGE_EXTS.test(src)) {
    return (
      <div className="mt-2 flex h-[20vh] w-full overflow-y-auto justify-center">
        <img
          src={src}
          alt={title ?? src}
          className="rounded-lg border border-[#1e293b] object-contain"
        />
      </div>
    );
  }

  if (VIDEO_EXTS.test(src)) {
    return (
      <div className="mt-2">
        <video
          controls
          className="max-h-40 w-full rounded-lg border border-[#1e293b]"
        >
          <source src={src} />
        </video>
      </div>
    );
  }

  if (AUDIO_EXTS.test(src)) {
    return (
      <div className="mt-2">
        <audio controls className="w-full">
          <source src={src} />
        </audio>
      </div>
    );
  }

  return null;
}

function MediaPreviewModal({
  src,
  title,
}: {
  src: string;
  title?: string | null;
}) {
  if (IMAGE_EXTS.test(src)) {
    return (
      <div className="mt-2 flex h-[100vh] w-full overflow-y-auto justify-center p-2">
        <img
          src={src}
          alt={title ?? src}
          className="rounded-lg border border-[#1e293b] object-contain"
        />
      </div>
    );
  }

  if (VIDEO_EXTS.test(src)) {
    return (
      <div className="mt-2">
        <video
          controls
          className="max-h-40 w-full rounded-lg border border-[#1e293b]"
        >
          <source src={src} />
        </video>
      </div>
    );
  }

  if (AUDIO_EXTS.test(src)) {
    return (
      <div className="mt-2">
        <audio controls className="w-full">
          <source src={src} />
        </audio>
      </div>
    );
  }

  return null;
}

function DetailModal({
  item,
  open,
  onOpenChange,
}: {
  item: SearchResult;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!open || !item) return null;

  const rows = [
    // { label: "Identifiant", value: item.id },
    item.titre ? { label: "Titre", value: item.titre } : null,
    item.niveau ? { label: "Niveau", value: item.niveau } : null,
    item.categorie ? { label: "Catégorie", value: item.categorie } : null,
    { label: "Table", value: item.table },
    item.question ? { label: "Question", value: item.question } : null,
    item.contenu ? { label: "Contenu", value: item.contenu } : null,
    item.reponse ? { label: "Réponse", value: item.reponse } : null,
    item.def_us ? { label: "Définition (US)", value: item.def_us } : null,
    item.def_fr ? { label: "Définition (FR)", value: item.def_fr } : null,
    item.choix ? { label: "Choix", value: item.choix } : null,
    item.abrev ? { label: "Abréviation", value: item.abrev } : null,
    item.date ? { label: "Date", value: item.date } : null,
  ].filter(Boolean) as DetailRow[];

  const isMedia = item.table.startsWith("Fichier");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={` overflow-y-auto p-4 sm:p-6 border ${isMedia ? "custom-doalog" : "custom-doalog-50"}`}
      >
        <DialogHeader>
          <DialogTitle>
            {item.titre || item.question || item.abrev || item.id}
          </DialogTitle>
        </DialogHeader>

        <div className="h-auto max-h-[85vh] w-full">
          {isMedia && item.id && (
            <div className="h-full w-full overflow-y-auto custom-scrollbar-hide flex items-start justify-center">
              <MediaPreviewModal src={item.id} title={item.titre} />
            </div>
          )}

          {!isMedia && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3"
                >
                  <p className="text-xs text-slate-400">{row.label}</p>
                  <p className="text-sm text-[#f9f6f9]">{row.value}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function RechercheClient() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedItem, setSelectedItem] = useState<SearchResult | null>(null);
  const [activeTable, setActiveTable] = useState<string | null>(null);

  useEffect(() => {
    if (!q.trim()) {
      setResults([]);
      setError("");
      return;
    }

    let alive = true;
    setLoading(true);
    setError("");

    fetch(`/api/recherche?q=${encodeURIComponent(q.trim())}`, {
      credentials: "include",
    })
      .then((r) => {
        if (!r.ok) throw new Error("Erreur lors de la recherche");
        return r.json();
      })
      .then((data) => {
        if (alive) setResults(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "Erreur");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [q]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchResult[]>();
    for (const item of results) {
      const key = item.table || "Autre";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return map;
  }, [results]);

  const tableAbbreviations = useMemo(
    () => computeAbbreviations(Array.from(grouped.keys())),
    [grouped],
  );

  const activeKey =
    activeTable && grouped.has(activeTable)
      ? activeTable
      : (Array.from(grouped.keys())[0] ?? null);

  const renderSnippet = (item: SearchResult) => {
    if (item.table.startsWith("Fichier")) {
      return item.id || "";
    }
    const parts: string[] = [];
    if (item.titre) parts.push(item.titre);
    if (item.question) parts.push(item.question);
    if (item.contenu) parts.push(item.contenu);
    if (item.reponse) parts.push(item.reponse);
    if (item.def_us) parts.push(item.def_us);
    if (item.def_fr) parts.push(item.def_fr);
    if (item.choix) parts.push(item.choix);
    return parts.join(" — ");
  };

  return (
    <div className="animate-fadeIn rounded-2xl overflow-hidden">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Base de recherche</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px] flex items-center gap-2">
            {results ? `${results.length} élement(s) trouvé(s)` : ""}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-lime-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                Recherche en cours…
              </div>
            )}
            {error && <p className="text-xs text-red-400">{error}</p>}
          </div>
        </div>
        <div className="flex flex-col gap-3 justify-start sm:flex-row sm:items-end">
          <SearchInput
            value={q}
            placeholder="Rechercher…"
            autoFocus
            onValueChange={(v) => setQ(v)}
          />
        </div>
      </div>

      <div className="flex-col overflow-hidden animate-fadeIn rounded-2xl">
        <div className="flex flex-col rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 h-[calc(100vh-8.8rem)] ">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : results.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucune recherche trouvée.
            </div>
          ) : (
            <>
              <div className="flex items-center rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-3 mb-2 border ">
                <div className="bg-[#111827]/40 flex h-[2rem] overflow-x-auto">
                  {Array.from(grouped.entries()).map(([table, items]) => (
                    <section key={table}>
                      <h2
                        onClick={() => setActiveTable(table)}
                        title={table}
                        className={`text-xs font-semibold xuppercase tracking-wide rounded flex items-center px-3 py-2 mr-1 cursor-pointer transition ${
                          table === activeKey
                            ? "bg-[#0072CE] text-white"
                            : "text-slate-400 bg-gray-800/70 hover:bg-gray-700/70"
                        }`}
                      >
                        {tableAbbreviations.get(table) ?? table} ({items.length}
                        )
                      </h2>
                    </section>
                  ))}
                </div>
              </div>

              <div className="h-[calc(100vh-13.5rem)] pb-3">
                <div className="h-full overflow-y-auto custom-scrollbar-hide">
                  {activeKey && (
                    <section key={activeKey}>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {(grouped.get(activeKey) ?? []).map((item) => {
                          const snippet = renderSnippet(item);
                          const meta = [item.date, item.categorie, item.niveau]
                            .filter(Boolean)
                            .join(" · ");
                          const isMedia = item.table.startsWith("Fichier");

                          return (
                            <div
                              key={`${activeKey}-${item.id}`}
                              onClick={() => setSelectedItem(item)}
                              className="w-full cursor-pointer rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-3 text-left transition hover:border-[#0072CE]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[#f9f6f9]">
                                    {item.titre ||
                                      item.question ||
                                      item.abrev ||
                                      item.id}
                                  </p>
                                  {meta && (
                                    <p className="mt-1 text-xs text-slate-400">
                                      {meta}
                                    </p>
                                  )}
                                  {snippet && !isMedia && (
                                    <p className="mt-1 text-xs mb-2 text-slate-300">
                                      {snippet}
                                    </p>
                                  )}
                                  {!isMedia && (
                                    <MiniSpeechPlayer text={snippet} />
                                  )}
                                </div>
                              </div>
                              {isMedia && item.id && (
                                <MediaPreview
                                  src={item.id}
                                  title={item.titre}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <DetailModal
        item={selectedItem!}
        open={Boolean(selectedItem)}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null);
        }}
      />
    </div>
  );
}
