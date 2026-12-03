"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { VoiceInput } from "@/components/ui/voice-input";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getClasseColorRgb } from "@/lib/badge-colors";
import { Tooltip } from "@/components/ui/tooltip";
import { periodeDeDate } from "@/lib/calendrier";

type Periode = {
  id: string;
  code: string;
  nom: string;
  debut: string;
  fin: string;
  ordre: number;
};

type CalendarItem = {
  id: string;
  date: string;
  type: "lecon" | "exercice" | "quiz" | "examen";
  titre: string;
  categorie: string;
  ordre: number;
  classeLabel: string | null;
};

type CalendrierData = {
  periodes: Periode[];
  items: CalendarItem[];
  classesParJour?: Record<number, string[]>;
};

const EMPTY: CalendrierData = { periodes: [], items: [] };

const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

const ITEM_STYLES: Record<
  string,
  { bg: string; text: string; border: string }
> = {
  lecon: {
    bg: "bg-blue-500/10",
    text: "text-blue-300",
    border: "border-blue-500/40",
  },
  exercice: {
    bg: "bg-green-500/10",
    text: "text-green-300",
    border: "border-green-500/40",
  },
  quiz: {
    bg: "bg-purple-500/10",
    text: "text-purple-300",
    border: "border-purple-500/40",
  },
  examen: {
    bg: "bg-orange-500/10",
    text: "text-orange-300",
    border: "border-orange-500/40",
  },
};

const ITEM_LABELS: Record<string, string> = {
  lecon: "Leçon",
  exercice: "Exercice",
  quiz: "Quiz",
  examen: "Examen",
};

async function loadCalendrier() {
  const res = await fetch("/api/enseignant/calendrier", {
    credentials: "include",
  });
  if (!res.ok) throw new Error("Calendrier load failed");
  return (await res.json()) as Promise<CalendrierData>;
}

export function EnseignantCalendrierView() {
  const [data, setData] = useState<CalendrierData>(EMPTY);
  const periodeCourante = periodeDeDate(new Date(), data);
  const [loading, setLoading] = useState(true);
  const [periodeId, setPeriodeId] = useState<string>("all");
  const periodeInitialisee = useRef(false);
  const [classeTypeId, setClasseTypeId] = useState<string>("all");
  const [selectedItem, setSelectedItem] = useState<CalendarItem | null>(null);
  const [newDate, setNewDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [dragItem, setDragItem] = useState<CalendarItem | null>(null);
  const [activePeriodeId, setActivePeriodeId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await loadCalendrier();
        if (!cancelled) {
          setData(result);
          setLoading(false);
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Calendrier load error:", error);
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (periodeInitialisee.current) return;
    if (periodeId !== "all") {
      periodeInitialisee.current = true;
      return;
    }

    const periodeActive = data.periodes.find(
      (periode) =>
        Number(periode.code.replace(/[^0-9]/g, "")) === periodeCourante,
    );
    if (!periodeActive) return;

    setPeriodeId(periodeActive.id);
    periodeInitialisee.current = true;
  }, [data.periodes, periodeCourante, periodeId]);

  useEffect(() => {
    if (selectedItem) {
      setNewDate(selectedItem.date);
    }
  }, [selectedItem]);

  useEffect(() => {
    setClasseTypeId("all");
  }, [periodeId]);

  const filteredPeriodes = useMemo(() => {
    if (periodeId === "all") return data.periodes;
    return data.periodes.filter((p) => p.id === periodeId);
  }, [data.periodes, periodeId]);

  const dates = useMemo(() => {
    const dates: string[] = [];
    for (const periode of filteredPeriodes) {
      const d = new Date(periode.debut);
      const end = new Date(periode.fin);
      while (d <= end) {
        dates.push(new Date(d).toISOString().slice(0, 10));
        d.setDate(d.getDate() + 1);
      }
    }
    return dates;
  }, [filteredPeriodes]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of data.items) {
      if (classeTypeId !== "all" && item.classeLabel !== classeTypeId) continue;
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [data.items, classeTypeId]);

  const classeTypes = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of data.items) {
      if (!item.classeLabel) continue;
      map.set(item.classeLabel, (map.get(item.classeLabel) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [data.items]);

  const activePeriode = useMemo(() => {
    if (filteredPeriodes.length === 0) return null;
    return (
      filteredPeriodes.find((p) => p.id === activePeriodeId) ??
      filteredPeriodes[0]
    );
  }, [filteredPeriodes, activePeriodeId]);

  const activeDays = useMemo(() => {
    const days: { date: string; day: number }[] = [];
    if (!activePeriode) return days;
    const d = new Date(activePeriode.debut);
    const end = new Date(activePeriode.fin);
    while (d <= end) {
      const iso = new Date(d).toISOString().slice(0, 10);
      const day = d.getDay();
      if (day !== 0) {
        days.push({ date: iso, day: day - 1 });
      }
      d.setDate(d.getDate() + 1);
    }
    return days;
  }, [activePeriode]);

  async function saveDate() {
    if (!selectedItem || !newDate) return;
    setSaving(true);
    try {
      const endpoints: Record<string, string> = {
        lecon: `/api/enseignant/lecons/${selectedItem.id}`,
        exercice: `/api/enseignant/exercices/${selectedItem.id}`,
        quiz: `/api/enseignant/quiz/${selectedItem.id}`,
        examen: `/api/enseignant/examens/${selectedItem.id}`,
      };
      const res = await fetch(endpoints[selectedItem.type], {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ date: newDate }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Erreur ${res.status}`);
      }
      const result = await loadCalendrier();
      setData(result);
      setSelectedItem(null);
      toast.success("Date mise à jour avec succès");
    } catch (error) {
      console.error("Date update error:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Erreur lors de la mise à jour de la date",
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveDateFromDrop(item: CalendarItem, date: string) {
    if (!date) return;
    setSaving(true);
    try {
      const endpoints: Record<string, string> = {
        lecon: `/api/enseignant/lecons/${item.id}`,
        exercice: `/api/enseignant/exercices/${item.id}`,
        quiz: `/api/enseignant/quiz/${item.id}`,
        examen: `/api/enseignant/examens/${item.id}`,
      };
      const res = await fetch(endpoints[item.type], {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ date }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Erreur ${res.status}`);
      }
      const result = await loadCalendrier();
      setData(result);
      setDragItem(null);
      toast.success("Date mise à jour avec succès");
    } catch (error) {
      console.error("Date drop update error:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Erreur lors de la mise à jour de la date",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4">
        <div className="flex items-center text-xs gap-2 mb-2">
          <div className="text-white">Calendrier pédagogique</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">
            {filteredPeriodes.length + " élement(s)"}
            {classeTypeId !== "all" && (
              <span className="ml-2 text-[#0072CE]">
                Filtré par : {classeTypeId}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 justify-end sm:flex-row sm:items-end">
          <div>
            <Select value={periodeId} onValueChange={setPeriodeId}>
              <SelectTrigger className="w-40 text-left">
                <SelectValue placeholder="Période" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Périodes</SelectItem>
                {data.periodes.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    P{p.ordre} - {p.nom}
                    <span className="text-red-600">
                      {p.ordre === periodeCourante ? " *" : ""}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Select value={classeTypeId} onValueChange={setClasseTypeId}>
              <SelectTrigger className="w-32 text-left">
                <SelectValue placeholder="Classe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Classes</SelectItem>
                {classeTypes.map((ct) => (
                  <SelectItem key={ct.label} value={ct.label}>
                    {ct.label} ({ct.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <div className="animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="bg-[#111827]/40 flex h-[2rem] overflow-x-auto">
          {filteredPeriodes.map((periode) => {
            const count = data.items.filter(
              (it) =>
                it.date >= periode.debut &&
                it.date <= periode.fin &&
                (classeTypeId === "all" || it.classeLabel === classeTypeId),
            ).length;
            return (
              <section key={periode.id}>
                <h2
                  onClick={() => setActivePeriodeId(periode.id)}
                  className={`text-xs font-semibold xuppercase tracking-wide rounded flex items-center p-2 w-[200px] mr-1 cursor-pointer transition ${
                    periode.id === activePeriode?.id
                      ? "bg-[#0072CE] text-white"
                      : "text-slate-400 bg-gray-800/70 hover:bg-gray-700/70"
                  }`}
                >
                  P{periode.ordre} - {periode.nom} ({count})
                </h2>
              </section>
            );
          })}
        </div>
      </div>
      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto ">
        <div className="h-[calc(100vh-16.9rem)] flex-col">
          {loading ? (
            <LoadingSpinner className="h-64 w-full" label="Chargement..." />
          ) : filteredPeriodes.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucune période trouvée.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              {activePeriode && (
                <div
                  key={activePeriode.id}
                  className="rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2"
                >
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-slate-400">
                        {new Date(activePeriode.debut).toLocaleDateString(
                          "fr-FR",
                        )}{" "}
                        →{" "}
                        {new Date(activePeriode.fin).toLocaleDateString(
                          "fr-FR",
                        )}
                      </p>
                    </div>
                    <span className="text-[10px] uppercase text-slate-500">
                      {activeDays.length} jours
                    </span>
                  </div>

                  <div className="relative grid grid-cols-6 gap-1">
                    {JOURS.map((jour) => (
                      <div
                        key={jour}
                        className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 py-1 text-center text-[11px] font-semibold text-slate-300"
                      >
                        {jour}
                      </div>
                    ))}
                    {activeDays.map((day) => {
                      const items = itemsByDate.get(day.date) ?? [];
                      return (
                        <div
                          key={day.date}
                          onDragOver={(e) => {
                            if (saving) return;
                            e.preventDefault();
                            e.currentTarget.classList.add(
                              "border-[#0072CE]",
                              "bg-[#0072CE]/10",
                            );
                          }}
                          onDragLeave={(e) => {
                            if (saving) return;
                            e.currentTarget.classList.remove(
                              "border-[#0072CE]",
                              "bg-[#0072CE]/10",
                            );
                          }}
                          onDrop={(e) => {
                            if (saving) return;
                            e.preventDefault();
                            e.currentTarget.classList.remove(
                              "border-[#0072CE]",
                              "bg-[#0072CE]/10",
                            );
                            const itemId = e.dataTransfer.getData("text/plain");
                            const item = data.items.find(
                              (i) => i.id === itemId,
                            );
                            if (item && day.date !== item.date) {
                              void saveDateFromDrop(item, day.date);
                            }
                          }}
                          className={`relative flex min-h-[6rem] flex-col gap-1 rounded-lg border p-1.5 transition-colors ${
                            saving
                              ? "pointer-events-none opacity-60 border-[#1e293b] bg-[#0f172a]/60"
                              : "border-[#1e293b] bg-[#0f172a]/60"
                          }`}
                        >
                          {saving && (
                            <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/20">
                              <span className="text-[10px] text-slate-300">
                                Mise à jour...
                              </span>
                            </div>
                          )}
                          <span className="text-right text-[11px] font-medium text-slate-400">
                            {new Date(day.date).getDate()}
                          </span>
                          <div className="flex flex-wrap gap-0.5">
                            {(data.classesParJour?.[day.day + 1] ?? []).map(
                              (label) => (
                                <span
                                  key={label}
                                  className="rounded-md border px-1 py-0.5 text-[8px] font-semibold"
                                  style={{
                                    background: getClasseColorRgb(label)
                                      ? `rgb(${getClasseColorRgb(label)!.join(",")})`
                                      : undefined,
                                    color: getClasseColorRgb(label)
                                      ? "#fff"
                                      : undefined,
                                    borderColor: getClasseColorRgb(label)
                                      ? `rgb(${getClasseColorRgb(label)!.join(",")})`
                                      : undefined,
                                  }}
                                >
                                  {label}
                                </span>
                              ),
                            )}
                          </div>
                          <div className="flex flex-1 flex-col gap-1">
                            {items.map((item, i) => (
                              <Tooltip
                                key={i}
                                content={`${ITEM_LABELS[item.type]} : ${item.titre} · Cliquer pour changer la date`}
                              >
                                <button
                                  draggable={!saving}
                                  type="button"
                                  onClick={() => {
                                    if (!saving) setSelectedItem(item);
                                  }}
                                  onDragStart={(e) => {
                                    if (saving) {
                                      e.preventDefault();
                                      return;
                                    }
                                    setDragItem(item);
                                    e.dataTransfer.setData("text/plain", item.id);
                                    e.dataTransfer.effectAllowed = "move";
                                  }}
                                  onDragEnd={() => setDragItem(null)}
                                  className={`truncate rounded-md border px-1.5 py-1 text-[9px] font-semibold leading-tight text-left ${
                                    dragItem?.id === item.id ? "opacity-50" : ""
                                  } ${
                                    ITEM_STYLES[item.type]?.bg ??
                                    "bg-slate-500/10"
                                  } ${
                                    ITEM_STYLES[item.type]?.text ??
                                    "text-slate-300"
                                  } ${
                                    ITEM_STYLES[item.type]?.border ??
                                    "border-slate-500/40"
                                  }`}
                                >
                                  #{item.ordre}{" "}
                                  {item.classeLabel
                                    ? `[${item.classeLabel}] `
                                    : ""}
                                  {ITEM_LABELS[item.type]} {item.titre}
                                </button>
                              </Tooltip>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {selectedItem && (
        <Dialog
          open={!!selectedItem}
          onOpenChange={(open) => !open && setSelectedItem(null)}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Modifier la date</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <p className="text-xs text-slate-400">
                  {ITEM_LABELS[selectedItem.type]} : {selectedItem.titre}
                </p>
                <p className="text-[10px] text-slate-500">
                  {selectedItem.classeLabel
                    ? `Classe : ${selectedItem.classeLabel}`
                    : ""}{" "}
                  {selectedItem.date ? `Date : ${selectedItem.date}` : ""}
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Nouvelle date
                </label>
                <VoiceInput
                  type="date"
                  value={newDate}
                  onValueChange={(v) => setNewDate(v)}
                  disabled={saving}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setSelectedItem(null)}
                  disabled={saving}
                >
                  Annuler
                </Button>
                <Button onClick={saveDate} disabled={saving}>
                  {saving ? "Enregistrement..." : "Enregistrer"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
