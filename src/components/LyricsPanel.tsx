import { useEffect, useMemo, useRef } from 'react';
import { parseLyrics } from '../utils/format';

interface LyricsPanelProps {
  lyrics?: string;
  currentTime: number;
  onSeek: (time: number) => void;
}

export function LyricsPanel({ lyrics, currentTime, onSeek }: LyricsPanelProps) {
  const lines = useMemo(() => parseLyrics(lyrics), [lyrics]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeIndex = useMemo(() => {
    let found = -1;
    for (let i = 0; i < lines.length; i += 1) {
      const lineTime = lines[i].time;
      if (lineTime !== null && currentTime >= lineTime) {
        found = i;
      }
    }
    return found;
  }, [lines, currentTime]);

  useEffect(() => {
    if (activeIndex < 0 || !containerRef.current) return;
    const activeEl = containerRef.current.querySelector<HTMLElement>(
      `[data-lyric-index="${activeIndex}"]`
    );
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex]);

  if (lines.length === 0) {
    return (
      <div className="h-36 flex items-center justify-center text-center px-4 text-xs text-slate-400">
        Chưa có lời bài hát cho bản nhạc này. Bạn có thể thêm lời LRC trong mục Quản trị.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="h-36 overflow-y-auto px-4 py-3 space-y-2 text-center scroll-smooth"
    >
      {lines.map((line, idx) => {
        const isActive = idx === activeIndex;
        const canSeek = line.time !== null;
        return (
          <button
            key={`${idx}-${line.text.slice(0, 12)}`}
            type="button"
            data-lyric-index={idx}
            disabled={!canSeek}
            onClick={() => {
              if (line.time !== null) onSeek(line.time);
            }}
            className={`block w-full text-center transition-colors duration-150 ${
              isActive
                ? 'text-sm font-semibold text-sky-700'
                : 'text-xs text-slate-500 hover:text-slate-800'
            } ${canSeek ? 'cursor-pointer' : 'cursor-default'}`}
          >
            {line.text}
          </button>
        );
      })}
    </div>
  );
}
