"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

/** Langue de dictée par défaut (nom anglais Whisper : "french", "malagasy", "english"…). */
export const DICTEE_LANGUAGE = "french";

export type DicteeStatus =
  | "idle"
  | "recording"
  | "transcribing" // inclut le téléchargement du modèle la 1re fois
  | "error";

// ── Worker partagé : le modèle n'est chargé qu'une fois pour toute la page ──
type Pending = {
  resolve: (text: string) => void;
  reject: (err: Error) => void;
};

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, Pending>();
const progressListeners = new Set<(p: number) => void>();

const noopSubscribe = () => () => {};
const micSupported = () =>
  !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("../lib/whisper.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = (e: MessageEvent) => {
    const m = e.data;
    if (m.type === "progress") {
      progressListeners.forEach((fn) => fn(m.progress));
    } else if (m.type === "result") {
      pending.get(m.id)?.resolve(m.text);
      pending.delete(m.id);
    } else if (m.type === "error") {
      pending.get(m.id)?.reject(new Error(m.message));
      pending.delete(m.id);
    }
  };
  return worker;
}

function transcribe(audio: Float32Array, language: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    // `audio` est transféré (pas copié) pour économiser la mémoire
    getWorker().postMessage({ id, audio, language }, [audio.buffer]);
  });
}

// Whisper attend du mono 16 kHz
async function blobToFloat32(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    return new Float32Array(buf.getChannelData(0)); // copie transférable
  } finally {
    void ctx.close();
  }
}

type Options = {
  /** Appelé avec le texte transcrit une fois l'enregistrement terminé. */
  onText: (text: string) => void;
  /** Langue Whisper (nom anglais). Défaut : "french". */
  language?: string;
};

export function useDictee({ onText, language = DICTEE_LANGUAGE }: Options) {
  const [status, setStatus] = useState<DicteeStatus>("idle");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // false côté serveur / avant hydratation, puis vrai si le navigateur sait enregistrer
  const supported = useSyncExternalStore(noopSubscribe, micSupported, () => false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  });

  // Progression du téléchargement du modèle (1re utilisation seulement)
  useEffect(() => {
    const fn = (p: number) => setProgress(p >= 100 ? null : Math.round(p));
    progressListeners.add(fn);
    return () => {
      progressListeners.delete(fn);
    };
  }, []);

  // Coupe le micro si la modale est fermée en cours d'enregistrement
  useEffect(() => {
    return () => {
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        rec.onstop = null;
        rec.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setStatus("transcribing");
        try {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType });
          const audio = await blobToFloat32(blob);
          const text = await transcribe(audio, language);
          if (text) onTextRef.current(text);
          setStatus("idle");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Échec de la dictée");
          setStatus("error");
        } finally {
          setProgress(null);
        }
      };

      recorder.start();
      recorderRef.current = recorder;
      setStatus("recording");
    } catch {
      setError("Accès au micro refusé ou indisponible.");
      setStatus("error");
    }
  }, [language]);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
  }, []);

  const toggle = useCallback(() => {
    if (status === "recording") stop();
    else if (status === "idle" || status === "error") void start();
  }, [status, start, stop]);

  return { status, progress, error, supported, toggle };
}
