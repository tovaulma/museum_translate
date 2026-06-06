const BACKEND_URL_KEY = "livesubtitle_backend_url";
const DEFAULT_URL = "ws://localhost:8000/ws";

export function getBackendUrl(): string {
  if (typeof window === "undefined") return DEFAULT_URL;
  return localStorage.getItem(BACKEND_URL_KEY) || DEFAULT_URL;
}

export type SubtitleMessage = {
  type: "subtitle";
  original: string;
  translated: string;
};

export type ServerMessage = SubtitleMessage;

export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed.type === "subtitle" && typeof parsed.translated === "string") {
      return parsed as SubtitleMessage;
    }
    return null;
  } catch {
    return null;
  }
}
