import { useEffect, useMemo, useRef, useState } from "react";
import { AlertIcon, CheckIcon, CloseIcon, MusicIcon, UploadIcon } from "../components/icons.tsx";
import { ApiError, uploadRaw } from "../lib/api.ts";
import { findSimilar, fingerprint } from "../lib/fingerprint.ts";
import { usePlaylists } from "../lib/playlists.ts";
import { toast } from "../lib/toast.ts";
import { formatDuration, plural } from "../lib/format.ts";
import { useInvalidateLibrary, useSongs } from "../lib/queries.ts";
import { useIsAdmin, useSite } from "../lib/auth.tsx";
import { readTags, type ParsedTrack } from "../lib/readTags.ts";
import { api } from "../lib/api.ts";
import { computeWaveform } from "../lib/waveform.ts";
import { fetchAndSaveLyrics } from "../lib/lyricsOnline.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";

const ACCEPT = ".mp3,.m4a,.aac,.flac,.ogg,.opus,.wav,.webm,.lrc,audio/*";
const baseName = (name: string) => name.replace(/\.[^.]+$/, "").toLowerCase();
const CONCURRENCY = 2;

type Status = "reading" | "ready" | "uploading" | "done" | "duplicate" | "error";
type Existing = { id: number; title: string; artist: string | null; hidden?: number };
type Item = {
  key: string;
  file: File;
  status: Status;
  progress: number;
  error?: string;
  meta?: ParsedTrack;
  coverUrl?: string;
  lyricsNote?: string;
  hash?: string;
  /** The song in neiro this file is (exact copy, or the song it's now saved as). */
  songId?: number;
  /** "duplicate": exactly this file is already in neiro (or earlier in this list). */
  existing?: Existing;
  sameAsInList?: string;
  /** Looks like a song already in neiro (same title/artist/length); skipped unless uploadAnyway. */
  similar?: Existing;
  uploadAnyway?: boolean;
};

let nextKey = 0;

const willUpload = (it: Item) => (it.status === "ready" && (!it.similar || it.uploadAnyway)) || (it.status === "error" && !!it.meta);
/** Song id to put in a playlist for this row, whether or not it was uploaded. */
const linkedId = (it: Item) =>
  it.status === "done" ? it.songId : it.status === "duplicate" ? it.existing?.id : it.status === "ready" && it.similar && !it.uploadAnyway ? it.similar.id : undefined;

export function Upload() {
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(""); // "" | "new" | playlist id
  const [newName, setNewName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const invalidate = useInvalidateLibrary();
  const { data: library } = useSongs("recent");
  const site = useSite();
  const isAdmin = useIsAdmin();
  const { data: playlists } = usePlaylists(!isAdmin);
  const maxMb = site?.maxUploadMb ?? 100;

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((it) => (it.key === key ? { ...it, ...p } : it)));
  const patchMeta = (key: string, p: Partial<ParsedTrack>) =>
    setItems((list) => list.map((it) => (it.key === key && it.meta ? { ...it, meta: { ...it.meta, ...p } } : it)));

  // Re-check "looks like it's already in neiro" whenever titles are edited or the library changes.
  const shown = useMemo(
    () =>
      items.map((it) => {
        if (it.status !== "ready" || !it.meta || !library) return it;
        const match = findSimilar({ title: it.meta.title || it.file.name, artist: it.meta.artist || null, duration: it.meta.duration ?? null }, library);
        return { ...it, similar: match ? { id: match.id, title: match.title, artist: match.artist } : undefined };
      }),
    [items, library],
  );

  // Release artwork preview URLs when leaving the page.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => () => itemsRef.current.forEach((it) => it.coverUrl && URL.revokeObjectURL(it.coverUrl)), []);

  function addFiles(files: FileList | File[]) {
    // Timed lyrics: "Song.lrc" next to "Song.mp3" becomes that song's lyrics.
    const lrcFiles = new Map([...files].filter((f) => /\.lrc$/i.test(f.name)).map((f) => [baseName(f.name), f]));
    const added: Item[] = [...files]
      .filter((f) => f.type.startsWith("audio/") || /\.(mp3|m4a|aac|flac|ogg|opus|wav|webm)$/i.test(f.name))
      .map((file) =>
        file.size > maxMb * 1024 * 1024
          ? { key: `f${nextKey++}`, file, status: "error", progress: 0, error: `Larger than ${maxMb} MB` }
          : { key: `f${nextKey++}`, file, status: "reading", progress: 0 },
      );
    setItems((list) => [...list, ...added]);
    // One file at a time: decoding audio for the waveform uses a lot of memory on phones.
    void (async () => {
      // Fingerprints of files already in this list, to catch the same file picked twice.
      const seen = new Map(itemsRef.current.filter((i) => i.hash).map((i) => [i.hash!, i.meta?.title || i.file.name]));
      const read: { key: string; hash: string }[] = [];
      for (const it of added) {
        if (it.status !== "reading") continue;
        const lrc = lrcFiles.get(baseName(it.file.name));
        const [meta, lyrics, hash] = await Promise.all([readTags(it.file), lrc?.text(), fingerprint(it.file).catch(() => undefined)]);
        const same = hash ? seen.get(hash) : undefined;
        if (hash && !same) seen.set(hash, meta.title || it.file.name);
        patch(it.key, {
          meta: lyrics ? { ...meta, lyrics } : meta,
          hash,
          coverUrl: meta.cover ? URL.createObjectURL(meta.cover) : undefined,
          ...(same ? { status: "duplicate" as const, sameAsInList: same } : {}),
        });
        if (hash && !same) read.push({ key: it.key, hash });
      }
      // Ask the server which of these exact files it already has (none of them are uploaded yet).
      let matches: Record<string, Existing> = {};
      if (read.length) {
        try {
          matches = (await api<{ matches: Record<string, Existing> }>("/songs/check", { method: "POST", json: { hashes: read.map((r) => r.hash) } })).matches;
        } catch {
          /* check unavailable: fall back to title matching only */
        }
      }
      for (const { key, hash } of read) {
        const m = matches[hash];
        patch(key, m ? { status: "duplicate", existing: m } : { status: "ready" });
      }
    })();
  }

  function remove(key: string) {
    setItems((list) => {
      const it = list.find((i) => i.key === key);
      if (it?.coverUrl) URL.revokeObjectURL(it.coverUrl);
      return list.filter((i) => i.key !== key);
    });
  }

  async function uploadOne(it: Item): Promise<number | undefined> {
    const meta = it.meta!;
    const { cover, ...fields } = meta;
    const ext = it.file.name.split(".").pop()?.toLowerCase() ?? "";
    patch(it.key, { status: "uploading", progress: 0, error: undefined });
    try {
      // Audio streams straight to storage; artwork and details follow as small requests.
      const { key: fileKey } = await uploadRaw<{ key: string }>(`/songs/file?ext=${encodeURIComponent(ext)}`, it.file, (progress) => patch(it.key, { progress: progress * 0.97 }));
      const coverKey = cover ? await uploadRaw<{ key: string }>("/songs/cover", cover).then((r) => r.key).catch(() => null) : null;
      const { id } = await api<{ id: number }>("/songs", {
        method: "POST",
        json: { fileKey, coverKey, contentHash: it.hash, meta: { ...fields, title: fields.title || it.file.name.replace(/\.[^.]+$/, "") } },
      });
      patch(it.key, { status: "done", progress: 1, songId: id });
      // No lyrics in the file: look them up online straight away.
      if (!meta.lyrics) {
        fetchAndSaveLyrics(id)
          .then((r) => patch(it.key, { lyricsNote: r.found ? (r.synced ? "timed lyrics found" : "lyrics found") : "no lyrics online" }))
          .catch(() => {});
      }
      return id;
    } catch (err) {
      // Someone uploaded the very same file a moment ago.
      const existing = err instanceof ApiError ? (err.body?.existing as Existing | undefined) : undefined;
      if (existing) {
        patch(it.key, { status: "duplicate", existing });
        return existing.id;
      }
      patch(it.key, { status: "error", error: (err as Error).message });
    }
  }

  async function uploadAll() {
    const queue = shown.filter(willUpload);
    setBusy(true);
    const ids = new Map<string, number>();
    const workers = Array.from({ length: CONCURRENCY }, async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        const id = await uploadOne(it);
        if (id) ids.set(it.key, id);
      }
    });
    await Promise.all(workers);

    // Put everything in the chosen playlist: new uploads plus songs neiro already had.
    if (target) {
      const songIds = shown.map((it) => ids.get(it.key) ?? linkedId(it)).filter((id): id is number => !!id);
      try {
        const name = target === "new" ? newName.trim() || "New playlist" : playlists?.find((p) => String(p.id) === target)?.name;
        const id = target === "new" ? (await api<{ id: number }>("/playlists", { method: "POST", json: { name } })).id : Number(target);
        const r = await api<{ added: number; skipped: number }>(`/playlists/${id}/songs`, { method: "POST", json: { songIds } });
        const reused = shown.filter((it) => !ids.has(it.key) && linkedId(it)).length;
        toast(`${plural(r.added, "song")} added to “${name}”${reused ? ` · ${reused} already in neiro, not uploaded again` : ""}`);
        if (target === "new") setTarget(String(id));
      } catch (err) {
        toast((err as Error).message);
      }
    }
    setBusy(false);
    invalidate();
  }

  const pending = shown.filter(willUpload).length;
  const linkable = shown.filter((it) => linkedId(it)).length;
  const skipped = shown.filter((it) => it.status === "duplicate" || (it.status === "ready" && it.similar && !it.uploadAnyway)).length;
  const reading = items.some((it) => it.status === "reading");
  const doneCount = items.filter((it) => it.status === "done").length;
  const canRun = pending > 0 || (!!target && linkable > 0);

  if (site && !site.uploadsOpen && !isAdmin)
    return (
      <div className="px-4 pt-6 md:pt-8 pb-10 md:px-8">
        <h1 className="text-2xl font-bold md:text-3xl">Upload music</h1>
        <p className="mt-6 rounded-xl border border-line bg-elevated/60 p-5 text-sm text-muted">Uploads are paused right now. You can still play everything in the library.</p>
      </div>
    );

  return (
    <div className="px-4 pt-6 md:pt-8 pb-10 md:px-8">
      <h1 className="text-2xl font-bold md:text-3xl">Upload music</h1>
      <p className="mt-1 text-sm text-muted">Add songs to the shared library: everyone can play them and put them in their own playlists. Songs neiro already has are spotted and not uploaded twice.</p>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
        onClick={() => inputRef.current?.click()}
        className={`mt-6 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
          dragging ? "border-accent bg-accent/10" : "border-line hover:border-ink/30 hover:bg-ink/[0.03]"
        }`}
      >
        <UploadIcon className="size-8 text-muted" />
        <p className="mt-3 font-semibold">Drop audio files here, or click to choose</p>
        <p className="mt-1 text-xs text-muted">MP3, M4A, FLAC, OGG, WAV · up to {maxMb} MB each · add matching .lrc files for timed lyrics</p>
        <input ref={inputRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
      </div>

      {items.length > 0 && (
        <>
          <div className="sticky top-0 z-10 -mx-4 mt-6 bg-surface/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-muted">
                {plural(items.length, "file")}
                {doneCount > 0 && ` · ${doneCount} uploaded`}
                {skipped > 0 && ` · ${skipped} already in neiro`}
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setItems((l) => l.filter((it) => it.status !== "done" && it.status !== "duplicate"))}
                  disabled={busy || (doneCount === 0 && !items.some((it) => it.status === "duplicate"))}
                  className="rounded-full px-4 py-2 text-sm font-semibold text-muted hover:text-ink disabled:opacity-40"
                >
                  Clear finished
                </button>
                <button
                  onClick={uploadAll}
                  disabled={busy || reading || !canRun}
                  className="rounded-full bg-accent px-6 py-2 text-sm font-bold text-on-accent transition hover:scale-105 hover:bg-accent-strong disabled:opacity-40 disabled:hover:scale-100"
                >
                  {busy ? "Working…" : reading ? "Checking files…" : pending ? `Upload ${pending}` : target && linkable ? "Add to playlist" : "Nothing new to upload"}
                </button>
              </div>
            </div>
            {!isAdmin && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">Also add to playlist:</span>
                <select value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy} className="input w-auto py-1.5" aria-label="Add to playlist">
                  <option value="">Don't add</option>
                  <option value="new">+ New playlist…</option>
                  {(playlists ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                {target === "new" && (
                  <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Playlist name" maxLength={100} disabled={busy} className="input w-48 py-1.5" aria-label="New playlist name" />
                )}
                {target && <span className="text-xs text-muted">Songs neiro already has are added from the library, not uploaded again.</span>}
              </div>
            )}
          </div>

          <ul className="mt-2 space-y-2">
            {shown.map((it) => (
              <UploadRow
                key={it.key}
                item={it}
                locked={busy || it.status === "uploading" || it.status === "done" || it.status === "duplicate"}
                onChange={(p) => patchMeta(it.key, p)}
                onUploadAnyway={(v) => patch(it.key, { uploadAnyway: v })}
                onRemove={() => remove(it.key)}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function UploadRow({ item, locked, onChange, onUploadAnyway, onRemove }: {
  item: Item;
  locked: boolean;
  onChange: (p: Partial<ParsedTrack>) => void;
  onUploadAnyway: (v: boolean) => void;
  onRemove: () => void;
}) {
  const { meta } = item;
  const input = (k: keyof ParsedTrack, placeholder: string, className = "") => (
    <input
      value={(meta?.[k] as string) ?? ""}
      onChange={(e) => onChange({ [k]: e.target.value })}
      placeholder={placeholder}
      disabled={locked}
      className={`input py-1.5 disabled:opacity-60 ${className}`}
    />
  );
  const label = (s: Existing) => `“${s.title}”${s.artist ? ` by ${s.artist}` : ""}`;
  const skippedSimilar = item.status === "ready" && item.similar && !item.uploadAnyway;

  return (
    <li className={`relative overflow-hidden rounded-lg bg-elevated p-3 ${item.status === "duplicate" || skippedSimilar ? "opacity-75" : ""}`}>
      {item.status === "uploading" && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-accent transition-[width]" style={{ width: `${item.progress * 100}%` }} />
      )}
      <div className="flex gap-3">
        {item.coverUrl ? (
          <img src={item.coverUrl} alt="" className="size-16 shrink-0 rounded object-cover md:size-20" />
        ) : (
          <div className="grid size-16 shrink-0 place-items-center rounded bg-hover text-muted md:size-20"><MusicIcon className="size-6" /></div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="truncate">{item.file.name}</span>
            <span className="shrink-0">· {(item.file.size / 1048576).toFixed(1)} MB</span>
            {meta && <span className="shrink-0">· {formatDuration(meta.duration)}</span>}
            {meta?.lyrics && <span className="shrink-0 text-accent-ink">· lyrics ✓</span>}
            {meta?.waveform && <span className="shrink-0 text-accent-ink">· waveform ✓</span>}
          </div>

          {meta ? (
            <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-[2fr_1.5fr_1.5fr_1fr_4rem]">
              {input("title", "Title", "col-span-2 md:col-span-1")}
              {input("artist", "Artist")}
              {input("album", "Album")}
              {input("genre", "Genre")}
              {input("trackNo", "#")}
            </div>
          ) : item.status === "reading" ? (
            <p className="mt-2 text-sm text-muted">Reading tags and checking if neiro already has it…</p>
          ) : null}

          <div className="mt-2 flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {item.status === "uploading" && <span className="text-muted">Uploading {Math.round(item.progress * 100)}%</span>}
            {item.status === "done" && (
              <span className="flex items-center gap-1 text-accent-ink">
                <CheckIcon className="size-4" /> Added to library{item.lyricsNote ? ` · ${item.lyricsNote}` : ""}
              </span>
            )}
            {item.status === "duplicate" && (
              <span className="flex items-center gap-1 font-semibold text-accent-ink">
                <CheckIcon className="size-4" />
                {item.existing
                  ? <>Already in neiro as {label(item.existing)}{item.existing.hidden ? " (hidden by the admin)" : ""} · won't be uploaded again</>
                  : <>Same file as “{item.sameAsInList}” above · skipped</>}
              </span>
            )}
            {item.status === "error" && <span className="flex items-center gap-1 text-red-600 dark:text-red-400"><AlertIcon className="size-4" /> {item.error}</span>}
            {item.status === "ready" && item.similar && (
              <>
                <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <AlertIcon className="size-4" /> Looks like {label(item.similar)} is already in neiro{item.uploadAnyway ? "" : " · skipped"}
                </span>
                <label className="flex cursor-pointer items-center gap-1.5 text-muted hover:text-ink">
                  <input type="checkbox" checked={!!item.uploadAnyway} onChange={(e) => onUploadAnyway(e.target.checked)} disabled={locked} className="accent-[var(--color-accent)]" />
                  It's a different song, upload anyway
                </label>
              </>
            )}
          </div>
        </div>

        {item.status !== "uploading" && (
          <button onClick={onRemove} disabled={locked && item.status !== "done" && item.status !== "duplicate"} className="self-start rounded-full p-1.5 text-muted hover:bg-hover hover:text-ink disabled:opacity-30" title="Remove from list">
            <CloseIcon className="size-4" />
          </button>
        )}
      </div>
    </li>
  );
}

/** Songs uploaded before waveforms existed: download each once and compute its waveform. */
export function WaveformBackfill() {
  const qc = useQueryClient();
  const { data: missing } = useQuery({
    queryKey: ["admin", "missing-waveforms"],
    queryFn: () => api<{ id: number; title: string }[]>("/admin/songs/missing-waveforms"),
  });
  const [progress, setProgress] = useState<{ done: number; total: number; failed: number } | null>(null);
  if (!missing?.length && !progress) return null;

  async function run() {
    const list = missing ?? [];
    let failed = 0;
    setProgress({ done: 0, total: list.length, failed });
    for (let i = 0; i < list.length; i++) {
      try {
        const res = await fetch(`/api/stream/${list[i].id}`, { credentials: "same-origin" });
        const wave = res.ok ? await computeWaveform(await res.arrayBuffer()) : null;
        if (wave) await api(`/songs/${list[i].id}/waveform`, { method: "PUT", json: { waveform: wave } });
        else failed++;
      } catch {
        failed++;
      }
      setProgress({ done: i + 1, total: list.length, failed });
    }
    qc.invalidateQueries({ queryKey: ["admin", "missing-waveforms"] });
    qc.invalidateQueries({ queryKey: ["song"] });
  }

  const running = progress && progress.done < progress.total;
  return (
    <div className="card mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
      <div>
        <div className="font-display font-semibold">Waveforms for older songs</div>
        <div className="text-sm text-muted">
          {progress
            ? `${progress.done} of ${progress.total} done${progress.failed ? ` · ${progress.failed} couldn't be read` : ""}`
            : `${missing!.length} ${missing!.length === 1 ? "song was" : "songs were"} uploaded before waveforms existed.`}
        </div>
      </div>
      {!progress || running ? (
        <button onClick={run} disabled={!!running} className="play-btn rounded-full bg-accent px-5 py-2 text-sm font-bold text-on-accent disabled:opacity-60">
          {running ? "Working…" : "Generate waveforms"}
        </button>
      ) : (
        <span className="text-sm font-semibold text-accent-ink">All done ✓</span>
      )}
    </div>
  );
}

/** Songs without lyrics: look each one up on LRCLIB and save what's found. */
export function LyricsBackfill() {
  const qc = useQueryClient();
  const { data: missing } = useQuery({
    queryKey: ["admin", "missing-lyrics"],
    queryFn: () => api<{ id: number; title: string }[]>("/admin/songs/missing-lyrics"),
  });
  const [progress, setProgress] = useState<{ done: number; total: number; found: number; synced: number } | null>(null);
  if (!missing?.length && !progress) return null;

  async function run() {
    const list = missing ?? [];
    const p = { done: 0, total: list.length, found: 0, synced: 0 };
    setProgress({ ...p });
    for (const song of list) {
      try {
        const r = await fetchAndSaveLyrics(song.id);
        if (r.found) {
          p.found++;
          if (r.synced) p.synced++;
        }
      } catch {
        /* keep going */
      }
      p.done++;
      setProgress({ ...p });
    }
    qc.invalidateQueries({ queryKey: ["admin", "missing-lyrics"] });
    qc.invalidateQueries({ queryKey: ["song"] });
  }

  const running = progress && progress.done < progress.total;
  return (
    <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
      <div>
        <div className="font-display font-semibold">Lyrics</div>
        <div className="text-sm text-muted">
          {progress
            ? `${progress.done} of ${progress.total} checked · ${progress.found} found (${progress.synced} timed)`
            : `${missing!.length} ${missing!.length === 1 ? "song has" : "songs have"} no lyrics. Look them up online (LRCLIB, free).`}
        </div>
      </div>
      {!progress || running ? (
        <button onClick={run} disabled={!!running} className="play-btn rounded-full bg-accent px-5 py-2 text-sm font-bold text-on-accent disabled:opacity-60">
          {running ? "Searching…" : "Find missing lyrics"}
        </button>
      ) : (
        <span className="text-sm font-semibold text-accent-ink">Done ✓</span>
      )}
    </div>
  );
}
