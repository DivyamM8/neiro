import { useEffect, useMemo, useRef, useState } from "react";
import { activeLine, parseLyrics } from "../lib/lrc.ts";
import { useSong } from "../lib/queries.ts";
import { useCanManageSong } from "../lib/auth.tsx";
import { seek } from "./engine.ts";
import { usePlayer } from "./store.ts";

/**
 * Lyrics for the current song. Synced (.lrc) lyrics highlight and auto-scroll;
 * click a line to jump there. Plain lyrics just scroll.
 */
export function LyricsView({ size = "lg", className = "" }: { size?: "md" | "lg"; className?: string }) {
  const song = usePlayer((s) => s.current);
  const { data, isPending } = useSong(song?.id ?? null);
  const lyrics = useMemo(() => parseLyrics(data?.lyrics), [data?.lyrics]);
  const canManage = useCanManageSong(song ?? { uploaded_by: null });

  if (!song) return <Message>Play a song to see its lyrics.</Message>;
  if (isPending) return <Message>Loading lyrics…</Message>;
  if (!lyrics)
    return (
      <Message>
        <div className="text-2xl font-bold text-ink">No lyrics for this song</div>
        <p className="mt-2 text-sm">
          {canManage
            ? "Add them with ⋯ → Edit details: find them online, paste text or import an .lrc file (timed lyrics scroll along with the music)."
            : "Lyrics haven't been added for this one yet."}
        </p>
      </Message>
    );
  return lyrics.synced ? (
    <SyncedLyrics key={song.id} lines={lyrics.lines} size={size} className={className} />
  ) : (
    <div className={`overflow-y-auto ${className}`}>
      <div className={`space-y-3 py-6 font-bold whitespace-pre-wrap ${size === "lg" ? "text-2xl md:text-3xl" : "text-xl"}`}>
        {lyrics.lines.map((l, i) => (
          <p key={i} className={l.text ? "text-ink/90" : "h-4"}>{l.text}</p>
        ))}
      </div>
      <p className="pb-6 text-xs text-ink/50">These lyrics aren't timed, so they don't scroll with the song.</p>
    </div>
  );
}

function SyncedLyrics({ lines, size, className }: { lines: { time: number | null; text: string }[]; size: "md" | "lg"; className: string }) {
  const time = usePlayer((s) => s.currentTime);
  const current = activeLine(lines, time);
  const box = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLElement | null)[]>([]);
  // Pause auto-scroll for a few seconds after the user scrolls manually.
  const [userScrolled, setUserScrolled] = useState(0);

  useEffect(() => {
    if (Date.now() - userScrolled < 4000) return;
    const el = refs.current[Math.max(0, current)];
    const container = box.current;
    if (!el || !container) return;
    container.scrollTo({ top: el.offsetTop - container.clientHeight * 0.35, behavior: "smooth" });
  }, [current, userScrolled]);

  return (
    <div
      ref={box}
      className={`relative overflow-y-auto overscroll-contain [mask-image:linear-gradient(transparent,black_12%,black_80%,transparent)] ${className}`}
      onWheel={() => setUserScrolled(Date.now())}
      onTouchMove={() => setUserScrolled(Date.now())}
    >
      <div className={`flex flex-col gap-1 py-[30vh] font-bold ${size === "lg" ? "text-2xl md:text-[2rem] md:leading-tight" : "text-xl"}`}>
        {lines.map((l, i) => (
          <button
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            onClick={() => {
              if (l.time !== null) seek(l.time);
              setUserScrolled(0);
            }}
            className={`rounded px-1 py-1.5 text-left transition-colors duration-300 hover:text-ink ${
              i === current ? "text-ink" : i < current ? "text-ink/45" : "text-ink/30"
            }`}
          >
            {l.text || "♪"}
          </button>
        ))}
      </div>
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full place-items-center px-6 py-16 text-center text-ink/60">{<div>{children}</div>}</div>;
}
