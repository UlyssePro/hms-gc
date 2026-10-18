"use client";

import { useState } from "react";
import { Volume2, Square } from "lucide-react";
import { speakText, stopSpeech } from "@/lib/speech";

type ReadAloudTextareaProps = {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  className?: string;
};

export default function ReadAloudTextarea({
  value,
  onChange,
  label,
  placeholder,
  rows = 4,
  disabled = false,
  className = "",
}: ReadAloudTextareaProps) {
  const [reading, setReading] = useState(false);

  function handleRead() {
    if (reading) {
      stopSpeech();
      setReading(false);
      return;
    }

    if (!value.trim()) return;

    setReading(true);
    speakText(value);

    // Le navigateur termine la lecture de manière asynchrone.
    const utteranceCheck = window.speechSynthesis;

    const checkReading = () => {
      if (!utteranceCheck.speaking && !utteranceCheck.pending) {
        setReading(false);
        return;
      }

      window.setTimeout(checkReading, 300);
    };

    window.setTimeout(checkReading, 300);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        {label && <label className="text-sm font-medium">{label}</label>}

        <button
          type="button"
          onClick={handleRead}
          disabled={disabled || !value.trim()}
          title={reading ? "Arrêter la lecture" : "Lire le texte"}
          aria-label={reading ? "Arrêter la lecture" : "Lire le texte"}
          className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          {reading ? <Square size={16} /> : <Volume2 size={16} />}

          {reading ? "Arrêter" : "Écouter"}
        </button>
      </div>

      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={rows}
        disabled={disabled}
        className={`w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
      />
    </div>
  );
}
