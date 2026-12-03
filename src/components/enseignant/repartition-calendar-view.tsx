"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { AddButton } from "@/components/ui/add-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchInput } from "@/components/ui/search-input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { FileText, Info, Pencil, Trash2 } from "lucide-react";
import { ExportPdfButton } from "../ui/export-pdf-button";

import {
  libelleSemaine,
  libelleSemaineEtendu,
  type CalendrierScolaire,
} from "@/lib/repartition";
import { CALENDRIER_VIDE } from "@/lib/calendrier";
import { getClasseBadgeClass } from "@/lib/badge-colors";
import HeadCardPage from "../HeadCardPage";
import SpeechPlayer from "../speech/SpeechPlayer";

function semaineAujourdhui(
  semaines: { n: number; lundi: string }[],
  fallback: number,
): number {
  if (semaines.length === 0) return fallback;
  const maintenant = new Date();
  const dow = maintenant.getDay();
  const diff = (dow + 6) % 7;
  const lundiLocal = new Date(maintenant);
  lundiLocal.setDate(maintenant.getDate() - diff);
  const lundiUTC = Date.UTC(
    lundiLocal.getFullYear(),
    lundiLocal.getMonth(),
    lundiLocal.getDate(),
    12,
    0,
    0,
  );
  const lundiStr = new Date(lundiUTC).toISOString().split("T")[0];
  const trouve = semaines.find((s) => s.lundi.startsWith(lundiStr));
  if (trouve) return trouve.n;
  const avant = semaines.filter((s) => new Date(s.lundi).getTime() <= lundiUTC);
  return avant.length > 0 ? avant[avant.length - 1].n : fallback;
}

const NONE = "__none__";

type QuizOption = {
  texte?: string;
  estCorrecte?: boolean;
};

type ContentItem = {
  id: string;
  type: "lecon" | "exercice" | "quiz" | "examen";
  titre: string;
  date: string | null;
  classeTypeId: string;
  categorie: string;
  niveau: string;
  ordre: number;
  explication?: string | null;
  reponse?: string | null;
  choix?: unknown;
};

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

function parseQuizChoix(choix: unknown): QuizOption[] {
  const raw = choix ?? [];
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? (() => {
          try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })()
      : [];

  return list
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null,
    )
    .map((item) => ({
      texte: typeof item.texte === "string" ? item.texte : undefined,
      estCorrecte:
        typeof item.estCorrecte === "boolean" ? item.estCorrecte : undefined,
    }));
}

function QuizInfo({
  choix,
  reponse,
}: {
  choix: unknown;
  reponse: string | null | undefined;
}) {
  const questions = parseQuizChoix(choix);

  return (
    <div className="space-y-2">
      {questions.length > 0 ? (
        questions.map((question, index) => (
          <div
            key={index}
            className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-2"
          >
            <p className="text-xs text-slate-300">
              {question.texte || "Question sans texte"}
            </p>
            <p className="mt-1 text-[10px] font-semibold text-green-400">
              Bonne réponse : {question.estCorrecte === true ? "Oui" : "Non"}
            </p>
          </div>
        ))
      ) : (
        <div className="rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3 text-xs text-slate-400">
          <pre className="whitespace-pre-wrap">
            {typeof choix === "string" ? choix : JSON.stringify(choix, null, 2)}
          </pre>
        </div>
      )}
      {reponse && (
        <div className="mt-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
          <p className="text-xs font-semibold text-[#67c7f5]">Réponse</p>
          <p className="mt-1 whitespace-pre-wrap text-slate-300">{reponse}</p>
        </div>
      )}
    </div>
  );
}

export function RepartitionCalendarView() {
  const [loading, setLoading] = useState(true);
  const [classeTypes, setClasseTypes] = useState<ClasseTypeRow[]>([]);
  const [items, setItems] = useState<ContentItem[]>([]);
  const [calendrier, setCalendrier] = useState<CalendrierScolaire | null>(null);
  const [semaineCourante, setSemaineCourante] = useState<number | null>(null);
  const [enseignantInfo, setEnseignantInfo] = useState<{
    nom?: string;
    prenom?: string;
    matiere?: { label?: string } | null;
    profSess?: string | null;
    sessionLabel?: string | null;
  } | null>(null);
  const [enseignantLoading, setEnseignantLoading] = useState(true);

  const [classeTypeId, setClasseTypeId] = useState<string>(NONE);
  const [semaine, setSemaine] = useState<number | null | undefined>(undefined);
  const [periodeFilter, setPeriodeFilter] = useState<string>(NONE);
  const [query, setQuery] = useState("");

  const semaineActive = semaine === null ? null : (semaine ?? semaineCourante ?? 1);

  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [infoItem, setInfoItem] = useState<ContentItem | null>(null);
  const [infoModalOpen, setInfoModalOpen] = useState(false);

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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (classeTypeId !== NONE) params.set("classeTypeId", classeTypeId);
      if (periodeFilter !== NONE)
        params.set("periode", periodeFilter);
      if (semaine === null) {
        // "Toutes les semaines" : aucun filtre de date
      } else if (semaine != null) {
        params.set("semaine", String(semaine));
      } else if (semaineCourante != null) {
        params.set("semaine", String(semaineCourante));
      }
      const qs = params.toString();

      const [calRes, dataRes] = await Promise.all([
        fetch("/api/periode-scolaire", { credentials: "include" }),
        fetch(`/api/enseignant/repartitions-contenu${qs ? `?${qs}` : ""}`, {
          credentials: "include",
        }),
      ]);

      const calData = calRes.ok ? await calRes.json() : null;
      const data = dataRes.ok ? await dataRes.json() : null;

      if (calData) {
        setCalendrier((prev) => ({
          ...(prev ?? CALENDRIER_VIDE),
          periodes: calData.periodes ?? [],
          vacances: calData.vacances ?? [],
        }));
      }

      const mergedClasseTypes = data?.classeTypes ?? [];
      setClasseTypes(mergedClasseTypes);

      const mergedCalendrier = data?.calendrier ?? CALENDRIER_VIDE;
      setCalendrier((prev) => ({
        ...(prev ?? CALENDRIER_VIDE),
        ...mergedCalendrier,
      }));

      const mergedSemaineCourante = data?.semaineCourante ?? null;
      setSemaineCourante((current) => current ?? mergedSemaineCourante ?? 1);

      const lecons = data?.lecons ?? [];
      const exercices = data?.exercices ?? [];
      const quizItems = data?.quiz ?? [];
      const examens = data?.examens ?? [];

      const mapped: ContentItem[] = [
        ...lecons.map((l: any) => ({
          id: l.id,
          type: "lecon" as const,
          titre: l.titre,
          date: l.date ?? null,
          classeTypeId: l.classeTypeId,
          categorie: l.categorie,
          niveau: l.niveau,
          ordre: l.ordre,
          explication: l.explication ?? null,
        })),
        ...exercices.map((e: any) => ({
          id: e.id,
          type: "exercice" as const,
          titre: e.titre,
          date: e.date ?? null,
          classeTypeId: e.classeTypeId,
          categorie: e.categorie,
          niveau: e.niveau,
          ordre: e.ordre,
          reponse: e.reponse ?? null,
        })),
        ...quizItems.map((q: any) => ({
          id: q.id,
          type: "quiz" as const,
          titre: q.titre,
          date: q.date ?? null,
          classeTypeId: q.classeTypeId,
          categorie: q.categorie,
          niveau: q.niveau,
          ordre: q.ordre,
          reponse: q.reponse ?? null,
          choix: q.choix ?? null,
        })),
        ...examens.map((e: any) => ({
          id: e.id,
          type: "examen" as const,
          titre: e.titre,
          date: e.date ?? null,
          classeTypeId: e.classeTypeId,
          categorie: e.categorie,
          niveau: e.niveau,
          ordre: e.ordre,
          reponse: e.reponse ?? null,
        })),
      ];

      setItems(mapped);
    } catch (e) {
      toast.error("Erreur lors du chargement des données.");
    } finally {
      setLoading(false);
    }
  }, [classeTypeId, periodeFilter, semaine, semaineCourante]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (classeTypeId !== NONE && item.classeTypeId !== classeTypeId) {
        return false;
      }
      if (!q) return true;
      const haystack = [item.titre, item.categorie, item.niveau]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, classeTypeId, query]);

  const handleExportPdf = async () => {
    if (!filtered.length) return;
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const autoTable = (await import("jspdf-autotable")).default;

      const classeLabelMap = new Map(classeTypes.map((c) => [c.id, c.label]));

      const doc = new jsPDF("p", "mm", "a4");

      const classeText =
        classeTypeId !== NONE ? (classeLabelMap.get(classeTypeId) ?? "") : "";
      const semaineText =
        semaineActive == null
          ? "Toutes les semaines"
          : `Semaine ${semaineActive}`;
      const isFiltered = classeTypeId !== NONE || semaineActive != null;
      const pdfTitle = isFiltered
        ? `Contenu pédagogique - ${classeText ? `${classeText} - ` : ""}${semaineText}`
        : "Contenu pédagogique (Totalité - Toutes les classes)";

      doc.setProperties({
        title: pdfTitle,
        subject: "Contenu pédagogique",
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
      doc.text("CONTENU PEDAGOGIQUE", pageWidth / 2, 25, { align: "center" });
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
        doc.setFontSize(9);
        doc.text(`ANNEE SCOLAIRE : ${schoolYear}`, margin + 22, currentY);
        const semaineSelectionnee = calendrier?.semaines.find((s) => s.n === semaineActive);
        const derniereSemaine = calendrier?.semaines[calendrier.semaines.length - 1]?.n;
        const semaineLabel = semaineActive == null
          ? `Toutes les semaines (S1 à la S${derniereSemaine ?? "-"})`
          : (semaineSelectionnee ? libelleSemaineEtendu(semaineSelectionnee) : `Semaine ${semaineActive}`);
        const semaineText = `Semaine : ${semaineLabel}`;
        const semaineWidth = doc.getTextWidth(semaineText);
        doc.text(semaineText, pageWidth - margin - semaineWidth, currentY);
        currentY += 4;
      }

      const tableStartY = currentY + 1;

      const rows = filtered
        .slice()
        .sort((a, b) => {
          const dateA = a.date ? new Date(a.date).getTime() : 0;
          const dateB = b.date ? new Date(b.date).getTime() : 0;
          return dateA - dateB || a.ordre - b.ordre;
        })
        .map((item) => {
          const classeLabel = classeLabelMap.get(item.classeTypeId) ?? "-";
          const dateLabel = item.date
            ? new Date(item.date).toLocaleDateString("fr-FR")
            : "-";
          return [
            item.type.toUpperCase(),
            String(item.ordre),
            classeLabel,
            item.categorie || "-",
            item.niveau || "-",
            item.titre || "-",
            dateLabel,
          ];
        });

      autoTable(doc, {
        startY: tableStartY,
        head: [["Type", "#", "Classe", "Catégorie", "Niveau", "Titre", "Date"]],
        body: rows,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [30, 41, 59] },
        margin: { left: margin, right: margin },
        showHead: "firstPage",
        columnStyles: {
          5: { cellWidth: 35 },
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
      <HeadCardPage
        subLabel={"Contenu pédagogique"}
        labelCount={"répartit°"}
        total={filtered.length}
        query={query}
        setQuery={setQuery}
        classeTypeId={classeTypeId}
        setClasseTypeId={setClasseTypeId}
        NONE={NONE}
        classeTypes={classeTypes}
        setSemaine={setSemaine}
        semaineActive={semaineActive}
        periodeFilter={periodeFilter}
        setPeriodeFilter={setPeriodeFilter}
        calendrier={calendrier}
        semaineCourante={semaineCourante}
        handleExportPdf={handleExportPdf}
        filtres={filtered}
        exportingPdf={exportingPdf}
        enseignantLoading={enseignantLoading}
        enseignantInfo={enseignantInfo}
      />

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucun contenu trouvé.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((item) => (
                  <div
                    key={`${item.type}-${item.id}`}
                    className="relative rounded-xl border border-[#1e293b] bg-[#0f172a]/40 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className={getClasseBadgeClass(`#${item.ordre}`)}
                          >
                            #{item.ordre}
                          </Badge>
                          {item.date && (
                            <Badge
                              variant="outline"
                              className={`text-[11px] ${getClasseBadgeClass(new Date(item.date).toLocaleDateString("fr-FR"))}`}
                            >
                              {new Date(item.date).toLocaleDateString("fr-FR")}
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className={getClasseBadgeClass(item.niveau)}
                          >
                            {item.niveau}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={getClasseBadgeClass(item.categorie)}
                          >
                            {item.categorie}
                          </Badge>
                          <Badge
                            variant="secondary"
                            className={getClasseBadgeClass(
                              item.type.toUpperCase(),
                            )}
                          >
                            {item.type.toUpperCase()}
                          </Badge>
                        </div>
                        <p className="mt-2 text-xs text-white line-clamp-2">
                          {item.titre}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Tooltip content="Voir les détails de la séance">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-[#2eb4e9] hover:text-[#67c7f5]"
                            onClick={() => {
                              setInfoItem(item);
                              setInfoModalOpen(true);
                            }}
                            aria-label="Voir les détails de la séance"
                          >
                            <Info className="h-3.5 w-3.5" />
                          </Button>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {infoModalOpen && infoItem && (
        <Dialog open={infoModalOpen} onOpenChange={setInfoModalOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {infoItem.type.toUpperCase()} - {infoItem.titre}
              </DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 text-sm">
              <div className="flex justify-between gap-2">
                <div>
                  <span className="text-slate-400">Type</span>
                  <p className="font-semibold text-white">{infoItem.type}</p>
                </div>
                <div>
                  <span className="text-slate-400">Ordre</span>
                  <p className="font-semibold text-white">#{infoItem.ordre}</p>
                </div>
                <div>
                  <span className="text-slate-400">Catégorie</span>
                  <p className="font-semibold text-white">
                    {infoItem.categorie}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Niveau</span>
                  <p className="font-semibold text-white">{infoItem.niveau}</p>
                </div>
                <div>
                  <span className="text-slate-400">Date</span>
                  <p className="font-semibold text-white">
                    {infoItem.date
                      ? new Date(infoItem.date).toLocaleDateString("fr-FR")
                      : "-"}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Classe</span>
                  <p className="font-semibold text-white">
                    {classeTypes.find((c) => c.id === infoItem.classeTypeId)
                      ?.label ?? infoItem.classeTypeId}
                  </p>
                </div>
              </div>

              <div className="mt-2 rounded-lg border border-[#1e293b] bg-[#0f172a]/60 p-3">
                <h3 className="text-xs font-semibold text-[#67c7f5]">
                  Contenu
                </h3>
                <div className="mt-2">
                  {infoItem.type === "lecon" && (
                    <>
                      <p className="whitespace-pre-wrap mb-4 text-slate-300">
                        {infoItem.explication || "-"}
                      </p>
                      {infoItem.explication && (
                        <SpeechPlayer text={infoItem.explication} />
                      )}
                    </>
                  )}
                  {infoItem.type === "exercice" && (
                    <>
                      <p className="whitespace-pre-wrap mb-4 text-slate-300">
                        {infoItem.reponse || "-"}
                      </p>
                      {infoItem.reponse && (
                        <SpeechPlayer text={infoItem.reponse} />
                      )}
                    </>
                  )}
                  {infoItem.type === "quiz" && (
                    <>
                      <QuizInfo
                        choix={infoItem.choix}
                        reponse={infoItem.reponse}
                      />
                      {infoItem.reponse && (
                        <div className="mt-2">
                          <SpeechPlayer text={infoItem.reponse} />
                        </div>
                      )}
                    </>
                  )}
                  {infoItem.type === "examen" && (
                    <>
                      <p className="whitespace-pre-wrap mb-4 text-slate-300">
                        {infoItem.reponse || "-"}
                      </p>
                      {infoItem.reponse && (
                        <SpeechPlayer text={infoItem.reponse} />
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => setInfoModalOpen(false)}>Fermer</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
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
                title="Prévisualisation Contenu"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
