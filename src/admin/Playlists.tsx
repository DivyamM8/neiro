import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { SearchIcon, TrashIcon } from "../components/icons.tsx";
import { formatDuration, formatTotal, plural } from "../lib/format.ts";
import { toast } from "../lib/toast.ts";
import { ago, bulk, date, useAdminAction, useAdminPlaylist, useAdminPlaylists, useDeleteAdminPlaylist } from "./data.ts";
import { PreviewButton } from "./Preview.tsx";
import { Btn, BulkBar, Checkbox, PageHeader, Panel, Table, td, th, tr } from "./ui.tsx";

export function AdminPlaylists() {
  const { data, error } = useAdminPlaylists();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const del = useAdminAction(() => bulk("playlists", [...sel], "delete"));
  const rows = useMemo(() => (data ?? []).filter((p) => !q || `${p.name} ${p.owner} ${p.owner_username}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const owners = new Set((data ?? []).map((p) => p.owner_id)).size;

  return (
    <>
      <PageHeader title="Playlists" sub={data ? `${data.length} playlists by ${plural(owners, "member")} · ${(data ?? []).reduce((n, p) => n + p.song_count, 0)} entries` : undefined} />
      <label className="mb-3 flex max-w-md items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-muted focus-within:border-accent">
        <SearchIcon className="size-4" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search playlist or owner…" aria-label="Search playlists" className="w-full bg-transparent text-ink outline-none" />
      </label>
      <BulkBar count={sel.size} onClear={() => setSel(new Set())}>
        <Btn tone="danger" onClick={() => confirm(`Delete ${plural(sel.size, "playlist")}? Songs stay in the library.`) && del.mutate(undefined, { onSuccess: (r) => { toast(`Deleted ${plural((r as { affected: number }).affected, "playlist")}`); setSel(new Set()); } })}>
          <TrashIcon className="size-3.5" /> Delete
        </Btn>
      </BulkBar>
      {error && <p className="text-sm status-bad">{error.message}</p>}
      {data && (
        <Table minWidth={820}>
          <thead>
            <tr>
              <th className={`${th} w-8`}><Checkbox checked={allSel} indeterminate={!allSel && sel.size > 0} onChange={(v) => setSel(v ? new Set(rows.map((r) => r.id)) : new Set())} label="Select all" /></th>
              <th className={th}>Playlist</th><th className={th}>Owner</th><th className={`${th} text-right`}>Songs</th><th className={`${th} text-right`}>Length</th><th className={th}>Created</th><th className={th}>Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-10 text-center text-sm text-muted">{data.length ? "No playlists match." : "No playlists yet."}</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className={`${tr} ${sel.has(p.id) ? "bg-accent-tint/40" : ""}`}>
                <td className={td}><Checkbox checked={sel.has(p.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} label={`Select ${p.name}`} /></td>
                <td className={td}><Link to={`/admin/playlists/${p.id}`} className="flex items-center gap-2.5"><Cover cover={p.cover} className="size-8 rounded-md" /><span className="font-semibold hover:underline">{p.name}</span></Link></td>
                <td className={td}><Link to={`/admin/users/${p.owner_id}`} className="hover:underline">{p.owner}</Link> <span className="text-[11px] text-muted">@{p.owner_username}</span></td>
                <td className={`${td} console-mono text-right`}>{p.song_count}</td>
                <td className={`${td} console-mono text-right text-muted`}>{formatTotal(p.total_duration)}</td>
                <td className={`${td} console-mono text-[12px] text-muted`}>{date(p.created_at)}</td>
                <td className={`${td} text-muted`}>{ago(p.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

export function AdminPlaylistDetail() {
  const { id = "" } = useParams();
  const { data: p, error } = useAdminPlaylist(id);
  const del = useDeleteAdminPlaylist();
  const navigate = useNavigate();
  if (error) return <p className="text-sm status-bad">{error.message}</p>;
  if (!p) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <>
      <Link to="/admin/playlists" className="text-xs text-muted hover:text-ink">← Playlists</Link>
      <PageHeader
        title={p.name}
        sub={<>by <Link to={`/admin/users/${p.owner_id}`} className="font-semibold text-ink hover:underline">{p.owner}</Link> · created {date(p.created_at)} · updated {ago(p.updated_at)} · {plural(p.songs.length, "song")}{p.description ? ` · “${p.description}”` : ""}</>}
        actions={<Btn tone="danger" onClick={() => confirm(`Delete "${p.name}" by ${p.owner}? Songs stay in the library.`) && del.mutate(p.id, { onSuccess: () => navigate("/admin/playlists") })}><TrashIcon className="size-3.5" /> Delete playlist</Btn>}
      />
      <Panel pad={false}>
        {p.songs.length === 0 && <p className="p-4 text-sm text-muted">Empty playlist.</p>}
        <ol className="divide-y divide-line/60">
          {p.songs.map((s, i) => (
            <li key={s.entry_id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
              <span className="console-mono w-6 text-right text-xs text-muted">{i + 1}</span>
              <Cover cover={s.cover} className="size-8 rounded-md" />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.title}</span><span className="block truncate text-[11px] text-muted">{s.artist}{s.album ? ` · ${s.album}` : ""}</span></span>
              <span className="text-[11px] text-muted">added {ago(s.added_at)}</span>
              <span className="console-mono w-12 text-right text-xs text-muted">{formatDuration(s.duration)}</span>
              <PreviewButton songId={s.id} title={s.title} />
            </li>
          ))}
        </ol>
      </Panel>
    </>
  );
}
