"use client";

import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { FpjPresenceItem } from "./edt-fpj-entry-dialog";

type EdtFpjPresencesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  month: string;
  reloadKey: number;
  onEdit: (presence: FpjPresenceItem) => void;
};

function formatDate(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString(
    "fr-FR",
    { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" },
  );
}

function formatTime(value: string) {
  const [hours, minutes] = value.split(":");
  return `${Number(hours)}h${minutes}`;
}

export function EdtFpjPresencesDialog({
  open,
  onOpenChange,
  month,
  reloadKey,
  onEdit,
}: EdtFpjPresencesDialogProps) {
  const [presences, setPresences] = useState<FpjPresenceItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const controller = new AbortController();
    setLoading(true);

    void (async () => {
      try {
        const response = await fetch(
          `/api/edt/fpj-presences?month=${encodeURIComponent(month)}`,
          { credentials: "include", signal: controller.signal },
        );
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          presences?: FpjPresenceItem[];
        };
        if (!response.ok) {
          throw new Error(payload.error || "Impossible de charger les présences.");
        }
        if (active) {
          setPresences(
            Array.isArray(payload.presences) ? payload.presences : [],
          );
        }
      } catch (error) {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          toast.error(
            error instanceof Error
              ? error.message
              : "Impossible de charger les présences.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [month, open, reloadKey]);

  const monthLabel = new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString(
    "fr-FR",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Présences FPJ — {monthLabel}</DialogTitle>
          <DialogDescription>
            Les présences sont classées par date, puis par heure de début.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Chargement des présences...
          </p>
        ) : presences.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Aucune présence enregistrée pour ce mois.
          </p>
        ) : (
          <div className="space-y-2">
            {presences.map((presence) => {
              const classe =
                presence.classe?.label ??
                (presence.classeType
                  ? `Type de classe · ${presence.classeType.label}`
                  : "Classe inconnue");
              const statutLabel =
                presence.statut === "FAIT"
                  ? "Fait"
                  : presence.statut === "VERROUILLE"
                    ? "Verrouillé"
                    : "Non fait";

              return (
                <div
                  key={presence.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#1e293b] bg-[#0f172a] px-3 py-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="font-medium text-slate-100">
                        {formatDate(presence.date)}
                      </span>
                      <span className="text-slate-300">
                        {formatTime(presence.debut)}–{formatTime(presence.fin)}
                      </span>
                      <span className="text-slate-300">{classe}</span>
                      <span className="text-slate-400">{statutLabel}</span>
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {presence.lieuEcole?.label ?? "Aucune salle"}
                      {presence.observations
                        ? ` · ${presence.observations}`
                        : ""}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="shrink-0"
                    onClick={() => onEdit(presence)}
                    aria-label={`Modifier la présence du ${formatDate(presence.date)}`}
                  >
                    <Pencil className="size-4" />
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
