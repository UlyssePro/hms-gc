"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { showConfirmToast } from "@/lib/toast.actions";
import { formatPhoneNumber } from "@/lib/phone-format";
import { genreVariant, getClasseBadgeClass } from "@/lib/badge-colors";
import { compareElevesByNumeroGenre } from "@/lib/eleve-order";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { VoiceInput } from "@/components/ui/voice-input";
import { Label } from "@/components/ui/label";
import { VoiceTextarea } from "@/components/ui/voice-textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { AddButton } from "@/components/ui/add-button";
import { RowActions } from "@/components/ui/row-actions";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SearchInput } from "@/components/ui/search-input";
import { Badge } from "../ui/badge";
import { ExportPdfButton } from "../ui/export-pdf-button";
import { periodeDeDate } from "@/lib/calendrier";
import {
  FileText,
  RefreshCw,
  Users,
  BookOpen,
  Eye,
  EyeOff,
  Hash,
  Cake,
  Phone,
  MapPin,
  Trophy,
  CheckCircle,
  ClipboardList,
  GraduationCap,
} from "lucide-react";
import HeadCardPage from "../HeadCardPage";

// ---------------------------------------------------------------------------
// Types & constantes
// ---------------------------------------------------------------------------
const NONE = "__none__";
const ALL = "__all__";
const MAX_PHOTO = 5 * 1024 * 1024; // 5 Mo

type Genre = { id: string; label: string; gen: string };
type ClasseSimple = { id: string; label: string };
type Comportement = { id: string; titre: string; description: string | null };
type Eleve = {
  id: string;
  firstname: string;
  lastname: string;
  dob: string | null;
  domic: string | null;
  contact: string | null;
  numero: string | null;
  obs: string | null;
  photo: string | null;
  libeleComporte: string | null;
  montantLivre: number | null;
  classeId: string | null;
  classe: { id: string; label: string } | null;
  genreId: string | null;
  genre: { id: string; label: string; gen: string } | null;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
class DuplicateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DuplicateError";
  }
}

async function api<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string }).error || "Erreur serveur";
    if (res.status === 409) throw new DuplicateError(msg);
    throw new Error(msg);
  }
  return data as T;
}

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url, { credentials: "include" });
    return res.ok ? ((await res.json()) as T) : fallback;
  } catch {
    return fallback;
  }
}

function badgeForGen(gen?: string | null): string {
  if (gen === "M") return "/uploads/eleves/default-eleve-g.png";
  if (gen === "F") return "/uploads/eleves/default-eleve-f.png";
  return "/uploads/eleves/default-eleve.png";
}

function badgeForEleve(e: Eleve): string {
  return e.photo || badgeForGen(e.genre?.gen);
}

// ---------------------------------------------------------------------------
// Conteneur principal
// ---------------------------------------------------------------------------
export function ElevesView({ scope = "all" }: { scope?: "all" | "mine" }) {
  const [eleves, setEleves] = useState<Eleve[]>([]);
  const [genres, setGenres] = useState<Genre[]>([]);
  const [classes, setClasses] = useState<ClasseSimple[]>([]);
  const [comportements, setComportements] = useState<Comportement[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterClasse, setFilterClasse] = useState<string>(ALL);
  const [filterGenre, setFilterGenre] = useState<string>(ALL);
  const [viewMode, setViewMode] = useState<"cards" | "livre">("cards");
  const [showTotal, setShowTotal] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Eleve | null>(null);
  const [enseignantInfo, setEnseignantInfo] = useState<{
    nom?: string;
    prenom?: string;
    matiere?: { label?: string } | null;
    sessionLabel?: string | null;
  } | null>(null);
  const [enseignantLoading, setEnseignantLoading] = useState(true);
  const [calendrier, setCalendrier] = useState<{
    periodes: { code: string; nom: string; debut: string; fin: string }[];
  } | null>(null);
  const periodeCourante = periodeDeDate(new Date(), calendrier);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const load = useCallback(async () => {
    const [el, ge, cl, comp, cal] = await Promise.all([
      getJson<Eleve[]>(
        `/api/eleves${scope === "mine" ? "?scope=mine" : ""}`,
        [],
      ),
      getJson<Genre[]>("/api/genres", []),
      getJson<ClasseSimple[]>(
        `/api/classes${scope === "mine" ? "?scope=mine" : ""}`,
        [],
      ),
      getJson<Comportement[]>("/api/comportements", []),
      getJson<{
        periodes: { code: string; nom: string; debut: string; fin: string }[];
      }>("/api/enseignant/calendrier", { periodes: [] }),
    ]);
    setEleves(el);
    setGenres(ge);
    setClasses(cl);
    setComportements(comp);
    setCalendrier(cal);
  }, [scope]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setEnseignantLoading(true);
        const res = await fetch("/api/enseignant/me", {
          credentials: "include",
        });
        if (res.ok && alive) {
          const data = await res.json().catch(() => ({}));
          setEnseignantInfo(data);
        }
      } catch {
        // ignore
      } finally {
        if (alive) setEnseignantLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      await load();
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    html.style.setProperty("overflow", "hidden", "important");
    body.style.setProperty("overflow", "hidden", "important");
    return () => {
      html.style.removeProperty("overflow");
      body.style.removeProperty("overflow");
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = eleves.filter((e) => {
      const hay =
        `${e.firstname} ${e.lastname} ${e.numero ?? ""}`.toLowerCase();
      const matchQ = !q || hay.includes(q);
      const matchC = filterClasse === ALL || e.classeId === filterClasse;
      const matchG = filterGenre === ALL || e.genreId === filterGenre;
      return matchQ && matchC && matchG;
    });
    return list.slice().sort(compareElevesByNumeroGenre);
  }, [eleves, search, filterClasse, filterGenre]);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (e: Eleve) => {
    setEditing(e);
    setFormOpen(true);
  };

  const handleDelete = async (e: Eleve) => {
    const ok = await showConfirmToast({
      title: `Supprimer Â« ${e.firstname} ${e.lastname} Â» ?`,
      description: "Ses notes et son emploi du temps seront aussi supprimés.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api(`/api/eleves/${e.id}`, "DELETE");
      toast.success("Élève supprimé");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleMontantChange = (id: string, value: string) => {
    setEleves((prev) =>
      prev.map((e) =>
        e.id === id
          ? {
              ...e,
              montantLivre: (() => {
                const c = String(value).replace(/\s/g, "").replace(",", ".");
                return c === ""
                  ? null
                  : Number.isFinite(Number(c))
                    ? Number(c)
                    : e.montantLivre;
              })(),
            }
          : e,
      ),
    );
  };

  const handleMontantSave = async (id: string, value: string) => {
    try {
      await api(`/api/eleves/${id}`, "PATCH", {
        montantLivre: (() => {
          const c = String(value).replace(/\s/g, "").replace(",", ".");
          return c === ""
            ? null
            : Number.isFinite(Number(c))
              ? Number(c)
              : null;
        })(),
      });
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const handleExportElevesPdf = async () => {
    if (!filtered.length) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const classeLabelMap = new Map(classes.map((c) => [c.id, c.label]));

      const doc = new jsPDF("p", "mm", "a4");

      const genreLabel =
        filterGenre !== ALL
          ? genres.find((g) => g.id === filterGenre)?.label || null
          : null;
      const classeText =
        filterClasse !== ALL ? (classeLabelMap.get(filterClasse) ?? "") : "";
      const isFiltered = filterClasse !== ALL || !!genreLabel;
      const pdfTitle = isFiltered
        ? `Liste des élèves - ${classeText ? `${classeText} - ` : ""}${genreLabel || "Tous genres"}`
        : "Liste des élèves (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Liste des élèves",
        author: "HMS",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;

      try {
        const logoRes = await fetch("/uploads/logos/logo-memo.png");
        if (logoRes.ok) {
          const logoBlob = await logoRes.blob();
          const logoUrl = URL.createObjectURL(logoBlob);
          doc.addImage(logoUrl, "PNG", margin, 8, 18, 18);
          URL.revokeObjectURL(logoUrl);
        }
      } catch (logoError) {
        console.error("[PDF] logo error:", logoError);
      }

      doc.setFontSize(8);
      doc.text("COLLEGE PRIVE", margin + 22, 11);
      doc.text("HOUSSEN MEMORIAL SCHOOL", margin + 22, 15);
      doc.text("B.P 284 - TEL 034 77 401 49", margin + 22, 19);

      doc.setFontSize(12);
      doc.text("LISTE DES ÉLÈVES", pageWidth / 2, 25, { align: "center" });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 26, pageWidth - margin, 26);

      const enseignantNom =
        [enseignantInfo?.prenom, enseignantInfo?.nom]
          .filter(Boolean)
          .join(" ") || "";
      const matiereLabel = enseignantInfo?.matiere?.label ?? "";
      const schoolYear = enseignantInfo?.sessionLabel ?? "";

      let currentY = 30;
      if (enseignantNom) {
        doc.setFontSize(9);
        doc.text(`ENSEIGNANT : ${enseignantNom}`, margin + 22, currentY);
        currentY += 4;
      }
      if (matiereLabel) {
        doc.text(`MATIERE : ${matiereLabel}`, margin + 22, currentY);
        currentY += 4;
      }
      if (schoolYear) {
        doc.text(`ANNEE SCOLAIRE : ${schoolYear}`, margin + 22, currentY);
        currentY += 4;
      }
      if (genreLabel) {
        doc.text(`GENRE : ${genreLabel}`, margin + 22, currentY);
        currentY += 4;
      }

      const tableStartY = currentY + 1;

      const sorted = filtered.slice().sort(compareElevesByNumeroGenre);

      const photoEntries = await Promise.all(
        sorted.map(async (eleve) => {
          const url = eleve.photo || badgeForGen(eleve.genre?.gen);
          let imageData: string | null = null;
          try {
            const res = await fetch(url);
            if (res.ok) {
              const blob = await res.blob();
              imageData = await new Promise<string | null>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
              });
            }
          } catch {
            imageData = null;
          }
          return [eleve.id, imageData] as const;
        }),
      );

      const photoMap = new Map(photoEntries);

      const rows = sorted.map((eleve) => {
        const classeLabel =
          classeLabelMap.get(eleve.classeId || "__none__") ?? "-";
        return [
          "",
          `${eleve.lastname} ${eleve.firstname}`,
          classeLabel,
          eleve.genre?.label || "-",
          eleve.numero || "-",
          formatPhoneNumber(eleve.contact || ""),
          eleve.domic || "-",
        ];
      });

      autoTable(doc, {
        startY: tableStartY,
        head: [
          [
            "Photo",
            "Nom complet",
            "Classe",
            "Genre",
            "Numéro",
            "Contact",
            "Domicile",
          ],
        ],
        body: rows,
        styles: { fontSize: 7, overflow: "linebreak" },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          0: { cellWidth: 16, minCellHeight: 14 },
          1: { cellWidth: 64 },
          2: { cellWidth: 20 },
          3: { cellWidth: 14 },
          4: { cellWidth: 16 },
          5: { cellWidth: 22 },
          6: { cellWidth: 28 },
        },
        didDrawCell: (data) => {
          if (data.column.index !== 0 || data.section !== "body") return;
          const eleve = sorted[data.row.index];
          if (!eleve) return;
          const dataUrl = photoMap.get(eleve.id);
          if (!dataUrl) return;

          const format = dataUrl.startsWith("data:image/png") ? "PNG" : "JPEG";
          const { x, y, width, height } = data.cell;
          const padding = 1;
          const imgSize = Math.max(12, Math.min(width, height) - padding * 2);
          doc.addImage(
            dataUrl,
            format,
            x + (width - imgSize) / 2,
            y + (height - imgSize) / 2,
            imgSize,
            imgSize,
          );
        },
      });

      const totalPages =
        (doc.internal as any).getNumberOfPages?.() ||
        doc.internal.pages?.length ||
        1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        if (i > 1) {
          doc.text("Suite", pageWidth / 2, 10, { align: "center" });
        }
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i}/${totalPages}`, margin, pageHeight - 10, {
          align: "left",
        });
        if (totalPages > 1 && i < totalPages) {
          doc.text("A suivre", pageWidth / 2, pageHeight - 10, {
            align: "center",
          });
        }
        doc.setFontSize(7);
        doc.setTextColor(180, 180, 180);
        (doc as any).setFontStyle?.("italic") ??
          doc.setFont("helvetica", "italic");
        doc.text(
          `Andlys's Creations - ${new Date().getFullYear()}`,
          pageWidth + 22,
          pageHeight - 4,
          { align: "right", angle: 90 },
        );
        (doc as any).setFontStyle?.("normal") ??
          doc.setFont("helvetica", "normal");
      }

      const blob = doc.output("blob");
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
      setPdfModalOpen(true);
    } catch (e) {
      console.error("[PDF] export error:", e);
      toast.error("Erreur lors de la génération du PDF.");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3 h-[6rem]">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Elèves</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">
            {filtered.length} élément(s)
          </div>
        </div>

        <div className="flex justify-between">
          <div className="flex items-center gap-2">
            <SearchInput value={search} onValueChange={setSearch} />
            <Tooltip content="Afficher les élèves en cartes">
              <Button
                type="button"
                variant={viewMode === "cards" ? "default" : "outline"}
                size="icon"
                onClick={() => setViewMode("cards")}
                aria-label="Afficher les élèves en cartes"
              >
                <Users className="h-4 w-4 text-sky-400" />
              </Button>
            </Tooltip>
            <Tooltip content="Afficher les élèves en livre">
              <Button
                type="button"
                variant={viewMode === "livre" ? "default" : "outline"}
                size="icon"
                onClick={() => setViewMode("livre")}
                aria-label="Afficher les élèves en livre"
              >
                <BookOpen className="h-4 w-4 text-amber-400" />
              </Button>
            </Tooltip>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select value={filterClasse} onValueChange={setFilterClasse}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="Classe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Classes</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterGenre} onValueChange={setFilterGenre}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="Genre" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Genres</SelectItem>
                {genres.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <AddButton onClick={openCreate} disabled={viewMode === "livre"}>
              Nouveau
            </AddButton>
            <ExportPdfButton
              onClick={() => void handleExportElevesPdf()}
              disabled={
                filtered.length === 0 ||
                exportingPdf ||
                enseignantLoading ||
                !enseignantInfo ||
                viewMode === "livre"
              }
            >
              <FileText className="h-4 w-4 text-red-400" />
              PDF Elèves
            </ExportPdfButton>
          </div>
        </div>
      </div>

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucune élève trouvé.
            </div>
          ) : viewMode === "livre" ? (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 z-10 bg-slate-900">
                  <tr className="h-10">
                    <th className="px-2 py-1 text-left text-[11px] font-medium text-slate-300 w-10">
                      N°
                    </th>
                    <th className="px-2 py-1 text-left text-[11px] font-medium text-slate-300">
                      Nom et prénoms
                    </th>
                    <th className="px-2 py-1 text-left text-[11px] font-medium text-slate-300 w-24">
                      Classe
                    </th>
                    <th className="px-2 py-1 text-center text-[11px] font-medium text-slate-300 w-28">
                      Numéro
                    </th>
                    <th className="px-2 py-1 text-right text-[11px] font-medium text-slate-300 w-36 pr-12">
                      Montant
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filtered.map((e, idx) => (
                    <tr key={e.id} className="h-10 hover:bg-slate-800/40">
                      <td className="px-2 py-1 text-slate-300">{idx + 1}</td>
                      <td className="px-2 py-1 text-slate-200">
                        {`${e.lastname} ${e.firstname}`.trim()}
                      </td>
                      <td className="px-2 py-1 text-slate-300">
                        {e.classe?.label ?? "-"}
                      </td>
                      <td className="px-2 py-1 text-slate-300 text-center">
                        {e.numero ?? "-"}
                      </td>
                      <td className="px-2 py-1 pr-9">
                        <Input
                          type="text"
                          inputMode="decimal"
                          defaultValue={
                            e.montantLivre == null
                              ? ""
                              : e.montantLivre.toLocaleString("fr-FR", {
                                  maximumFractionDigits: 2,
                                })
                          }
                          onChange={(ev) =>
                            handleMontantChange(e.id, ev.target.value)
                          }
                          onBlur={(ev) => {
                            const parsed = ev.target.value
                              .replace(/\s/g, "")
                              .replace(",", ".");
                            ev.target.value =
                              parsed === ""
                                ? ""
                                : Number(parsed).toLocaleString("fr-FR", {
                                    maximumFractionDigits: 2,
                                  });
                            void handleMontantSave(e.id, ev.target.value);
                          }}
                          className="h-8 w-36 text-right"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="sticky bottom-0 z-10 bg-slate-900">
                    <td colSpan={4} className="px-2 py-2">
                      <div className="flex items-center justify-between h-6 rounded">
                        <Tooltip
                          content={
                            showTotal ? "Masquer le total" : "Afficher le total"
                          }
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setShowTotal((v) => !v)}
                            aria-label={
                              showTotal ? "Masquer le total" : "Afficher le total"
                            }
                          >
                            {showTotal ? (
                              <EyeOff className="h-4 w-4 text-slate-400" />
                            ) : (
                              <Eye className="h-4 w-4 text-slate-400" />
                            )}
                          </Button>
                        </Tooltip>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-slate-200 text-right pr-12">
                      {!showTotal
                        ? filtered
                            .reduce((acc, e) => acc + (e.montantLivre ?? 0), 0)
                            .toLocaleString("fr-FR", {
                              maximumFractionDigits: 0,
                            })
                        : "•••"}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
              <div className="h-full">
                {filtered.length === 0 ? (
                  <Empty
                    icon={<GraduationCap className="h-4 w-4 text-indigo-400" />}
                    msg={
                      eleves.length === 0
                        ? "Aucun élève enregistré."
                        : "Aucun élève ne correspond à la recherche."
                    }
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {filtered.map((e) => (
                      <EleveCard
                        key={e.id}
                        eleve={e}
                        comportements={comportements}
                        enseignantInfo={enseignantInfo}
                        calendrier={calendrier}
                        onEdit={() => openEdit(e)}
                        onDelete={
                          scope === "all" ? () => handleDelete(e) : undefined
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
          )}
        </div>
      </div>

      {formOpen && (
        <EleveFormDialog
          key={editing?.id ?? "new"}
          eleve={editing}
          genres={genres}
          classes={classes}
          comportements={comportements}
          teacherMode={scope === "mine"}
          initialGenreId={filterGenre !== ALL ? filterGenre : undefined}
          initialClasseId={filterClasse !== ALL ? filterClasse : undefined}
          onClose={() => setFormOpen(false)}
          onSaved={load}
        />
      )}

      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div className="relative flex-1 overflow-hidden bg-white">
            <Tooltip
              content="Fermer l’aperçu"
              position="left"
              wrapperClassName="absolute inline-flex top-1 right-1 z-10"
            >
              <button
                type="button"
                onClick={() => {
                  setPdfModalOpen(false);
                  setPdfUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return null;
                  });
                }}
                aria-label="Fermer l’aperçu"
                className="rounded bg-black/60 text-red-500 hover:bg-black/80 w-5 h-5 flex items-center justify-center cursor-pointer"
              >
                X
              </button>
            </Tooltip>
            {pdfUrl && (
              <iframe
                src={pdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation Élèves"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Carte élève
// ---------------------------------------------------------------------------
function EleveCard({
  eleve,
  comportements,
  onEdit,
  onDelete,
  enseignantInfo,
  calendrier,
}: {
  eleve: Eleve;
  comportements?: Comportement[];
  onEdit?: () => void;
  onDelete?: () => void;
  enseignantInfo: {
    nom?: string;
    prenom?: string;
    matiere?: { label?: string } | null;
    sessionLabel?: string | null;
  } | null;
  calendrier: {
    periodes: { code: string; nom: string; debut: string; fin: string }[];
  } | null;
}) {
  const [obsOpen, setObsOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [presenceModalOpen, setPresenceModalOpen] = useState(false);
  const [selectedPeriode, setSelectedPeriode] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [notesSelectedPeriode, setNotesSelectedPeriode] = useState<
    string | null
  >(null);
  const notesPeriodeInitialisee = useRef(false);
  const periodeCourante = periodeDeDate(new Date(), calendrier);

  const handleExportNotesPdf = async () => {
    if (!notesPeriodeInitialisee.current) {
      if (notesSelectedPeriode) {
        notesPeriodeInitialisee.current = true;
      } else {
        const periode = calendrier?.periodes.find(
          (item) =>
            Number(item.code.replace(/[^0-9]/g, "")) === periodeCourante,
        );
        if (periode) {
          setNotesSelectedPeriode(periode.code);
          notesPeriodeInitialisee.current = true;
        }
      }
    }
    setNotesModalOpen(true);
  };

  const handleNotesAfficher = async () => {
    setExportingPdf(true);
    try {
      const params = new URLSearchParams();
      if (notesSelectedPeriode && calendrier) {
        const periode = calendrier.periodes.find(
          (p) => p.code === notesSelectedPeriode,
        );
        if (periode) {
          params.set("periode", notesSelectedPeriode);
        }
      }
      const qs = params.toString();
      const notesRes = await fetch(
        `/api/eleves/${eleve.id}/notes?all=true${qs ? `&${qs}` : ""}`,
        { credentials: "include" },
      );
      if (!notesRes.ok) throw new Error("Erreur chargement des notes");
      const notesData = await notesRes.json();
      const notesForPdf = Array.isArray(notesData) ? notesData : [];

      if (!notesForPdf.length) {
        toast.info("Aucune note à afficher pour cet élève.");
        setNotesModalOpen(false);
        return;
      }

      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const doc = new jsPDF("p", "mm", "a4");

      const eleveNomNotes =
        `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`.trim();
      const classeLabelNotes = eleve.classe?.label ?? "";
      const pdfNotesTitle = `Relevé de notes - ${eleveNomNotes}${classeLabelNotes ? ` (${classeLabelNotes})` : ""}`;

      doc.setProperties({
        title: pdfNotesTitle,
        subject: "Relevé de notes",
        author: "HMS",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;

      try {
        const logoRes = await fetch("/uploads/logos/logo-memo.png");
        if (logoRes.ok) {
          const logoBlob = await logoRes.blob();
          const logoUrl = URL.createObjectURL(logoBlob);
          doc.addImage(logoUrl, "PNG", margin, 8, 18, 18);
          URL.revokeObjectURL(logoUrl);
        }
      } catch (logoError) {
        console.error("[PDF] logo error:", logoError);
      }

      doc.setFontSize(8);
      doc.text("COLLEGE PRIVE", margin + 22, 11);
      doc.text("HOUSSEN MEMORIAL SCHOOL", margin + 22, 15);
      doc.text("B.P 284 - TEL 034 77 401 49", margin + 22, 19);

      doc.setFontSize(12);
      doc.text("LISTE DES NOTES", pageWidth / 2, 25, { align: "center" });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 26, pageWidth - margin, 26);

      const eleveNom =
        `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`.trim();
      const classeLabel = eleve.classe?.label ?? "";
      const schoolYear = enseignantInfo?.sessionLabel ?? "";

      let currentY = 30;
      if (eleveNom) {
        doc.setFontSize(9);
        doc.text(`ÉLÈVE : ${eleveNom}`, margin + 22, currentY);
        currentY += 4;
      }
      if (eleve.numero) {
        doc.setFontSize(9);
        doc.text(`NUMERO : ${eleve.numero}`, margin + 22, currentY);
        currentY += 4;
      }
      if (classeLabel) {
        doc.text(`CLASSE : ${classeLabel}`, margin + 22, currentY);
        currentY += 4;
      }
      const enseignantNom =
        [enseignantInfo?.prenom, enseignantInfo?.nom]
          .filter(Boolean)
          .join(" ") || "";
      if (enseignantNom) {
        doc.setFontSize(9);
        doc.text(`ENSEIGNANT : ${enseignantNom}`, margin + 22, currentY);
        currentY += 4;
      }
      if (schoolYear) {
        doc.text(`ANNEE SCOLAIRE : ${schoolYear}`, margin + 22, currentY);
        currentY += 4;
      }
      if (notesSelectedPeriode && calendrier) {
        const periode = calendrier.periodes.find(
          (p) => p.code === notesSelectedPeriode,
        );
        if (periode) {
          doc.setFontSize(9);
          doc.text(
            `PÉRIODE : ${periode.code} â€” ${periode.nom}`,
            margin + 22,
            currentY,
          );
          currentY += 4;
        }
      }
      const noteSum = notesForPdf.reduce((acc, n) => acc + (n.valeur ?? 0), 0);
      const noteCount = notesForPdf.filter(
        (n) => n.valeur !== null && n.valeur !== undefined,
      ).length;
      const grandAvg = noteCount > 0 ? (noteSum / noteCount).toFixed(2) : "-";
      let mention: string;
      let mentionColor: [number, number, number];
      if (grandAvg === "-") {
        mention = "Non évalué";
        mentionColor = [156, 163, 175];
      } else if (Number(grandAvg) < 5) {
        mention = "MEDIOCRE";
        mentionColor = [160, 80, 40];
      } else if (Number(grandAvg) < 10) {
        mention = "PASSABLE";
        mentionColor = [220, 160, 0];
      } else if (Number(grandAvg) < 12) {
        mention = "MOYENNE";
        mentionColor = [220, 200, 0];
      } else if (Number(grandAvg) < 15) {
        mention = "BIEN";
        mentionColor = [80, 180, 80];
      } else {
        mention = "TRES BIEN";
        mentionColor = [0, 120, 120];
      }
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      doc.text("Mention : ", margin + 22, currentY);
      doc.setTextColor(mentionColor[0], mentionColor[1], mentionColor[2]);
      doc.text(mention, margin + 22 + doc.getTextWidth("Mention : "), currentY);
      currentY += 4;
      const tableStartY = currentY + 1;

      // Grouper par type : Exercice, Exposé/TP, Quiz, Examen
      const typeOrder = ["Exercice", "Exposé/TP", "Quiz", "Examen"];
      const grouped: Record<string, Array<{ valeur: number; date: string }>> = {
        Exercice: [],
        "Exposé/TP": [],
        Quiz: [],
        Examen: [],
      };

      for (const note of notesForPdf) {
        const typeLabel = note.typeNoteLabel || "-";
        const valeur =
          note.valeur !== null && note.valeur !== undefined
            ? Number(note.valeur)
            : null;
        const dateStr = note.date
          ? new Date(note.date).toLocaleDateString("fr-FR")
          : "-";
        if (valeur !== null) {
          // Exposé/TP : ne garder que si l'élève est dans le champ numeros
          if (typeLabel === "Exposé/TP") {
            const numeros = Array.isArray(note.numeros)
              ? note.numeros.map((v: unknown) => String(v))
              : [];
            if (!numeros.includes(eleve.id)) continue;
          }
          const key = typeOrder.includes(typeLabel) ? typeLabel : "-";
          if (grouped[key]) {
            grouped[key].push({ valeur, date: dateStr });
          } else {
            grouped[key] = [{ valeur, date: dateStr }];
          }
        }
      }

      const rows: Array<[string, string, string, string, string]> = [];
      let totalSum = 0;
      let totalCount = 0;

      for (const type of typeOrder) {
        const items = grouped[type];
        const typeSum = items.reduce((acc, it) => acc + it.valeur, 0);
        const typeAvg =
          items.length > 0 ? (typeSum / items.length).toFixed(2) : "-";
        rows.push([
          type,
          items.length > 0 ? items.map((it) => it.date).join(", ") : "-",
          typeSum.toString(),
          typeAvg,
          "",
        ]);
        totalSum += typeSum;
        totalCount += items.length;
      }

      const footerRow = [
        "",
        "",
        `Total : ${totalSum}`,
        `Moyenne : ${grandAvg}`,
        "",
      ];

      autoTable(doc, {
        startY: tableStartY,
        head: [["Type", "Période", "Note", "Somme", "Moyenne par Périodes"]],
        body: [...rows, footerRow],
        styles: { fontSize: 8, overflow: "linebreak" },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          0: { cellWidth: 30 },
          1: { cellWidth: 30 },
          2: { cellWidth: 32, halign: "right" },
          3: { cellWidth: 32, halign: "right" },
          4: { cellWidth: 57, halign: "right" },
        },
        didDrawCell: (data) => {
          // Header cells : texte à droite pour Note, Somme, Moyenne par Périodes
          if (data.section === "head" && data.column.index >= 2) {
            data.cell.styles.halign = "right";
          }
          // Pied de tableau : texte en gras
          if (data.section === "body" && data.row.index === rows.length) {
            data.cell.styles.textColor = [0, 0, 0];
            data.cell.styles.fontSize = 8;
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.fillColor = [230, 230, 230];
            // Colonne "Total" en bleu ciel
            if (data.column.index === 2) {
              data.cell.styles.textColor = [135, 206, 235];
            }
            // Colonne "Moyenne" en violet clair
            if (data.column.index === 3) {
              data.cell.styles.textColor = [200, 160, 255];
            }
          }
        },
      });

      const totalPages =
        (doc.internal as any).getNumberOfPages?.() ||
        doc.internal.pages?.length ||
        1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        if (i > 1) {
          doc.text("Suite", pageWidth / 2, 10, { align: "center" });
        }
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i}/${totalPages}`, margin, pageHeight - 10, {
          align: "left",
        });
        if (totalPages > 1 && i < totalPages) {
          doc.text("A suivre", pageWidth / 2, pageHeight - 10, {
            align: "center",
          });
        }
        doc.setFontSize(7);
        doc.setTextColor(180, 180, 180);
        (doc as any).setFontStyle?.("italic") ??
          doc.setFont("helvetica", "italic");
        doc.text(
          `Andlys's Creations - ${new Date().getFullYear()}`,
          pageWidth + 22,
          pageHeight - 4,
          { align: "right", angle: 90 },
        );
        (doc as any).setFontStyle?.("normal") ??
          doc.setFont("helvetica", "normal");
      }

      const blob = doc.output("blob");
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
      setPdfModalOpen(true);
      setNotesModalOpen(false);
    } catch (e) {
      console.error("[PDF] export error:", e);
      toast.error("Erreur lors de la génération du PDF.");
    } finally {
      setExportingPdf(false);
      setNotesModalOpen(false);
    }
  };

  const handleExportPresencePdf = async () => {
    setPresenceModalOpen(true);
  };

  const handleExportRecapPdf = async () => {
    setExportingPdf(true);
    try {
      const [notesRes, presencesRes] = await Promise.all([
        fetch(`/api/eleves/${eleve.id}/notes?all=true`, {
          credentials: "include",
        }),
        fetch(`/api/eleves/${eleve.id}/presences`, { credentials: "include" }),
      ]);

      if (!notesRes.ok || !presencesRes.ok) {
        throw new Error("Impossible de charger les notes et les présences.");
      }

      const [notesData, presencesData] = await Promise.all([
        notesRes.json(),
        presencesRes.json(),
      ]);
      const notes = (Array.isArray(notesData) ? notesData : []) as Array<
        Record<string, any>
      >;
      const presences = (
        Array.isArray(presencesData) ? presencesData : []
      ) as Array<Record<string, any>>;
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;
      const right = pageWidth - margin;
      const nom = `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`.trim();
      const classe = eleve.classe?.label || "-";
      const annee = enseignantInfo?.sessionLabel || "-";
      const enseignant =
        [enseignantInfo?.prenom, enseignantInfo?.nom]
          .filter(Boolean)
          .join(" ") || "-";
      const matiere = enseignantInfo?.matiere?.label || "-";
      const dateFr = (value: unknown) => {
        if (!value) return "-";
        const d = new Date(String(value));
        return Number.isNaN(d.getTime())
          ? String(value)
          : d.toLocaleDateString("fr-FR");
      };
      const safeText = (value: unknown) => {
        if (value === null || value === undefined || value === "") return "-";
        return String(value);
      };
      const noteType = (n: Record<string, any>) => {
        const raw = String(
          n.typeNoteLabel ?? n.typeNote ?? n.type ?? "",
        ).toLowerCase();
        if (raw.includes("expos") || raw.includes("tp")) return "Exposé / TP";
        if (raw.includes("quiz")) return "Quiz";
        if (raw.includes("exam")) return "Examen";
        if (raw.includes("exo") || raw.includes("exercice")) return "Exercice";
        return "Autre";
      };
      const noteValue = (n: Record<string, any>): number | null => {
        const value =
          n.valeur ?? n.note ?? n.nExo ?? n.nET ?? n.nQuiz ?? n.nExam;
        if (value === null || value === undefined || value === "") return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : null;
      };
      const validNotes = notes
        .filter((n) => noteValue(n) !== null)
        .filter((n) => {
          if (noteType(n) !== "Exposé / TP") return true;
          let numeros: unknown = n.numeros;
          if (typeof numeros === "string") {
            try {
              numeros = JSON.parse(numeros);
            } catch {
              numeros = [];
            }
          }
          return (
            !Array.isArray(numeros) ||
            numeros.length === 0 ||
            numeros.map(String).includes(String(eleve.id)) ||
            numeros.map(String).includes(String(eleve.numero ?? ""))
          );
        });
      const sum = validNotes.reduce((acc, n) => acc + (noteValue(n) ?? 0), 0);
      const average = validNotes.length ? sum / validNotes.length : null;
      const counts = presences.reduce((acc: Record<string, number>, p) => {
        const key = String(p.statut ?? "INCONNU").toUpperCase();
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {});
      const activityTypes = ["Exercice", "Exposé / TP", "Quiz", "Examen"];
      const activityCounts = activityTypes.map((type) => ({
        type,
        total: validNotes.filter((n) => noteType(n) === type).length,
        moyenne: (() => {
          const values = validNotes
            .filter((n) => noteType(n) === type)
            .map((n) => noteValue(n) as number);
          return values.length
            ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(2)
            : "-";
        })(),
      }));

      doc.setProperties({
        title: `Récapitulatif scolaire - ${nom}`,
        subject: "Bilan individuel de l'élève",
        author: "Houssen Memorial School",
      });

      // En-tête de l'établissement
      try {
        const logoRes = await fetch("/uploads/logos/logo-memo.png");
        if (logoRes.ok) {
          const blob = await logoRes.blob();
          const dataUrl = await new Promise<string | null>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () =>
              resolve(typeof reader.result === "string" ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
          if (dataUrl) doc.addImage(dataUrl, "PNG", margin, 8, 17, 17);
        }
      } catch {
        // Le logo est facultatif : le rapport doit rester générable sans lui.
      }
      doc.setTextColor(30, 41, 59);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.text("COLLÈGE PRIVÉ", margin + 22, 11);
      doc.setFontSize(10);
      doc.text("HOUSSEN MEMORIAL SCHOOL", margin + 22, 16);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text("B.P 284 - Tél. 034 77 401 49", margin + 22, 21);
      doc.setDrawColor(148, 163, 184);
      doc.line(margin, 29, right, 29);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.text("BILAN SCOLAIRE INDIVIDUEL", pageWidth / 2, 37, {
        align: "center",
      });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Document généré le ${new Date().toLocaleDateString("fr-FR")}`,
        pageWidth / 2,
        42,
        { align: "center" },
      );

      // Photo de l'élève
      try {
        const photoRes = await fetch(
          eleve.photo || badgeForGen(eleve.genre?.gen),
        );
        if (photoRes.ok) {
          const photoBlob = await photoRes.blob();
          const photoDataUrl = await new Promise<string | null>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () =>
              resolve(typeof reader.result === "string" ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(photoBlob);
          });
          if (photoDataUrl) {
            const format = photoDataUrl.startsWith("data:image/png")
              ? "PNG"
              : "JPEG";
            doc.addImage(photoDataUrl, format, pageWidth / 2 - 10, 46, 20, 20);
          }
        }
      } catch {
        // photo facultative
      }

      let y = 72;
      const section = (title: string) => {
        if (y > pageHeight - 28) {
          doc.addPage();
          y = 18;
        }
        doc.setFillColor(30, 41, 59);
        doc.roundedRect(margin, y, pageWidth - margin * 2, 7, 1.5, 1.5, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text(title.toUpperCase(), margin + 3, y + 4.8);
        doc.setTextColor(30, 41, 59);
        y += 11;
      };
      const table = (
        head: string[][],
        body: (string | number)[][],
        widths?: Record<number, any>,
      ) => {
        autoTable(doc, {
          startY: y,
          head,
          body: body.length
            ? body
            : [
                [
                  "Aucune donnée enregistrée.",
                  ...Array(Math.max(0, head[0].length - 1)).fill(""),
                ],
              ],
          theme: "grid",
          margin: { left: margin, right: margin, bottom: 16 },
          styles: {
            font: "helvetica",
            fontSize: 7.5,
            cellPadding: 2.2,
            overflow: "linebreak",
            textColor: [51, 65, 85],
          },
          headStyles: {
            fillColor: [226, 232, 240],
            textColor: [30, 41, 59],
            fontStyle: "bold",
          },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: widths,
          didDrawPage: () => {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7);
            doc.setTextColor(148, 163, 184);
            const totalPages = (doc.internal as any).getNumberOfPages?.() || 1;
            const currentPage = (doc.internal as any).getCurrentPage?.() || 1;
            doc.text(
              `Page ${currentPage}/${totalPages}`,
              margin,
              pageHeight - 7,
            );
          },
        });
        y = ((doc as any).lastAutoTable?.finalY ?? y) + 5;
      };

      section("1. Informations de l'élève");
      table(
        [["Champ", "Informations"]],
        [
          ["Nom et prénoms", nom],
          ["Numéro / matricule", safeText(eleve.numero)],
          ["Classe", classe],
          ["Genre", safeText(eleve.genre?.label)],
          ["Date de naissance", dateFr(eleve.dob)],
          [
            "Contact",
            safeText(eleve.contact ? formatPhoneNumber(eleve.contact) : null),
          ],
          ["Domicile", safeText(eleve.domic)],
          ["Année scolaire", annee],
          ["Enseignant / matière", `${enseignant} â€” ${matiere}`],
          [
            "Comportement",
            safeText(
              comportements?.find((c) => c.id === eleve.libeleComporte)
                ?.titre ?? eleve.libeleComporte,
            ),
          ],
          ["Observations", safeText(eleve.obs)],
        ],
        { 0: { cellWidth: 48, fontStyle: "bold" }, 1: { cellWidth: 120 } },
      );

      section("2. Synthèse générale");
      table(
        [["Indicateur", "Résultat", "Détail"]],
        [
          [
            "Notes prises en compte",
            validNotes.length,
            "Notes chiffrées enregistrées pour cet élève",
          ],
          [
            "Moyenne des notes",
            average === null ? "-" : average.toFixed(2),
            average === null
              ? "Aucune note disponible"
              : average >= 10
                ? "Moyenne â‰¥ 10"
                : "Moyenne < 10",
          ],
          ["Présences", counts.PRESENT || 0, "Statut PRESENT"],
          ["Absences", counts.ABSENT || 0, "Statut ABSENT"],
          ["Retards", counts.RETARD || 0, "Statut RETARD"],
          ["Absences excusées", counts.EXCUSE || 0, "Statut EXCUSE"],
        ],
        {
          0: { cellWidth: 55 },
          1: { cellWidth: 28, halign: "center" },
          2: { cellWidth: 85 },
        },
      );

      section("3. Résultats par type d'activité");
      table(
        [["Activité", "Nombre de notes", "Moyenne"]],
        activityCounts.map((item) => [item.type, item.total, item.moyenne]),
        {
          0: { cellWidth: 75 },
          1: { cellWidth: 45, halign: "center" },
          2: { cellWidth: 48, halign: "right" },
        },
      );

      section("4. Détail des notes et activités évaluées");
      const noteRows = validNotes
        .slice()
        .sort(
          (a, b) =>
            new Date(String(a.date ?? a.createdAt ?? 0)).getTime() -
            new Date(String(b.date ?? b.createdAt ?? 0)).getTime(),
        )
        .map((n) => [
          dateFr(n.date ?? n.createdAt),
          noteType(n),
          safeText(
            n.titre ??
              n.titreExercice ??
              n.exerciceTitre ??
              n.quizTitre ??
              n.examenTitre ??
              n.label ??
              n.nom,
          ),
          String(noteValue(n) ?? "-"),
          safeText(n.periode ? `P${n.periode}` : n.periodeCode),
        ]);
      table(
        [["Date", "Type", "Sujet / activité", "Note", "Période"]],
        noteRows,
        {
          0: { cellWidth: 25 },
          1: { cellWidth: 27 },
          2: { cellWidth: 78 },
          3: { cellWidth: 18, halign: "right" },
          4: { cellWidth: 20 },
        },
      );

      section("5. Historique des présences");
      const statusLabel: Record<string, string> = {
        PRESENT: "Présent",
        ABSENT: "Absent",
        RETARD: "En retard",
        EXCUSE: "Excusé",
      };
      const presenceRows = presences
        .slice()
        .sort(
          (a, b) =>
            new Date(String(a.date ?? 0)).getTime() -
            new Date(String(b.date ?? 0)).getTime(),
        )
        .map((p) => [
          dateFr(p.date),
          statusLabel[String(p.statut ?? "").toUpperCase()] ??
            safeText(p.statut),
          safeText(p.remarque),
        ]);
      table([["Date", "Statut", "Remarque"]], presenceRows, {
        0: { cellWidth: 35 },
        1: { cellWidth: 42 },
        2: { cellWidth: 91 },
      });

      // Les tableaux de réponses brutes ne sont pas exposés par les deux API appelées
      // ici : le PDF détaille donc les activités présentes dans les notes et ne prétend
      // pas compter les tentatives non notées.
      if (y > pageHeight - 35) {
        doc.addPage();
        y = 18;
      }
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      const noteInfo =
        "Note : les activités listées dans le détail correspondent aux évaluations présentes dans le relevé de notes. Les tentatives non notées ne peuvent pas être confirmées par les données chargées dans cet écran.";
      const noteLines = doc.splitTextToSize(noteInfo, pageWidth - margin * 2);
      doc.text(noteLines, margin, y + 2);

      const totalPages = (doc.internal as any).getNumberOfPages?.() || 1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text(`Récap_Elève-${annee}`, right, pageHeight - 7, {
          align: "right",
        });
        if (i > 1) {
          doc.text("Suite", pageWidth / 2, 10, { align: "center" });
        }
        if (i < totalPages) {
          doc.text("A suivre", pageWidth / 2, pageHeight - 7, {
            align: "center",
          });
        }
        doc.setFontSize(7);
        doc.setTextColor(180, 180, 180);
        (doc as any).setFontStyle?.("italic") ??
          doc.setFont("helvetica", "italic");
        doc.text(
          `Andlys's Creations - ${new Date().getFullYear()}`,
          pageWidth + 22,
          pageHeight - 4,
          { align: "right", angle: 90 },
        );
        (doc as any).setFontStyle?.("normal") ??
          doc.setFont("helvetica", "normal");
      }

      const url = URL.createObjectURL(doc.output("blob"));
      setPdfUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return url;
      });
      setPdfModalOpen(true);
    } catch (error) {
      console.error("[PDF] recap error:", error);
      toast.error("Erreur lors de la génération du récapitulatif.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePresenceAfficher = async () => {
    setExportingPdf(true);
    try {
      const params = new URLSearchParams();
      if (selectedDate) {
        params.set("dateFrom", selectedDate);
        params.set("dateTo", selectedDate);
      } else if (selectedPeriode && calendrier) {
        const periode = calendrier.periodes.find(
          (p) => p.code === selectedPeriode,
        );
        if (periode) {
          params.set("dateFrom", periode.debut);
          params.set("dateTo", periode.fin);
        }
      }
      const qs = params.toString();
      const presencesRes = await fetch(
        `/api/eleves/${eleve.id}/presences${qs ? `?${qs}` : ""}`,
        { credentials: "include" },
      );
      if (!presencesRes.ok) throw new Error("Erreur chargement présences");
      const presences = await presencesRes.json();

      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const doc = new jsPDF("p", "mm", "a4");

      const eleveNomPres =
        `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`.trim();
      const classeLabelPres = eleve.classe?.label ?? "";
      const pdfPresTitle = `Statut de présence - ${eleveNomPres}${classeLabelPres ? ` (${classeLabelPres})` : ""}`;

      doc.setProperties({
        title: pdfPresTitle,
        subject: "Statut de présence",
        author: "HMS",
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;

      try {
        const logoRes = await fetch("/uploads/logos/logo-memo.png");
        if (logoRes.ok) {
          const logoBlob = await logoRes.blob();
          const logoUrl = URL.createObjectURL(logoBlob);
          doc.addImage(logoUrl, "PNG", margin, 8, 18, 18);
          URL.revokeObjectURL(logoUrl);
        }
      } catch (logoError) {
        console.error("[PDF] logo error:", logoError);
      }

      doc.setFontSize(8);
      doc.text("COLLEGE PRIVE", margin + 22, 11);
      doc.text("HOUSSEN MEMORIAL SCHOOL", margin + 22, 15);
      doc.text("B.P 284 - TEL 034 77 401 49", margin + 22, 19);

      doc.setFontSize(12);
      doc.text("STATUT DE PRÉSENCE", pageWidth / 2, 25, { align: "center" });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 26, pageWidth - margin, 26);

      const eleveNom =
        `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`.trim();
      const classeLabel = eleve.classe?.label ?? "";
      const schoolYear = enseignantInfo?.sessionLabel ?? "";

      let currentY = 30;
      if (eleveNom) {
        doc.setFontSize(9);
        doc.text(`ÉLÈVE : ${eleveNom}`, margin + 22, currentY);
        currentY += 4;
      }
      if (eleve.numero) {
        doc.setFontSize(9);
        doc.text(`NUMERO : ${eleve.numero}`, margin + 22, currentY);
        currentY += 4;
      }
      if (classeLabel) {
        doc.text(`CLASSE : ${classeLabel}`, margin + 22, currentY);
        currentY += 4;
      }
      if (schoolYear) {
        doc.text(`ANNEE SCOLAIRE : ${schoolYear}`, margin + 22, currentY);
        currentY += 4;
      }
      if (selectedPeriode && calendrier) {
        const periode = calendrier.periodes.find(
          (p) => p.code === selectedPeriode,
        );
        if (periode) {
          const moisMap: Record<string, string> = {
            P1: "Septembre",
            P2: "Octobre",
            P3: "Novembre",
            P4: "Décembre",
            P5: "Janvier",
          };
          const moisNom = moisMap[periode.code] || periode.nom;
          doc.setFontSize(9);
          doc.text(`MOIS : ${moisNom}`, margin + 22, currentY);
          currentY += 4;
          doc.text(
            `Présences: 0 | Absences: 0 | Retards: 0 | Excuses: 0`,
            margin + 22,
            currentY,
          );
          currentY += 4;
        }
      }

      const tableStartY = currentY + 1;

      const statutLabel = (s: string) => {
        const map: Record<string, string> = {
          PRESENT: "Présent",
          ABSENT: "Absent",
          RETARD: "Retard",
          EXCUSE: "Excuse",
        };
        return map[s] || s;
      };

      const presenceRows = Array.isArray(presences) ? presences : [];
      const counts = presenceRows.reduce(
        (acc: Record<string, number>, p: any) => {
          const key = p.statut || "UNKNOWN";
          acc[key] = (acc[key] || 0) + 1;
          return acc;
        },
        {},
      );

      const rows = presenceRows.map((p: any) => [
        new Date(p.date).toLocaleDateString("fr-FR"),
        statutLabel(p.statut),
        p.remarque || "-",
      ]);

      const summaryRow = [
        `Présences: ${counts.PRESENT || 0} | Absences: ${counts.ABSENT || 0} | Retards: ${counts.RETARD || 0} | Excuses: ${counts.EXCUSE || 0}`,
      ];

      autoTable(doc, {
        startY: tableStartY,
        head: [["Date", "Statut", "Remarque"]],
        body: [...rows],
        styles: { fontSize: 8, overflow: "linebreak" },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          0: { cellWidth: 50 },
          1: { cellWidth: 50 },
          2: { cellWidth: 82 },
        },
        didParseCell: (data) => {
          if (data.section === "body" && data.row.index === rows.length) {
            data.cell.styles.textColor = [0, 0, 0];
            data.cell.styles.fontSize = 8;
            data.cell.styles.fontStyle = "bold";
          }
        },
      });

      const totalPages =
        (doc.internal as any).getNumberOfPages?.() ||
        doc.internal.pages?.length ||
        1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        if (i > 1) {
          doc.text("Suite", pageWidth / 2, 10, { align: "center" });
        }
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i}/${totalPages}`, margin, pageHeight - 10, {
          align: "left",
        });
        if (totalPages > 1 && i < totalPages) {
          doc.text("A suivre", pageWidth / 2, pageHeight - 10, {
            align: "center",
          });
        }
        doc.setFontSize(7);
        doc.setTextColor(180, 180, 180);
        (doc as any).setFontStyle?.("italic") ??
          doc.setFont("helvetica", "italic");
        doc.text(
          `Andlys's Creations - ${new Date().getFullYear()}`,
          pageWidth + 22,
          pageHeight - 4,
          { align: "right", angle: 90 },
        );
        (doc as any).setFontStyle?.("normal") ??
          doc.setFont("helvetica", "normal");
      }

      const blob = doc.output("blob");
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
      setPdfModalOpen(true);
      setPresenceModalOpen(false);
    } catch (e) {
      console.error("[PDF] export error:", e);
      toast.error("Erreur lors de la génération du PDF.");
    } finally {
      setExportingPdf(false);
      setPresenceModalOpen(false);
    }
  };

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={badgeForEleve(eleve)}
          alt={`${eleve.firstname} ${eleve.lastname}`}
          className="h-18 w-18 shrink-0 rounded-xl border border-slate-700 object-cover"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-white">
            <div>{eleve.lastname}</div>
            <div className="font-normal text-slate-300">{eleve.firstname}</div>
          </h3>
          <div className="mt-1 flex gap-1.5">
            {eleve.genre && (
              <Badge variant={genreVariant(eleve.genre.gen)}>
                {eleve.genre.label}
              </Badge>
            )}
            {eleve.classe && (
              <Badge
                variant="outline"
                className={getClasseBadgeClass(eleve.classe.label)}
              >
                {eleve.classe.label}
              </Badge>
            )}
            <Badge
              variant="success"
              className="cursor-pointer"
              onClick={() => eleve.obs && setObsOpen(true)}
            >
              Projet
            </Badge>
          </div>
        </div>
        {(onEdit || onDelete) && (
          <RowActions
            actions={[
              ...(onEdit ? [{ label: "Modifier", onClick: onEdit }] : []),
              ...(onDelete
                ? [{ label: "Supprimer", onClick: onDelete, destructive: true }]
                : []),
              {
                label: "Notes",
                onClick: () => void handleExportNotesPdf(),
                icon: <FileText className="h-4 w-4 text-red-400" />,
              },
              {
                label: "Présence",
                onClick: () => void handleExportPresencePdf(),
                icon: <CheckCircle className="h-4 w-4 text-emerald-400" />,
              },
              {
                label: "Récap",
                onClick: () => void handleExportRecapPdf(),
                icon: <ClipboardList className="h-4 w-4 text-purple-400" />,
              },
            ]}
          />
        )}
      </div>

      <div className="mt-3 space-y-1 border-t border-slate-800 pt-3 text-[11px] text-slate-400">
        <InfoRow icon={<Hash className="h-3.5 w-3.5 text-cyan-400" />} text={eleve.numero} />
        <InfoRow icon={<Cake className="h-3.5 w-3.5 text-pink-400" />} text={eleve.dob} />

        <InfoRow
          icon={<Phone className="h-3.5 w-3.5 text-green-400" />}
          text={formatPhoneNumber(
            !eleve.contact ? "0000000000" : eleve.contact,
          )}
        />

        <InfoRow icon={<MapPin className="h-3.5 w-3.5 text-orange-400" />} text={eleve.domic} />
        {!eleve.dob && !eleve.numero && !eleve.contact && !eleve.domic && (
          <span className="text-slate-600">
            Aucune information complémentaire
          </span>
        )}
      </div>

      <Dialog open={obsOpen} onOpenChange={setObsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Observation â€” {eleve.firstname} {eleve.lastname}
            </DialogTitle>
            <DialogDescription>
              Projet et remarques dédiés à l'élève.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] overflow-y-auto text-sm text-slate-300 whitespace-pre-wrap">
            {eleve.obs || "Aucune observation enregistrée."}
          </div>
        </DialogContent>
      </Dialog>

      {pdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div className="relative flex-1 overflow-hidden bg-white">
            <Tooltip
              content="Fermer l’aperçu"
              position="left"
              wrapperClassName="absolute inline-flex top-1 right-1 z-10"
            >
              <button
                type="button"
                onClick={() => {
                  setPdfModalOpen(false);
                  setPdfUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return null;
                  });
                }}
                aria-label="Fermer l’aperçu"
                className="rounded bg-black/60 text-red-500 hover:bg-black/80 w-5 h-5 flex items-center justify-center cursor-pointer"
              >
                X
              </button>
            </Tooltip>
            {pdfUrl && (
              <iframe
                src={pdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation Élève"
              />
            )}
          </div>
        </div>
      )}

      {presenceModalOpen && (
        <Dialog open onOpenChange={setPresenceModalOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                Présences â€” {eleve.firstname} {eleve.lastname}
              </DialogTitle>
              <DialogDescription>
                {eleve.numero ? `Numéro : ${eleve.numero}` : ""} |{" "}
                {eleve.classe?.label ? `Classe : ${eleve.classe.label}` : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 p-4">
              <div>
                <Label htmlFor="presence-mois-select">Mois</Label>
                <Select
                  value={selectedPeriode ?? ""}
                  onValueChange={(v) => {
                    setSelectedPeriode(v === "" ? null : v);
                    if (v !== "") setSelectedDate(null);
                  }}
                >
                  <SelectTrigger
                    id="presence-mois-select"
                    className="w-full"
                    disabled={!!selectedDate}
                  >
                    <SelectValue placeholder="Tous les mois" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Tous les mois</SelectItem>
                    {[
                      { code: "P1", nom: "Septembre" },
                      { code: "P2", nom: "Octobre" },
                      { code: "P3", nom: "Novembre" },
                      { code: "P4", nom: "Décembre" },
                      { code: "P5", nom: "Janvier" },
                      { code: "P6", nom: "Février" },
                      { code: "P7", nom: "Mars" },
                      { code: "P8", nom: "Avril" },
                      { code: "P9", nom: "Mai" },
                      { code: "P10", nom: "Juin" },
                    ].map((m) => (
                      <SelectItem key={m.code} value={m.code}>
                        {m.nom}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="presence-date-input">Date</Label>
                <Input
                  id="presence-date-input"
                  type="date"
                  value={selectedDate ?? ""}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    setSelectedDate(e.target.value || null);
                    if (e.target.value) setSelectedPeriode(null);
                  }}
                  disabled={!!selectedPeriode}
                />
              </div>
              <div className="flex justify-between items-center">
                <Tooltip content="Rafraîchir">
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => {
                      setSelectedPeriode(null);
                      setSelectedDate(null);
                    }}
                    aria-label="Rafraîchir"
                  >
                    <RefreshCw className="h-4 w-4 text-yellow-400" />
                  </Button>
                </Tooltip>
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    onClick={() => setPresenceModalOpen(false)}
                  >
                    Annuler
                  </Button>
                  <Button
                    onClick={handlePresenceAfficher}
                    disabled={
                      (!selectedDate && !selectedPeriode) || exportingPdf
                    }
                  >
                    {exportingPdf ? "Chargementâ€¦" : "Afficher"}
                  </Button>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {notesModalOpen && (
        <Dialog open onOpenChange={setNotesModalOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                Relevé de notes â€” {eleve.firstname} {eleve.lastname}
              </DialogTitle>
              <DialogDescription>
                Sélectionnez une période pour filtrer, ou laissez vide pour tout
                afficher.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 p-4">
              <div>
                <Label htmlFor="notes-periode-select">Période</Label>
                <Select
                  value={notesSelectedPeriode ?? ""}
                  onValueChange={(v) =>
                    setNotesSelectedPeriode(v === "" ? null : v)
                  }
                >
                  <SelectTrigger id="notes-periode-select" className="w-full">
                    <SelectValue placeholder="Toutes les périodes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Toutes les périodes</SelectItem>
                    {calendrier?.periodes.map((p) => (
                      <SelectItem key={p.code} value={p.code}>
                        {p.code} â€” {p.nom}
                        <span className="text-red-600">
                          {Number(p.code.replace(/\D/g, "")) === periodeCourante
                            ? " *"
                            : ""}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-3 justify-end">
                <Button
                  variant="outline"
                  onClick={() => setNotesModalOpen(false)}
                >
                  Annuler
                </Button>
                <Button onClick={handleNotesAfficher} disabled={exportingPdf}>
                  {exportingPdf ? "Chargementâ€¦" : "Afficher"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function InfoRow({ icon, text }: { icon: React.ReactNode; text: string | null }) {
  return (
    <div className="flex items-center gap-1.5 truncate">
      <span>{icon}</span>
      <span className="truncate">{text}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// État vide
// ---------------------------------------------------------------------------
function Empty({ icon, msg }: { icon: React.ReactNode; msg: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center">
      <div className="text-3xl">{icon}</div>
      <p className="mt-2 text-sm text-slate-400">{msg}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dialog de création / édition (avec upload photo)
// ---------------------------------------------------------------------------
function EleveFormDialog({
  eleve,
  genres,
  classes,
  comportements,
  teacherMode = false,
  initialGenreId,
  initialClasseId,
  onClose,
  onSaved,
}: {
  eleve: Eleve | null;
  genres: Genre[];
  classes: ClasseSimple[];
  comportements: Comportement[];
  teacherMode?: boolean;
  initialGenreId?: string;
  initialClasseId?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [firstname, setFirstname] = useState(eleve?.firstname ?? "");
  const [lastname, setLastname] = useState(eleve?.lastname ?? "");
  const [genreId, setGenreId] = useState(
    eleve?.genreId ?? initialGenreId ?? NONE,
  );
  const [classeId, setClasseId] = useState(
    eleve?.classeId ?? initialClasseId ?? NONE,
  );
  const [dob, setDob] = useState(eleve?.dob ?? "");
  const [contact, setContact] = useState(eleve?.contact ?? "");
  const [numero, setNumero] = useState(eleve?.numero ?? "");
  const [domic, setDomic] = useState(eleve?.domic ?? "");
  const [obs, setObs] = useState(eleve?.obs ?? "");
  const [photoUrl, setPhotoUrl] = useState<string | null>(eleve?.photo ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [nComporte, setNComporte] = useState("");
  const [libeleComporte, setLibeleComporte] = useState<string>(NONE);
  const [loadingNote, setLoadingNote] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Note de comportement existante (table Note, typeNote tnComporte)
  useEffect(() => {
    if (!eleve?.id) return;
    let alive = true;
    (async () => {
      setLoadingNote(true);
      try {
        // /api/notes exige scope=mine pour un prof (mais le refuse à un admin)
        const params = new URLSearchParams({
          eleveId: eleve.id,
          typeNote: "tnComporte",
        });
        if (teacherMode) params.set("scope", "mine");
        const res = await fetch(`/api/notes?${params.toString()}`, {
          credentials: "include",
        });
        if (!res.ok || !alive) return;
        // La route renvoie { notes: [...], calendrier, semaineCourante }
        const data = (await res.json()) as {
          notes?: { nComporte?: number | null }[];
        };
        const existante = data.notes?.[0];
        if (alive && existante?.nComporte != null) {
          setNComporte(String(existante.nComporte));
        }
      } catch {
        // silencieux : le champ reste vide
      } finally {
        if (alive) setLoadingNote(false);
      }

      // État de comportement déjà enregistré (renvoyé avec l'élève)
      if (alive && eleve.libeleComporte) {
        setLibeleComporte(eleve.libeleComporte);
      }
    })();
    return () => {
      alive = false;
    };
  }, [eleve?.id]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const selectedGen = genres.find((g) => g.id === genreId)?.gen ?? null;
  const displayed = preview ?? photoUrl ?? badgeForGen(selectedGen);

  const formatDob = (value: string): string => {
    const digits = String(value).replace(/\D/g, "");
    if (digits.length === 8) {
      return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
    }
    return value;
  };

  const suffixeNumero = (n: string = numero): string => {
    if (!n.trim() || /[FG]$/.test(n)) return n;
    if (selectedGen === "F") return `${n}F`;
    if (selectedGen === "M") return `${n}G`;
    return n;
  };

  const onPickFile = (f: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("Veuillez choisir une image.");
      return;
    }
    if (f.size > MAX_PHOTO) {
      toast.error("Image trop volumineuse (max 5 Mo).");
      return;
    }
    setFile(f);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(f);
    });
  };

  const clearPhoto = () => {
    setFile(null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setPhotoUrl(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleSubmit = async () => {
    // Seul le prénom est obligatoire ; le nom peut rester vide.
    const fn = firstname.trim();
    if (!fn) {
      toast.error("Le prénom est requis.");
      return;
    }
    const ln = lastname.trim();

    setBusy(true);
    try {
      let photo = photoUrl;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        const upRes = await fetch("/api/upload/eleve", {
          method: "POST",
          body: fd,
          credentials: "include",
        });
        const upData = await upRes.json().catch(() => ({}));
        if (!upRes.ok) {
          throw new Error(
            (upData as { error?: string }).error ||
              "Échec de l'upload de la photo.",
          );
        }
        photo = (upData as { url: string }).url;
      }

      const payload = {
        firstname: fn,
        lastname: ln,
        genreId: genreId === NONE ? "" : genreId,
        classeId: classeId === NONE ? "" : classeId,
        dob,
        contact,
        numero,
        domic,
        obs,
        photo: photo ?? "",
        libeleComporte: libeleComporte === NONE ? "" : libeleComporte,
      };

      let eleveIdSaved: string | null = eleve?.id ?? null;

      if (eleve) {
        await api(`/api/eleves/${eleve.id}`, "PATCH", payload);
        toast.success("Élève modifié");
      } else {
        const created = (await api<{ id?: string }>(
          "/api/eleves",
          "POST",
          payload,
        )) as { id?: string };
        eleveIdSaved = created?.id ?? null;
        toast.success("Élève créé");
      }

      // Note de comportement (table Note, typeNote tnComporte / nComporte)
      if (eleveIdSaved) {
        const res = await fetch("/api/notes", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            typeNote: "tnComporte",
            eleveId: eleveIdSaved,
            note: nComporte.trim(),
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            (data as { error?: string }).error ||
              "Échec de l'enregistrement de la note de comportement",
          );
        }
      }

      await onSaved();
      onClose();
    } catch (err) {
      if (err instanceof DuplicateError) {
        toast.warning(err.message, { duration: 6000 });
      } else {
        toast.error((err as Error).message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {eleve ? "Modifier l'élève" : "Nouvel élève"}
          </DialogTitle>
          <DialogDescription>
            Renseignez l'identité, la classe et les coordonnées de l'élève.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          {/* Photo */}
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displayed}
              alt="Aperçu"
              className="h-20 w-20 rounded-xl border border-slate-700 object-cover"
            />
            <div className="space-y-2">
              <Label>Photo</Label>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                >
                  Choisir un fichier
                </Button>
                {(file || photoUrl) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={clearPhoto}
                  >
                    Retirer
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                PNG, JPG, WEBP ou GIF â€” max 5 Mo.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom">
              <VoiceInput
                spell="nom-maj"
                value={lastname}
                placeholder="Dupont"
                onValueChange={(v) => setLastname(v)}
              />
            </Field>
            <Field label="Prénom" required>
              <VoiceInput
                spell="nom"
                value={firstname}
                placeholder="Jean"
                onValueChange={(v) => setFirstname(v)}
              />
            </Field>
            <Field label="Genre">
              <Select value={genreId} onValueChange={setGenreId}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionnerâ€¦" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Non précisé</SelectItem>
                  {genres.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Classe">
              <Select value={classeId} onValueChange={setClasseId}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionnerâ€¦" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Aucune</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Date de naissance">
              <VoiceInput
                spell="date"
                value={dob}
                placeholder="01/01/2010"
                onValueChange={(v) => setDob(v)}
                onBlur={() => setDob(formatDob(dob))}
              />
            </Field>
            <Field label="Numéro">
              <VoiceInput
                spell="code"
                value={numero}
                placeholder="NÂ° élève"
                onValueChange={(v) => setNumero(v)}
                onDictated={(v) => setNumero(suffixeNumero(v))}
                onBlur={() => setNumero(suffixeNumero())}
              />
            </Field>
            <Field label="Contact">
              <VoiceInput
                spell="phone"
                value={contact}
                placeholder="Téléphone"
                inputMode="numeric"
                onValueChange={(v) => setContact(formatPhoneNumber(v))}
              />
            </Field>
            <Field label="Domicile">
              <VoiceInput
                value={domic}
                placeholder="Adresse"
                onValueChange={(v) => setDomic(v)}
              />
            </Field>
          </div>

          {/* Comportement : état (enum) + note /20, côte à côte */}
          {eleve && (
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="flex-1">
                <Field label="Comportement">
                  <Select
                    value={libeleComporte}
                    onValueChange={setLibeleComporte}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Non renseigné" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Non renseigné</SelectItem>
                      {comportements.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.titre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <div className="flex-1">
                <Field
                  label="Note de comportement (/20)"
                  hint={
                    loadingNote
                      ? "Chargementâ€¦"
                      : "Vider le champ supprime la note."
                  }
                >
                  <VoiceInput
                    value={nComporte}
                    type="number"
                    min={0}
                    max={20}
                    step={0.25}
                    placeholder="â€”"
                    disabled={loadingNote}
                    onValueChange={(v) => setNComporte(v)}
                  />
                </Field>
              </div>
            </div>
          )}

          <Field label="Observation">
            <VoiceTextarea
              value={obs}
              placeholder="Remarques éventuellesâ€¦"
              onValueChange={(v) => setObs(v)}
            />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button onClick={handleSubmit} disabled={busy}>
            {busy ? "Enregistrementâ€¦" : eleve ? "Enregistrer" : "Créer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>
        {label}
        {required && <span className="text-[#fa3737]"> *</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}
