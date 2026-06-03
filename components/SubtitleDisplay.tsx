interface Props {
  subtitles: string[];
}

export default function SubtitleDisplay({ subtitles }: Props) {
  if (subtitles.length === 0) {
    return (
      <div className="w-full text-center text-gray-600 text-lg">
        Subtitles will appear here...
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-2">
      {subtitles.map((line, i) => (
        <p
          key={i}
          className={`text-center text-2xl font-medium leading-snug transition-opacity ${
            i === subtitles.length - 1 ? "text-white opacity-100" : "text-gray-500 opacity-60"
          }`}
        >
          {line}
        </p>
      ))}
    </div>
  );
}
