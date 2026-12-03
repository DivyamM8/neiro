import { useLikedIds, useToggleLike } from "../lib/playlists.ts";
import type { Song } from "../lib/types.ts";
import { HeartFilledIcon, HeartIcon } from "./icons.tsx";

/** Heart toggle. `subtle` hides it until row hover (unless liked). */
export function LikeButton({ song, size = 4, subtle }: { song: Song; size?: 4 | 5 | 6; subtle?: boolean }) {
  const liked = useLikedIds()?.includes(song.id) ?? false;
  const toggle = useToggleLike();
  const sz = size === 4 ? "size-4" : size === 5 ? "size-5" : "size-6";
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        toggle.mutate({ song, like: !liked });
      }}
      title={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
      aria-label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
      aria-pressed={liked}
      className={`shrink-0 transition hover:scale-110 active:scale-95 ${liked ? "text-accent-strong dark:text-accent" : "text-muted hover:text-ink"} ${
        subtle && !liked ? "md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" : ""
      }`}
    >
      {liked ? <HeartFilledIcon className={sz} /> : <HeartIcon className={sz} />}
    </button>
  );
}
