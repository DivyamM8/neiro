import { useQueryClient } from "@tanstack/react-query";
import { cleanupStorage, mb, useAdminAction, useHealth } from "./data.ts";
import { Badge, Btn, Dot, PageHeader, Panel } from "./ui.tsx";

const LABEL: Record<string, string> = {
  users: "Users", sessions: "Sessions", songs: "Songs", albums: "Albums", artists: "Artists", playlists: "Playlists",
  playlist_songs: "Playlist entries", likes: "Likes", play_history: "Plays", invites: "Invites", password_resets: "Reset links",
  audit_log: "Audit events", login_attempts: "Login attempts",
};

function Check({ name, tone, value, note }: { name: string; tone: "ok" | "warn" | "bad"; value: string; note?: string }) {
  return (
    <div className="flex items-center gap-3 border-t border-line/70 py-3 first:border-t-0 first:pt-0 last:pb-0">
      <Dot tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{name}</div>
        {note && <div className="text-xs text-muted">{note}</div>}
      </div>
      <span className="console-mono text-[13px]">{value}</span>
    </div>
  );
}

export function AdminHealth() {
  const { data: h, error, isFetching } = useHealth();
  const qc = useQueryClient();
  const cleanup = useAdminAction(() => cleanupStorage(), "Orphaned files removed");

  if (error) return <p className="text-sm status-bad">{error.message}</p>;
  if (!h) return <p className="text-sm text-muted">Running checks…</p>;
  const used = h.storage.bytes / h.storage.limitBytes;
  const latency = (ms: number) => (ms < 150 ? "ok" : ms < 600 ? "warn" : "bad") as "ok" | "warn" | "bad";
  const deployed = h.version?.timestamp ? new Date(h.version.timestamp) : null;

  return (
    <>
      <PageHeader
        title="System health"
        sub={`Checked ${new Date(h.checkedAt * 1000).toLocaleTimeString()}`}
        actions={<Btn onClick={() => qc.invalidateQueries({ queryKey: ["admin", "health"] })} disabled={isFetching}>{isFetching ? "Checking…" : "Run checks again"}</Btn>}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Services">
          <Check name="Worker" tone="ok" value="online" note="This page was served by it" />
          <Check name="Database (D1)" tone={latency(h.db.ms)} value={`${h.db.ms} ms`} note={h.db.sizeBytes != null ? `${mb(h.db.sizeBytes)} of 500 MB free tier` : undefined} />
          <Check name="File storage (R2)" tone={latency(h.storage.ms)} value={`${h.storage.ms} ms`} note={`${h.storage.objects.toLocaleString()} files · ${mb(h.storage.bytes)}`} />
          <Check name="Storage quota" tone={used > 0.95 ? "bad" : used > 0.8 ? "warn" : "ok"} value={`${Math.round(used * 100)}%`} note={`${mb(h.storage.bytes)} of ${mb(h.storage.limitBytes)} limit`} />
          <Check name="Missing audio files" tone={h.missing.count ? "bad" : "ok"} value={String(h.missing.count)} note={h.missing.count ? "Songs in the library whose audio is gone from storage" : "Every song has its audio file"} />
          <Check name="Orphaned files" tone={h.orphans.count ? "warn" : "ok"} value={String(h.orphans.count)} note={h.orphans.count ? `${mb(h.orphans.bytes)} not linked to any song` : "No leftover files"} />
        </Panel>

        <div className="space-y-4">
          <Panel title="Deployment">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
              <dt className="text-muted">Version</dt><dd className="console-mono truncate">{h.version?.id ? h.version.id.slice(0, 8) : "local dev"}</dd>
              <dt className="text-muted">Deployed</dt><dd>{deployed ? deployed.toLocaleString() : "—"}</dd>
              <dt className="text-muted">Host</dt><dd className="console-mono">{location.host}</dd>
              <dt className="text-muted">Mode</dt><dd>{h.site.maintenance ? <Badge tone="warn">Maintenance</Badge> : <Badge tone="ok">Live</Badge>}</dd>
            </dl>
          </Panel>
          <Panel title="Storage meter">
            <div className="h-2.5 overflow-hidden rounded-full bg-hover">
              <div className={`h-full rounded-full ${used > 0.95 ? "bg-[#f85149]" : used > 0.8 ? "bg-[#d29922]" : "bg-accent"}`} style={{ width: `${Math.min(100, Math.max(used * 100, 0.5))}%` }} />
            </div>
            <div className="console-mono mt-2 flex justify-between text-[12px] text-muted"><span>{mb(h.storage.bytes)}</span><span>{mb(h.storage.limitBytes)}</span></div>
          </Panel>
        </div>

        <Panel title="Database tables" pad={false}>
          <ul className="grid grid-cols-2 divide-line/60 sm:grid-cols-3">
            {h.tables.map((t) => (
              <li key={t.name} className="border-b border-line/60 px-4 py-2.5">
                <div className="text-[11px] text-muted">{LABEL[t.name] ?? t.name}</div>
                <div className="console-mono text-[15px] font-semibold">{t.n.toLocaleString()}</div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Problems" pad={false}>
          {h.missing.count === 0 && h.orphans.count === 0 && <p className="p-4 text-sm text-muted">Nothing to fix.</p>}
          {h.missing.count > 0 && (
            <div className="border-b border-line/60 p-4">
              <div className="mb-2 text-[13px] font-semibold status-bad">Songs missing their audio</div>
              <ul className="space-y-1 text-[13px]">{h.missing.sample.map((m) => <li key={m.id} className="truncate">#{m.id} · {m.title}</li>)}</ul>
              <p className="mt-2 text-xs text-muted">Delete these from Songs and upload them again.</p>
            </div>
          )}
          {h.orphans.count > 0 && (
            <div className="p-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-[13px] font-semibold status-warn">Orphaned files</span>
                <Btn tone="danger" disabled={cleanup.isPending} onClick={() => confirm(`Delete ${h.orphans.count} unused files (${mb(h.orphans.bytes)}) from storage?`) && cleanup.mutate(undefined)}>Clean up</Btn>
              </div>
              <ul className="console-mono space-y-0.5 text-[11px] text-muted">{h.orphans.sample.map((k) => <li key={k} className="truncate">{k}</li>)}</ul>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
