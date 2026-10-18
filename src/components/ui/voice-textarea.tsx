"use client";

import * as React from "react";

import { Textarea } from "@/components/ui/textarea";
import {
  DicteeButton,
  DicteeMessages,
  useVoiceField,
  type VoiceFieldProps,
} from "@/components/ui/voice-field";
import { cn } from "@/lib/utils";

type Props = Omit<
  React.ComponentProps<typeof Textarea>,
  "value" | "onChange"
> &
  VoiceFieldProps;

/**
 * Remplace <Textarea> : même rendu + un bouton micro en bas à droite.
 * Le texte dicté est ajouté à la fin du contenu existant.
 */
export function VoiceTextarea({
  value,
  onValueChange,
  onDictated,
  language,
  spell,
  className,
  disabled,
  readOnly,
  ...props
}: Props) {
  const dictee = useVoiceField({
    value,
    onValueChange,
    onDictated,
    language,
    spell,
  });
  const showMic = dictee.supported && !readOnly;

  return (
    <div className="space-y-1">
      <div className="relative">
        <Textarea
          {...props}
          value={String(value ?? "")}
          disabled={disabled}
          readOnly={readOnly}
          onChange={(e) => onValueChange(e.target.value)}
          className={cn(showMic && "pr-12", className)}
        />
        {showMic && (
          <DicteeButton
            status={dictee.status}
            progress={dictee.progress}
            error={dictee.error}
            hint={dictee.hint}
            onToggle={dictee.toggle}
            disabled={disabled}
            className="absolute right-2 bottom-2 size-8 bg-[var(--surface)]"
          />
        )}
      </div>
      <DicteeMessages
        status={dictee.status}
        progress={dictee.progress}
        error={dictee.error}
        hint={dictee.hint}
        heard={dictee.heard}
        notice={dictee.notice}
      />
    </div>
  );
}
