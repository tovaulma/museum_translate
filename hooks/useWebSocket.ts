"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getBackendUrl, parseServerMessage } from "@/lib/websocket";

interface Options {
  onSubtitle: (text: string) => void;
}

export function useWebSocket({ onSubtitle }: Options) {
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const onSubtitleRef = useRef(onSubtitle);
  onSubtitleRef.current = onSubtitle;

  useEffect(() => {
    const url = getBackendUrl();
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => setIsConnected(true);
    ws.onclose = () => setIsConnected(false);
    ws.onerror = () => setIsConnected(false);
    ws.onmessage = (event) => {
      const msg = parseServerMessage(event.data);
      if (msg?.type === "subtitle") {
        onSubtitleRef.current(msg.translated);
      }
    };

    return () => ws.close();
  }, []);

  const sendAudio = useCallback((chunk: ArrayBuffer) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(chunk);
  }, []);

  const sendDone = useCallback(() => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "done" }));
    }
  }, []);

  return { isConnected, sendAudio, sendDone };
}
