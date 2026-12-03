import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useUpdatePlaylist } from "../lib/playlists.ts";
import type { Playlist } from "../lib/types.ts";
import { CloseIcon } from "./icons.tsx";
import { PlaylistCover } from "./PlaylistCover.tsx";

export function PlaylistDialog({ playlist, onClose }: { playlist: Playlist; onClose: () => void }) {
  const update = useUpdatePlaylist();
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description ?? "");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-overlay p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate({ id: playlist.id, name, description }, { onSuccess: onClose });
        }}
        className="page-enter w-full max-w-lg rounded-xl bg-elevated p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold">Edit details</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-hover hover:text-ink" aria-label="Close"><CloseIcon className="size-5" /></button>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          <PlaylistCover covers={playlist.covers} className="size-32 self-center shadow-lg sm:self-start" />
          <div className="flex flex-1 flex-col gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required autoFocus className="input" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted">Description</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} rows={3} placeholder="Add an optional description" className="input resize-none" />
            </label>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted">The cover is made automatically from the first songs in the playlist.</p>
        {update.error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{update.error.message}</p>}
        <div className="mt-6 flex justify-end">
          <button disabled={update.isPending || !name.trim()} className="rounded-full bg-ink px-6 py-2 text-sm font-bold text-page transition-transform hover:scale-105 disabled:opacity-50">
            {update.isPending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
