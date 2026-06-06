"use client";

import { useState } from "react";
import SubtitleDisplay from "@/components/SubtitleDisplay";
import AudioControls from "@/components/AudioControls";
import { useMicrophone } from "@/hooks/useMicrophone";
import { useWebSocket } from "@/hooks/useWebSocket";

export default function ListenPage() {
  const [subtitles, setSubtitles] = useState<string[]>([]);

  const { isConnected, sendAudio, sendDone } = useWebSocket({
    onSubtitle: (text) => setSubtitles((prev) => [...prev.slice(-4), text]),
  });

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
