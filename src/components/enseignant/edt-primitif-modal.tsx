"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getClasseColorRgb } from "@/lib/badge-colors";
import { libelleHoraire } from "@/lib/edt";

export type EdtPrimitifCell = {
  id?: string;
  edtSemaineId?: string;
  jour?: number;
  position?: number;
  classeId?: string | null;
  matiereId?: string | null;
  enseignantId?: string | null;
  lieuId?: string | null;
  horaireId?: string | null;
  classe?: { id: string; label: string } | null;
};

export type EdtPrimitifModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  semainesEdt?: Array<{ id: string; reference: boolean; debut: string; fin: string }>;
  grilles?: any[];
  jours?: Array<{ valeur: number; label: string }>;
  tousHoraires?: any[];
  saisonId?: string | null;
  edtPrimitifData?: Record<string, EdtPrimitifCell>;
  onUpdateCell?: (
    jour: number,
    position: number,
    field: "classeId" | "matiereId" | "enseignantId" | "lieuId" | "horaireId",
    value: string | null,
  ) => void;
  onRefresh?: () => void;
  repartitions?: Array<{ id: string; date: string; classeId: string; position: number }>;
  classes?: Array<{ id: string; label: string }>;
  defaultEnseignantId?: string | null;
  defaultMatiereId?: string | null;
};

const JOURS_DEFAUT = [
  { valeur: 1, label: "Lundi" },
  { valeur: 2, label: "Mardi" },
  { valeur: 3, label: "Mercredi" },
  { valeur: 4, label: "Jeudi" },
  { valeur: 5, label: "Vendredi" },
  { valeur: 6, label: "Samedi" },
];

export function EdtPrimitifModal({
  open,
  onOpenChange,
  semainesEdt = [],
  grilles = [],
  jours = [],
  tousHoraires = [],
  saisonId = null,
  edtPrimitifData = {},
  onUpdateCell,
  onRefresh,
  repartitions = [],
  classes: classesProp = [],
  defaultEnseignantId = null,
  defaultMatiereId = null,
}: EdtPrimitifModalProps) {
  const [localData, setLocalData] = useState<Record<string, EdtPrimitifCell>>({});
  const [loading, setLoading] = useState(false);
  const [semaines, setSemaines] = useState(semainesEdt);
  const [horaires, setHoraires] = useState(tousHoraires);
  const [classes, setClasses] = useState(classesProp);
  const [grillesLocal, setGrillesLocal] = useState(grilles);
  const [repartitionsLocal, setRepartitionsLocal] = useState(repartitions);

  useEffect(() => {
    if (!open) return;
    setLocalData({ ...edtPrimitifData });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const [semainesRes, horairesRes, classesRes, repartitionsRes] = await Promise.all([
          fetch("/api/enseignant/edt-primitif/semaines", { credentials: "include" }),
          fetch("/api/enseignant/horaires", { credentials: "include" }),
          fetch("/api/classes?scope=all", { credentials: "include" }),
          fetch("/api/repartitions", { credentials: "include" }),
        ]);

        let refSemaineId: string | null = null;
        if (semainesRes.ok && alive) {
          const data = await semainesRes.json().catch(() => ({}));
          const semainesList = Array.isArray(data?.semaines) ? data.semaines : [];
          setSemaines(semainesList);
          const ref = semainesList.find((s: any) => s.reference);
          if (ref) refSemaineId = ref.id;
          console.log("[EdtPrimitifModal] semaines", semainesList, "refSemaineId", refSemaineId);
        } else {
          console.log("[EdtPrimitifModal] semaines status", semainesRes.status);
        }
        if (horairesRes.ok && alive) {
          const data = await horairesRes.json().catch(() => ({}));
          setHoraires(Array.isArray(data?.horaires) ? data.horaires : []);
          console.log("[EdtPrimitifModal] horaires loaded", Array.isArray(data?.horaires) ? data.horaires.length : 0);
        } else {
          console.log("[EdtPrimitifModal] horaires status", horairesRes.status);
        }
        if (classesRes.ok && alive) {
          const data = await classesRes.json().catch(() => []);
          setClasses(Array.isArray(data) ? data : []);
          console.log("[EdtPrimitifModal] classes loaded", Array.isArray(data) ? data.length : 0);
        } else {
          console.log("[EdtPrimitifModal] classes status", classesRes.status);
        }
        if (repartitionsRes.ok && alive) {
          const data = await repartitionsRes.json().catch(() => []);
          setRepartitionsLocal(Array.isArray(data) ? data : []);
        }

        if (refSemaineId && alive) {
          console.log("[EdtPrimitifModal] loading edt primitif for", refSemaineId);
          const edtRes = await fetch(`/api/enseignant/edt-primitif?edtSemaineId=${encodeURIComponent(refSemaineId)}`, { credentials: "include" });
          console.log("[EdtPrimitifModal] edt status", edtRes.status);
          if (edtRes.ok && alive) {
            const payload = await edtRes.json().catch(() => ({ items: [] }));
            const items = Array.isArray(payload?.items) ? payload.items : [];
            console.log("[EdtPrimitifModal] edt items", items.length);
            setGrillesLocal(items);
            const map: Record<string, EdtPrimitifCell> = {};
            for (const item of items) {
              const key = `${item.jour}:${item.position}`;
              map[key] = {
                id: item.id,
                edtSemaineId: item.edtSemaineId,
                jour: item.jour,
                position: item.position,
                classeId: item.classe?.id ?? null,
                matiereId: item.matiere?.id ?? null,
                enseignantId: item.enseignant?.id ?? null,
                lieuId: item.lieuEcole?.id ?? null,
                horaireId: item.horaireId ?? null,
                classe: item.classe ?? null,
              };
            }
            setLocalData(map);
          }
        } else {
          console.log("[EdtPrimitifModal] no refSemaineId");
        }
      } catch (e) {
        console.error("[EdtPrimitifModal] load error", e);
      }
      if (alive) setLoading(false);
      return () => {
        alive = false;
      };
    })();
  }, [open]);

  const refSemaine = semaines.find((s) => s.reference) ?? semaines[0] ?? null;
  const refGrilles = refSemaine ? grillesLocal.filter((g) => g.edtSemaineId === refSemaine.id) : grillesLocal;
  const parCelluleRef = new Map<string, any[]>();
  for (const course of refGrilles) {
    const key = `${course.jour}:${course.position}`;
    parCelluleRef.set(key, [...(parCelluleRef.get(key) ?? []), course]);
  }
  const joursDisponibles = jours.length > 0 ? jours : JOURS_DEFAUT;
  const classesDisponibles = classes;

  const updateCell = async (
    jour: number,
    position: number,
    field: "classeId" | "matiereId" | "enseignantId" | "lieuId" | "horaireId",
    value: string | null,
  ) => {
    const key = `${jour}:${position}`;
    if (!refSemaine) return;
    const current = localData[key] ?? {};
    const previousId = current.id;

    if (value === null && previousId) {
      setLocalData((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      try {
        const res = await fetch(
          `/api/enseignant/edt-primitif?edtSemaineId=${encodeURIComponent(refSemaine.id)}&jour=${jour}&position=${position}`,
          { method: "DELETE", credentials: "include" },
        );
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(json.error ?? "delete_failed");
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erreur lors de la suppression");
        await onRefresh?.();
      }
      const refSemaineForDelete = semainesEdt.find((s) => s.reference) ?? refSemaine;
      if (refSemaineForDelete) {
        const deleteDate = new Date(refSemaineForDelete.debut);
        deleteDate.setDate(deleteDate.getDate() + (jour - 1));
        const deleteDateStr = deleteDate.toISOString().slice(0, 10);
        const deleteTarget = repartitions.find(
          (r) => r.date === deleteDateStr && r.classeId === current.classeId && r.position === position,
        );
        if (deleteTarget?.id) {
          await fetch(`/api/repartitions/${deleteTarget.id}`, {
            method: "DELETE",
            credentials: "include",
          }).catch(() => {});
        }
      }
      return;
    }

    const horaireParPosition = new Map(
      tousHoraires.map((h: any) => [h.position, h.id]),
    );

    const enseignantId =
      field === "enseignantId" ? value : (current.enseignantId ?? defaultEnseignantId ?? null);
    const matiereId =
      field === "matiereId" ? value : (current.matiereId ?? defaultMatiereId ?? null);
    const horaireId =
      field === "horaireId" ? value : (current.horaireId ?? horaireParPosition.get(position) ?? null);

    const payload = {
      edtSemaineId: refSemaine.id,
      jour,
      position,
      classeId: field === "classeId" ? value : (current.classeId ?? null),
      matiereId,
      enseignantId,
      lieuId: field === "lieuId" ? value : (current.lieuId ?? null),
      horaireId,
    };

    setLocalData((prev) => {
      const next = { ...prev, [key]: { ...(prev[key] ?? {}), [field]: value, enseignantId, matiereId, horaireId } };
      return next;
    });

    try {
      const res = await fetch("/api/enseignant/edt-primitif", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { item?: any; error?: string } | null;
      if (!res.ok || json?.error) {
        throw new Error(json?.error ?? "save_failed");
      }
      if (json?.item?.id) {
        setLocalData((prev) => {
          const cell = prev[key];
          if (!cell) return prev;
          return { ...prev, [key]: { ...cell, id: json.item.id } };
        });
      }

      if (payload.classeId) {
        const date = new Date(refSemaine.debut);
        date.setDate(date.getDate() + (jour - 1));
        const dateStr = date.toISOString().slice(0, 10);
        const existing = repartitions.find(
          (r) => r.date === dateStr && r.classeId === payload.classeId && r.position === position,
        );
        const repartitionPayload: Record<string, unknown> = { date: dateStr, classeId: payload.classeId, position };
        if (existing?.id) {
          await fetch(`/api/repartitions/${existing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(repartitionPayload),
          }).catch(() => {});
        } else {
          await fetch("/api/repartitions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(repartitionPayload),
          }).catch(() => {});
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erreur lors de l'enregistrement");
      await onRefresh?.();
    }
  };

  const cellulesAvecClasse = Object.values(localData).filter((cell) => cell.classeId).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!max-w-[80vw] w-[80vw]">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>EDT primitif</DialogTitle>
        </DialogHeader>
        <div className="overflow-y-auto px-4">
            <div className="space-y-1.5 border border-[#1e293b] rounded-2xl p-2 bg-[#0f172a]">
              <div className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5">
                <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[11px] uppercase tracking-wide text-slate-500">
                  Horaire
                </div>
                {joursDisponibles.map((jour) => (
                  <div
                    key={jour.valeur}
                    className={`flex items-center justify-center rounded-lg px-2 py-2 text-center text-xs font-semibold ${jour.valeur === new Date().getDay() ? "bg-[#0072CE]/25 text-[#8fd0ff] ring-1 ring-[#0072CE]/50" : "bg-[#0f172a] text-slate-300"}`}
                  >
                    {jour.label}
                  </div>
                ))}
              </div>
              {(() => {
                const positions = Array.from(
                  new Set(grillesLocal.map((item: any) => item.position)),
                ).sort((a: number, b: number) => a - b);

                if (positions.length === 0) {
                  return (
                    <div className="p-4 text-center text-xs text-slate-400">
                      Aucune donnée EDT pour cette semaine.
                    </div>
                  );
                }

                return positions.map((position: number) => {
                  const isPause = horaires.some(
                    (h: any) => h.position === position && h.type === "PAUSE",
                  );

                  if (isPause) {
                    const horaire = horaires.find((h: any) => h.position === position);
                    return (
                      <div
                        key={position}
                        className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5"
                      >
                        <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[10px] text-slate-400">
                          {horaire ? libelleHoraire(horaire.debut, horaire.fin) : `Position ${position}`}
                        </div>
                        <div className="col-span-6 flex items-center justify-center rounded-lg border border-dashed border-[#1e293b] bg-[repeating-linear-gradient(45deg,rgba(30,41,59,0.35)_0_6px,transparent_6px_12px)] px-2 text-[11px] text-slate-500">
                          Récréation
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={position}
                      className="grid grid-cols-[7rem_repeat(6,minmax(0,1fr))] gap-1.5"
                    >
                      <div className="flex items-center justify-center rounded-lg bg-[#0f172a] px-2 text-[10px] text-slate-500">
                        <span className="font-medium text-slate-400">
                          {(() => {
                            const horaire = horaires.find((h: any) => h.position === position);
                            if (horaire) return libelleHoraire(horaire.debut, horaire.fin);
                            return `Position ${position}`;
                          })()}
                        </span>
                      </div>
                      {joursDisponibles.map((jour) => {
                        const key = `${jour.valeur}:${position}`;
                        const primitive = localData[key];
                        const classeRgb = primitive?.classeId
                          ? (() => {
                              const cls = classesDisponibles.find((c) => c.id === primitive.classeId);
                              return cls ? getClasseColorRgb(cls.label) : null;
                            })()
                          : null;
                        const cellBackground = classeRgb
                          ? `rgb(${classeRgb[0]} ${classeRgb[1]} ${classeRgb[2]} / 0.35)`
                          : undefined;
                        const cellBorder = classeRgb
                          ? `rgb(${classeRgb[0]} ${classeRgb[1]} ${classeRgb[2]} / 0.55)`
                          : undefined;
                        return (
                          <div
                            key={jour.valeur}
                            className={`flex h-[2.8rem] flex-col gap-1 rounded-lg border p-1 transition-colors hover:border-[#334155] ${classeRgb ? "" : "border-[#1e293b] bg-[#0f172a]/40"}`}
                            style={
                              classeRgb
                                ? { background: cellBackground, borderColor: cellBorder, color: "#ffffff" }
                                : undefined
                            }
                          >
                            <Select
                              value={primitive?.classeId ?? ""}
                              onValueChange={(value) => {
                                void updateCell(jour.valeur, position, "classeId", value === "__none__" ? null : value);
                              }}
                            >
                              <SelectTrigger className="h-full w-full border-0 bg-transparent text-left text-xs">
                                <SelectValue placeholder="Classe" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">
                                  <span className="text-slate-400">Aucune</span>
                                </SelectItem>
                                {classesDisponibles.length > 0 ? (
                                  classesDisponibles.map((classe) => (
                                    <SelectItem key={classe.id} value={classe.id}>
                                      {classe.label}
                                    </SelectItem>
                                  ))
                                ) : (
                                  <SelectItem value="__none__" disabled>
                                    Aucune classe disponible
                                  </SelectItem>
                                )}
                              </SelectContent>
                            </Select>
                          </div>
                        );
                      })}
                    </div>
                  );
                });
              })()}
            </div>
        </div>
        <div className="px-4 py-2 text-xs text-slate-400">
          {cellulesAvecClasse} case(s) avec classe
        </div>
      </DialogContent>
    </Dialog>
  );
}
