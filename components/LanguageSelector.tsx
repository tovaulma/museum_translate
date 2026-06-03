"use client";

import { useState } from "react";

const SOURCE_LANGUAGES = [
  { code: "zh", label: "Mandarin (Chinese)" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "es", label: "Spanish" },
];

const TARGET_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "zh", label: "Chinese" },
  { code: "ja", label: "Japanese" },
];

const SOURCE_KEY = "livesubtitle_source_lang";
const TARGET_KEY = "livesubtitle_target_lang";

export default function LanguageSelector() {
  const [source, setSource] = useState(
    () => (typeof window !== "undefined" && localStorage.getItem(SOURCE_KEY)) || "zh"
  );
  const [target, setTarget] = useState(
    () => (typeof window !== "undefined" && localStorage.getItem(TARGET_KEY)) || "en"
  );

  function handleSource(code: string) {
    setSource(code);
    localStorage.setItem(SOURCE_KEY, code);
  }

  function handleTarget(code: string) {
    setTarget(code);
    localStorage.setItem(TARGET_KEY, code);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label className="text-sm text-gray-400">Speaker Language</label>
        <select
          value={source}
          onChange={(e) => handleSource(e.target.value)}
          className="bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-gray-500"
        >
          {SOURCE_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm text-gray-400">Subtitle Language</label>
        <select
          value={target}
          onChange={(e) => handleTarget(e.target.value)}
          className="bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-gray-500"
        >
          {TARGET_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
