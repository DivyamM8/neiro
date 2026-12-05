import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { EmptyLibrary } from "../components/EmptyLibrary.tsx";
import { CardGrid, MediaCard } from "../components/MediaCard.tsx";
import { PauseIcon, PlayIcon } from "../components/icons.tsx";
import { useUser } from "../lib/auth.tsx";
import { useSongs } from "../lib/queries.ts";
import { useRecentlyPlayed, useStats } from "../lib/social.ts";
import type { Song } from "../lib/types.ts";
import { playList, togglePlay } from "../player/engine.ts";
import { usePlayer } from "../player/store.ts";

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const hoursText = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`);

export function Home() {
  const user = useUser();
  const songs = useSongs("recent");
  const played = useRecentlyPlayed();
  const week = useStats("7d");
  const current = usePlayer((s) => s.current);
  const [weekAgo] = useState(() => Date.now() / 1000 - 7 * 86400);

  if (songs.data?.length === 0) {
    return (
      <div className="px-4 pt-8 md:px-8">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{greeting()}, {user?.display_name}</h1>
        <EmptyLibrary />
      </div>
    );
  }

  // The hero shows what's on the deck now, else the last thing played, else the newest record.
  const deck: Song | undefined = current ?? played.data?.[0] ?? songs.data?.[0];
  const newThisWeek = songs.data?.filter((s) => s.created_at > weekAgo).length ?? 0;
  const status = [
    week.data?.totals.seconds ? `${hoursText(week.data.totals.seconds)} listened this week` : null,
    newThisWeek ? `${newThisWeek} new ${newThisWeek === 1 ? "song" : "songs"} on the shelf` : null,
  ].filter(Boolean);

  // Albums in the order they were added.
  const fresh: Song[] = [];
  for (const s of songs.data ?? []) {
    if (s.album_id && !fresh.some((f) => f.album_id === s.album_id)) fresh.push(s);
    if (fresh.length === 8) break;
  }
  const onRepeat = week.data?.topSongs.slice(0, 4) ?? [];

  return (
    <div className="px-4 pt-6 md:px-8 md:pt-8">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em] md:text-[34px]">{greeting()}, {user?.display_name}</h1>
        {status.length > 0 && <span className="text-sm text-muted">{status.join(" · ")}</span>}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] min-[1800px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {deck && <DeckCard song={deck} isCurrent={current?.id === deck.id} queue={played.data ?? songs.data ?? [deck]} />}
        <section className="card rounded-3xl p-5 md:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[19px] font-semibold">On repeat</h2>
            <span className="rounded-full bg-accent-tint px-2.5 py-0.5 text-xs font-semibold text-accent-ink">This week</span>
          </div>
          {onRepeat.length === 0 ? (
            <p className="mt-6 text-sm text-muted">Your most-played songs this week will show up here.</p>
          ) : (
            <ol className="mt-3">
              {onRepeat.map((s, i) => (
                <li key={s.id}>
                  <button
                    onClick={() => {
                      // Play the chart in its order, using the full song records from the library.
                      const list = onRepeat.map((r) => songs.data?.find((x) => x.id === r.id)).filter((x): x is Song => !!x);
                      playList(list, Math.max(0, list.findIndex((x) => x.id === s.id)), { label: "On repeat", href: "/stats" });
                    }}
                    className="group flex w-full items-center gap-3.5 rounded-xl px-2 py-2 text-left hover:bg-hover"
                  >
                    <span className="w-4 font-display text-lg font-bold text-accent-ink">{i + 1}</span>
                    <Cover cover={s.cover} className="size-10 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{s.title}</span>
                      <span className="block truncate text-[13px] text-muted">{s.artist}</span>
                    </span>
                    <span className="text-[13px] text-muted">{s.plays} {s.plays === 1 ? "play" : "plays"}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {fresh.length > 0 && (
        <section className="mt-10">
          <SectionHead title="Fresh on the shelf" to="/library/albums" />
          <CardGrid>
            {fresh.map((s) => (
              <MediaCard key={s.album_id} to={`/album/${s.album_id}`} cover={s.cover} title={s.album!} subtitle={s.artist ?? undefined} record />
            ))}
          </CardGrid>
        </section>
      )}

      {played.data && played.data.length > 0 && (
        <section className="mt-10">
          <SectionHead title="Recently played" to="/history" />
          <CardGrid>
            {played.data.slice(0, 8).map((s, i) => (
              <PlayCard key={s.id} song={s} onPlay={() => playList(played.data, i, { label: "Recently played", href: "/history" })} />
            ))}
          </CardGrid>
        </section>
      )}
    </div>
  );
}

function SectionHead({ title, to }: { title: string; to: string }) {
  return (
    <div className="mb-3 flex items-end justify-between px-1">
      <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{title}</h2>
      <Link to={to} className="text-sm font-semibold text-accent-ink hover:underline">See all</Link>
    </div>
  );
}

/** "On the deck": the signature card (bold outline + tangerine offset shadow). */
function DeckCard({ song, isCurrent, queue }: { song: Song; isCurrent: boolean; queue: Song[] }) {
  const playing = usePlayer((s) => s.isPlaying) && isCurrent;
  const navigate = useNavigate();
  return (
    <section className="hero-card relative min-h-[236px] overflow-hidden rounded-3xl bg-hero p-6 text-hero-ink md:p-7">
      <div className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full bg-hero-deco" aria-hidden="true" />
      <div className="relative z-10 max-w-[calc(100%-1rem)] sm:max-w-[55%]">
        <span className="inline-block -rotate-3 rounded-lg bg-butter px-2.5 py-0.5 font-display text-xs font-bold tracking-wide text-butter-ink">
          {isCurrent ? "ON THE DECK" : "PICK UP WHERE YOU LEFT OFF"}
        </span>
        <h2 className="mt-4 line-clamp-2 text-[40px] leading-[1.02] font-bold tracking-[-0.04em] md:text-[52px]">{song.title}</h2>
        <p className="mt-2 truncate text-[15px] text-hero-muted">{[song.artist, song.album].filter(Boolean).join(" · ")}</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <button
            onClick={() => (isCurrent ? togglePlay() : playList(queue, Math.max(0, queue.findIndex((q) => q.id === song.id)), { label: "Home", href: "/" }))}
            className="flex items-center gap-2 rounded-full bg-accent px-6 py-2.5 font-display text-[15px] font-bold text-on-accent transition-transform hover:scale-[1.03]"
          >
            {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />} {playing ? "Pause" : "Play"}
          </button>
          {isCurrent && (
            <button onClick={() => navigate("/lyrics")} className="rounded-full border border-hero-line px-5 py-2.5 font-display text-[15px] font-semibold">
              Lyrics
            </button>
          )}
        </div>
      </div>
      {/* Sleeve with the record sliding out */}
      <div className="absolute top-1/2 right-6 hidden h-44 w-[300px] -translate-y-1/2 sm:block" aria-hidden="true">
        <span className={`grooves spin absolute top-0 right-0 grid size-44 place-items-center shadow-[0_12px_30px_rgb(0_0_0/0.35)] ${playing ? "" : "paused"}`}>
          <span className="size-[36%] overflow-hidden rounded-full ring-4 ring-[#121014]">
            <Cover cover={song.cover} round className="size-full" icon={<span className="size-full rounded-full bg-accent" />} />
          </span>
        </span>
        <Cover cover={song.cover} className="absolute top-0 right-[110px] size-44 rounded-xl shadow-[0_12px_30px_rgb(0_0_0/0.3)]" />
      </div>
    </section>
  );
}

/** Square song card with a hover play button. */
function PlayCard({ song, onPlay }: { song: Song; onPlay: () => void }) {
  const isCurrent = usePlayer((p) => p.current?.id === song.id);
  const playing = usePlayer((p) => p.isPlaying) && isCurrent;
  return (
    <div className="group rounded-2xl p-2 transition-colors hover:bg-hover md:p-2.5">
      <div className="relative">
        <Cover cover={song.cover} alt={song.title} className="aspect-square w-full rounded-2xl shadow-[0_10px_24px_rgb(43_27_61/0.12)]" />
        <button
          onClick={() => (isCurrent ? togglePlay() : onPlay())}
          aria-label={playing ? `Pause ${song.title}` : `Play ${song.title}`}
          className={`play-btn absolute right-2.5 bottom-2.5 grid size-11 place-items-center rounded-full bg-accent text-on-accent transition-all hover:scale-105 ${
            playing ? "opacity-100" : "opacity-100 md:translate-y-1.5 md:opacity-0 md:group-hover:translate-y-0 md:group-hover:opacity-100"
          }`}
        >
          {playing ? <PauseIcon className="size-5" /> : <PlayIcon className="size-5" />}
        </button>
      </div>
      <div className={`mt-3 truncate px-0.5 font-display text-[15px] font-semibold ${isCurrent ? "text-accent-ink" : ""}`}>{song.title}</div>
      <div className="mt-0.5 truncate px-0.5 text-[13px] text-muted">{song.artist}</div>
    </div>
  );
}
