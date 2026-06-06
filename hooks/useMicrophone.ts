"use client";

import { useMicVAD } from "@ricky0123/vad-react";
import { useCallback, useRef } from "react";

const CHUNK_SAMPLES = 16000 * 2; // 2s worth of samples at 16kHz

interface Options {
  onChunk: (pcm: ArrayBuffer) => void;
  onDone: () => void;
}

function float32ToInt16(float32: Float32Array): Int16Array {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    int16[i] = Math.max(-1, Math.min(1, float32[i])) * 32767;
  }
  return int16;
}

export function useMicrophone({ onChunk, onDone }: Options) {
  const onChunkRef = useRef(onChunk);
  const onDoneRef = useRef(onDone);
  onChunkRef.current = onChunk;
  onDoneRef.current = onDone;

  const vad = useMicVAD({
    baseAssetPath: "/",
    onnxWASMBasePath: "/",
    onSpeechStart: () => {
      console.log("[VAD] speech start");
    },
    onSpeechEnd: (audio: Float32Array) => {
      const durationMs = (audio.length / 16000) * 1000;
      console.log(`[VAD] speech end — ${audio.length} samples, ~${durationMs.toFixed(0)}ms`);

      // Split into 2s chunks and send each
      for (let i = 0; i < audio.length; i += CHUNK_SAMPLES) {
        const slice = audio.slice(i, i + CHUNK_SAMPLES);
        const pcm = float32ToInt16(slice);
        onChunkRef.current(pcm.buffer);
      }

      // Signal backend that all chunks for this utterance are sent
      onDoneRef.current();
    },
    onVADMisfire: () => {
      console.log("[VAD] misfire — too short, ignored");
    },
    positiveSpeechThreshold: 0.5,
    negativeSpeechThreshold: 0.35,
  });

  const startRecording = useCallback(() => vad.start(), [vad]);
  const stopRecording = useCallback(() => vad.pause(), [vad]);

  return { isRecording: vad.listening, startRecording, stopRecording };
}
