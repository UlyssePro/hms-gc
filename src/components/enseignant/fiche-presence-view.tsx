"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { CustomTable } from "@/components/ui/custom-table";
import { ExportPdfButton } from "@/components/ui/export-pdf-button";
import { VoiceInput } from "@/components/ui/voice-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { FileText } from "lucide-react";
import { Input } from "../ui/input";
import { Tooltip } from "@/components/ui/tooltip";

const NONE = "__none__";

type ClasseRef = { id: string; label: string };
type EleveRef = {
  id: string;
  numero: string;
  firstname: string;
  lastname: string;
  photo: string | null;
  genre: { id: string; label: string; gen: string } | null;
  classe: { id: string; label: string } | null;
};
type FichePresence = {
  id: string;
  eleveId: string;
  classeId: string;
  enseignantId: string;
  sessionId: string | null;
  date: string;
  statut: string;
  remarque: string | null;
};

const STATUT_OPTIONS = [
  { value: "", label: "À choisir", className: "text-slate-400" },
  { value: "PRESENT", label: "Présent", className: "text-sky-300" },
  { value: "ABSENT", label: "Absent", className: "text-red-400" },
  { value: "RETARD", label: "Retard", className: "text-orange-400" },
  { value: "EXCUSE", label: "Excusé", className: "text-purple-400" },
];

const STATUT_COLOR_MAP: Record<string, string> = {
  PRESENT: "!text-sky-300",
  ABSENT: "!text-red-400",
  RETARD: "!text-orange-400",
  EXCUSE: "!text-purple-400",
};

const STATUT_LABEL_MAP: Record<string, string> = {
  PRESENT: "Présent",
  ABSENT: "Absent",
  RETARD: "Retard",
  EXCUSE: "Excuse",
};

function elevePhotoWithGenderFallback(eleve: {
  photo: string | null;
  genre: { gen: string } | null;
}): string {
  if (eleve.photo) return eleve.photo;
  const gen = eleve.genre?.gen;
  if (gen === "F") return "/uploads/eleves/default-eleve-f.png";
  if (gen === "M") return "/uploads/eleves/default-eleve-g.png";
  return "/uploads/eleves/default.png";
}

async function api<T>(
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `Erreur ${res.status}`,
    );
  }
  return data as T;
}

async function getJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export function FichePresenceView() {
  const [classes, setClasses] = useState<ClasseRef[]>([]);
  const [eleves, setEleves] = useState<EleveRef[]>([]);
  const [fichesMap, setFichesMap] = useState<Map<string, FichePresence>>(
    new Map(),
  );
  const [loading, setLoading] = useState(false);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [classeId, setClasseId] = useState("");
  const [date, setDate] = useState("");
  const [genre, setGenre] = useState("");
  const [enseignantInfo, setEnseignantInfo] = useState<{
    nom?: string;
    prenom?: string;
    sessionLabel?: string | null;
  } | null>(null);
  const [enseignantLoading, setEnseignantLoading] = useState(true);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadClasses = useCallback(async () => {
    const data = await getJson<ClasseRef[]>(`/api/classes?scope=mine`, []);
    setClasses(data);
  }, []);

  const loadEleves = useCallback(async (currentClasseId: string) => {
    setLoading(true);
    const data = await getJson<EleveRef[]>(
      `/api/eleves?scope=mine&classeId=${encodeURIComponent(currentClasseId)}`,
      [],
    );
    setEleves(data);
    setLoading(false);
  }, []);

  const loadFiches = useCallback(
    async (currentClasseId: string, currentDate: string) => {
      const data = await getJson<FichePresence[]>(
        `/api/fiches-presence?classeId=${encodeURIComponent(currentClasseId)}&dateFrom=${encodeURIComponent(currentDate)}&dateTo=${encodeURIComponent(currentDate)}`,
        [],
      );
      const map = new Map<string, FichePresence>();
      for (const fiche of data) {
        map.set(fiche.eleveId, fiche);
      }
      setFichesMap(map);
    },
    [],
  );

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (classeId) {
      void loadEleves(classeId);
      if (date) {
        void loadFiches(classeId, date);
      } else {
        setFichesMap(new Map());
      }
    } else {
      setEleves([]);
      setFichesMap(new Map());
    }
  }, [classeId, date, loadEleves, loadFiches]);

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

  const handleStatutChange = useCallback(
    async (eleveId: string, statut: string) => {
      if (!date) return;
      setSavingIds((prev) => new Set(prev).add(eleveId));
      try {
        const existing = fichesMap.get(eleveId);
        if (existing) {
          const updated = await api<FichePresence>(
            `/api/fiches-presence/${existing.id}`,
            "PATCH",
            { statut },
          );
          setFichesMap((prev) => {
            const next = new Map(prev);
            next.set(eleveId, updated);
            return next;
          });
        } else {
          const created = await api<FichePresence>(
            "/api/fiches-presence",
            "POST",
            {
              eleveId,
              classeId,
              date,
              statut,
              remarque: null,
            },
          );
          setFichesMap((prev) => {
            const next = new Map(prev);
            next.set(eleveId, created);
            return next;
          });
        }
      } catch (err) {
        toast.error((err as Error).message);
      } finally {
        setSavingIds((prev) => {
          const next = new Set(prev);
          next.delete(eleveId);
          return next;
        });
      }
    },
    [classeId, date, fichesMap],
  );

  const handleRemarqueChange = useCallback(
    async (eleveId: string, remarque: string) => {
      if (!date) return;
      setSavingIds((prev) => new Set(prev).add(`${eleveId}-remarque`));
      try {
        const existing = fichesMap.get(eleveId);
        if (existing?.id) {
          const updated = await api<FichePresence>(
            `/api/fiches-presence/${existing.id}`,
            "PATCH",
            { remarque },
          );
          setFichesMap((prev) => {
            const next = new Map(prev);
            next.set(eleveId, updated);
            return next;
          });
        } else {
          const created = await api<FichePresence>(
            "/api/fiches-presence",
            "POST",
            {
              eleveId,
              classeId,
              date,
              statut: "PRESENT",
              remarque: remarque || null,
            },
          );
          setFichesMap((prev) => {
            const next = new Map(prev);
            next.set(eleveId, created);
            return next;
          });
        }
      } catch (err) {
        toast.error((err as Error).message);
      } finally {
        setSavingIds((prev) => {
          const next = new Set(prev);
          next.delete(`${eleveId}-remarque`);
          return next;
        });
      }
    },
    [classeId, date, fichesMap],
  );

  const showTable = !!classeId;
  const canEdit = !!date;

  const elevesFiltres = useMemo(
    () =>
      eleves
        .slice()
        .filter((e) => !genre || e.genre?.gen === genre)
        .sort((a, b) => {
          const ga = a.genre?.gen === "F" ? 0 : 1;
          const gb = b.genre?.gen === "F" ? 0 : 1;
          if (ga !== gb) return ga - gb;
          const na = `${a.lastname ?? ""} ${a.firstname ?? ""}`;
          const nb = `${b.lastname ?? ""} ${b.firstname ?? ""}`;
          return na.localeCompare(nb, undefined, { numeric: true });
        }),
    [eleves, genre],
  );

  const statutsRecap = useMemo(() => {
    const counts = { PRESENT: 0, ABSENT: 0, RETARD: 0, EXCUSE: 0 };
    for (const eleve of elevesFiltres) {
      const fiche = fichesMap.get(eleve.id);
      const s = fiche?.statut;
      if (s && Object.prototype.hasOwnProperty.call(counts, s)) {
        counts[s as keyof typeof counts]++;
      }
    }
    return counts;
  }, [elevesFiltres, fichesMap]);

  const handleExportPdf = async () => {
    if (!classeId || !date || eleves.length === 0) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const classeLabel = classes.find((c) => c.id === classeId)?.label ?? "";
      const formattedDate = new Date(date).toLocaleDateString("fr-FR");

      const doc = new jsPDF("l", "mm", "a4");

      const genreText =
        genre === "F"
          ? " - Filles"
          : genre === "M"
            ? " - Garçons"
            : " (Totalité - Tous les élèves)";
      const pdfTitle = `Fiche de présence - ${classeLabel || "Classe"} (${formattedDate})${genreText}`;

      doc.setProperties({
        title: pdfTitle,
        subject: "Fiche de présence",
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

      const rows = elevesFiltres.map((eleve) => {
        const idE = eleve.numero;
        const fiche = fichesMap.get(eleve.id);
        const nomPrenom =
          `${eleve.lastname ?? ""} ${eleve.firstname ?? ""}`.trim() || "-";
        const statut = fiche?.statut
          ? STATUT_LABEL_MAP[fiche.statut] || fiche.statut
          : "-";
        const remarque = fiche?.remarque || "-";
        return [idE, nomPrenom, statut, remarque];
      });

      const counts = rows.reduce(
        (acc: Record<string, number>, row) => {
          const key = row[1] as string;
          acc[key] = (acc[key] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>,
      );

      const summaryRow = [
        `Total : Présents=${counts["Présent"] || 0} | Absents=${counts["Absent"] || 0} | Retards=${counts["Retard"] || 0} | Excuses=${counts["Excuse"] || 0}`,
      ];

      doc.setFontSize(8);
      doc.text("COLLEGE PRIVE", margin + 22, 11);
      doc.text("HOUSSEN MEMORIAL SCHOOL", margin + 22, 15);
      doc.text("B.P 284 - TEL 034 77 401 49", margin + 22, 19);

      doc.setFontSize(14);
      doc.text("FICHE DE PRÉSENCE", pageWidth / 2, 26, { align: "center" });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 27, pageWidth - margin, 27);

      const enseignantNom =
        [enseignantInfo?.prenom, enseignantInfo?.nom]
          .filter(Boolean)
          .join(" ") || "";
      const schoolYear = enseignantInfo?.sessionLabel ?? "";

      let currentY = 32;
      if (enseignantNom) {
        doc.setFontSize(9);
        doc.text(`ENSEIGNANT : ${enseignantNom}`, margin + 22, currentY);
        currentY += 4;
      }
      doc.text(`CLASSE : ${classeLabel}`, margin + 22, currentY);
      currentY += 4;
      doc.text(`DATE : ${formattedDate}`, margin + 22, currentY);
      currentY += 4;
      if (schoolYear) {
        doc.text(
          `ANNEE SCOLAIRE : ${schoolYear} - ${summaryRow}`,
          margin + 22,
          currentY,
        );
        currentY += 4;
      }

      const tableStartY = currentY + 1;

      autoTable(doc, {
        startY: tableStartY,
        head: [["#", "Élève", "Statut", "Remarque"]],
        body: [...rows],
        styles: { fontSize: 9, overflow: "linebreak" },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          0: { cellWidth: 10 },
          1: { cellWidth: 90 },
          2: { cellWidth: 40 },
          3: { cellWidth: 128 },
        },
        didParseCell: (data) => {
          if (data.section === "body" && data.row.index === rows.length) {
            data.cell.styles.textColor = [0, 0, 0];
            data.cell.styles.fontSize = 9;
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
    } catch (e) {
      console.error("[PDF] export error:", e);
      toast.error("Erreur lors de la génération du PDF.");
    } finally {
      setExportingPdf(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        header: "#",
        accessor: (row: EleveRef, idx: number) => {
          return (
            <div className="flex items-center justify-between">
              {row.numero}
            </div>
          );
        },
        width: "50px",
      },
      {
        header: "Élève",
        accessor: (row: EleveRef, idx: number) => (
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={elevePhotoWithGenderFallback(row)}
              alt=""
              className="h-8 w-8 shrink-0 rounded-lg border border-slate-700 bg-slate-800 object-cover"
            />
            <span className="truncate font-medium text-white">
              {row.lastname} {row.firstname}
            </span>
          </div>
        ),
        width: "550px",
      },
      {
        header: "Statut",
        accessor: (row: EleveRef) => {
          const fiche = fichesMap.get(row.id);
          const isSaving = savingIds.has(row.id);
          return (
            <Select
              value={fiche?.statut ?? ""}
              onValueChange={(value) => void handleStatutChange(row.id, value)}
              disabled={isSaving || !canEdit}
            >
              <SelectTrigger
                className={`w-[140px] ${fiche?.statut ? STATUT_COLOR_MAP[fiche.statut] : ""}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUT_OPTIONS.map((s) => (
                  <SelectItem
                    key={s.value}
                    value={s.value}
                    className={s.className}
                  >
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        },
        width: "170px",
      },
      {
        header: "Remarque",
        accessor: (row: EleveRef) => {
          const fiche = fichesMap.get(row.id);
          const isSaving = savingIds.has(`${row.id}-remarque`);
          return (
            <VoiceInput
              compact
              value={fiche?.remarque ?? ""}
              onDictated={(texte) => {
                // Le micro ne fait pas perdre le focus au champ : on enregistre
                // directement le texte dicté (sans attendre le blur).
                if (date) void handleRemarqueChange(row.id, texte);
              }}
              onValueChange={(value) => {
                setFichesMap((prev) => {
                  const next = new Map(prev);
                  const existing = next.get(row.id);
                  next.set(row.id, {
                    ...(existing ?? {
                      id: "",
                      eleveId: row.id,
                      classeId: row.classe?.id ?? "",
                      enseignantId: "",
                      sessionId: null,
                      date,
                      statut: "PRESENT",
                      remarque: null,
                    }),
                    remarque: value,
                  });
                  return next;
                });
              }}
              onBlur={() => {
                if (!date) return;
                const current = fichesMap.get(row.id)?.remarque ?? "";
                if (current !== (fiche?.remarque ?? "")) {
                  void handleRemarqueChange(row.id, current);
                }
              }}
              placeholder="Remarque optionnelle..."
              disabled={isSaving || !canEdit}
            />
          );
        },
        width: "40%",
      },
    ],
    [
      fichesMap,
      savingIds,
      handleStatutChange,
      handleRemarqueChange,
      date,
      canEdit,
    ],
  );

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Fiche de présence</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">
            {showTable
              ? `${elevesFiltres.length} élève(s)`
              : "Sélectionnez une classe"}
          </div>
          <div className="text-slate-400 text-xs mt-[1px] flex gap-2 items-center">
            <span className={STATUT_COLOR_MAP.PRESENT}>
              Présents={statutsRecap.PRESENT}
            </span>
            <span className="text-slate-500">|</span>
            <span className={STATUT_COLOR_MAP.ABSENT}>
              Absents={statutsRecap.ABSENT}
            </span>
            <span className="text-slate-500">|</span>
            <span className={STATUT_COLOR_MAP.RETARD}>
              Retards={statutsRecap.RETARD}
            </span>
            <span className="text-slate-500">|</span>
            <span className={STATUT_COLOR_MAP.EXCUSE}>
              Excusés={statutsRecap.EXCUSE}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3 justify-end sm:flex-row sm:items-end">
          <div className="">
            <Select value={classeId} onValueChange={setClasseId}>
              <SelectTrigger className="w-24">
                <SelectValue placeholder="Classe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Classe</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Select value={genre} onValueChange={setGenre}>
              <SelectTrigger className="w-26">
                <SelectValue placeholder="Genre" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Tous</SelectItem>
                <SelectItem value="F">Féminin</SelectItem>
                <SelectItem value="M">Masculin</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="flex items-end">
            <ExportPdfButton
              onClick={() => void handleExportPdf()}
              disabled={
                !classeId ||
                !date ||
                elevesFiltres.length === 0 ||
                exportingPdf ||
                enseignantLoading ||
                !enseignantInfo
              }
            >
              <FileText className="h-4 w-4 text-white" />
              PDF
            </ExportPdfButton>
          </div>
        </div>
      </div>

      <div className="flex-col overflow-hidden animate-fadeIn">
        <div className="flex flex-col rounded-2xl border border border-[#1e293b] bg-[#111827]/40 p-2 h-[calc(100vh-12.4rem)]">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : elevesFiltres.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucun élève trouvé.
            </div>
          ) : (
            <>
              <div className="flex items-center rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-3 mb-2">
                {columns.map((c) => (
                  <div
                    className={`${c.header === "#" ? "flex items-center justify-between" : ""}`}
                    key={c.header}
                    style={{ width: c.width }}
                  >
                    {c.header}
                  </div>
                ))}
              </div>
              <div className="h-[calc(100vh-16.9rem)]">
                <div className="h-full overflow-y-auto custom-scrollbar-hide">
                  {elevesFiltres.map((row, rowIdx) => (
                    <div
                      key={rowIdx}
                      className={`flex items-center w-full rounded-2xl bg-slate-900/90 mb-1 hover:bg-background-hover/40 transition-colors h-[3rem]`}
                    >
                      {columns.map((col, colIdx) => (
                        <div
                          key={colIdx}
                          className={`flex items-center px-3 text-sm overflow-hidden text-ellipsis whitespace-nowrap`}
                          style={
                            col.width
                              ? { width: col.width, maxWidth: col.width }
                              : undefined
                          }
                        >
                          {col.accessor(row, rowIdx)}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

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
                title="Prévisualisation Fiche de présence"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
