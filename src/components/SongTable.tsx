import { useState } from "react";
import { Link } from "react-router";
import { formatDuration } from "../lib/format.ts";
import type { Song } from "../lib/types.ts";
import { PlayingBars } from "../player/controls.tsx";
import { playList, togglePlay } from "../player/engine.ts";
import { usePlayer, type QueueSource } from "../player/store.ts";
import { Cover } from "./Cover.tsx";
import { EditSongDialog } from "./EditSongDialog.tsx";
import { ClockIcon, PauseIcon, PlayIcon } from "./icons.tsx";
import { LikeButton } from "./LikeButton.tsx";
import { SongMenu } from "./SongMenu.tsx";

type Props<T extends Song> = {
  songs: T[];
  /** What the queue is called when playing from this table ("Playing from …"). */
  source: QueueSource;
  /** Album pages show track numbers and hide the album column/artwork. */
  variant?: "default" | "album";
  /** Playlist pages: remove a row. */
  onRemove?: (song: T, index: number) => void;
  /** Playlist pages: drag-and-drop reordering (desktop). */
  onReorder?: (from: number, to: number) => void;
};

const rowKey = (s: Song) => ("entry_id" in s ? `e${(s as { entry_id: number }).entry_id}` : `s${s.id}`);

export function SongTable<T extends Song>({ songs, source, variant = "default", onRemove, onReorder }: Props<T>) {
  const [editing, setEditing] = useState<number | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const isAlbum = variant === "album";

  const endDrag = () => {
    setDragFrom(null);
    setDropAt(null);
  };

  return (
    <div className="text-sm">
      <div className="sticky top-0 z-10 grid grid-cols-[2rem_1fr_auto] items-center gap-4 border-b border-line bg-page px-4 py-2 text-xs text-muted md:grid-cols-[2rem_6fr_4fr_auto]">
        <span className="text-right">#</span>
        <span>Title</span>
        <span className="hidden md:block">{!isAlbum && "Album"}</span>
        <span className="flex w-28 justify-end pr-8"><ClockIcon className="size-4" /></span>
      </div>
      <ol className="mt-2" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropAt(null)}>
        {songs.map((song, i) => (
          <SongRow
            key={rowKey(song)}
            song={song}
            index={isAlbum ? (song.track_no ?? i + 1) : i + 1}
            showCover={!isAlbum}
            showAlbum={!isAlbum}
            onPlay={() => playList(songs, i, source)}
            onEdit={() => setEditing(song.id)}
            onRemove={onRemove && (() => onRemove(song, i))}
            drag={
              onReorder && {
                dragging: dragFrom === i,
                // Line above this row (or below the last row) where the song will land.
                indicator: dropAt === null || dragFrom === null ? null : dropAt === i ? "top" : dropAt === songs.length && i === songs.length - 1 ? "bottom" : null,
                onDragStart: (e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(i));
                  setDragFrom(i);
                },
                onDragOver: (e) => {
                  if (dragFrom === null) return;
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  setDropAt(e.clientY < r.top + r.height / 2 ? i : i + 1);
                },
                onDrop: (e) => {
                  e.preventDefault();
                  if (dragFrom !== null && dropAt !== null) {
                    const to = dropAt > dragFrom ? dropAt - 1 : dropAt;
                    if (to !== dragFrom) onReorder(dragFrom, to);
                  }
                  endDrag();
                },
                onDragEnd: endDrag,
              }
            }
          />
        ))}
      </ol>
      {editing !== null && <EditSongDialog songId={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

type DragProps = {
  dragging: boolean;
  indicator: "top" | "bottom" | null;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent<HTMLLIElement>) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
};

function SongRow({ song, index, showCover, showAlbum, onPlay, onEdit, onRemove, drag }: {
  song: Song;
  index: number;
  showCover: boolean;
  showAlbum: boolean;
  onPlay: () => void;
  onEdit: () => void;
  onRemove?: () => void;
  drag?: DragProps;
}) {
  const isCurrent = usePlayer((s) => s.current?.id === song.id);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const playing = isCurrent && isPlaying;

  return (
    <li
      onDoubleClick={onPlay}
      draggable={!!drag}
      onDragStart={drag?.onDragStart}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
      onDragEnd={drag?.onDragEnd}
      className={`group relative grid cursor-default select-none grid-cols-[2rem_1fr_auto] items-center gap-4 rounded-md px-4 py-2 transition-colors hover:bg-hover md:grid-cols-[2rem_6fr_4fr_auto] ${
        isCurrent ? "bg-ink/[0.04]" : ""
      } ${drag?.dragging ? "opacity-40" : ""}`}
    >
      {drag?.indicator && (
        <span className={`pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-accent ${drag.indicator === "top" ? "-top-px" : "-bottom-px"}`} />
      )}
      <div className="flex justify-end">
        {/* Desktop: number → play button on hover. Touch: tap the row. */}
        <span className="tabular-nums text-muted md:group-hover:hidden">
          {isCurrent ? <PlayingBars paused={!isPlaying} /> : index}
        </span>
        <button
          onClick={() => (isCurrent ? togglePlay() : onPlay())}
          className="hidden text-ink md:group-hover:block"
          aria-label={playing ? `Pause ${song.title}` : `Play ${song.title}`}
        >
          {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}
        </button>
      </div>
      <div
        className="flex min-w-0 items-center gap-3"
        onClick={(e) => {
          // On touch devices a single tap plays (no hover/double-click there).
          if (window.matchMedia("(hover: none)").matches && !(e.target as HTMLElement).closest("a")) onPlay();
        }}
      >
        {showCover && <Cover cover={song.cover} className="size-10" />}
        <div className="min-w-0">
          <div className={`truncate font-medium ${isCurrent ? "text-accent" : ""}`}>{song.title}</div>
          <div className="truncate text-xs text-muted">
            {song.artist_id ? (
              <Link to={`/artist/${song.artist_id}`} className="hover:text-ink hover:underline">{song.artist}</Link>
            ) : (
              "Unknown Artist"
            )}
          </div>
        </div>
      </div>
      <div className="hidden min-w-0 truncate text-muted md:block">
        {showAlbum && song.album_id && (
          <Link to={`/album/${song.album_id}`} className="hover:text-ink hover:underline">{song.album}</Link>
        )}
      </div>
      <div className="flex w-28 items-center justify-end gap-3">
        <LikeButton song={song} subtle />
        <span className="w-10 text-right tabular-nums text-muted">{formatDuration(song.duration)}</span>
        <SongMenu song={song} onEdit={onEdit} onRemoveFromPlaylist={onRemove} className="md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" />
      </div>
    </li>
  );
}
