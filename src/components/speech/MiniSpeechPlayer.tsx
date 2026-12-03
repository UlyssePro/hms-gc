"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Pause, Square, Gauge, Volume2, Plus, Minus } from "lucide-react";
import { Button } from "../ui/button";
import { Tooltip } from "../ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";

type SpeechPlayerProps = {
  text: string;
};

export default function MiniSpeechPlayer({ text }: SpeechPlayerProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState("");
  const [rate, setRate] = useState(0.9);
  const [status, setStatus] = useState<"idle" | "playing" | "paused">("idle");

  const sentencesRef = useRef<string[]>([]);
  const indexRef = useRef(0);
  const rateRef = useRef(rate);
  const voiceRef = useRef("");
  const statusRef = useRef(status);
  const generationRef = useRef(0);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    voiceRef.current = voiceURI;
  }, [voiceURI]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const loadVoices = useCallback(() => {
    const available = window.speechSynthesis.getVoices();
    setVoices(available);

    setVoiceURI((current) => {
      if (current && available.some((v) => v.voiceURI === current)) {
        return current;
      }

      return (
        available.find((v) => v.lang.toLowerCase().startsWith("fr"))
          ?.voiceURI ??
        available[0]?.voiceURI ??
        ""
      );
    });
  }, []);

  useEffect(() => {
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);

    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      generationRef.current++;
      window.speechSynthesis.cancel();
    };
  }, [loadVoices]);

  const speakNext = useCallback(
    (generation: number) => {
      if (generation !== generationRef.current) return;

      const sentences = sentencesRef.current;

      if (indexRef.current >= sentences.length) {
        setStatus("idle");
        return;
      }

      const utterance = new SpeechSynthesisUtterance(
        sentences[indexRef.current],
      );

      utterance.rate = rateRef.current;

      const voice = voices.find((v) => v.voiceURI === voiceRef.current);

      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = "fr-FR";
      }

      utterance.onend = () => {
        if (generation !== generationRef.current) return;
        indexRef.current++;
        speakNext(generation);
      };

      utterance.onerror = (event) => {
        if (generation !== generationRef.current) return;
        if (event.error === "canceled" || event.error === "interrupted") return;
        setStatus("idle");
      };

      window.speechSynthesis.speak(utterance);
    },
    [voices],
  );

  const start = useCallback(() => {
    if (!text.trim()) return;

    generationRef.current++;
    const generation = generationRef.current;

    window.speechSynthesis.cancel();

    sentencesRef.current = text.match(/[^.!?…]+[.!?…]*|.+/g) ?? [text];
    sentencesRef.current = sentencesRef.current
      .map((sentence) => sentence.trim())
      .filter(Boolean);

    indexRef.current = 0;
    setStatus("playing");
    speakNext(generation);
  }, [text, speakNext]);

  function togglePlayPause() {
    if (status === "playing") {
      window.speechSynthesis.pause();
      setStatus("paused");
    } else if (status === "paused") {
      window.speechSynthesis.resume();
      setStatus("playing");
    } else {
      start();
    }
  }

  function stop() {
    generationRef.current++;
    window.speechSynthesis.cancel();
    indexRef.current = 0;
    setStatus("idle");
  }

  function changeRate(delta: number) {
    const next = Math.round(Math.min(2, Math.max(0.5, rate + delta)) * 10) / 10;

    setRate(next);
    rateRef.current = next;

    // Ne pas annuler la phrase en cours.
    // La nouvelle vitesse sera appliquée à la phrase suivante.
  }

  function changeVoice(nextVoice: string) {
    setVoiceURI(nextVoice);
    voiceRef.current = nextVoice;

    // La nouvelle voix sera appliquée à la phrase suivante.
  }

  const stopAndStart = (e: React.MouseEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="w-43 rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-1 flex items-center justify-between gap-2"
      onClick={(e) => stopAndStart(e)}
    >
      <Tooltip content={status === "playing" ? "Mettre en pause" : "Lire"}>
        <Button
          onClick={togglePlayPause}
          disabled={!text.trim()}
          aria-label={status === "playing" ? "Pause" : "Lecture"}
          variant="default"
          className="p-0 h-6 w-6"
        >
          {status === "playing" ? <Pause size={12} /> : <Play size={12} />}
        </Button>
      </Tooltip>
      <Tooltip content="Arrêter la lecture">
        <Button
          type="button"
          onClick={stop}
          aria-label="Arrêter la lecture"
          variant="destructive"
          className="p-0 h-6 w-6"
        >
          <Square size={12} />
        </Button>
      </Tooltip>
      <div className="flex items-center gap-1">
        <Tooltip content="Diminuer la vitesse">
          <Button
            onClick={() => changeRate(-0.1)}
            disabled={rate <= 0.5}
            aria-label="Diminuer la vitesse"
            variant="outline"
            className="p-0 h-6 w-6"
          >
            <Minus size={12} />
          </Button>
        </Tooltip>
        <span className="min-w-8 text-center text-xs text-purple-300">
          {rate.toFixed(1)}×
        </span>
        <Tooltip content="Augmenter la vitesse">
          <Button
            onClick={() => changeRate(0.1)}
            disabled={rate >= 2}
            aria-label="Augmenter la vitesse"
            variant="outline"
            className="p-0 h-6 w-6"
          >
            <Plus size={12} />
          </Button>
        </Tooltip>
      </div>

      {/* <div className="flex min-w-0 flex-1 items-center gap-2">
        <Volume2 size={18} className="shrink-0" />
        <Select
          value={voiceURI}
          onValueChange={(v) => changeVoice(v)}
          aria-label="Choisir la voix"
        >
          <SelectTrigger>
            <SelectValue placeholder="Sélectionner un niveau" />
          </SelectTrigger>
          <SelectContent>
            {voices.map((voice) => (
              <SelectItem key={voice.voiceURI} value={voice.voiceURI}>
                {voice.name} — {voice.lang}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div> */}
    </div>
  );
}
