"use client";

let currentUtterance: SpeechSynthesisUtterance | null = null;

export function speakText(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    console.error("La synthèse vocale n'est pas disponible.");
    return;
  }

  const cleanedText = text.trim();

  if (!cleanedText) return;

  // Arrêter la lecture précédente avant d'en démarrer une nouvelle.
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(cleanedText);

  utterance.lang = "fr-FR";
  utterance.rate = 0.9;
  utterance.pitch = 1;

  currentUtterance = utterance;

  utterance.onend = () => {
    if (currentUtterance === utterance) {
      currentUtterance = null;
    }
  };

  utterance.onerror = () => {
    if (currentUtterance === utterance) {
      currentUtterance = null;
    }
  };

  window.speechSynthesis.speak(utterance);
}

export function stopSpeech(): void {
  if (typeof window === "undefined") return;

  window.speechSynthesis.cancel();
  currentUtterance = null;
}
