import { Link } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { CloseIcon, PlayIcon } from "../components/icons.tsx";
import { formatDuration } from "../lib/format.ts";
import type { Song } from "../lib/types.ts";
import { jumpTo, jumpToUpNext, removeFromUpNext } from "../player/engine.ts";
import { PlayingBars } from "../player/controls.tsx";
import { usePlayer } from "../player/store.ts";

export function Queue() {
  const current = usePlayer((s) => s.current);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const upNext = usePlayer((s) => s.upNext);
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const source = usePlayer((s) => s.source);
  const rest = queue.slice(index + 1);

  return (
    <div className="px-4 pt-6 md:pt-8 pb-10 md:px-8">
      <h1 className="text-2xl font-bold md:text-3xl">Queue</h1>

      {!current ? (
        <p className="mt-6 text-sm text-muted">Nothing is playing. Play an album, artist or song and the queue will show up here.</p>
      ) : (
        <>
          <Section title="Now playing">
            <Row song={current} active={<PlayingBars paused={!isPlaying} />} />
          </Section>

          {upNext.length > 0 && (
            <Section title="Next in queue">
              {upNext.map((s, i) => (
                <Row key={`u${i}-${s.id}`} song={s} onPlay={() => jumpToUpNext(i)} onRemove={() => removeFromUpNext(i)} />
              ))}
            </Section>
          )}

          {rest.length > 0 && (
            <Section title={source ? <>Next from: <Link to={source.href} className="hover:underline">{source.label}</Link></> : "Next up"}>
              {rest.map((s, i) => (
                <Row key={`q${index + 1 + i}-${s.id}`} song={s} onPlay={() => jumpTo(index + 1 + i)} />
              ))}
            </Section>
          )}

          {!upNext.length && !rest.length && <p className="mt-8 text-sm text-muted">That's the last song in the queue.</p>}
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-base font-bold text-muted">{title}</h2>
      <ol>{children}</ol>
    </section>
  );
}

function Row({ song, active, onPlay, onRemove }: { song: Song; active?: React.ReactNode; onPlay?: () => void; onRemove?: () => void }) {
  return (
    <li
      onDoubleClick={onPlay}
      className="group flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-hover"
    >
      <div className="relative">
        <Cover cover={song.cover} className="size-11" />
        {onPlay && (
          <button onClick={onPlay} className="absolute inset-0 hidden place-items-center rounded bg-black/60 group-hover:grid" aria-label={`Play ${song.title}`}>
            <PlayIcon className="size-4" />
          </button>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-medium ${active ? "text-accent" : ""}`}>{song.title}</div>
        <div className="truncate text-xs text-muted">{song.artist}</div>
      </div>
      {active}
      <span className="w-12 text-right text-sm tabular-nums text-muted">{formatDuration(song.duration)}</span>
      {onRemove ? (
        <button onClick={onRemove} className="rounded-full p-1 text-muted opacity-100 hover:text-ink md:opacity-0 md:group-hover:opacity-100" title="Remove from queue">
          <CloseIcon className="size-4" />
        </button>
      ) : (
        <span className="w-6" />
      )}
    </li>
  );
}
