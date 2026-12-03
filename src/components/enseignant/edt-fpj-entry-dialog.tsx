"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parserHoraireBrutFpj } from "@/lib/fpj.utils";

type Option = { id: string; label: string };
type Situation = "NON_FAIT" | "FAIT" | "VERROUILLE";

export type FpjPresenceItem = {
  id: string;
  date: string;
  debut: string;
  fin: string;
  observations: string | null;
  statut: Situation;
  classeId: string | null;
  classeTypeId: string | null;
  lieuId: string | null;
  classe: Option | null;
  classeType: Option | null;
  lieuEcole: Option | null;
};

type EdtFpjEntryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
  dateInitiale: string;
  jourLabel: string;
  classes: Option[];
  classeTypes: Option[];
  salles: Option[];
  initialPresence?: FpjPresenceItem | null;
};

const AUCUNE_SALLE = "__aucune_salle__";

export function EdtFpjEntryDialog({
  open,
  onOpenChange,
  onSaved,
  dateInitiale,
  jourLabel,
  classes,
  classeTypes,
  salles,
  initialPresence = null,
}: EdtFpjEntryDialogProps) {
  const [date, setDate] = useState(dateInitiale);
  const [classeSelection, setClasseSelection] = useState("");
  const [horaireBrut, setHoraireBrut] = useState("");
  const [observations, setObservations] = useState("");
  const [lieuId, setLieuId] = useState(AUCUNE_SALLE);
  const [statut, setStatut] = useState<Situation>("NON_FAIT");
  const [saving, setSaving] = useState(false);

  const horaireParse = useMemo(
    () => parserHoraireBrutFpj(horaireBrut),
    [horaireBrut],
  );

  useEffect(() => {
    if (!open) return;
    setDate(initialPresence?.date.slice(0, 10) ?? dateInitiale);
    setClasseSelection(
      initialPresence?.classeId
        ? `classe:${initialPresence.classeId}`
        : initialPresence?.classeTypeId
          ? `type:${initialPresence.classeTypeId}`
          : "",
    );
    setHoraireBrut(
      initialPresence
        ? `${initialPresence.debut.replace(":", "h")}-${initialPresence.fin.replace(":", "h")}`
        : "",
    );
    setObservations(initialPresence?.observations ?? "");
    setLieuId(initialPresence?.lieuId ?? AUCUNE_SALLE);
    setStatut(initialPresence?.statut ?? "NON_FAIT");
  }, [dateInitiale, initialPresence, open]);

  async function enregistrer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!date || !classeSelection || !horaireParse) {
      toast.error(
        "Veuillez renseigner la date, la classe et un horaire valide (ex. 11h30-13h30).",
      );
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(
        initialPresence
          ? `/api/edt/fpj-presences?id=${encodeURIComponent(initialPresence.id)}`
          : "/api/edt/fpj-presences",
        {
          method: initialPresence ? "PATCH" : "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date,
            classeId: classeSelection.startsWith("classe:")
              ? classeSelection.slice("classe:".length)
              : null,
            classeTypeId: classeSelection.startsWith("type:")
              ? classeSelection.slice("type:".length)
              : null,
            horaireBrut,
            observations,
            lieuId: lieuId === AUCUNE_SALLE ? null : lieuId,
            statut,
          }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Impossible d’enregistrer la présence.");
      }

      toast.success(
        initialPresence ? "Présence modifiée." : "Présence enregistrée.",
      );
      onOpenChange(false);
      onSaved?.();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Une erreur est survenue pendant l’enregistrement.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {initialPresence ? "Modifier une présence" : "Ajouter une présence"}{" "}
            — {jourLabel}
          </DialogTitle>
          <DialogDescription>
            Cette saisie sera conservée pour le PDF FPJ sans apparaître dans la
            grille de l’EDT.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={enregistrer}>
          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Date</span>
            <Input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>

          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Classe</span>
            <Select value={classeSelection} onValueChange={setClasseSelection}>
              <SelectTrigger>
                <SelectValue placeholder="Sélectionner une classe ou un type" />
              </SelectTrigger>
              <SelectContent>
                {classes.map((classe) => (
                  <SelectItem key={`classe:${classe.id}`} value={`classe:${classe.id}`}>
                    {classe.label}
                  </SelectItem>
                ))}
                {classeTypes.map((classeType) => (
                  <SelectItem
                    key={`type:${classeType.id}`}
                    value={`type:${classeType.id}`}
                  >
                    Type de classe · {classeType.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Horaire</span>
            <Input
              type="text"
              required
              maxLength={15}
              value={horaireBrut}
              onChange={(event) => setHoraireBrut(event.target.value)}
              placeholder="11h30-13h30"
              aria-describedby="fpj-horaire-help"
            />
            <span
              id="fpj-horaire-help"
              className={`block text-xs ${horaireBrut && !horaireParse ? "text-red-400" : "text-slate-500"}`}
            >
              {horaireParse
                ? `Durée calculée : ${Math.floor(horaireParse.dureeMinutes / 60)} h${horaireParse.dureeMinutes % 60 ? ` ${horaireParse.dureeMinutes % 60} min` : ""}`
                : "Format attendu : 11h30-13h30"}
            </span>
          </label>

          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Observations</span>
            <Input
              value={observations}
              maxLength={500}
              onChange={(event) => setObservations(event.target.value)}
              placeholder="Facultatif"
            />
          </label>

          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Salle</span>
            <Select value={lieuId} onValueChange={setLieuId}>
              <SelectTrigger>
                <SelectValue placeholder="Sélectionner une salle" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUCUNE_SALLE}>Aucune salle</SelectItem>
                {salles.map((salle) => (
                  <SelectItem key={salle.id} value={salle.id}>
                    {salle.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="block space-y-1.5 text-sm text-slate-300">
            <span>Situation</span>
            <Select
              value={statut}
              onValueChange={(value) => {
                if (
                  value === "NON_FAIT" ||
                  value === "FAIT" ||
                  value === "VERROUILLE"
                ) {
                  setStatut(value);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NON_FAIT">Non fait</SelectItem>
                <SelectItem value="FAIT">Fait</SelectItem>
                <SelectItem value="VERROUILLE">Verrouillé</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              disabled={
                saving ||
                !date ||
                !classeSelection ||
                !horaireParse
              }
            >
              {saving
                ? initialPresence
                  ? "Modification..."
                  : "Enregistrement..."
                : initialPresence
                  ? "Enregistrer les modifications"
                  : "Enregistrer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
