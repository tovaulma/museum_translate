"use client";

import { useCallback, useRef, useState } from "react";

const CHUNK_INTERVAL_MS = 2000;

interface Options {
  onChunk: (chunk: Blob) => void;
}

export function useMicrophone({ onChunk }: Options) {
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const onChunkRef = useRef(onChunk);
  onChunkRef.current = onChunk;

  const startRecording = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
    recorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) onChunkRef.current(e.data);
    };

    recorder.start(CHUNK_INTERVAL_MS);
    setIsRecording(true);
  }, []);

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorder.stop();
    recorder.stream.getTracks().forEach((t) => t.stop());
    recorderRef.current = null;
    setIsRecording(false);
  }, []);

  return { isRecording, startRecording, stopRecording };
}
