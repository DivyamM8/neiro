import { PauseIcon, PlayIcon, ShuffleIcon } from "../components/icons.tsx";
import type { Song } from "../lib/types.ts";
import { playList, togglePlay } from "./engine.ts";
import { usePlayer, type QueueSource } from "./store.ts";

/** Big green play button (+ shuffle) for album / artist / genre / library headers. */
export function PlayButtons({ songs, source }: { songs: Song[]; source: NonNullable<QueueSource> }) {
  const playingThis = usePlayer((s) => s.source?.href === source.href && !!s.current);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const active = playingThis && isPlaying;
  if (!songs.length) return null;

  return (
    <div className="flex items-center gap-5">
      <button
        onClick={() => (playingThis ? togglePlay() : playList(songs, 0, source, { shuffle: false }))}
        className="play-btn grid size-14 place-items-center rounded-full bg-accent text-on-accent transition hover:scale-105 active:scale-95"
        aria-label={active ? "Pause" : "Play"}
        title={active ? "Pause" : "Play"}
      >
        {active ? <PauseIcon className="size-6" /> : <PlayIcon className="size-6" />}
      </button>
      <button
        onClick={() => playList(songs, 0, source, { shuffle: true })}
        className="text-muted transition-colors hover:text-ink"
        aria-label="Shuffle play"
        title="Shuffle play"
      >
        <ShuffleIcon className="size-7" />
      </button>
    </div>
  );
}
