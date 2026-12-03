import { Link } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { PlayIcon } from "../components/icons.tsx";
import { useClearHistory, useHistory } from "../lib/social.ts";
import type { HistoryEntry } from "../lib/types.ts";
import { playList } from "../player/engine.ts";

const dayLabel = (ts: number) => {
  const d = new Date(ts * 1000);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};
const timeLabel = (ts: number) => new Date(ts * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export function HistoryPage() {
  const { data, error, isPending, fetchNextPage, hasNextPage, isFetchingNextPage } = useHistory();
  const clear = useClearHistory();
  const entries = data?.pages.flat() ?? [];

  // Group consecutive entries by calendar day.
  const groups: { day: string; items: HistoryEntry[] }[] = [];
  for (const e of entries) {
    const day = dayLabel(e.played_at);
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
    groups.at(-1)!.items.push(e);
  }

  return (
    <div className="px-4 pt-6 md:pt-8 pb-10 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">Listening history</h1>
          <p className="mt-1 text-sm text-muted">A song is counted after 30 seconds of listening (or half of a short song).</p>
        </div>
        {entries.length > 0 && (
          <button
            onClick={() => confirm("Clear your whole listening history?") && clear.mutate()}
            className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold text-muted hover:border-ink/40 hover:text-ink"
          >
            Clear history
          </button>
        )}
      </div>

      {error && <p className="mt-6 text-sm text-red-600 dark:text-red-400">{error.message}</p>}
      {isPending && <p className="mt-6 text-sm text-muted">Loading…</p>}
      {!isPending && !entries.length && <p className="mt-10 text-sm text-muted">Nothing here yet. Songs you listen to will show up here.</p>}

      {groups.map((g) => (
        <section key={g.day} className="mt-8">
          <h2 className="mb-2 text-base font-bold text-muted">{g.day}</h2>
          <ol>
            {g.items.map((e) => (
              <li key={e.history_id} className="group flex items-center gap-3 rounded-md px-2 py-2 hover:bg-hover">
                <button onClick={() => playList([e], 0, { label: "Listening history", href: "/history" })} className="relative shrink-0" aria-label={`Play ${e.title}`}>
                  <Cover cover={e.cover} className="size-11" />
                  <span className="absolute inset-0 hidden place-items-center rounded bg-black/60 group-hover:grid"><PlayIcon className="size-4" /></span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{e.title}</div>
                  <div className="truncate text-xs text-muted">
                    {e.artist_id ? <Link to={`/artist/${e.artist_id}`} className="hover:text-ink hover:underline">{e.artist}</Link> : e.artist}
                    {e.album_id && <> · <Link to={`/album/${e.album_id}`} className="hover:text-ink hover:underline">{e.album}</Link></>}
                  </div>
                </div>
                <span className="text-xs tabular-nums text-muted">{timeLabel(e.played_at)}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}

      {hasNextPage && (
        <button onClick={() => fetchNextPage()} disabled={isFetchingNextPage} className="mt-6 rounded-full border border-line px-5 py-2 text-sm font-semibold hover:border-ink/40">
          {isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      )}
    </div>
  );
}
