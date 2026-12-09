import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { EditSongDialog } from "../components/EditSongDialog.tsx";
import { CheckIcon, EditIcon, EyeIcon, EyeOffIcon, SearchIcon, TrashIcon, UploadIcon } from "../components/icons.tsx";
import { api } from "../lib/api.ts";
import { formatDuration, plural } from "../lib/format.ts";
import { fingerprint } from "../lib/fingerprint.ts";
import { fetchAndSaveLyrics } from "../lib/lyricsOnline.ts";
import { toast } from "../lib/toast.ts";
import { computeWaveform } from "../lib/waveform.ts";
import { bulk, date, mb, useAdminAction, useAdminSongs, type AdminSong } from "./data.ts";
import { PreviewButton } from "./Preview.tsx";
import { Badge, Btn, BulkBar, Checkbox, PageHeader, Table, td, th, tr } from "./ui.tsx";

type Sort = "recent" | "title" | "plays" | "size" | "likes";
type Filter = "all" | "hidden" | "no-lyrics" | "no-waveform" | "unplayed";

export function AdminSongs() {
  const { data, error } = useAdminSongs();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [filter, setFilter] = useState<Filter>("all");
  const [uploader, setUploader] = useState("");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const qc = useQueryClient();
  const act = useAdminAction((v: { action: string; value?: string }) => bulk("songs", [...sel], v.action, v.value));
  const hideOne = useAdminAction((v: { id: number; hide: boolean }) => bulk("songs", [v.id], v.hide ? "hide" : "unhide"));
  const hideSel = (hide: boolean) =>
    act.mutate({ action: hide ? "hide" : "unhide" }, { onSuccess: (r) => { toast(`${plural((r as { affected: number }).affected, "song")} ${hide ? "hidden from members" : "visible again"}`); clear(); } });

  const uploaders = useMemo(() => [...new Set((data ?? []).map((s) => s.uploader).filter(Boolean) as string[])].sort(), [data]);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    const list = (data ?? []).filter((s) => {
      if (n && ![s.title, s.artist, s.album, s.uploader, s.genre].some((v) => v?.toLowerCase().includes(n))) return false;
      if (uploader && s.uploader !== uploader) return false;
      if (filter === "hidden") return !!s.hidden_at;
      if (filter === "no-lyrics") return !s.has_lyrics;
      if (filter === "no-waveform") return !s.has_waveform;
      if (filter === "unplayed") return s.plays === 0;
      return true;
    });
    const by: Record<Sort, (a: AdminSong, b: AdminSong) => number> = {
      recent: (a, b) => b.created_at - a.created_at,
      title: (a, b) => a.title.localeCompare(b.title),
      plays: (a, b) => b.plays - a.plays,
      size: (a, b) => b.file_size - a.file_size,
      likes: (a, b) => b.likes - a.likes,
    };
    return [...list].sort(by[sort]);
  }, [data, q, sort, filter, uploader]);

  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggle = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const clear = () => setSel(new Set());
  const total = (data ?? []).reduce((n, s) => n + s.file_size, 0);
  const hiddenCount = (data ?? []).filter((s) => s.hidden_at).length;
  const unprinted = (data ?? []).filter((s) => !s.has_hash);
  const [dupes, setDupes] = useState<{ song: AdminSong; of: { id: number; title: string; artist: string | null } }[] | null>(null);

  /** Songs uploaded before fingerprints existed: download each once, fingerprint it, and spot copies. */
  async function fingerprintLibrary() {
    // Oldest first, so the original keeps the fingerprint and later copies are the ones flagged.
    const list = [...unprinted].sort((a, b) => a.created_at - b.created_at || a.id - b.id);
    const found: NonNullable<typeof dupes> = [];
    let failed = 0;
    for (let i = 0; i < list.length; i++) {
      setBusy(`Fingerprinting ${i + 1}/${list.length}`);
      try {
        const res = await fetch(`/api/stream/${list[i].id}`, { credentials: "same-origin" });
        if (!res.ok) throw new Error();
        const r = await api<{ ok: boolean; duplicateOf?: { id: number; title: string; artist: string | null } }>(`/songs/${list[i].id}/hash`, {
          method: "PUT",
          json: { hash: await fingerprint(await res.blob()) },
        });
        if (r.duplicateOf) found.push({ song: list[i], of: r.duplicateOf });
      } catch {
        failed++;
      }
    }
    setBusy(null);
    setDupes(found);
    qc.invalidateQueries({ queryKey: ["admin"] });
    // Select the extra copies so they can be deleted in one click.
    if (found.length) setSel(new Set(found.map((d) => d.song.id)));
    toast(`Fingerprinted ${list.length - failed} songs${found.length ? ` · ${plural(found.length, "duplicate")} found and selected` : " · no duplicates"}${failed ? ` · ${failed} couldn't be read` : ""}`);
  }
  const missing = { lyrics: (data ?? []).filter((s) => !s.has_lyrics).length, wave: (data ?? []).filter((s) => !s.has_waveform).length };

  /** Runs a per-song job (lyrics / waveforms) over the selection with live progress. */
  async function runEach(label: string, job: (s: AdminSong) => Promise<boolean>) {
    const list = (data ?? []).filter((s) => sel.has(s.id));
    let ok = 0;
    for (let i = 0; i < list.length; i++) {
      setBusy(`${label} ${i + 1}/${list.length}`);
      try { if (await job(list[i])) ok++; } catch { /* keep going */ }
    }
    setBusy(null);
    toast(`${label}: ${ok} of ${list.length} done`);
    clear();
    qc.invalidateQueries({ queryKey: ["admin"] });
  }

  const bulkEdit = (action: "genre" | "album" | "artist") => {
    const v = prompt(`New ${action} for ${plural(sel.size, "song")} (leave empty to clear${action === "artist" ? "; artist can't be empty" : ""}):`);
    if (v === null) return;
    act.mutate({ action, value: v }, { onSuccess: (r) => { toast(`Updated ${plural((r as { affected: number }).affected, "song")}`); clear(); } });
  };

  return (
    <>
      <PageHeader
        title="Songs"
        sub={data ? `${data.length.toLocaleString()} songs · ${mb(total)}${hiddenCount ? ` · ${hiddenCount} hidden` : ""} · ${missing.lyrics} without lyrics · ${missing.wave} without waveform` : undefined}
        actions={<Link to="/admin/upload"><Btn tone="primary"><UploadIcon className="size-4" /> Upload</Btn></Link>}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-muted focus-within:border-accent">
          <SearchIcon className="size-4" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, artist, album, genre, uploader…" aria-label="Search songs" className="w-full bg-transparent text-ink outline-none" />
        </label>
        <Seg value={filter} onChange={setFilter} options={[["all", "All"], ["hidden", `Hidden${hiddenCount ? ` (${hiddenCount})` : ""}`], ["no-lyrics", "No lyrics"], ["no-waveform", "No waveform"], ["unplayed", "Never played"]]} />
        <select value={uploader} onChange={(e) => setUploader(e.target.value)} className="rounded-lg border border-line bg-surface px-2 py-2 text-[13px]" aria-label="Uploader">
          <option value="">All uploaders</option>
          {uploaders.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border border-line bg-surface px-2 py-2 text-[13px]" aria-label="Sort">
          <option value="recent">Newest</option><option value="title">Title</option><option value="plays">Most played</option><option value="likes">Most liked</option><option value="size">Largest</option>
        </select>
      </div>

      {unprinted.some((s) => !dupes?.some((d) => d.song.id === s.id)) && !busy && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold">{plural(unprinted.length, "song")} without a fingerprint</div>
            <div className="text-xs text-muted">Fingerprint them once so re-uploads of the same file are caught, and copies already in the library are found. Downloads each song once ({mb(unprinted.reduce((n, s) => n + s.file_size, 0))}).</div>
          </div>
          <Btn tone="primary" onClick={fingerprintLibrary}>Fingerprint now</Btn>
        </div>
      )}
      {dupes && dupes.length > 0 && (
        <div className="mb-3 rounded-xl border border-[#d29922]/40 bg-[#d29922]/10 px-4 py-3 text-[13px]">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="font-semibold status-warn">{plural(dupes.length, "song")} {dupes.length === 1 ? "is an exact copy" : "are exact copies"} of another song (selected below)</span>
            <button onClick={() => setDupes(null)} className="text-xs text-muted hover:text-ink">Dismiss</button>
          </div>
          <ul className="space-y-0.5 text-muted">
            {dupes.map((d) => <li key={d.song.id}>“{d.song.title}” is the same file as “{d.of.title}”{d.of.artist ? ` by ${d.of.artist}` : ""}</li>)}
          </ul>
          <p className="mt-1 text-xs text-muted">Check them, then press Delete in the bar to free the space. The other copy stays.</p>
        </div>
      )}

      <BulkBar count={sel.size} onClear={clear}>
        {busy ? (
          <span className="console-mono text-xs text-muted">{busy}…</span>
        ) : (
          <>
            <Btn onClick={() => hideSel(true)}><EyeOffIcon className="size-3.5" /> Hide</Btn>
            <Btn onClick={() => hideSel(false)}><EyeIcon className="size-3.5" /> Unhide</Btn>
            <Btn onClick={() => bulkEdit("genre")}>Set genre</Btn>
            <Btn onClick={() => bulkEdit("album")}>Set album</Btn>
            <Btn onClick={() => bulkEdit("artist")}>Set artist</Btn>
            <Btn onClick={() => runEach("Find lyrics", async (s) => (await fetchAndSaveLyrics(s.id)).found)}>Find lyrics</Btn>
            <Btn
              onClick={() => runEach("Waveforms", async (s) => {
                const res = await fetch(`/api/stream/${s.id}`, { credentials: "same-origin" });
                const w = res.ok ? await computeWaveform(await res.arrayBuffer()) : null;
                if (!w) return false;
                await api(`/songs/${s.id}/waveform`, { method: "PUT", json: { waveform: w } });
                return true;
              })}
            >
              Generate waveforms
            </Btn>
            <Btn tone="danger" onClick={() => confirm(`Delete ${plural(sel.size, "song")} for everyone? Files are removed permanently.`) && act.mutate({ action: "delete" }, { onSuccess: (r) => { toast(`Deleted ${plural((r as { affected: number }).affected, "song")}`); clear(); } })}>
              <TrashIcon className="size-3.5" /> Delete
            </Btn>
          </>
        )}
      </BulkBar>

      {error && <p className="text-sm status-bad">{error.message}</p>}
      {!data && !error && <p className="text-sm text-muted">Loading…</p>}
      {data && (
        <Table minWidth={1100}>
          <thead>
            <tr>
              <th className={`${th} w-8`}><Checkbox checked={allSel} indeterminate={!allSel && sel.size > 0} onChange={(v) => setSel(v ? new Set(rows.map((r) => r.id)) : new Set())} label="Select all" /></th>
              <th className={th}>Song</th><th className={th}>Album · Genre</th><th className={th}>Uploaded by</th>
              <th className={`${th} text-right`}>Plays</th><th className={`${th} text-right`}>Likes</th><th className={`${th} text-right`}>In lists</th>
              <th className={`${th} text-right`}>Size</th><th className={th}>Assets</th><th className={th}>Added</th><th className={th} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={11} className="px-3 py-10 text-center text-sm text-muted">{data.length ? "No songs match these filters." : "No songs yet."}</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} className={`${tr} ${sel.has(s.id) ? "bg-accent-tint/40" : ""} ${s.hidden_at ? "[&>td:not(:first-child):not(:last-child)]:opacity-55" : ""}`}>
                <td className={td}><Checkbox checked={sel.has(s.id)} onChange={() => toggle(s.id)} label={`Select ${s.title}`} /></td>
                <td className={td}>
                  <div className="flex items-center gap-2.5">
                    <PreviewButton songId={s.id} title={s.title} />
                    <Cover cover={s.cover} className="size-8 rounded-md" />
                    <div className="min-w-0">
                      <div className="flex max-w-[300px] items-center gap-1.5">
                        <span className="truncate font-semibold">{s.title}</span>
                        {s.hidden_at && <Badge tone="warn"><EyeOffIcon className="size-3" /> Hidden</Badge>}
                      </div>
                      <div className="max-w-[260px] truncate text-[11px] text-muted">{s.artist ?? "Unknown artist"} · <span className="console-mono">{formatDuration(s.duration)}</span></div>
                    </div>
                  </div>
                </td>
                <td className={`${td} max-w-[200px] truncate text-muted`}>{s.album ?? "—"}{s.genre ? ` · ${s.genre}` : ""}</td>
                <td className={td}>{s.uploaded_by ? <Link to={`/admin/users/${s.uploaded_by}`} className="hover:underline">{s.uploader}</Link> : <span className="text-muted italic">removed</span>}</td>
                <td className={`${td} console-mono text-right`}>{s.plays}</td>
                <td className={`${td} console-mono text-right`}>{s.likes}</td>
                <td className={`${td} console-mono text-right`}>{s.in_playlists}</td>
                <td className={`${td} console-mono text-right text-muted`}>{mb(s.file_size)}</td>
                <td className={td}>
                  <span className="flex gap-1">
                    {s.has_lyrics ? <Badge tone="ok"><CheckIcon className="size-3" /> lyrics</Badge> : <Badge>no lyrics</Badge>}
                    {s.has_waveform ? <Badge tone="ok"><CheckIcon className="size-3" /> wave</Badge> : <Badge>no wave</Badge>}
                  </span>
                </td>
                <td className={`${td} console-mono text-[12px] text-muted`}>{date(s.created_at)}</td>
                <td className={`${td} whitespace-nowrap`}>
                  <button
                    onClick={() => hideOne.mutate({ id: s.id, hide: !s.hidden_at }, { onSuccess: () => toast(s.hidden_at ? `"${s.title}" is visible again` : `"${s.title}" hidden from members`) })}
                    disabled={hideOne.isPending}
                    className={`rounded-md p-1.5 hover:bg-hover ${s.hidden_at ? "status-warn" : "text-muted hover:text-ink"}`}
                    title={s.hidden_at ? "Hidden from members — click to show again" : "Hide from members"}
                    aria-label={s.hidden_at ? `Unhide ${s.title}` : `Hide ${s.title}`}
                  >
                    {s.hidden_at ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
                  </button>
                  <button onClick={() => setEditing(s.id)} className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink" title="Edit details" aria-label={`Edit ${s.title}`}><EditIcon className="size-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {editing !== null && <EditSongDialog songId={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex rounded-lg border border-line bg-surface p-0.5" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${value === v ? "bg-hover text-ink" : "text-muted hover:text-ink"}`}>{l}</button>
      ))}
    </div>
  );
}
