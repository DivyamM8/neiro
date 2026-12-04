import { Link } from "react-router";
import { ago, clearLock, device, memberAction, revokeSession, useAdminAction, useSecurity } from "./data.ts";
import { Badge, Btn, EventRow, PageHeader, Panel, Table, td, th, tr } from "./ui.tsx";

function Stat({ label, value, tone }: { label: string; value: number; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <div className="text-[11px] font-semibold tracking-wider text-muted uppercase">{label}</div>
      <div className={`console-mono mt-1 text-2xl font-semibold ${tone ? `status-${tone}` : ""}`}>{value}</div>
    </div>
  );
}

export function AdminSecurity() {
  const { data, error } = useSecurity();
  const revoke = useAdminAction(revokeSession, "Session revoked");
  const unlock = useAdminAction(clearLock, "Lock cleared");
  const unsuspend = useAdminAction((id: number) => memberAction(id, "unsuspend"), "Account restored");

  if (error) return <p className="text-sm status-bad">{error.message}</p>;
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const c = data.counts;

  return (
    <>
      <PageHeader title="Security" sub="Logins, lockouts, live sessions and suspended accounts. Refreshes every 30 s." />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Logins · 24h" value={c.logins_24h} />
        <Stat label="Failed · 24h" value={c.failed_24h} tone={c.failed_24h >= 10 ? "bad" : c.failed_24h ? "warn" : "ok"} />
        <Stat label="Failed · 7d" value={c.failed_7d} />
        <Stat label="Active sessions" value={c.sessions} />
        <Stat label="Suspended" value={c.suspended} tone={c.suspended ? "warn" : undefined} />
      </div>

      <div className="mb-4">
        <Panel pad={false} title="Active sessions" sub="Revoking signs that device out immediately">
          <Table minWidth={760}>
            <thead><tr><th className={th}>User</th><th className={th}>Device</th><th className={th}>IP</th><th className={th}>Signed in</th><th className={th}>Last seen</th><th className={th} /></tr></thead>
            <tbody>
              {data.sessions.map((s) => (
                <tr key={s.id} className={tr}>
                  <td className={td}><Link to={`/admin/users/${s.user_id}`} className="font-semibold hover:underline">{s.display_name}</Link> <span className="text-[11px] text-muted">@{s.username}</span> {s.role === "admin" && <Badge tone="accent">Admin</Badge>}</td>
                  <td className={`${td} text-muted`} title={s.user_agent ?? ""}>{device(s.user_agent)}</td>
                  <td className={`${td} console-mono text-[12px] text-muted`}>{s.ip ?? "—"}</td>
                  <td className={`${td} text-muted`}>{ago(s.created_at)}</td>
                  <td className={`${td} text-muted`}>{ago(s.last_seen)}</td>
                  <td className={`${td} text-right`}>
                    <Btn tone="danger" disabled={revoke.isPending} onClick={() => confirm(`Sign ${s.display_name} out of this device?`) && revoke.mutate(s.id)}>Revoke</Btn>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel pad={false} title="Failed logins" sub="Last 7 days">
          {data.failed.length === 0 && <p className="p-4 text-sm text-muted">No failed logins. 👍</p>}
          <ul className="divide-y divide-line/60">
            {data.failed.map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate">{f.detail ?? "Unknown user"}</span>
                <span className="console-mono text-[12px] text-muted">{f.ip ?? "—"}</span>
                <span className="w-20 text-right text-[12px] text-muted">{ago(f.at)}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <div className="space-y-4">
          <Panel pad={false} title="Locked out" sub="Too many failed attempts — blocks clear on their own after 15 minutes">
            {data.locked.length === 0 && <p className="p-4 text-sm text-muted">Nothing locked.</p>}
            <ul className="divide-y divide-line/60">
              {data.locked.map((l) => (
                <li key={l.key} className="flex items-center gap-3 px-4 py-2 text-[13px]">
                  <span className="console-mono min-w-0 flex-1 truncate">{l.key}</span>
                  <Badge tone="bad">{l.attempts} tries</Badge>
                  <span className="text-[12px] text-muted">{ago(l.last)}</span>
                  <Btn onClick={() => unlock.mutate(l.key)} disabled={unlock.isPending}>Clear</Btn>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel pad={false} title="Suspended accounts">
            {data.suspended.length === 0 && <p className="p-4 text-sm text-muted">No suspended accounts.</p>}
            <ul className="divide-y divide-line/60">
              {data.suspended.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
                  <Link to={`/admin/users/${u.id}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">{u.display_name} <span className="font-normal text-muted">@{u.username}</span></Link>
                  <span className="text-[12px] text-muted">since {ago(u.suspended_at)}</span>
                  <Btn onClick={() => unsuspend.mutate(u.id)} disabled={unsuspend.isPending}>Unsuspend</Btn>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      <div className="mt-4">
        <Panel pad={false} title="Security events" action={<Link to="/admin/activity" className="text-xs font-semibold text-accent hover:underline">Full log →</Link>}>
          {data.events.length === 0 && <p className="p-4 text-sm text-muted">No events yet.</p>}
          <ul className="divide-y divide-line/60 py-1">{data.events.map((e) => <EventRow key={e.id} e={e} />)}</ul>
        </Panel>
      </div>
    </>
  );
}
