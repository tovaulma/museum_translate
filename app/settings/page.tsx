"use client";

import { useState } from "react";
import LanguageSelector from "@/components/LanguageSelector";
import Link from "next/link";

const BACKEND_URL_KEY = "livesubtitle_backend_url";

export default function SettingsPage() {
  const [backendUrl, setBackendUrl] = useState(
    () =>
      (typeof window !== "undefined" && localStorage.getItem(BACKEND_URL_KEY)) ||
      "ws://localhost:8000/ws"
  );

  function save() {
    localStorage.setItem(BACKEND_URL_KEY, backendUrl);
  }

  return (
    <main className="min-h-screen bg-black text-white p-6">
      <div className="max-w-md mx-auto">
        <div className="flex items-center gap-4 mb-8">
          <Link href="/" className="text-gray-400 hover:text-white transition-colors">
            ← Back
          </Link>
          <h1 className="text-2xl font-bold">Settings</h1>
        </div>

        <div className="flex flex-col gap-6">
          <LanguageSelector />

          <div className="flex flex-col gap-2">
            <label className="text-sm text-gray-400">Backend WebSocket URL</label>
            <input
              type="text"
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
              className="bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-gray-500"
            />
          </div>

          <button
            onClick={save}
            className="bg-white text-black py-3 rounded-xl font-semibold hover:bg-gray-100 transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </main>
  );
}
