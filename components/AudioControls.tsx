interface Props {
  isRecording: boolean;
  isConnected: boolean;
  onStart: () => void;
  onStop: () => void;
}

export default function AudioControls({ isRecording, isConnected, onStart, onStop }: Props) {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full ${isConnected ? "bg-green-500" : "bg-red-500"}`}
        />
        <span className="text-gray-400 text-sm">
          {isConnected ? "Connected" : "Disconnected"}
        </span>
      </div>

      <button
        onClick={isRecording ? onStop : onStart}
        disabled={!isConnected}
        className={`w-20 h-20 rounded-full flex items-center justify-center transition-all ${
          isRecording
            ? "bg-red-600 hover:bg-red-700 scale-110"
            : "bg-white hover:bg-gray-100"
        } disabled:opacity-30 disabled:cursor-not-allowed`}
      >
        {isRecording ? (
          <span className="w-6 h-6 bg-white rounded-sm" />
        ) : (
          <span className="w-6 h-6 bg-black rounded-full" />
        )}
      </button>

      <span className="text-gray-500 text-sm">
        {isRecording ? "Tap to stop" : "Tap to start"}
      </span>
    </div>
  );
}
