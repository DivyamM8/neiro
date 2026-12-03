import { Link, useParams } from "react-router";
import { SongTable } from "../components/SongTable.tsx";
import { formatTotal, plural } from "../lib/format.ts";
import { useAlbum } from "../lib/queries.ts";
import { PlayButtons } from "../player/PlayButtons.tsx";
import { ErrorView, Loading, PageHeader } from "./PageHeader.tsx";

export function AlbumPage() {
  const { id = "" } = useParams();
  const { data: album, error } = useAlbum(id);
  if (error) return <ErrorView error={error} />;
  if (!album) return <Loading />;

  return (
    <div className="pb-10">
      <PageHeader
        kind="Album"
        title={album.title}
        cover={album.cover}
        meta={
          <>
            {album.artist_id && <Link to={`/artist/${album.artist_id}`} className="font-bold text-ink hover:underline">{album.artist}</Link>}
            {album.year && <span> • {album.year}</span>}
            <span> • {plural(album.song_count, "song")}, {formatTotal(album.total_duration)}</span>
          </>
        }
      />
      <div className="px-4 pt-6 pb-4 md:px-8">
        <PlayButtons songs={album.songs} source={{ label: album.title, href: `/album/${album.id}` }} />
      </div>
      <div className="px-2 md:px-4">
        <SongTable songs={album.songs} variant="album" source={{ label: album.title, href: `/album/${album.id}` }} />
      </div>
    </div>
  );
}
