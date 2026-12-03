import { Link } from "react-router";
import { SongTable } from "../components/SongTable.tsx";
import { HeartFilledIcon } from "../components/icons.tsx";
import { useUser } from "../lib/auth.tsx";
import { plural } from "../lib/format.ts";
import { useLikedSongs } from "../lib/playlists.ts";
import { PlayButtons } from "../player/PlayButtons.tsx";
import { ErrorView, Loading, PageHeader } from "./PageHeader.tsx";

const source = { label: "Liked Songs", href: "/liked" };

export function LikedPage() {
  const { data: songs, error } = useLikedSongs();
  const user = useUser();
  if (error) return <ErrorView error={error} />;
  if (!songs) return <Loading />;

  return (
    <div className="pb-10">
      <PageHeader
        kind="Playlist"
        title="Liked Songs"
        art={<LikedArt className="size-44 rounded-2xl shadow-[0_18px_40px_rgb(43_27_61/0.25)] md:size-52" />}
        tint="peach"
        meta={<><span className="font-bold text-ink">{user?.display_name}</span> • {plural(songs.length, "song")}</>}
      />
      <div className="px-4 pt-6 pb-4 md:px-8">
        <PlayButtons songs={songs} source={source} />
      </div>
      {songs.length === 0 ? (
        <div className="px-4 py-10 text-center md:px-8">
          <h3 className="text-lg font-bold">Songs you like will appear here</h3>
          <p className="mt-1 text-sm text-muted">Save songs by tapping the heart icon.</p>
          <Link to="/library/songs" className="mt-5 inline-block rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-page transition-transform hover:scale-105">Find songs</Link>
        </div>
      ) : (
        <div className="px-2 md:px-4">
          <SongTable songs={songs} source={source} />
        </div>
      )}
    </div>
  );
}

export function LikedArt({ className = "" }: { className?: string }) {
  return (
    <div className={`grid shrink-0 place-items-center rounded-2xl bg-accent ${className}`}>
      <HeartFilledIcon className="size-1/3 text-plum" />
    </div>
  );
}
