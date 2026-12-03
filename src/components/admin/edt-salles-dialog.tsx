"use client";

// ---------------------------------------------------------------------------
// Gestion des salles (LieuEcole) : libellé + capacité.
// Édition en ligne, comme l'éditeur de créneaux : on modifie plusieurs lignes
// puis on enregistre d'un coup. La capacité sert aux alertes de surcapacité
// (une salle prévue pour 20 alors que la classe compte 32 élèves).
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VoiceInput } from "@/components/ui/voice-input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { showConfirmToast } from "@/lib/toast.actions";

export type SalleEdt = {
  id: string;
  label: string;
  taux: number | null;
};

type Ligne = {
  cle: string;
  id: string | null;
  label: string;
  taux: string;
  modifie: boolean;
  usage: number;
};

async function api<T>(url: string, method: string, body?: unknown): Promise<T> {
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

/** Même normalisation que l'API, pour détecter les doublons avant l'envoi. */
function normaliser(value: string): string {
  return value
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

type SalleApi = SalleEdt & {
  _count?: { classes?: number; grillesEmploiTemps?: number };
};

type Props = {
  onClose: () => void;
  onChanged: () => Promise<void> | void;
};

export function SallesDialog({ onClose, onChanged }: Props) {
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [compteurNouveau, setCompteurNouveau] = useState(0);

  async function charger() {
    setLoading(true);
    try {
      const salles = await api<SalleApi[]>("/api/lieux", "GET");
      setLignes(
        salles.map((s) => ({
          cle: s.id,
          id: s.id,
          label: s.label,
          taux: s.taux === null || s.taux === undefined ? "" : String(s.taux),
          modifie: false,
          usage: (s._count?.grillesEmploiTemps ?? 0) + (s._count?.classes ?? 0),
        })),
      );
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void charger();
    // Chargement unique à l'ouverture : les props parentes ne changent pas
    // tant que cette modale est affichée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const modifies = lignes.filter((l) => l.modifie).length;

  function majLigne(cle: string, patch: Partial<Ligne>) {
    setLignes((avant) =>
      avant.map((l) => (l.cle === cle ? { ...l, ...patch, modifie: true } : l)),
    );
  }

  function ajouterSalle() {
    const cle = `nouveau-${compteurNouveau + 1}`;
    setCompteurNouveau((n) => n + 1);
    setLignes((avant) => [
      ...avant,
      { cle, id: null, label: "", taux: "", modifie: true, usage: 0 },
    ]);
  }

  async function enregistrer() {
    // Validation locale : libellé non vide, pas de doublon, capacité cohérente.
    const vus = new Map<string, string>();
    for (const l of lignes) {
      const label = l.label.trim();
      if (!label) {
        toast.error("Chaque salle doit avoir un libellé.");
        return;
      }
      const cle = normaliser(label);
      if (vus.has(cle)) {
        toast.error(`« ${label} » est saisie deux fois.`);
        return;
      }
      vus.set(cle, l.cle);
      if (l.taux.trim() !== "") {
        const n = Number(l.taux);
        if (!Number.isInteger(n) || n < 0) {
          toast.error(
            `« ${label} » : la capacité doit être un entier positif, ou vide pour illimité.`,
          );
          return;
        }
      }
    }

    const aTraiter = lignes.filter((l) => l.modifie);
    if (aTraiter.length === 0) return;

    setBusy(true);
    try {
      for (const l of aTraiter) {
        const payload = { label: l.label.trim(), taux: l.taux.trim() };
        if (l.id) {
          await api(`/api/lieux/${l.id}`, "PATCH", payload);
        } else {
          await api("/api/lieux", "POST", payload);
        }
      }
      toast.success(`${aTraiter.length} salle(s) enregistrée(s)`);
      await onChanged();
      await charger();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function supprimer(ligne: Ligne) {
    if (!ligne.id) {
      setLignes((avant) => avant.filter((l) => l.cle !== ligne.cle));
      return;
    }
    const ok = await showConfirmToast({
      title: `Supprimer la salle « ${ligne.label} » ?`,
      description:
        "La suppression est refusée si des cours ou des classes y sont rattachés.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/api/lieux/${ligne.id}`, "DELETE");
      toast.success("Salle supprimée");
      await onChanged();
      await charger();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Salles &amp; lieux de cours</DialogTitle>
          <DialogDescription>
            Une salle est optionnelle dans la grille : sans salle, deux cours
            peuvent se tenir au même moment sans alerte. Renseigner la capacité
            active les avertissements de surcapacité.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
          {loading ? (
            <LoadingSpinner className="h-32 w-full" label="Chargement..." />
          ) : lignes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#1e293b] p-4 text-center text-xs text-slate-500">
              Aucune salle enregistrée. La grille fonctionne quand même, mais
              aucun contrôle d'occupation ne sera possible.
            </p>
          ) : (
            <div className="space-y-1.5">
              {lignes.map((l) => (
                <div
                  key={l.cle}
                  className="grid grid-cols-[1fr_7rem_auto] items-center gap-2 rounded-lg border border-[#1e293b] bg-[rgba(15,23,42,0.5)] p-2"
                >
                  <VoiceInput
                    spell="texte"
                    value={l.label}
                    placeholder="Salle A / Labo informatique"
                    onValueChange={(v) => majLigne(l.cle, { label: v })}
                    className="h-8"
                  />
                  <div className="space-y-0.5">
                    <VoiceInput
                      type="number"
                      min={0}
                      value={l.taux}
                      placeholder="Capacité"
                      onValueChange={(v) =>
                        majLigne(l.cle, { taux: v })
                      }
                      className="h-8"
                    />
                    <span className="text-[10px] text-slate-500">
                      {l.taux.trim() === "" ? "illimitée" : `${l.taux} places`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {l.modifie ? (
                      <span className="text-[10px] text-amber-400">
                        modifié
                      </span>
                    ) : l.usage > 0 ? (
                      <span className="text-[10px] text-slate-500">
                        {l.usage} usage(s)
                      </span>
                    ) : null}
                    <Tooltip
                      content={`Supprimer ${l.label || "cette salle"}`}
                    >
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void supprimer(l)}
                        aria-label={`Supprimer ${l.label || "cette salle"}`}
                      >
                        ✕
                      </Button>
                    </Tooltip>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="outline"
            size="sm"
            disabled={busy || loading}
            onClick={ajouterSalle}
          >
            Ajouter une salle
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Fermer
            </Button>
            <Button
              onClick={enregistrer}
              disabled={busy || loading || modifies === 0}
            >
              {busy
                ? "Enregistrement…"
                : modifies > 0
                  ? `Enregistrer ${modifies} modification(s)`
                  : "Aucune modification"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
