import { useState } from "react";
import { coverUrl } from "../lib/format.ts";
import { MusicIcon } from "./icons.tsx";

type Props = { cover: string | null | undefined; alt?: string; className?: string; round?: boolean; icon?: React.ReactNode };

/** Artwork with a graceful placeholder when there's no image (or it fails to load). */
export function Cover({ cover, alt = "", className = "", round, icon }: Props) {
  const [failed, setFailed] = useState(false);
  const url = coverUrl(cover);
  const shape = round ? "rounded-full" : "rounded";
  if (!url || failed) {
    return (
      <div className={`grid shrink-0 place-items-center bg-hover text-muted ${shape} ${className}`}>
        {icon ?? <MusicIcon className="size-1/3 min-h-4 min-w-4" />}
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`shrink-0 bg-hover object-cover ${shape} ${className}`}
    />
  );
}
