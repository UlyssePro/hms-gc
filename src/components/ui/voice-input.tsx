"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import {
  DicteeButton,
  DicteeMessages,
  useVoiceField,
  type SpellKind,
  type VoiceFieldProps,
} from "@/components/ui/voice-field";
import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> &
  Omit<VoiceFieldProps, "spell"> & {
    /**
     * Mode épellation. Par défaut déduit du `type` du champ
     * (number → nombre, date → date, email → e-mail, tel → téléphone).
     * `spell={false}` force la dictée libre.
     */
    spell?: SpellKind | false;
    /** Pas de messages sous le champ (cellules de tableau) : l'état passe par l'infobulle du micro. */
    compact?: boolean;
  };

/**
 * Remplace <Input> pour les champs de texte libre : même rendu + un micro
 * à droite. Ne pas utiliser pour les nombres, dates, téléphones, e-mails
 * ni mots de passe.
 */
export function VoiceInput({
  value,
  onValueChange,
  onDictated,
  language,
  spell,
  compact,
  className,
  disabled,
  readOnly,
  ...props
}: Props) {
  const auto: SpellKind | undefined =
    props.type === "number"
      ? "number"
      : props.type === "date"
        ? "date-iso"
        : props.type === "email"
          ? "email"
          : props.type === "tel"
            ? "phone"
            : undefined;
  const dictee = useVoiceField({
    value,
    onValueChange,
    onDictated,
    language,
    spell: spell === false ? undefined : (spell ?? auto),
  });
  const showMic = dictee.supported && !readOnly;

  return (
    <div className="min-w-0 flex-1">
      <div className="relative">
        <Input
          {...props}
          value={value ?? ""}
          disabled={disabled}
          readOnly={readOnly}
          onChange={(e) => onValueChange(e.target.value)}
          className={cn(showMic && "pr-9", className)}
        />
        {showMic && (
          <DicteeButton
            status={dictee.status}
            progress={dictee.progress}
            error={dictee.error}
            hint={dictee.hint}
            onToggle={dictee.toggle}
            disabled={disabled}
            className="absolute top-1/2 right-1.5 size-6 -translate-y-1/2"
          />
        )}
      </div>
      {!compact && (
        <div className="mt-1 empty:hidden">
          <DicteeMessages
            status={dictee.status}
            progress={dictee.progress}
            error={dictee.error}
            hint={dictee.hint}
            heard={dictee.heard}
            notice={dictee.notice}
          />
        </div>
      )}
    </div>
  );
}
