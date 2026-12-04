import { useState } from "react";
import { Link } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { plural } from "../lib/format.ts";
import { BarChart, LineChart, Sparkline } from "./charts.tsx";
import { daily, hours, mb, pct, useDashboard, type Delta } from "./data.ts";
import { Badge, Dot, EventRow, PageHeader, Panel } from "./ui.tsx";

const RANGES = [7, 30, 90];

export function AdminDashboard() {
  const [range, setRange] = useState(30);
  const { data, error, isFetching } = useDashboard(range);

  const picker = (
    <div className="flex rounded-lg border border-line bg-surface p-0.5" role="radiogroup" aria-label="Time range">
      {RANGES.map((r) => (
        <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={`console-mono rounded-md px-3 py-1 text-xs font-semibold ${range === r ? "bg-hover text-ink" : "text-muted hover:text-ink"}`}>
          {r}D
        </button>
      ))}
    </div>
  );

  if (error) return <p className="text-sm status-bad">{error.message}</p>;
  if (!data) return <><PageHeader title="Dashboard" actions={picker} /><p className="text-sm text-muted">Loading…</p></>;

  const t = data.totals;
  const k = data.kpis;
  const plays = daily(data.series.plays, range, (r) => r.plays, (v, d) => `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${plural(v, "play")}`);
  const active = daily(data.series.plays, range, (r) => r.active, (v, d) => `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${plural(v, "listener")}`);
  const signups = daily(data.series.signups, range, (r) => r.n, (v, d) => `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${plural(v, "sign-up")}`);
  const uploads = daily(data.series.uploads, range, (r) => r.n, (v, d) => `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${plural(v, "upload")}`);
  const added = daily(data.series.uploads, range, (r) => r.bytes, () => "");
  const storage = added.map((p, i) => {
    const total = data.series.storageBase + added.slice(0, i + 1).reduce((a, x) => a + x.value, 0);
    return { ...p, value: total / 1024 ** 2, tip: `${p.label} · ${mb(total)}` };
  });
  const byHour = new Map(data.hourly.map((h) => [h.h, h.n]));
  const hourly = Array.from({ length: 24 }, (_, h) => ({
    label: h % 6 === 0 ? `${String(h).padStart(2, "0")}:00` : "",
    value: byHour.get(h) ?? 0,
    tip: `${String(h).padStart(2, "0")}:00–${String((h + 1) % 24).padStart(2, "0")}:00 · ${plural(byHour.get(h) ?? 0, "play")}`,
  }));
  const used = t.bytes / (data.site.storageLimitGb * 1024 ** 3);

  return (
    <>
      <PageHeader
        title="Dashboard"
        sub={<>Last {range} days compared with the {range} days before{isFetching ? " · refreshing…" : ""}</>}
        actions={picker}
      />

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Plays" value={k.plays.cur.toLocaleString()} delta={k.plays} spark={plays.map((p) => p.value)} />
        <Kpi label="Active listeners" value={k.active.cur.toLocaleString()} delta={k.active} spark={active.map((p) => p.value)} />
        <Kpi label="Listening time" value={hours(k.listened.cur)} delta={k.listened} />
        <Kpi label="New users" value={k.signups.cur.toLocaleString()} delta={k.signups} spark={signups.map((p) => p.value)} foot={`${t.members} total${t.suspended ? ` · ${t.suspended} suspended` : ""}`} />
        <Kpi label="Uploads" value={k.uploads.cur.toLocaleString()} delta={k.uploads} spark={uploads.map((p) => p.value)} foot={`${t.songs.toLocaleString()} songs total`} />
        <Kpi label="Storage" value={mb(t.bytes)} foot={`${Math.round(used * 100)}% of ${data.site.storageLimitGb} GB limit`} meter={used} />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Panel title="Plays per day" sub={`${k.plays.cur.toLocaleString()} plays in ${range} days`} className="xl:col-span-2">
          <LineChart points={plays} label="Plays per day" />
        </Panel>
        <Panel title="System" pad={false} action={<Link to="/admin/health" className="text-xs font-semibold text-accent-ink hover:underline">Health →</Link>}>
          <ul className="divide-y divide-line/70 text-[13px]">
            <SysRow label="API & database" ok text={`${data.dbMs} ms`} />
            <SysRow label="Site" ok={!data.site.maintenance} warnText="Maintenance" text="Online" />
            <SysRow label="Sign-ups" ok={data.site.signupsOpen} warnText="Closed" text="Open" neutral />
            <SysRow label="Uploads" ok={data.site.uploadsOpen} warnText="Paused" text={`Open · max ${data.site.maxUploadMb} MB`} />
            <SysRow label="Lyrics lookup" ok={data.site.lyricsLookup} warnText="Off" text="On" neutral />
            <SysRow label="Storage" ok={used < 0.85} warnText={`${Math.round(used * 100)}% used`} text={`${Math.round(used * 100)}% used`} />
            <SysRow label="Announcement" ok text={data.site.announcement ? "Showing" : "None"} neutral />
          </ul>
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Panel title="Active listeners / day"><BarChart points={active} label="Active listeners per day" height={120} /></Panel>
        <Panel title="Sign-ups / day"><BarChart points={signups} label="Sign-ups per day" height={120} /></Panel>
        <Panel title="Uploads / day"><BarChart points={uploads} label="Uploads per day" height={120} /></Panel>
        <Panel title="Busiest hours"><BarChart points={hourly} label="Plays by hour of day" height={120} /></Panel>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Panel title="Storage growth" sub="Library size over time (MB)">
          <LineChart points={storage} label="Storage growth" height={150} format={(v) => `${Math.round(v)}`} />
        </Panel>
        <Panel title="Top songs" sub={`Most played, ${range} days`} pad={false}>
          <Ranked rows={data.topSongs.map((s) => ({ key: s.id, cover: s.cover, title: s.title, sub: s.artist ?? "", value: plural(s.plays, "play") }))} empty="No plays yet." />
        </Panel>
        <Panel title="Top listeners" sub={`${range} days`} pad={false}>
          <Ranked rows={data.topListeners.map((u) => ({ key: u.id, title: u.display_name, sub: `@${u.username}`, value: `${plural(u.plays, "play")} · ${hours(u.seconds)}`, to: `/admin/users/${u.id}` }))} empty="Nobody has listened yet." />
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Panel title="Top uploaders" sub="All time" pad={false}>
          <Ranked rows={data.topUploaders.map((u) => ({ key: u.id, title: u.display_name, sub: `@${u.username}`, value: `${plural(u.songs, "song")} · ${mb(u.bytes)}`, to: `/admin/users/${u.id}` }))} empty="No uploads yet." />
        </Panel>
        <Panel title="Live activity" pad={false} className="xl:col-span-2" action={<Link to="/admin/activity" className="text-xs font-semibold text-accent-ink hover:underline">Full log →</Link>}>
          {data.recent.length === 0 ? <p className="p-4 text-sm text-muted">No activity yet.</p> : <ul className="divide-y divide-line/60 py-1">{data.recent.map((e) => <EventRow key={e.id} e={e} compact />)}</ul>}
        </Panel>
      </div>
    </>
  );
}

function Kpi({ label, value, delta, spark, foot, meter }: { label: string; value: string; delta?: Delta; spark?: number[]; foot?: string; meter?: number }) {
  const p = delta ? pct(delta) : undefined;
  return (
    <div className="rounded-xl border border-line bg-surface p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">{label}</span>
        {p !== undefined && (p === null ? <Badge tone="ok">new</Badge> : p !== 0 && <Badge tone={p > 0 ? "ok" : "bad"}>{p > 0 ? "▲" : "▼"} {Math.abs(p)}%</Badge>)}
      </div>
      <div className="console-mono mt-1.5 text-[26px] leading-none font-semibold">{value}</div>
      {spark && <div className="mt-2"><Sparkline values={spark} /></div>}
      {meter !== undefined && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
          <div className={`h-full rounded-full ${meter > 0.9 ? "bg-[#f85149]" : meter > 0.75 ? "bg-[#d29922]" : "bg-[var(--a-chart)]"}`} style={{ width: `${Math.min(100, Math.max(meter * 100, meter > 0 ? 2 : 0))}%` }} />
        </div>
      )}
      {foot && <div className="mt-2 truncate text-[11px] text-muted">{foot}</div>}
    </div>
  );
}

function SysRow({ label, ok, text, warnText, neutral }: { label: string; ok: boolean; text: string; warnText?: string; neutral?: boolean }) {
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-2 font-medium">
        <Dot tone={ok ? "ok" : neutral ? "off" : "warn"} /> {ok ? text : (warnText ?? text)}
      </span>
    </li>
  );
}

function Ranked({ rows, empty }: { rows: { key: number; cover?: string | null; title: string; sub: string; value: string; to?: string }[]; empty: string }) {
  if (!rows.length) return <p className="p-4 text-sm text-muted">{empty}</p>;
  return (
    <ol className="divide-y divide-line/60">
      {rows.map((r, i) => {
        const body = (
          <>
            <span className="console-mono w-4 text-xs text-muted">{i + 1}</span>
            {r.cover !== undefined && <Cover cover={r.cover} className="size-8 rounded-md" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{r.title}</span>
              <span className="block truncate text-[11px] text-muted">{r.sub}</span>
            </span>
            <span className="console-mono shrink-0 text-xs text-muted">{r.value}</span>
          </>
        );
        return (
          <li key={r.key}>
            {r.to ? <Link to={r.to} className="flex items-center gap-3 px-4 py-2 hover:bg-hover/60">{body}</Link> : <div className="flex items-center gap-3 px-4 py-2">{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}
