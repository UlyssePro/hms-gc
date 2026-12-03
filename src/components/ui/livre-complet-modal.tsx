"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SearchInput } from "@/components/ui/search-input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText } from "lucide-react";

type ClasseType = { id: string; label: string; order: number };

type Item = {
  type: "Leçon" | "Exercice" | "Quiz" | "Examen";
  id: string;
  titre: string;
  categorie: string;
  niveau: string;
};

export function LivreCompletModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [classeTypes, setClasseTypes] = useState<ClasseType[]>([]);
  const [selectedClasseType, setSelectedClasseType] = useState<string>("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [raw, setRaw] = useState<{
    lecons: any[];
    exercices: any[];
    quiz: any[];
    examens: any[];
  }>({ lecons: [], exercices: [], quiz: [], examens: [] });
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/enseignant/lecons", {
          credentials: "include",
        });
        const data = res.ok ? await res.json() : { classeTypes: [] };
        if (!alive) return;
        const ct = (data.classeTypes ?? []) as ClasseType[];
        setClasseTypes(ct);
        if (ct.length && !selectedClasseType) {
          setSelectedClasseType(ct[0].id);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const fetchItems = useCallback(async (ctId: string) => {
    setLoading(true);
    try {
      const qs = ctId ? `?classeTypeId=${encodeURIComponent(ctId)}` : "";
      const [l, e, q, x] = await Promise.all([
        fetch(`/api/enseignant/lecons${qs}`, { credentials: "include" }),
        fetch(`/api/enseignant/exercices${qs}`, { credentials: "include" }),
        fetch(`/api/enseignant/quiz${qs}`, { credentials: "include" }),
        fetch(`/api/enseignant/examens${qs}`, { credentials: "include" }),
      ]);
      const [ld, ed, qd, xd] = await Promise.all([
        l.ok ? l.json() : { lecons: [] },
        e.ok ? e.json() : { exercices: [] },
        q.ok ? q.json() : { quiz: [] },
        x.ok ? x.json() : { examens: [] },
      ]);

      const combined: Item[] = [];
      for (const it of ld.lecons ?? []) {
        combined.push({
          type: "Leçon",
          id: it.id,
          titre: it.titre ?? "",
          categorie: it.categorie ?? "",
          niveau: it.niveau ?? "",
        });
      }
      for (const it of ed.exercices ?? []) {
        combined.push({
          type: "Exercice",
          id: it.id,
          titre: it.titre ?? "",
          categorie: it.categorie ?? "",
          niveau: it.niveau ?? "",
        });
      }
      for (const it of qd.quiz ?? []) {
        combined.push({
          type: "Quiz",
          id: it.id,
          titre: it.titre ?? "",
          categorie: it.categorie ?? "",
          niveau: it.niveau ?? "",
        });
      }
      for (const it of xd.examens ?? []) {
        combined.push({
          type: "Examen",
          id: it.id,
          titre: it.titre ?? "",
          categorie: it.categorie ?? "",
          niveau: it.niveau ?? "",
        });
      }
      setItems(combined);
      setRaw({
        lecons: ld.lecons ?? [],
        exercices: ed.exercices ?? [],
        quiz: qd.quiz ?? [],
        examens: xd.examens ?? [],
      });
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !selectedClasseType) return;
    void fetchItems(selectedClasseType);
  }, [open, selectedClasseType, fetchItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (!q) return true;
      return (
        it.titre.toLowerCase().includes(q) ||
        it.categorie.toLowerCase().includes(q) ||
        it.niveau.toLowerCase().includes(q)
      );
    });
  }, [items, search]);

  const grouped = useMemo(() => {
    const map: Record<string, Item[]> = {
      Leçon: [],
      Exercice: [],
      Quiz: [],
      Examen: [],
    };
    for (const it of filtered) map[it.type].push(it);
    return map;
  }, [filtered]);

  const handlePdf = async () => {
    setExporting(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF("p", "mm", "a4");
      const margin = 14;
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const ctLabel =
        classeTypes.find((c) => c.id === selectedClasseType)?.label ?? "";
      let y = 20;
      const ensureSpace = (h: number) => {
        if (y + h > 280) {
          doc.addPage();
          y = 20;
        }
      };
      // Couverture
      doc.setFontSize(20);
      doc.text("HMS-GC INFORMATIQUE 2026-2027", pageWidth / 2, 80, {
        align: "center",
      });
      doc.setFontSize(12);
      doc.text("Auteur : Andlys's Creations / Andry Arolova", pageWidth / 2, 100, {
        align: "center",
      });
      doc.addPage();
      y = 20;
      doc.setFontSize(14);
      doc.text(`Livre complet - ${ctLabel}`, pageWidth / 2, y, {
        align: "center",
      });
      y += 8;

      const q = search.trim().toLowerCase();
      const match = (it: any) =>
        !q ||
        [it?.titre, it?.categorie, it?.niveau].some((v) =>
          String(v ?? "").toLowerCase().includes(q),
        );

      doc.setFontSize(12);
      doc.text("LECONS", margin, y);
      y += 6;
      for (const l of raw.lecons.filter(match)) {
        ensureSpace(10);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.text(String(l.titre ?? ""), margin, y);
        y += 5;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        const exp = String(l.explication ?? "");
        const lines = doc.splitTextToSize(exp, pageWidth - margin * 2);
        for (const ln of lines) {
          ensureSpace(5);
          doc.text(ln, margin, y);
          y += 4;
        }
        y += 2;
      }

      doc.addPage();
      y = 20;
      doc.setFontSize(12);
      doc.text("EXERCICES", margin, y);
      y += 6;
      for (const ex of raw.exercices.filter(match)) {
        ensureSpace(6);
        doc.setFontSize(10);
        doc.text(`- ${String(ex.titre ?? "")}`, margin, y);
        y += 5;
        if (ex.reponse) {
          doc.setFontSize(9);
          doc.setFont("helvetica", "italic");
          const repLines = doc.splitTextToSize(
            `Corrige: ${String(ex.reponse)}`,
            pageWidth - margin * 2,
          );
          for (const ln of repLines) {
            ensureSpace(5);
            doc.text(ln, margin + 4, y);
            y += 4;
          }
          doc.setFont("helvetica", "normal");
          y += 2;
        }
      }

      doc.addPage();
      y = 20;
      doc.setFontSize(12);
      doc.text("QUIZ", margin, y);
      y += 6;
      for (const qu of raw.quiz.filter(match)) {
        ensureSpace(6);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.text(String(qu.titre ?? ""), margin, y);
        y += 5;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        let choix = qu.choix;
        if (typeof choix === "string") {
          try {
            choix = JSON.parse(choix);
          } catch {
            // keep
          }
        }
        const arr = Array.isArray(choix)
          ? choix
          : choix && typeof choix === "object"
            ? Object.values(choix)
            : [];
        for (const c of arr) {
          ensureSpace(5);
          const label =
            typeof c === "string" ? c : (c?.texte ?? JSON.stringify(c));
          doc.text(`   - ${String(label)}`, margin, y);
          y += 4;
        }
        if (qu.reponse) {
          ensureSpace(5);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9);
          const repLines = doc.splitTextToSize(
            `Reponse: ${String(qu.reponse)}`,
            pageWidth - margin * 2,
          );
          for (const ln of repLines) {
            ensureSpace(5);
            doc.text(ln, margin, y);
            y += 4;
          }
          doc.setFont("helvetica", "normal");
        }
        y += 2;
      }

      doc.addPage();
      y = 20;
      doc.setFontSize(12);
      doc.text("EXAMENS", margin, y);
      y += 6;
      for (const ex of raw.examens.filter(match)) {
        ensureSpace(6);
        doc.setFontSize(10);
        doc.text(`- ${String(ex.titre ?? "")}`, margin, y);
        y += 5;
        if (ex.reponse) {
          doc.setFontSize(9);
          doc.setFont("helvetica", "italic");
          const repLines = doc.splitTextToSize(
            `Corrige: ${String(ex.reponse)}`,
            pageWidth - margin * 2,
          );
          for (const ln of repLines) {
            ensureSpace(5);
            doc.text(ln, margin + 4, y);
            y += 4;
          }
          doc.setFont("helvetica", "normal");
          y += 2;
        }
      }

      // Conclusion
      doc.addPage();
      y = 20;
      doc.setFontSize(12);
      doc.text("CONCLUSION", margin, y);
      y += 6;
      doc.setFontSize(10);
      const concl =
        "Ce livre presente l'ensemble des lecons, exercices, quiz et examens du programme. Il constitue un support de cours et d'evaluation pour l'annee scolaire 2026-2027.";
      const clines = doc.splitTextToSize(concl, pageWidth - margin * 2);
      for (const ln of clines) {
        ensureSpace(5);
        doc.text(ln, margin, y);
        y += 4;
      }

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
        doc.setFont("helvetica", "italic");
        doc.text(
          `Andlys's Creations - ${new Date().getFullYear()}`,
          pageWidth + 22,
          pageHeight - 4,
          { align: "right", angle: 90 },
        );
        doc.setFont("helvetica", "normal");
      }

      const blob = doc.output("blob");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `livre-complet-${ctLabel}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Livre complet</DialogTitle>
        </DialogHeader>
        <div className="flex gap-2">
          <SearchInput value={search} onValueChange={setSearch} />
          <Select value={selectedClasseType} onValueChange={setSelectedClasseType}>
            <SelectTrigger className="w-[12rem]">
              <SelectValue placeholder="Classe" />
            </SelectTrigger>
            <SelectContent>
              {classeTypes.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            onClick={() => void handlePdf()}
            disabled={exporting}
            className="px-3"
          >
            <FileText className="h-4 w-4" />
            {exporting ? "..." : "PDF"}
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto mt-2 space-y-4">
          {loading ? (
            <LoadingSpinner className="h-32 w-full" label="Chargement..." />
          ) : (
            (["Leçon", "Exercice", "Quiz", "Examen"] as const).map((t) => (
              <div key={t}>
                <div className="text-xs font-semibold text-slate-400 mb-1">
                  {t}s ({grouped[t].length})
                </div>
                {grouped[t].length === 0 ? (
                  <div className="text-xs text-slate-500">Aucun élément.</div>
                ) : (
                  <ul className="space-y-1">
                    {grouped[t].map((it) => (
                      <li
                        key={it.id}
                        className="flex items-center gap-2 text-sm text-slate-200 border border-slate-800 rounded px-2 py-1"
                      >
                        <Badge className="text-[10px]">{it.type}</Badge>
                        <span className="truncate">{it.titre}</span>
                        {it.categorie && (
                          <span className="text-[10px] text-slate-500 ml-auto">
                            {it.categorie}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
