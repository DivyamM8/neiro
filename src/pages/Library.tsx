import { NavLink, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { EmptyLibrary } from "../components/EmptyLibrary.tsx";
import { CardGrid, MediaCard } from "../components/MediaCard.tsx";
import { SongTable } from "../components/SongTable.tsx";
import { PlusIcon, TagIcon, UserIcon } from "../components/icons.tsx";
import { PlaylistCover } from "../components/PlaylistCover.tsx";
import { useCreatePlaylist, useLikedIds, usePlaylists } from "../lib/playlists.ts";
import { LikedArt } from "./Liked.tsx";
import { Link } from "react-router";
import { plural } from "../lib/format.ts";
import { useAlbums, useArtists, useGenres, useSongs, type SongSort } from "../lib/queries.ts";
import { PlayButtons } from "../player/PlayButtons.tsx";

const TABS = [
  { id: "playlists", label: "Playlists" },
  { id: "songs", label: "Songs" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
  { id: "genres", label: "Genres" },
];

export function Library() {
  const { tab = "songs" } = useParams();
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/library/playlists" replace />;

  return (
    <div className="pb-10">
      <div className="px-4 pt-6 md:pt-8 md:px-8">
        <h1 className="text-2xl font-bold md:text-3xl">Your Library</h1>
        <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <NavLink
              key={t.id}
              to={`/library/${t.id}`}
              className={({ isActive }) =>
                `shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${isActive ? "bg-ink text-page" : "bg-hover text-ink hover:bg-line"}`
              }
            >
              {t.label}
            </NavLink>
          ))}
        </div>
      </div>
      <div className="mt-4">
        {tab === "playlists" && <PlaylistsTab />}
        {tab === "songs" && <SongsTab />}
        {tab === "albums" && <AlbumsTab />}
        {tab === "artists" && <ArtistsTab />}
        {tab === "genres" && <GenresTab />}
      </div>
    </div>
  );
}

const Status = ({ text }: { text: string }) => <p className="px-8 py-6 text-sm text-muted">{text}</p>;

const SORTS: { id: SongSort; label: string }[] = [
  { id: "recent", label: "Recently added" },
  { id: "title", label: "Title" },
  { id: "artist", label: "Artist" },
  { id: "album", label: "Album" },
];

function SongsTab() {
  const [params, setParams] = useSearchParams();
  const sort = (SORTS.find((s) => s.id === params.get("sort"))?.id ?? "recent") as SongSort;
  const { data, error, isPending } = useSongs(sort);
  if (error) return <Status text={error.message} />;
  if (isPending) return <Status text="Loading…" />;
  if (!data.length) return <EmptyLibrary what="songs" />;

  return (
    <div className="px-2 md:px-4">
      <div className="mb-3 flex items-center justify-between px-4 text-sm text-muted">
        <div className="flex items-center gap-4">
          <PlayButtons songs={data} source={{ label: "Your Library", href: "/library/songs" }} />
          <span>{plural(data.length, "song")}</span>
        </div>
        <label className="flex items-center gap-2">
          Sort by
          <select value={sort} onChange={(e) => setParams({ sort: e.target.value }, { replace: true })} className="rounded bg-hover px-2 py-1 text-ink outline-none">
            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <SongTable songs={data} source={{ label: "Your Library", href: "/library/songs" }} />
    </div>
  );
}

function AlbumsTab() {
  const { data, error, isPending } = useAlbums();
  if (error) return <Status text={error.message} />;
  if (isPending) return <Status text="Loading…" />;
  if (!data.length) return <EmptyLibrary what="albums" />;
  return (
    <div className="px-2 md:px-5">
      <CardGrid>
        {data.map((a) => (
          <MediaCard key={a.id} to={`/album/${a.id}`} cover={a.cover} title={a.title} subtitle={[a.year, a.artist].filter(Boolean).join(" • ")} />
        ))}
      </CardGrid>
    </div>
  );
}

function ArtistsTab() {
  const { data, error, isPending } = useArtists();
  if (error) return <Status text={error.message} />;
  if (isPending) return <Status text="Loading…" />;
  if (!data.length) return <EmptyLibrary what="artists" />;
  return (
    <div className="px-2 md:px-5">
      <CardGrid>
        {data.map((a) => (
          <MediaCard key={a.id} to={`/artist/${a.id}`} cover={a.cover} title={a.name} subtitle={plural(a.song_count, "song")} round icon={<UserIcon className="size-1/3" />} />
        ))}
      </CardGrid>
    </div>
  );
}

function GenresTab() {
  const { data, error, isPending } = useGenres();
  if (error) return <Status text={error.message} />;
  if (isPending) return <Status text="Loading…" />;
  if (!data.length) return <EmptyLibrary what="genres" />;
  return (
    <div className="px-2 md:px-5">
      <CardGrid>
        {data.map((g) => (
          <MediaCard key={g.name} to={`/genre/${encodeURIComponent(g.name)}`} cover={g.cover} title={g.name} subtitle={plural(g.song_count, "song")} icon={<TagIcon className="size-1/3" />} />
        ))}
      </CardGrid>
    </div>
  );
}

function PlaylistsTab() {
  const { data, error, isPending } = usePlaylists();
  const likedCount = useLikedIds()?.length;
  const create = useCreatePlaylist();
  const navigate = useNavigate();
  if (error) return <Status text={error.message} />;
  if (isPending) return <Status text="Loading…" />;

  return (
    <div className="px-2 md:px-5">
      <CardGrid>
        <button
          onClick={() => create.mutate({}, { onSuccess: (p) => navigate(`/playlist/${p.id}`) })}
          disabled={create.isPending}
          className="group rounded-md p-2.5 text-left transition-colors hover:bg-hover md:p-3"
        >
          <div className="grid aspect-square w-full place-items-center rounded border-2 border-dashed border-line text-muted transition-colors group-hover:border-ink/40 group-hover:text-ink">
            <PlusIcon className="size-10" />
          </div>
          <div className="mt-2.5 text-sm font-semibold">New playlist</div>
        </button>
        <Link to="/liked" className="group rounded-md p-2.5 transition-colors hover:bg-hover md:p-3">
          <LikedArt className="aspect-square w-full shadow-lg shadow-plum/10" />
          <div className="mt-2.5 truncate text-sm font-semibold">Liked Songs</div>
          <div className="mt-0.5 text-xs text-muted">{likedCount === undefined ? "Playlist" : plural(likedCount, "song")}</div>
        </Link>
        {data.map((p) => (
          <Link key={p.id} to={`/playlist/${p.id}`} className="group rounded-md p-2.5 transition-colors hover:bg-hover md:p-3">
            <PlaylistCover covers={p.covers} alt={p.name} className="aspect-square w-full shadow-lg shadow-plum/10" />
            <div className="mt-2.5 truncate text-sm font-semibold">{p.name}</div>
            <div className="mt-0.5 truncate text-xs text-muted">{plural(p.song_count, "song")}</div>
          </Link>
        ))}
      </CardGrid>
    </div>
  );
}
