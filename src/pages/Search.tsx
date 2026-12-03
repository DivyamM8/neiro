import { useEffect, useRef, useState } from "react";
import { setSearchText, useSearchText } from "../lib/searchText.ts";
import { Link, useSearchParams } from "react-router";
import { CardGrid, MediaCard } from "../components/MediaCard.tsx";
import { PlaylistCover } from "../components/PlaylistCover.tsx";
import { SongTable } from "../components/SongTable.tsx";
import { CloseIcon, SearchIcon, UserIcon } from "../components/icons.tsx";
import { coverUrl, plural } from "../lib/format.ts";
import { useGenres } from "../lib/queries.ts";
import { useSearch } from "../lib/social.ts";

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const urlQ = params.get("q") ?? "";
  const text = useSearchText((s) => s.text);
  const inputRef = useRef<HTMLInputElement>(null);

  // Opening a /search?q=… link directly: put the query in the box.
  useEffect(() => {
    if (urlQ && !useSearchText.getState().text) setSearchText(urlQ);
  }, [urlQ]);

  // Debounce typing into the URL (so results are shareable and survive back/forward).
  useEffect(() => {
    const t = setTimeout(() => {
      if (text.trim() !== urlQ) setParams(text.trim() ? { q: text.trim() } : {}, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [text, urlQ, setParams]);

  return (
    <div className="px-4 pt-6 pb-10 md:px-8 md:pt-8">
      {/* Phones search here; desktop uses the search box in the header. */}
      <div className="relative max-w-xl md:hidden">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          type="search"
          value={text}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="What do you want to listen to?"
          aria-label="Search"
          enterKeyHint="search"
          className="w-full rounded-full border border-line bg-surface py-3 pr-11 pl-12 text-sm text-ink outline-none placeholder:text-muted focus:border-accent [&::-webkit-search-cancel-button]:hidden"
        />
        {text && (
          <button onClick={() => { setSearchText(""); inputRef.current?.focus(); }} className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-muted hover:text-ink" aria-label="Clear search">
            <CloseIcon className="size-5" />
          </button>
        )}
      </div>
      {urlQ ? (
        <>
          <h1 className="mt-6 hidden text-3xl font-semibold tracking-tight md:mt-0 md:block">Results for “{urlQ}”</h1>
          <Results q={urlQ} />
        </>
      ) : (
        <BrowseGenres />
      )}
    </div>
  );
}

function Results({ q }: { q: string }) {
  const { data, isPending, error, isPlaceholderData } = useSearch(q);
  const [allSongs, setAllSongs] = useState(false);
  if (error) return <p className="mt-8 text-sm text-red-600 dark:text-red-400">{error.message}</p>;
  if (isPending) return <p className="mt-8 text-sm text-muted">Searching…</p>;

  const empty = !data.songs.length && !data.artists.length && !data.albums.length && !data.playlists.length;
  if (empty)
    return (
      <div className="mt-16 text-center">
        <h2 className="text-xl font-bold">No results found for “{q}”</h2>
        <p className="mt-2 text-sm text-muted">Check the spelling, or try fewer or different words.</p>
      </div>
    );

  const songs = allSongs ? data.songs : data.songs.slice(0, 6);
  return (
    <div className={`transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
      {data.songs.length > 0 && (
        <section className="mt-8 -mx-2 md:-mx-4">
          <div className="mb-2 flex items-end justify-between px-2 md:px-4">
            <h2 className="text-xl font-bold">Songs</h2>
            {data.songs.length > 6 && (
              <button onClick={() => setAllSongs((v) => !v)} className="text-xs font-semibold text-muted hover:text-ink hover:underline">
                {allSongs ? "Show less" : `Show all ${data.songs.length}`}
              </button>
            )}
          </div>
          <SongTable songs={songs} source={{ label: `Search: “${q}”`, href: `/search?q=${encodeURIComponent(q)}` }} />
        </section>
      )}
      {data.artists.length > 0 && (
        <Section title="Artists">
          {data.artists.map((a) => (
            <MediaCard key={a.id} to={`/artist/${a.id}`} cover={a.cover} title={a.name} subtitle="Artist" round icon={<UserIcon className="size-1/3" />} />
          ))}
        </Section>
      )}
      {data.albums.length > 0 && (
        <Section title="Albums">
          {data.albums.map((a) => (
            <MediaCard key={a.id} to={`/album/${a.id}`} cover={a.cover} title={a.title} subtitle={[a.year, a.artist].filter(Boolean).join(" • ")} />
          ))}
        </Section>
      )}
      {data.playlists.length > 0 && (
        <Section title="Your playlists">
          {data.playlists.map((p) => (
            <Link key={p.id} to={`/playlist/${p.id}`} className="rounded-md p-2.5 transition-colors hover:bg-hover md:p-3">
              <PlaylistCover covers={p.covers} alt={p.name} className="aspect-square w-full shadow-lg shadow-plum/10" />
              <div className="mt-2.5 truncate text-sm font-semibold">{p.name}</div>
              <div className="mt-0.5 text-xs text-muted">{plural(p.song_count, "song")}</div>
            </Link>
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 -mx-2.5 md:-mx-3">
      <h2 className="mb-2 px-2.5 text-xl font-bold md:px-3">{title}</h2>
      <CardGrid>{children}</CardGrid>
    </section>
  );
}

// Stable colour per genre name.
const TILE_COLORS = ["#e13300", "#1e3264", "#8400e7", "#e8115b", "#148a08", "#bc5900", "#477d95", "#af2896", "#0d73ec", "#ba5d07", "#503750", "#27856a"];
const colorFor = (name: string) => TILE_COLORS[[...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % TILE_COLORS.length];

function BrowseGenres() {
  const { data } = useGenres();
  if (!data?.length) return <p className="mt-10 text-sm text-muted">Search your library by song, artist or album.</p>;
  return (
    <section className="mt-8">
      <h2 className="mb-4 text-xl font-bold">Browse all</h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {data.map((g) => (
          <Link
            key={g.name}
            to={`/genre/${encodeURIComponent(g.name)}`}
            className="relative aspect-[16/10] overflow-hidden rounded-lg p-4 transition-transform hover:scale-[1.02]"
            style={{ backgroundColor: colorFor(g.name) }}
          >
            <span className="relative z-10 text-lg font-bold break-words">{g.name}</span>
            {g.cover && (
              <img src={coverUrl(g.cover)!} alt="" loading="lazy" className="absolute -right-4 -bottom-2 size-20 rotate-[25deg] rounded shadow-lg shadow-plum/10 md:size-24" />
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}
