import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { lookupLyrics } from "../lib/lyricsOnline.ts";
import { useSong, useUpdateSong, type SongEdit } from "../lib/queries.ts";
import { toast } from "../lib/toast.ts";
import type { SongDetail } from "../lib/types.ts";
import { Cover } from "./Cover.tsx";
import { CloseIcon } from "./icons.tsx";

export function EditSongDialog({ songId, onClose }: { songId: number; onClose: () => void }) {
  const { data: song, error } = useSong(songId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Portal to <body>: animated (transformed) page wrappers would otherwise trap a fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-overlay p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="page-enter max-h-full w-full max-w-lg overflow-y-auto rounded-xl bg-elevated p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold">Edit details</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-hover hover:text-ink"><CloseIcon className="size-5" /></button>
        </div>
        {error ? (
          <p className="py-10 text-center text-sm text-red-600 dark:text-red-400">{error.message}</p>
        ) : song ? (
          <EditForm song={song} onClose={onClose} />
        ) : (
          <p className="py-10 text-center text-sm text-muted">Loading…</p>
        )}
      </div>
    </div>,
    document.body,
  );
}

function EditForm({ song, onClose }: { song: SongDetail; onClose: () => void }) {
  const update = useUpdateSong();
  const [finding, setFinding] = useState(false);
  const [form, setForm] = useState<SongEdit>(() => ({
    title: song.title,
    artist: song.artist ?? "",
    albumArtist: song.album_artist ?? "",
    album: song.album ?? "",
    year: song.year ? String(song.year) : "",
    genre: song.genre ?? "",
    trackNo: song.track_no ? String(song.track_no) : "",
    lyrics: song.lyrics ?? "",
  }));

  const set = (k: keyof SongEdit) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        update.mutate({ id: song.id, ...form }, { onSuccess: onClose });
      }}
    >
      <div className="flex gap-4">
        <Cover cover={song.cover} className="size-28 shadow-lg" />
        <div className="flex flex-1 flex-col gap-3">
          <Field label="Title" value={form.title} onChange={set("title")} required />
          <Field label="Artist" value={form.artist} onChange={set("artist")} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="Album" value={form.album} onChange={set("album")} className="col-span-2" />
        <Field label="Album artist" value={form.albumArtist} onChange={set("albumArtist")} placeholder="Same as artist" />
        <Field label="Genre" value={form.genre} onChange={set("genre")} />
        <Field label="Track #" value={form.trackNo} onChange={set("trackNo")} inputMode="numeric" />
        <Field label="Year" value={form.year} onChange={set("year")} inputMode="numeric" />
      </div>
      <div className="mt-3">
        <span className="mb-1 flex items-center justify-between text-xs font-semibold text-muted">
          <span>Lyrics <span className="font-normal">(plain text or timed .lrc format)</span></span>
          <span className="flex items-center gap-1">
          <button
            type="button"
            disabled={finding}
            onClick={async () => {
              setFinding(true);
              try {
                const r = await lookupLyrics(song.id);
                if (r.found && r.lyrics) {
                  setForm((f) => ({ ...f, lyrics: r.lyrics! }));
                  toast(r.synced ? "Found timed lyrics. Check them, then Save." : "Found lyrics (not timed). Check them, then Save.");
                } else toast(r.found ? "No lyrics found" : r.reason === "instrumental" ? "Listed as an instrumental" : r.reason === "error" ? "Lyrics service unavailable, try later" : "No lyrics found online");
              } catch (err) {
                toast((err as Error).message);
              } finally {
                setFinding(false);
              }
            }}
            className="rounded px-2 py-0.5 text-accent-ink hover:bg-hover disabled:opacity-50"
          >
            {finding ? "Searching…" : "Find online"}
          </button>
          <label className="cursor-pointer rounded px-2 py-0.5 text-ink hover:bg-hover">
            Import .lrc file
            <input
              type="file"
              accept=".lrc,.txt,text/plain"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file && file.size < 200_000) {
                  const text = await file.text();
                  setForm((f) => ({ ...f, lyrics: text }));
                }
                e.target.value = "";
              }}
            />
          </label>
          </span>
        </span>
        <textarea value={form.lyrics} onChange={set("lyrics")} rows={4} aria-label="Lyrics" className="input resize-y font-mono text-xs" />
      </div>
      {update.error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{update.error.message}</p>}
      <div className="mt-6 flex justify-end gap-3">
        <button type="button" onClick={onClose} className="rounded-full px-5 py-2 text-sm font-semibold text-muted hover:text-ink">Cancel</button>
        <button disabled={update.isPending} className="rounded-full bg-ink px-6 py-2 text-sm font-bold text-page transition-transform hover:scale-105 disabled:opacity-50">
          {update.isPending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

function Field({ label, className = "", ...props }: { label: string; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      <input {...props} className="input" />
    </label>
  );
}
