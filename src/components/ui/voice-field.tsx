"use client";

import * as React from "react";
import { Loader2, Mic, Square } from "lucide-react";

import { useDictee, type DicteeStatus } from "@/hooks/use-dictee";
import {
  isHallucination,
  parseSpelled,
  SPELL_HINTS,
  type SpellKind,
} from "@/lib/epellation";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

export type { SpellKind };

export type VoiceFieldProps = {
  value: string | number;
  /** Reçoit la nouvelle valeur (saisie clavier OU texte dicté). */
  onValueChange: (value: string) => void;
  /**
   * Appelé uniquement après une dictée, avec la valeur complète.
   * Utile pour les champs qui s'enregistrent au « blur » (le micro ne
   * déclenche pas de blur sur le champ).
   */
  onDictated?: (value: string) => void;
  /** Langue Whisper (nom anglais). Défaut : DICTEE_LANGUAGE. */
  language?: string;
  /**
   * Mode épellation : le texte entendu est converti (lettres, chiffres,
   * symboles…) selon le type de champ et REMPLACE la valeur actuelle.
   * Sans `spell` : dictée libre, ajoutée à la fin du texte.
   */
  spell?: SpellKind;
};

/** Branche la dictée sur un champ contrôlé. */
export function useVoiceField({
  value,
  onValueChange,
  onDictated,
  language,
  spell,
}: VoiceFieldProps) {
  const [heard, setHeard] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // Toujours la dernière valeur, même si l'utilisateur a tapé pendant la transcription
  const latest = React.useRef({ value, onValueChange, onDictated, spell });
  React.useEffect(() => {
    latest.current = { value, onValueChange, onDictated, spell };
  });

  const dictee = useDictee({
    language,
    onText: (raw) => {
      const { value, onValueChange, onDictated, spell } = latest.current;
      setHeard(null);
      setNotice(null);

      if (isHallucination(raw)) {
        setNotice("Rien d'audible — réessayez en parlant plus près du micro.");
        return;
      }

      let next: string;
      if (spell) {
        setHeard(raw);
        next = parseSpelled(raw, spell);
        if (!next) {
          setNotice("Non reconnu — parlez plus lentement, lettre par lettre.");
          return;
        }
      } else {
        const base = String(value ?? "").trimEnd();
        next = base ? `${base} ${raw}` : raw;
      }
      onValueChange(next);
      onDictated?.(next);
    },
  });

  return {
    ...dictee,
    heard,
    notice,
    hint: spell ? SPELL_HINTS[spell] : null,
    spelling: !!spell,
  };
}

type ButtonProps = {
  status: DicteeStatus;
  progress: number | null;
  error: string | null;
  hint?: string | null;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
};

export function DicteeButton({
  status,
  progress,
  error,
  hint,
  onToggle,
  disabled,
  className,
}: ButtonProps) {
  const recording = status === "recording";
  const busy = status === "transcribing";
  const label = recording
    ? "Arrêter la dictée"
    : busy
      ? progress !== null
        ? `Téléchargement du modèle… ${progress}%`
        : "Transcription en cours…"
      : (error ?? (hint ? `Dicter — ${hint}` : "Dicter"));

  return (
    <Tooltip content={label}>
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled || busy}
        aria-label={label}
        className={cn(
          "flex cursor-pointer items-center justify-center rounded-full transition-all disabled:cursor-not-allowed disabled:opacity-50",
          recording
            ? "animate-pulse bg-[#fa3737] text-white"
            : error
              ? "text-[#fa3737]"
              : "text-[var(--foreground-muted)] hover:text-[var(--foreground)]",
          className,
        )}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" />
        ) : recording ? (
          <Square className="size-3 fill-current" />
        ) : (
          <Mic className="size-4" />
        )}
      </button>
    </Tooltip>
  );
}

type MessagesProps = Pick<ButtonProps, "status" | "progress" | "error"> & {
  hint?: string | null;
  heard?: string | null;
  notice?: string | null;
};

export function DicteeMessages({
  status,
  progress,
  error,
  hint,
  heard,
  notice,
}: MessagesProps) {
  if (status === "recording") {
    return (
      <p className="text-[11px] text-[#fa3737]">
        Enregistrement… {hint ?? "cliquez sur le micro pour arrêter."}
      </p>
    );
  }
  if (status === "transcribing") {
    return (
      <p className="text-[11px] text-slate-500">
        {progress !== null
          ? `Téléchargement du modèle (une seule fois)… ${progress}%`
          : "Transcription en cours…"}
      </p>
    );
  }
  if (error) return <p className="text-[11px] text-[#fa3737]">{error}</p>;
  if (notice) {
    return (
      <p className="text-[11px] text-amber-500">
        {notice}
        {heard ? ` (entendu : « ${heard} »)` : ""}
      </p>
    );
  }
  if (heard) {
    return <p className="text-[11px] text-slate-500">Entendu : « {heard} »</p>;
  }
  return null;
}
