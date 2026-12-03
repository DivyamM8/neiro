import { useParams } from "react-router";
import { CardGrid, MediaCard } from "../components/MediaCard.tsx";
import { SongTable } from "../components/SongTable.tsx";
import { UserIcon } from "../components/icons.tsx";
import { plural } from "../lib/format.ts";
import { useArtist } from "../lib/queries.ts";
import { PlayButtons } from "../player/PlayButtons.tsx";
import { ErrorView, Loading, PageHeader } from "./PageHeader.tsx";

export function ArtistPage() {
  const { id = "" } = useParams();
  const { data: artist, error } = useArtist(id);
  if (error) return <ErrorView error={error} />;
  if (!artist) return <Loading />;

  return (
    <div className="pb-10">
      <PageHeader
        kind="Artist"
        title={artist.name}
        cover={artist.cover}
        round
        icon={<UserIcon className="size-1/3" />}
        tint="lilac"
        meta={`${plural(artist.song_count, "song")} • ${plural(artist.album_count, "album")}`}
      />
      <div className="px-4 pt-6 pb-4 md:px-8">
        <PlayButtons songs={artist.songs} source={{ label: artist.name, href: `/artist/${artist.id}` }} />
      </div>
      {artist.songs.length > 0 && (
        <section className="px-2 md:px-4">
          <h2 className="mb-2 px-4 text-xl font-bold">Songs</h2>
          <SongTable songs={artist.songs} source={{ label: artist.name, href: `/artist/${artist.id}` }} />
        </section>
      )}
      {artist.albums.length > 0 && (
        <section className="mt-8 px-2 md:px-5">
          <h2 className="mb-2 px-3 text-xl font-bold">Albums</h2>
          <CardGrid>
            {artist.albums.map((a) => (
              <MediaCard key={a.id} to={`/album/${a.id}`} cover={a.cover} title={a.title} subtitle={[a.year, plural(a.song_count, "song")].filter(Boolean).join(" • ")} />
            ))}
          </CardGrid>
        </section>
      )}
    </div>
  );
}
