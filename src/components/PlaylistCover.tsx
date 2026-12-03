import { Cover } from "./Cover.tsx";
import { PlaylistIcon } from "./icons.tsx";

/** 2×2 collage from the playlist's first covers (or a single cover / placeholder). */
export function PlaylistCover({ covers, className = "", alt = "" }: { covers: string[]; className?: string; alt?: string }) {
  if (covers.length >= 4) {
    return (
      <div className={`grid shrink-0 grid-cols-2 overflow-hidden rounded ${className}`} role="img" aria-label={alt}>
        {covers.slice(0, 4).map((c) => (
          <Cover key={c} cover={c} className="size-full rounded-none" />
        ))}
      </div>
    );
  }
  return <Cover cover={covers[0]} alt={alt} className={className} icon={<PlaylistIcon className="size-1/3 min-h-5 min-w-5" />} />;
}
