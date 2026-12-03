import { useParams } from "react-router";
import { SongTable } from "../components/SongTable.tsx";
import { TagIcon } from "../components/icons.tsx";
import { plural } from "../lib/format.ts";
import { useGenre } from "../lib/queries.ts";
import { PlayButtons } from "../player/PlayButtons.tsx";
import { ErrorView, Loading, PageHeader } from "./PageHeader.tsx";

export function GenrePage() {
  const { name = "" } = useParams();
  const { data: genre, error } = useGenre(name);
  if (error) return <ErrorView error={error} />;
  if (!genre) return <Loading />;

  return (
    <div className="pb-10">
      <PageHeader
        kind="Genre"
        title={genre.name}
        cover={genre.songs.find((s) => s.cover)?.cover}
        icon={<TagIcon className="size-1/3" />}
        tint="butter"
        meta={plural(genre.songs.length, "song")}
      />
      <div className="px-4 pt-6 pb-4 md:px-8">
        <PlayButtons songs={genre.songs} source={{ label: genre.name, href: `/genre/${encodeURIComponent(genre.name)}` }} />
      </div>
      <div className="px-2 md:px-4">
        <SongTable songs={genre.songs} source={{ label: genre.name, href: `/genre/${encodeURIComponent(genre.name)}` }} />
      </div>
    </div>
  );
}
