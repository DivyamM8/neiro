import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { CheckIcon, SearchIcon } from "../components/icons.tsx";
import { plural } from "../lib/format.ts";
import { toast } from "../lib/toast.ts";
import { SongList } from "./SongList.tsx";
import { Seg } from "./Songs.tsx";
import {
  ago, bulk, createResetLink, date, device, hours, mb, memberAction, revokeSession, useAdminAction, useMember, useMembers, type Member,
} from "./data.ts";
import { Badge, Btn, BulkBar, Checkbox, Dot, EventRow, PageHeader, Panel, Table, td, th, tr } from "./ui.tsx";

type Filter = "all" | "active" | "suspended" | "uploaders" | "inactive";

const status = (m: Member) =>
  m.role === "admin" ? <Badge tone="accent">Admin</Badge> : m.suspended_at ? <Badge tone="bad">Suspended</Badge> : m.last_seen && m.last_seen > Date.now() / 1000 - 600 ? <Badge tone="ok"><Dot tone="ok" /> Online</Badge> : <Badge>Active</Badge>;

export function AdminUsers() {
  const { data, error } = useMembers();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const act = useAdminAction((action: string) => bulk("members", [...sel], action));

  const [now] = useState(() => Date.now() / 1000);
  const rows = useMemo(
    () =>
      (data ?? []).filter((m) => {
        if (q && !`${m.display_name} ${m.username}`.toLowerCase().includes(q.toLowerCase())) return false;
        if (filter === "active") return !m.suspended_at && m.role === "user";
        if (filter === "suspended") return !!m.suspended_at;
        if (filter === "uploaders") return m.uploads > 0;
        if (filter === "inactive") return m.role === "user" && (!m.last_played || m.last_played < now - 30 * 86400);
        return true;
      }),
    [data, q, filter, now],
  );
  const selectable = rows.filter((r) => r.role !== "admin");
  const allSel = selectable.length > 0 && selectable.every((r) => sel.has(r.id));
  const toggle = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const run = (action: string, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    act.mutate(action, { onSuccess: (r) => { toast(`${(r as { affected: number }).affected} users updated`); setSel(new Set()); } });
  };
  const members = (data ?? []).filter((m) => m.role === "user");

  return (
    <>
      <PageHeader
        title="Users"
        sub={data ? `${members.length} members · ${members.filter((m) => m.suspended_at).length} suspended · ${members.filter((m) => m.sessions > 0).length} signed in somewhere` : undefined}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-muted focus-within:border-accent">
          <SearchIcon className="size-4" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or username…" aria-label="Search users" className="w-full bg-transparent text-ink outline-none" />
        </label>
        <Seg value={filter} onChange={setFilter} options={[["all", "All"], ["active", "Active"], ["suspended", "Suspended"], ["uploaders", "Uploaders"], ["inactive", "Inactive 30d"]]} />
      </div>
      <BulkBar count={sel.size} onClear={() => setSel(new Set())}>
        <Btn onClick={() => run("signout")}>Sign out</Btn>
        <Btn onClick={() => run("suspend", `Suspend ${plural(sel.size, "user")}? They're signed out and can't log in until unsuspended.`)}>Suspend</Btn>
        <Btn onClick={() => run("unsuspend")}>Unsuspend</Btn>
        <Btn tone="danger" onClick={() => run("remove", `Remove ${plural(sel.size, "user")}? Their playlists, likes and history are deleted. Uploaded songs stay.`)}>Remove</Btn>
      </BulkBar>
      {error && <p className="text-sm status-bad">{error.message}</p>}
      {data && (
        <Table minWidth={1000}>
          <thead>
            <tr>
              <th className={`${th} w-8`}><Checkbox checked={allSel} indeterminate={!allSel && sel.size > 0} onChange={(v) => setSel(v ? new Set(selectable.map((r) => r.id)) : new Set())} label="Select all" /></th>
              <th className={th}>User</th><th className={th}>Status</th><th className={th}>Joined</th><th className={th}>Last seen</th><th className={th}>Last listened</th>
              <th className={`${th} text-right`}>Plays</th><th className={`${th} text-right`}>Uploads</th><th className={`${th} text-right`}>Playlists</th><th className={`${th} text-right`}>Sessions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="px-3 py-10 text-center text-sm text-muted">No users match.</td></tr>}
            {rows.map((m) => (
              <tr key={m.id} className={`${tr} ${sel.has(m.id) ? "bg-accent-tint/40" : ""}`}>
                <td className={td}>{m.role !== "admin" && <Checkbox checked={sel.has(m.id)} onChange={() => toggle(m.id)} label={`Select ${m.display_name}`} />}</td>
                <td className={td}>
                  <Link to={`/admin/users/${m.id}`} className="flex items-center gap-2.5">
                    <Avatar name={m.display_name} admin={m.role === "admin"} />
                    <span><span className="block font-semibold hover:underline">{m.display_name}</span><span className="block text-[11px] text-muted">@{m.username}</span></span>
                  </Link>
                </td>
                <td className={td}>{status(m)}</td>
                <td className={`${td} console-mono text-[12px] text-muted`}>{date(m.created_at)}</td>
                <td className={`${td} text-muted`}>{ago(m.last_seen)}</td>
                <td className={`${td} text-muted`}>{m.role === "admin" ? "—" : ago(m.last_played)}</td>
                <td className={`${td} console-mono text-right`}>{m.plays}</td>
                <td className={`${td} console-mono text-right`}>{m.uploads}</td>
                <td className={`${td} console-mono text-right`}>{m.playlists}</td>
                <td className={`${td} console-mono text-right`}>{m.sessions}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

export function Avatar({ name, admin }: { name: string; admin?: boolean }) {
  return <span className={`grid size-8 shrink-0 place-items-center rounded-md font-display text-xs font-bold ${admin ? "bg-accent text-on-accent" : "bg-lilac text-lilac-ink"}`}>{name.charAt(0).toUpperCase()}</span>;
}

type Tab = "overview" | "playlists" | "uploads" | "sessions" | "activity";

export function AdminUserDetail() {
  const { id = "" } = useParams();
  const { data: m, error } = useMember(id);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("overview");
  const [link, setLink] = useState<string | null>(null);
  const act = useAdminAction((a: "suspend" | "unsuspend" | "signout") => memberAction(Number(id), a));
  const remove = useAdminAction(() => bulk("members", [Number(id)], "remove"));
  const revoke = useAdminAction((sid: string) => revokeSession(sid), "Session revoked");

  if (error) return <p className="text-sm status-bad">{error.message}</p>;
  if (!m) return <p className="text-sm text-muted">Loading…</p>;
  const isAdmin = m.role === "admin";

  return (
    <>
      <Link to="/admin/users" className="text-xs text-muted hover:text-ink">← Users</Link>
      <div className="mt-2 mb-5 flex flex-wrap items-center gap-3">
        <Avatar name={m.display_name} admin={isAdmin} />
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight">{m.display_name} {status(m as Member)}</h1>
          <p className="text-sm text-muted">@{m.username} · joined {date(m.created_at)} · last seen {ago(m.last_seen)}</p>
        </div>
        {!isAdmin && (
          <div className="flex flex-wrap gap-2">
            <Btn onClick={async () => { try { const r = await createResetLink(m.id); const url = `${location.origin}/reset/${r.token}`; setLink(url); navigator.clipboard?.writeText(url).catch(() => {}); } catch (e) { toast((e as Error).message); } }}>Reset link</Btn>
            <Btn onClick={() => act.mutate("signout", { onSuccess: () => toast("Signed out everywhere") })}>Sign out everywhere</Btn>
            {m.suspended_at ? (
              <Btn onClick={() => act.mutate("unsuspend", { onSuccess: () => toast("Unsuspended") })}>Unsuspend</Btn>
            ) : (
              <Btn onClick={() => confirm(`Suspend ${m.display_name}? They're signed out and can't log in.`) && act.mutate("suspend", { onSuccess: () => toast("Suspended") })}>Suspend</Btn>
            )}
            <Btn tone="danger" onClick={() => confirm(`Remove ${m.display_name}? Playlists, likes and history are deleted; uploaded songs stay.`) && remove.mutate(undefined, { onSuccess: () => navigate("/admin/users") })}>Remove</Btn>
          </div>
        )}
      </div>

      {link && (
        <div className="mb-4 rounded-xl border border-accent/40 bg-accent-tint p-3">
          <div className="text-xs font-semibold text-accent-ink">Password reset link (copied) · works once · 24 hours</div>
          <input readOnly value={link} onFocus={(e) => e.target.select()} className="input console-mono mt-2 text-xs" aria-label="Reset link" />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Plays" value={m.plays.toLocaleString()} />
        <Stat label="Listening time" value={hours(m.listening_seconds)} />
        <Stat label="Last listened" value={ago(m.last_played)} />
        <Stat label="Uploads" value={`${m.uploads} · ${mb(m.upload_bytes)}`} />
        <Stat label="Playlists" value={String(m.playlists)} />
        <Stat label="Likes" value={String(m.likes)} />
      </div>

      <div className="mt-4 mb-3">
        <Seg value={tab} onChange={setTab} options={[["overview", "Overview"], ["playlists", `Playlists (${m.playlistsList.length})`], ["uploads", `Uploads (${m.uploadsList.length})`], ["sessions", `Sessions (${m.sessionsList.length})`], ["activity", "Activity"]]} />
      </div>

      {tab === "overview" && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Panel title="Most played" pad={false}>{m.topSongs.length ? <SongList songs={m.topSongs} right={(s) => plural((s as { plays: number }).plays, "play")} /> : <p className="p-4 text-sm text-muted">Hasn't listened yet.</p>}</Panel>
          <Panel title="Recent activity" pad={false}>{m.activity.length ? <ul className="divide-y divide-line/60 py-1">{m.activity.slice(0, 10).map((e) => <EventRow key={e.id} e={e} compact />)}</ul> : <p className="p-4 text-sm text-muted">No activity.</p>}</Panel>
        </div>
      )}
      {tab === "playlists" && (
        <Panel pad={false}>
          {m.playlistsList.length === 0 ? <p className="p-4 text-sm text-muted">No playlists.</p> : (
            <ul className="divide-y divide-line/60">
              {m.playlistsList.map((p) => (
                <li key={p.id}><Link to={`/admin/playlists/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px] hover:bg-hover/60"><span className="font-semibold">{p.name}</span><span className="console-mono text-xs text-muted">{plural(p.song_count, "song")} · updated {ago(p.updated_at)}</span></Link></li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {tab === "uploads" && <Panel pad={false}>{m.uploadsList.length ? <SongList songs={m.uploadsList} right={(s) => date(s.created_at)} /> : <p className="p-4 text-sm text-muted">No uploads.</p>}</Panel>}
      {tab === "sessions" && (
        <Table minWidth={760}>
          <thead><tr><th className={th}>Device</th><th className={th}>IP</th><th className={th}>Signed in</th><th className={th}>Last seen</th><th className={th}>Expires</th><th className={th} /></tr></thead>
          <tbody>
            {m.sessionsList.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-sm text-muted">Not signed in anywhere.</td></tr>}
            {m.sessionsList.map((s) => (
              <tr key={s.id} className={tr}>
                <td className={td}>{device(s.user_agent)}</td>
                <td className={`${td} console-mono text-muted`}>{s.ip ?? "—"}</td>
                <td className={`${td} text-muted`}>{ago(s.created_at)}</td>
                <td className={`${td} text-muted`}>{ago(s.last_seen)}</td>
                <td className={`${td} console-mono text-[12px] text-muted`}>{date(s.expires_at)}</td>
                <td className={td}><Btn onClick={() => revoke.mutate(s.id)}>Revoke</Btn></td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {tab === "activity" && (
        <Panel pad={false}>{m.activity.length ? <ul className="divide-y divide-line/60 py-1">{m.activity.map((e) => <EventRow key={e.id} e={e} />)}</ul> : <p className="p-4 text-sm text-muted">No activity.</p>}</Panel>
      )}
      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-muted"><CheckIcon className="size-3" /> Listening data is aggregated; individual listening history stays private to the user.</p>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="text-[11px] font-semibold tracking-wider text-muted uppercase">{label}</div>
      <div className="console-mono mt-1 truncate text-lg font-semibold">{value}</div>
    </div>
  );
}
