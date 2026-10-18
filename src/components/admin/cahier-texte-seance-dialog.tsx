"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { VoiceTextarea } from "@/components/ui/voice-textarea";
import { JOURS_EDT, libelleHoraire } from "@/lib/edt";

const NONE = "__none__";

export type PresetSeance = {
  classeId?: string;
  matiereId?: string;
  semaine?: number;
  jour?: number;
  position?: number;
};

async function api<T>(url: string, method: "POST" | "PATCH", body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erreur ${res.status}`);
  }
  return data as T;
}

const OPTIONS_JOUR = [
  ...JOURS_EDT.map((j) => ({ valeur: String(j.valeur), label: j.label })),
];

export function SeanceDialog({
  seance,
  preset,
  onClose,
  onSaved,
}: {
  seance: {
    id: string;
    date: string | null;
    jour: number;
    position: number;
    task: string | null;
    devoir: string | null;
    classeId: string;
    matiereId: string;
    enseignantId: string | null;
  } | null;
  preset?: { classeId?: string; matiereId?: string; jour?: number; position?: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!seance;
  const [busy, setBusy] = useState(false);
  const [classeId, setClasseId] = useState(seance?.classeId ?? preset?.classeId ?? NONE);
  const [matiereId, setMatiereId] = useState(seance?.matiereId ?? preset?.matiereId ?? NONE);
  const [date, setDate] = useState(seance?.date ?? "");
  const [jour, setJour] = useState(String(seance?.jour ?? preset?.jour ?? 1));
  const [position, setPosition] = useState(String(seance?.position ?? preset?.position ?? 0));
  const [contenu, setContenu] = useState(seance?.task ?? "");
  const [devoir, setDevoir] = useState(seance?.devoir ?? "");
  const [classes, setClasses] = useState<{ id: string; label: string }[]>([]);
  const [matieres, setMatieres] = useState<{ id: string; label: string }[]>([]);
  const [horaires, setHoraires] = useState<{ id: string; position: number; debut: string; fin: string }[]>([]);

  useEffect(() => {
    Promise.all([
      fetch("/api/repartitions", { credentials: "include" }).then((r) => r.json()),
    ]).then((json) => {
      const data = json as {
        classes?: { id: string; label: string }[];
        matieres?: { id: string; label: string }[];
        horaires?: { id: string; position: number; debut: string; fin: string }[];
      };
      if (data.classes) setClasses(data.classes);
      if (data.matieres) setMatieres(data.matieres);
      if (data.horaires) setHoraires(data.horaires);
    }).catch(() => {});
  }, []);

  const creneaux = horaires.filter((h) => h.position > 0);

  async function handleSubmit() {
    if (classeId === NONE || matiereId === NONE) {
      toast.error("Classe et matière sont requises.");
      return;
    }
    if (!date) {
      toast.error("La date est requise.");
      return;
    }
    const trimmedContenu = contenu.trim();
    if (!trimmedContenu) {
      toast.error("Le contenu de la séance est requis.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        classeId,
        matiereId,
        date,
        jour: Number(jour),
        position: Number(position),
        contenu: trimmedContenu,
        devoir: devoir.trim() || null,
      };
      if (isEdit && seance) {
        await api(`/api/repartitions/${seance.id}`, "PATCH", payload);
        toast.success("Séance mise à jour.");
      } else {
        await api("/api/repartitions", "POST", payload);
        toast.success("Séance créée.");
      }
      onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Modifier la séance" : "Nouvelle séance"}</DialogTitle>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Classe</Label>
              <Select value={classeId} onValueChange={setClasseId} disabled={busy || isEdit}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner…" />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Matière</Label>
              <Select value={matiereId} onValueChange={setMatiereId} disabled={busy || isEdit}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner…" />
                </SelectTrigger>
                <SelectContent>
                  {matieres.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <VoiceInput
                type="date"
                value={date}
                disabled={busy || isEdit}
                onValueChange={(v) => setDate(v)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Jour</Label>
              <Select value={jour} onValueChange={setJour} disabled={busy}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OPTIONS_JOUR.map((o) => (
                    <SelectItem key={o.valeur} value={o.valeur}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Position / Créneau</Label>
              <Select value={position} onValueChange={setPosition} disabled={busy}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Hors créneau</SelectItem>
                  {creneaux.map((h) => (
                    <SelectItem key={h.id} value={String(h.position)}>
                      P{h.position} · {libelleHoraire(h.debut, h.fin)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Contenu de la séance</Label>
            <VoiceTextarea
              value={contenu}
              rows={3}
              placeholder="Ce qui a été vu en classe…"
              disabled={busy}
              onValueChange={(v) => setContenu(v)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Devoir donné</Label>
              <VoiceTextarea
                value={devoir}
                rows={2}
                placeholder="Exercices à rendre, leçon à revoir…"
                disabled={busy}
                onValueChange={(v) => setDevoir(v)}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button onClick={handleSubmit} disabled={busy}>
            {busy ? "Enregistrement…" : isEdit ? "Enregistrer" : "Créer la séance"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
