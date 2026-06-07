"use client";

import { useMicVAD } from "@ricky0123/vad-react";
import { useCallback, useEffect, useRef } from "react";

const CHUNK_SAMPLES = 16000 * 2; // 2s at 16kHz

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

  // VAD controls this — true while speech is detected
  const isSpeakingRef = useRef(false);

  // Rolling sample buffer for real-time chunking
  const bufRef = useRef<Float32Array[]>([]);
  const countRef = useRef(0);

  // Extract exactly `n` samples from the front of the buffer
  const extractSamples = useCallback((n: number): Float32Array => {
    const out = new Float32Array(n);
    let filled = 0;
    while (filled < n && bufRef.current.length > 0) {
      const head = bufRef.current[0];
      const need = n - filled;
      if (head.length <= need) {
        out.set(head, filled);
        filled += head.length;
        bufRef.current.shift();
        countRef.current -= head.length;
      } else {
        out.set(head.subarray(0, need), filled);
        bufRef.current[0] = head.subarray(need);
        countRef.current -= need;
        filled = n;
      }
    }
    return out;
  }, []);

  const flushRemaining = useCallback(() => {
    if (countRef.current === 0) return;
    const chunk = extractSamples(countRef.current);
    onChunkRef.current(float32ToInt16(chunk).buffer);
    bufRef.current = [];
    countRef.current = 0;
  }, [extractSamples]);

  // Set up real-time audio capture on mount — always running, gated by isSpeakingRef
  useEffect(() => {
    let ctx: AudioContext | null = null;
    let processor: ScriptProcessorNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let stream: MediaStream | null = null;
    let cancelled = false;

    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        ctx = new AudioContext({ sampleRate: 16000 });
        source = ctx.createMediaStreamSource(stream);
        processor = ctx.createScriptProcessor(4096, 1, 1);

        processor.onaudioprocess = (e) => {
          if (!isSpeakingRef.current) return;

          // Copy the frame into the buffer
          const frame = new Float32Array(e.inputBuffer.getChannelData(0));
          bufRef.current.push(frame);
          countRef.current += frame.length;

          // Send a chunk every time we've accumulated 2s of samples
          while (countRef.current >= CHUNK_SAMPLES) {
            const chunk = extractSamples(CHUNK_SAMPLES);
            console.log("[capture] sending 2s chunk");
            onChunkRef.current(float32ToInt16(chunk).buffer);
          }
        };

        source.connect(processor);
        processor.connect(ctx.destination);
        console.log("[capture] audio pipeline ready");
      })
      .catch((err) => console.error("[capture] mic error:", err));

    return () => {
      cancelled = true;
      processor?.disconnect();
      source?.disconnect();
      ctx?.close();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [extractSamples]);

  const vad = useMicVAD({
    baseAssetPath: "/",
    onnxWASMBasePath: "/",
    onSpeechStart: () => {
      console.log("[VAD] speech start — opening chunk stream");
      bufRef.current = [];
      countRef.current = 0;
      isSpeakingRef.current = true;
    },
    onSpeechEnd: () => {
      console.log("[VAD] speech end — flushing remainder");
      isSpeakingRef.current = false;
      flushRemaining();
      onDoneRef.current();
    },
    onVADMisfire: () => {
      console.log("[VAD] misfire — discarding");
      isSpeakingRef.current = false;
      bufRef.current = [];
      countRef.current = 0;
    },
    positiveSpeechThreshold: 0.5,
    negativeSpeechThreshold: 0.35,
  });

  const startRecording = useCallback(() => vad.start(), [vad]);
  const stopRecording = useCallback(() => {
    isSpeakingRef.current = false;
    bufRef.current = [];
    countRef.current = 0;
    vad.pause();
  }, [vad]);

  return { isRecording: vad.listening, startRecording, stopRecording };
}
