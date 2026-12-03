"use client";

// ---------------------------------------------------------------------------
// Éditeur des créneaux horaires — un jeu par saison.
// Permet de renommer une saison, déplacer son début, ajouter / modifier /
// supprimer des créneaux, et affiche les alertes de parité entre les jeux.
// La grille étant commune (jour + position), deux jeux désalignés rendraient
// des cours invisibles dans une saison : d'où l'importance de ces alertes.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SECTIONS_EDT,
  TYPES_HORAIRE,
  validerCreneau,
  verifierParite,
  type HoraireLike,
} from "@/lib/edt";
import { showConfirmToast } from "@/lib/toast.actions";

const MOIS = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

export type SaisonEdt = {
  id: string;
  code: string;
  label: string;
  moisDebut: number;
  jourDebut: number;
  ordre: number;
  periode: string;
};

export type HoraireEdt = {
  id: string;
  debut: string;
  fin: string;
  position: number;
  section: string;
  type: string;
  saisonId: string;
};

type Ligne = {
  cle: string;
  id: string | null;
  position: number;
  debut: string;
  fin: string;
  section: string;
  type: string;
  modifie: boolean;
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

type Props = {
  saisons: SaisonEdt[];
  horaires: HoraireEdt[];
  saisonActiveId: string | null;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
};

export function CreneauxDialog({
  saisons,
  horaires,
  saisonActiveId,
  onClose,
  onChanged,
}: Props) {
  const [saisonId, setSaisonId] = useState<string>(
    saisonActiveId ?? saisons[0]?.id ?? "",
  );
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [label, setLabel] = useState("");
  const [moisDebut, setMoisDebut] = useState(9);
  const [jourDebut, setJourDebut] = useState(1);
  const [saisonModifiee, setSaisonModifiee] = useState(false);
  const [busy, setBusy] = useState(false);
  const [compteurNouveau, setCompteurNouveau] = useState(0);

  const saison = saisons.find((s) => s.id === saisonId) ?? null;

  // Alertes de parité calculées localement : on a déjà tous les jeux.
  const alertes = useMemo(
    () =>
      verifierParite(
        saisons,
        horaires as unknown as Pick<
          HoraireLike,
          "position" | "type" | "saisonId"
        >[],
      ),
    [saisons, horaires],
  );

  // Recharge les lignes dès qu'on change de jeu de saison.
  useEffect(() => {
    const duJeu = horaires
      .filter((h) => h.saisonId === saisonId)
      .sort((a, b) => a.position - b.position);
    setLignes(
      duJeu.map((h) => ({
        cle: h.id,
        id: h.id,
        position: h.position,
        debut: h.debut,
        fin: h.fin,
        section: h.section,
        type: h.type,
        modifie: false,
      })),
    );
  }, [horaires, saisonId]);

  useEffect(() => {
    if (!saison) return;
    setLabel(saison.label);
    setMoisDebut(saison.moisDebut);
    setJourDebut(saison.jourDebut);
    setSaisonModifiee(false);
  }, [saison]);

  const modifies = lignes.filter((l) => l.modifie).length;

  function majLigne(cle: string, patch: Partial<Ligne>) {
    setLignes((avant) =>
      avant.map((l) => (l.cle === cle ? { ...l, ...patch, modifie: true } : l)),
    );
  }

  function ajouterCreneau() {
    const maxPosition = lignes.reduce((m, l) => Math.max(m, l.position), 0);
    const derniere = lignes[lignes.length - 1];
    const cle = `nouveau-${compteurNouveau + 1}`;
    setCompteurNouveau((n) => n + 1);
    setLignes((avant) => [
      ...avant,
      {
        cle,
        id: null,
        position: maxPosition + 1,
        debut: "07:00",
        fin: "08:00",
        section: derniere?.section ?? "MATIN",
        type: "COURS",
        modifie: true,
      },
    ]);
  }

  async function enregistrerCreneaux() {
    if (!saisonId) return;

    // Validation locale avant d'envoyer : positions uniques et heures cohérentes.
    const positions = new Map<number, string>();
    for (const l of lignes) {
      const v = validerCreneau(l);
      if (!v.ok) {
        toast.error(`Position ${l.position} : ${v.erreur}`);
        return;
      }
      if (positions.has(v.valeur.position)) {
        toast.error(
          `La position ${v.valeur.position} est utilisée deux fois dans ce jeu.`,
        );
        return;
      }
      positions.set(v.valeur.position, l.cle);
    }

    const aTraiter = lignes.filter((l) => l.modifie);
    if (aTraiter.length === 0) return;

    setBusy(true);
    try {
      for (const l of aTraiter) {
        const payload = {
          position: l.position,
          debut: l.debut,
          fin: l.fin,
          section: l.section,
          type: l.type,
        };
        if (l.id) {
          await api(`/api/edt/horaires/${l.id}`, "PATCH", payload);
        } else {
          await api("/api/edt/horaires", "POST", { ...payload, saisonId });
        }
      }
      toast.success(`${aTraiter.length} créneau(x) enregistré(s)`);
      await onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function supprimerCreneau(ligne: Ligne) {
    if (!ligne.id) {
      setLignes((avant) => avant.filter((l) => l.cle !== ligne.cle));
      return;
    }
    const ok = await showConfirmToast({
      title: `Supprimer le créneau ${ligne.debut} – ${ligne.fin} ?`,
      description:
        "Les cours placés sur cette position devront être déplacés. La suppression est refusée s'il y en a.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/api/edt/horaires/${ligne.id}`, "DELETE");
      toast.success("Créneau supprimé");
      await onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function enregistrerSaison() {
    if (!saison) return;
    setBusy(true);
    try {
      await api(`/api/edt/saisons/${saison.id}`, "PATCH", {
        label,
        moisDebut,
        jourDebut,
      });
      toast.success("Saison mise à jour");
      setSaisonModifiee(false);
      await onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function supprimerSaison() {
    if (!saison) return;
    const ok = await showConfirmToast({
      title: `Supprimer « ${saison.label} » ?`,
      description:
        "Tous les créneaux de ce jeu seront supprimés. La grille, elle, est conservée : elle est commune aux saisons.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/api/edt/saisons/${saison.id}`, "DELETE");
      toast.success("Saison supprimée");
      await onChanged();
      onClose();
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
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Créneaux horaires</DialogTitle>
          <DialogDescription>
            Chaque saison possède son propre jeu d'horaires. La grille des cours
            est commune : elle est repérée par le jour et la position du
            créneau, les heures affichées suivent donc automatiquement la
            saison.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[68vh] space-y-5 overflow-y-auto pr-1">
          {alertes.length > 0 && (
            <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
              <p className="text-xs font-semibold text-amber-400">
                Jeux de créneaux désalignés
              </p>
              {alertes.map((a) => (
                <p key={a} className="text-xs text-amber-300/90">
                  {a}
                </p>
              ))}
            </div>
          )}

          {/* Sélecteur de jeu de saison */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-1.5">
              <Label>Jeu de créneaux</Label>
              <Select value={saisonId} onValueChange={setSaisonId}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner…" />
                </SelectTrigger>
                <SelectContent>
                  {saisons.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label} — {s.periode}
                      {s.id === saisonActiveId ? " (active)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {saison?.id === saisonActiveId && (
              <Badge variant="success">Saison en cours</Badge>
            )}
          </div>

          {/* Réglages de la saison */}
          {saison && (
            <div className="space-y-3 rounded-lg border border-[#1e293b] bg-[rgba(15,23,42,0.6)] p-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
                <div className="space-y-1.5">
                  <Label>Libellé</Label>
                  <VoiceInput
                    spell="texte"
                    value={label}
                    placeholder="Saison A"
                    onValueChange={(v) => {
                      setLabel(v);
                      setSaisonModifiee(true);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Débute le</Label>
                  <Select
                    value={String(jourDebut)}
                    onValueChange={(v) => {
                      setJourDebut(Number(v));
                      setSaisonModifiee(true);
                    }}
                  >
                    <SelectTrigger className="w-20">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((j) => (
                        <SelectItem key={j} value={String(j)}>
                          {j}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Mois</Label>
                  <Select
                    value={String(moisDebut)}
                    onValueChange={(v) => {
                      setMoisDebut(Number(v));
                      setSaisonModifiee(true);
                    }}
                  >
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MOIS.map((m, i) => (
                        <SelectItem key={m} value={String(i + 1)}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-2">
                  <Button
                    size="sm"
                    disabled={busy || !saisonModifiee}
                    onClick={enregistrerSaison}
                  >
                    Enregistrer
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={supprimerSaison}
                  >
                    Supprimer
                  </Button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Période actuelle : {saison.periode}. La fin est déduite du début
                de la saison suivante, il n'y a donc jamais de trou ni de
                chevauchement.
              </p>
            </div>
          )}

          {/* Liste des créneaux du jeu */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Créneaux ({lignes.length})</p>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={ajouterCreneau}
              >
                Ajouter un créneau
              </Button>
            </div>

            {lignes.length === 0 && (
              <p className="rounded-lg border border-dashed border-[#1e293b] p-4 text-center text-xs text-slate-500">
                Aucun créneau dans ce jeu. Ajoutez-en au moins un pour pouvoir
                placer des cours.
              </p>
            )}

            <div className="space-y-1.5">
              {lignes.map((l) => (
                <div
                  key={l.cle}
                  className="grid grid-cols-[3.5rem_5rem_5rem_9rem_9rem_auto] items-center gap-2 rounded-lg border border-[#1e293b] bg-[rgba(15,23,42,0.5)] p-2"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase text-slate-500">
                      Pos.
                    </span>
                    <VoiceInput
                      type="number"
                      min={1}
                      value={l.position}
                      onValueChange={(v) =>
                        majLigne(l.cle, { position: Number(v) })
                      }
                      className="h-8"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase text-slate-500">
                      Début
                    </span>
                    <VoiceInput
                      spell="time"
                      value={l.debut}
                      placeholder="07:00"
                      onValueChange={(v) =>
                        majLigne(l.cle, { debut: v })
                      }
                      className="h-8"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase text-slate-500">
                      Fin
                    </span>
                    <VoiceInput
                      spell="time"
                      value={l.fin}
                      placeholder="08:00"
                      onValueChange={(v) => majLigne(l.cle, { fin: v })}
                      className="h-8"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase text-slate-500">
                      Section
                    </span>
                    <Select
                      value={l.section}
                      onValueChange={(v) => majLigne(l.cle, { section: v })}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SECTIONS_EDT.map((s) => (
                          <SelectItem key={s.valeur} value={s.valeur}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase text-slate-500">
                      Nature
                    </span>
                    <Select
                      value={l.type}
                      onValueChange={(v) => majLigne(l.cle, { type: v })}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TYPES_HORAIRE.map((t) => (
                          <SelectItem key={t.valeur} value={t.valeur}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-1 pt-4">
                    {l.modifie && (
                      <span className="text-[10px] text-amber-400">
                        modifié
                      </span>
                    )}
                    <Tooltip content="Supprimer ce créneau">
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => supprimerCreneau(l)}
                        aria-label="Supprimer ce créneau"
                      >
                        ✕
                      </Button>
                    </Tooltip>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Fermer
          </Button>
          <Button
            onClick={enregistrerCreneaux}
            disabled={busy || modifies === 0}
          >
            {busy
              ? "Enregistrement…"
              : modifies > 0
                ? `Enregistrer ${modifies} modification(s)`
                : "Aucune modification"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
