"use client";

import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { ExportPdfButton } from "@/components/ui/export-pdf-button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Tooltip } from "@/components/ui/tooltip";
import { Loader2, Plus, Pencil, Trash2, BookOpen, FileText } from "lucide-react";
import MiniSpeechPlayer from "../speech/MiniSpeechPlayer";
import { toast } from "sonner";

type Abreviation = {
  id: string;
  abrev: string;
  def_us: string;
  def_fr: string;
};

type AbreviationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

async function api<T>(
  url: string,
  options?: { method?: string; body?: unknown },
): Promise<T> {
  const res = await fetch(url, {
    method: options?.method ?? "GET",
    headers: options?.body ? { "Content-Type": "application/json" } : undefined,
    body: options?.body ? JSON.stringify(options.body) : undefined,
    credentials: "include",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any).error ?? `HTTP ${res.status}`);
  }

  return data as T;
}

export function AbreviationsDialog({
  open,
  onOpenChange,
}: AbreviationDialogProps) {
  const [items, setItems] = useState<Abreviation[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    id: "",
    abrev: "",
    def_us: "",
    def_fr: "",
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [exportingSiglesPdf, setExportingSiglesPdf] = useState(false);
  const [siglesPdfUrl, setSiglesPdfUrl] = useState<string | undefined>(undefined);
  const [siglesPdfModalOpen, setSiglesPdfModalOpen] = useState(false);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter(
      (item) =>
        item.abrev.toLowerCase().includes(term) ||
        item.def_us.toLowerCase().includes(term) ||
        item.def_fr.toLowerCase().includes(term),
    );
  }, [items, search]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setError("");

    api<Abreviation[]>("/api/abreviations")
      .then((data) => {
        if (alive) setItems(data);
      })
      .catch((err) => {
        if (alive)
          setError(err instanceof Error ? err.message : "Erreur de chargement");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setSearch("");
      setEditingId(null);
      setForm({ id: "", abrev: "", def_us: "", def_fr: "" });
      setError("");
    }
  }, [open]);

  const resetForm = () => {
    setForm({ id: "", abrev: "", def_us: "", def_fr: "" });
    setEditingId(null);
    setError("");
  };

  const handleCreate = async () => {
    setError("");

    const abrev = form.abrev.trim();
    const def_us = form.def_us.trim();
    const def_fr = form.def_fr.trim();

    if (!abrev || !def_us || !def_fr) {
      setError("Tous les champs sont requis.");
      return;
    }

    setSaving(true);
    try {
      const created = await api<Abreviation>("/api/abreviations", {
        method: "POST",
        body: { abrev, def_us, def_fr },
      });

      setItems((prev) => [...prev, created]);
      resetForm();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erreur lors de la création",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!editingId) return;
    setError("");

    const abrev = form.abrev.trim();
    const def_us = form.def_us.trim();
    const def_fr = form.def_fr.trim();

    if (!abrev || !def_us || !def_fr) {
      setError("Tous les champs sont requis.");
      return;
    }

    setSaving(true);
    try {
      const updated = await api<Abreviation>(`/api/abreviations/${editingId}`, {
        method: "PATCH",
        body: { abrev, def_us, def_fr },
      });

      setItems((prev) =>
        prev.map((item) => (item.id === editingId ? updated : item)),
      );
      resetForm();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erreur lors de la mise à jour",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await api(`/api/abreviations/${id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) resetForm();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erreur lors de la suppression",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportSiglesPdf = async () => {
    if (!filtered.length) return;
    setExportingSiglesPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const doc = new jsPDF("l", "mm", "a4"); // landscape

      const isFiltered = search.trim().length > 0;
      const pdfTitle = isFiltered
        ? `Sigles et abréviations - Filtre : "${search.trim()}"`
        : "Sigles et abréviations (Totalité)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Sigles et abréviations",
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
      doc.text("SIGLES ET ABRÉVIATIONS", pageWidth / 2, 25, { align: "center" });
      doc.setDrawColor(0, 0, 0);
      doc.line(margin + 22, 26, pageWidth - margin, 26);

      let currentY = 30;
      currentY += 4;

      const tableStartY = currentY + 1;

      const rows = filtered
        .slice()
        .sort((a, b) => a.abrev.localeCompare(b.abrev))
        .map((item) => [item.abrev, item.def_us, item.def_fr]);

      autoTable(doc, {
        startY: tableStartY,
        head: [["Sigle", "Définition (US)", "Définition (FR)"]],
        body: rows,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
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
      // Close modal immediately
      onOpenChange(false);
      setSiglesPdfUrl(url);
      setSiglesPdfModalOpen(true);
    } catch (err) {
      console.error("Erreur export PDF sigles:", err);
      toast.error("Erreur lors de l'export PDF des sigles.");
    } finally {
      setExportingSiglesPdf(false);
    }
  };

  const startEdit = (item: Abreviation) => {
    setEditingId(item.id);
    setForm({
      id: item.id,
      abrev: item.abrev,
      def_us: item.def_us,
      def_fr: item.def_fr,
    });
  };

  const isSubmitting = editingId ? handleUpdate : handleCreate;
  const submitLabel = editingId ? "Mettre à jour" : "Ajouter";

  return (
    <>
      <Dialog open={open} onOpenChange={(value) => onOpenChange(value)}>
        <DialogContent className="max-w-[70vw] sm:max-w-[1200px] h-[90vh]">
          <DialogHeader>
            <DialogTitle>
              <BookOpen className="inline mr-1 h-5 w-5" /> Sigles
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 h-[80vh]">
            <div className="flex items-center justify-between">
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher une abréviation…"
              />
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  onClick={isSubmitting}
                  disabled={saving}
                  className="shrink-0"
                >
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editingId ? (
                    <Pencil className="mr-2 h-4 w-4" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  {submitLabel}
                </Button>
                <ExportPdfButton
                  disabled={exportingSiglesPdf || filtered.length === 0}
                  onClick={() => void handleExportSiglesPdf()}
                >
                  <FileText className="h-4 w-4" />
                  PDF sigles
                </ExportPdfButton>
              </div>
            </div>

            <div className="flex gap-3 w-full">
              <div className="w-[10%]">
                <Input
                  value={form.abrev}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, abrev: e.target.value }))
                  }
                  placeholder="Abréviation"
                  disabled={saving}
                />
              </div>
              <div className="w-[40%]">
                <Input
                  value={form.def_us}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, def_us: e.target.value }))
                  }
                  placeholder="Définition (US)"
                  disabled={saving}
                />
              </div>
              <div className="w-[50%]">
                <Input
                  value={form.def_fr}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, def_fr: e.target.value }))
                  }
                  placeholder="Définition (FR)"
                  disabled={saving}
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-400">{error}</p>}

            {loading ? (
              <div className="flex items-center xjustify-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Chargement...
              </div>
            ) : (
              <div className="grid h-[65vh] grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      editingId === item.id
                        ? "border-[#0072CE] bg-[#0072CE]/10"
                        : "border-[#1e293b] bg-[#0f172a]/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold mb-2 text-[#f9f6f9]">
                          {item.abrev}
                        </p>
                        <p className="text-sm mb-2 text-orange-300">
                          {item.def_us}
                        </p>
                        <p className="text-sm mb-2 text-lime-500">
                          {item.def_fr}
                        </p>
                        <MiniSpeechPlayer
                          text={
                            item.abrev + "\n" + item.def_us + "\n" + item.def_fr
                          }
                        />
                      </div>
                      <div className="flex shrink-0">
                        <Tooltip content="Modifier l’abréviation">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => startEdit(item)}
                            disabled={saving}
                            aria-label="Modifier l’abréviation"
                          >
                            <Pencil className="h-4 w-4 text-blue-300 hover:text-blue-500 hover:bg-blue-500/10" />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Supprimer l’abréviation">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDelete(item.id)}
                            disabled={saving}
                            aria-label="Supprimer l’abréviation"
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                ))}

                {!loading && filtered.length === 0 && (
                  <p className="col-span-full text-center text-xs text-slate-400">
                    Aucune abréviation trouvée.
                  </p>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {siglesPdfModalOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col"
          style={{ top: 0, left: 0, right: 0, bottom: 0 }}
        >
          <div className="relative flex-1 overflow-hidden bg-white">
            <button
              onClick={() => {
                setSiglesPdfModalOpen(false);
                setSiglesPdfUrl((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return undefined;
                });
              }}
              className="absolute top-1 right-1 z-10 rounded bg-black/60 text-red-500 hover:bg-black/80 w-5 h-5 flex items-center justify-center cursor-pointer"
            >
              X
            </button>
            {siglesPdfUrl && (
              <iframe
                src={siglesPdfUrl}
                className="w-full h-full border-0"
                title="Prévisualisation Sigles"
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
