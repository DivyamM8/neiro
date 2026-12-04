import { Cover } from "../components/Cover.tsx";
import { PreviewButton } from "./Preview.tsx";

/** Compact song rows with preview, used in panels. */
export function SongList<T extends { id: number; title: string; artist: string | null; cover: string | null; created_at: number }>({ songs, right }: { songs: T[]; right: (s: T) => string }) {
  return (
    <ul className="divide-y divide-line/60">
      {songs.map((s) => (
        <li key={s.id} className="flex items-center gap-3 px-4 py-2">
          <Cover cover={s.cover} className="size-8 rounded-md" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold">{s.title}</div>
            <div className="truncate text-[11px] text-muted">{s.artist}</div>
          </div>
          <span className="console-mono shrink-0 text-xs text-muted">{right(s)}</span>
          <PreviewButton songId={s.id} title={s.title} />
        </li>
      ))}
    </ul>
  );
}
