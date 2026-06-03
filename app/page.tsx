import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-black flex flex-col items-center justify-center gap-8 p-6">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-white mb-2">Live Subtitles</h1>
        <p className="text-gray-400 text-lg">Real-time speech translation</p>
      </div>

      <div className="flex flex-col gap-4 w-full max-w-xs">
        <Link
          href="/listen"
          className="bg-white text-black text-center py-4 px-8 rounded-2xl text-lg font-semibold hover:bg-gray-100 transition-colors"
        >
          Start Listening
        </Link>
        <Link
          href="/settings"
          className="border border-gray-600 text-white text-center py-4 px-8 rounded-2xl text-lg font-semibold hover:border-gray-400 transition-colors"
        >
          Settings
        </Link>
      </div>
    </main>
  );
}
