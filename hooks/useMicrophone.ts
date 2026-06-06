"use client";

import { useMicVAD } from "@ricky0123/vad-react";
import { useCallback, useRef } from "react";

interface Options {
  onChunk: (pcm: ArrayBufferLike) => void;
}

function float32ToInt16(float32: Float32Array): Int16Array {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped * 32767;
  }
  return int16;
}

export function useMicrophone({ onChunk }: Options) {
  const onChunkRef = useRef(onChunk);
  onChunkRef.current = onChunk;

  const vad = useMicVAD({
    baseAssetPath: "/",
    onnxWASMBasePath: "/",
    onSpeechStart: () => {
      console.log("[VAD] speech start");
    },
    onSpeechEnd: (audio: Float32Array) => {
      const durationMs = (audio.length / 16000) * 1000;
      console.log(`[VAD] speech end — ${audio.length} samples, ~${durationMs.toFixed(0)}ms`);
      const pcm = float32ToInt16(audio);
      onChunkRef.current(pcm.buffer);
    },
    onVADMisfire: () => {
      console.log("[VAD] misfire — too short, ignored");
    },
    positiveSpeechThreshold: 0.5,
    negativeSpeechThreshold: 0.35,
  });

  const startRecording = useCallback(() => vad.start(), [vad]);
  const stopRecording = useCallback(() => vad.pause(), [vad]);

  return {
    isRecording: vad.listening,
    startRecording,
    stopRecording,
  };
}
