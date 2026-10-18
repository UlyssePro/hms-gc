"use client";

import { useRef, useState } from "react";
import { Volume2, Square } from "lucide-react";
import { speakText, stopSpeech } from "@/lib/speech";

type ReadAloudDivProps = {
  children: React.ReactNode;
  label?: string;
  className?: string;
};

export default function ReadAloudDiv({
  children,
  label,
  className = "",
}: ReadAloudDivProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState(false);

  function handleRead() {
    if (reading) {
      stopSpeech();
      setReading(false);
      return;
    }

    const text = contentRef.current?.innerText?.trim();

    if (!text) return;

    setReading(true);

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "fr-FR";
    utterance.rate = 0.9;

    utterance.onend = () => setReading(false);
    utterance.onerror = () => setReading(false);

    // Utiliser le moteur partagé pour arrêter la lecture précédente.
    stopSpeech();
    window.speechSynthesis.speak(utterance);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        {label && <span className="text-sm font-medium">{label}</span>}

        <button
          type="button"
          onClick={handleRead}
          disabled={
            !String(contentRef.current?.innerText ?? "").trim() && !children
          }
          title={reading ? "Arrêter la lecture" : "Lire le texte"}
          aria-label={reading ? "Arrêter la lecture" : "Lire le texte"}
          className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
        >
          {reading ? <Square size={16} /> : <Volume2 size={16} />}
          {reading ? "Arrêter" : "Écouter"}
        </button>
      </div>

      <div ref={contentRef} className={className}>
        {children}
      </div>
    </div>
  );
}
