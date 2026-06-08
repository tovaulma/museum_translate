"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import SubtitleDisplay from "@/components/SubtitleDisplay";
import AudioControls from "@/components/AudioControls";
import { useMicrophone } from "@/hooks/useMicrophone";
import { useWebSocket } from "@/hooks/useWebSocket";

// Min/max time a subtitle line stays on screen (ms)
const MIN_DISPLAY_MS = 1800;
const MS_PER_CHAR    = 60;   // ~60ms per character scales with line length
const MAX_DISPLAY_MS = 5000;

function displayDuration(text: string): number {
  return Math.max(MIN_DISPLAY_MS, Math.min(MAX_DISPLAY_MS, text.length * MS_PER_CHAR));
}

export default function ListenPage() {
  const [subtitles, setSubtitles] = useState<string[]>([]);

  // Queue of incoming subtitle lines waiting to be shown
  const queueRef      = useRef<string[]>([]);
  const timerRef      = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isShowingRef  = useRef(false);

  const showNext = useCallback(() => {
    if (queueRef.current.length === 0) {
      isShowingRef.current = false;
      return;
    }
    const line = queueRef.current.shift()!;
    setSubtitles((prev) => [...prev.slice(-4), line]);
    isShowingRef.current = true;
    timerRef.current = setTimeout(showNext, displayDuration(line));
  }, []);

  const enqueue = useCallback((text: string) => {
    queueRef.current.push(text);
    if (!isShowingRef.current) showNext();
  }, [showNext]);

  // Clear queue when unmounting
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const { isConnected, sendAudio, sendDone } = useWebSocket({ onSubtitle: enqueue });

  const { isRecording, startRecording, stopRecording } = useMicrophone({
    onChunk: sendAudio,
    onDone: sendDone,
  });

  return (
    <main className="min-h-screen bg-black flex flex-col">
      <div className="flex-1 flex items-end p-4 pb-8">
        <SubtitleDisplay subtitles={subtitles} />
      </div>
      <div className="p-6 pb-10">
        <AudioControls
          isRecording={isRecording}
          isConnected={isConnected}
          onStart={startRecording}
          onStop={stopRecording}
        />
      </div>
    </main>
  );
}
