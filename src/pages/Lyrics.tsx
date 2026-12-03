import { Link } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { LyricsView } from "../player/LyricsView.tsx";
import { usePlayer } from "../player/store.ts";

/** Full-page lyrics (desktop "Lyrics" button): big artwork on the left, scrolling lyrics on the right. */
export function LyricsPage() {
  const song = usePlayer((s) => s.current);
  return (
    <div className="px-4 pt-6 md:px-8 md:pt-8">
      <div className="grid h-[calc(100dvh-16rem)] min-h-[420px] grid-rows-[auto_minmax(0,1fr)] gap-6 lg:grid-rows-1 rounded-3xl border border-line bg-stage px-6 pt-6 md:px-12 lg:grid-cols-[minmax(260px,420px)_1fr] lg:gap-16 lg:pt-10">
        {song && (
          <aside className="flex items-center gap-4 lg:flex-col lg:items-start lg:gap-0">
            <Cover cover={song.cover} alt={song.title} className="size-14 rounded-xl lg:aspect-square lg:size-auto lg:w-full lg:rounded-3xl lg:shadow-[0_24px_50px_rgb(0_0_0/0.25)]" />
            <div className="min-w-0 lg:mt-6">
              <div className="truncate font-display font-semibold lg:text-3xl lg:font-bold lg:tracking-[-0.03em]">{song.title}</div>
              <div className="truncate text-sm text-muted lg:mt-1 lg:text-base">
                {song.artist_id ? <Link to={`/artist/${song.artist_id}`} className="hover:text-ink hover:underline">{song.artist}</Link> : song.artist}
              </div>
            </div>
          </aside>
        )}
        <LyricsView className="min-h-0" />
      </div>
    </div>
  );
}
