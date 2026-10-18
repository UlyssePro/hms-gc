/// <reference lib="webworker" />
import { pipeline, env } from "@huggingface/transformers";

// Modèle servi depuis le Hub Hugging Face, puis mis en cache par le navigateur.
// whisper-base : ~150 Mo, rapide. whisper-small : meilleur en français, plus lourd.
const MODEL = "onnx-community/whisper-base";

env.allowLocalModels = false;

type Transcriber = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{ text: string }>;

let transcriberPromise: Promise<Transcriber> | null = null;
let webgpuUsable: boolean | null = null;

async function detectWebGPU(): Promise<boolean> {
  if (webgpuUsable !== null) return webgpuUsable;
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (!gpu) {
      webgpuUsable = false;
      return false;
    }
    const adapter = await gpu.requestAdapter();
    webgpuUsable = !!adapter;
  } catch {
    webgpuUsable = false;
  }
  return webgpuUsable;
}

async function createTranscriber(device: "webgpu" | "wasm"): Promise<Transcriber> {
  const webgpu = device === "webgpu";
  return (pipeline("automatic-speech-recognition", MODEL, {
    device: webgpu ? "webgpu" : "wasm",
    dtype: webgpu
      ? { encoder_model: "fp32", decoder_model_merged: "q4" }
      : "q8",
    progress_callback: (p: { status: string; progress?: number }) => {
      if (p.status === "progress" && typeof p.progress === "number") {
        self.postMessage({ type: "progress", progress: p.progress });
      }
    },
  }) as unknown) as Promise<Transcriber>;
}

function getTranscriber(): Promise<Transcriber> {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const useGpu = await detectWebGPU();
      try {
        return await createTranscriber(useGpu ? "webgpu" : "wasm");
      } catch (err) {
        if (useGpu) {
          webgpuUsable = false;
          return await createTranscriber("wasm");
        }
        throw err;
      }
    })().catch((err) => {
      transcriberPromise = null; // permet de réessayer
      throw err;
    });
  }
  return transcriberPromise;
}

type InMsg = { id: number; audio: Float32Array; language: string };

self.onmessage = async (e: MessageEvent<InMsg>) => {
  const { id, audio, language } = e.data;
  try {
    const transcriber = await getTranscriber();
    self.postMessage({ type: "ready" });
    const out = await transcriber(audio, {
      language,
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    self.postMessage({ type: "result", id, text: out.text.trim() });
  } catch (err) {
    self.postMessage({
      type: "error",
      id,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
