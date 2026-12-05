import { useState } from "react";
import { Link } from "react-router";
import { ColumnChart, type Column } from "../components/ColumnChart.tsx";
import { Cover } from "../components/Cover.tsx";
import { UserIcon } from "../components/icons.tsx";
import { useStats } from "../lib/social.ts";
import type { Stats, StatsRange } from "../lib/types.ts";

const RANGES: { id: StatsRange; label: string }[] = [
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "365d", label: "Last year" },
  { id: "all", label: "All time" },
];

const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
const hours = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(s < 36000 ? 1 : 0)} hr`);
const plays = (n: number) => `${n.toLocaleString()} ${n === 1 ? "play" : "plays"}`;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Daily columns for short ranges (zero-filled), monthly for long ones. */
function timeColumns(stats: Stats): { columns: Column[]; nth: number; title: string } {
  const byDay = new Map(stats.perDay.map((d) => [d.day, d]));
  if (stats.range === "7d" || stats.range === "30d") {
    const n = stats.range === "7d" ? 7 : 30;
    const columns = Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.now() - (n - 1 - i) * 86400_000);
      const key = ymd(d);
      const v = byDay.get(key)?.plays ?? 0;
      const long = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      const label = n === 7 ? d.toLocaleDateString(undefined, { weekday: "short" }) : String(d.getDate());
      return { key, label, value: v, tooltip: `${long} · ${plays(v)}` };
    });
    return { columns, nth: n === 7 ? 1 : 5, title: "Plays per day" };
  }
  // Monthly buckets.
  const byMonth = new Map<string, number>();
  for (const d of stats.perDay) byMonth.set(d.day.slice(0, 7), (byMonth.get(d.day.slice(0, 7)) ?? 0) + d.plays);
  const now = new Date();
  const first = stats.range === "365d" || !stats.perDay.length ? new Date(now.getFullYear(), now.getMonth() - 11, 1) : new Date(stats.perDay[0].day + "T00:00");
  const columns: Column[] = [];
  for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d <= now; d.setMonth(d.getMonth() + 1)) {
    const key = ymd(d).slice(0, 7);
    const v = byMonth.get(key) ?? 0;
    columns.push({ key, label: d.toLocaleDateString(undefined, { month: "short" }), value: v, tooltip: `${d.toLocaleDateString(undefined, { month: "long", year: "numeric" })} · ${plays(v)}` });
  }
  return { columns, nth: columns.length > 14 ? 3 : 1, title: "Plays per month" };
}

function hourColumns(stats: Stats): Column[] {
  const byHour = new Map(stats.perHour.map((h) => [h.hour, h.plays]));
  return Array.from({ length: 24 }, (_, h) => {
    const v = byHour.get(h) ?? 0;
    const label = new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
    return { key: String(h), label, value: v, tooltip: `${label}–${new Date(2000, 0, 1, h + 1).toLocaleTimeString(undefined, { hour: "numeric" })} · ${plays(v)}` };
  });
}

export function StatsPage() {
  const [range, setRange] = useState<StatsRange>("30d");
  const { data: stats, error, isPending, isPlaceholderData } = useStats(range);

  return (
    <div className="px-4 pt-6 md:pt-8 pb-10 md:px-8">
      <h1 className="text-2xl font-bold md:text-3xl">Your stats</h1>
      {/* Filters: one row above the charts */}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
        {RANGES.map((r) => (
          <button
            key={r.id}
            onClick={() => setRange(r.id)}
            aria-pressed={range === r.id}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${range === r.id ? "bg-ink text-page" : "bg-hover hover:bg-line"}`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-6 text-sm text-red-600 dark:text-red-400">{error.message}</p>}
      {isPending && <p className="mt-6 text-sm text-muted">Loading…</p>}
      {stats && (
        <div className={`transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Plays" value={compact(stats.totals.plays)} />
            <Tile label="Listening time" value={hours(stats.totals.seconds)} />
            <Tile label="Different songs" value={compact(stats.totals.songs)} />
            <Tile label="Different artists" value={compact(stats.totals.artists)} />
          </div>

          {stats.totals.plays === 0 ? (
            <p className="mt-10 text-sm text-muted">No listening recorded in this period yet. Plays count after 30 seconds of a song.</p>
          ) : (
            <>
              <div className="mt-6 grid gap-6 xl:grid-cols-2">
                <Card title={timeColumns(stats).title}>
                  <ColumnChart title={timeColumns(stats).title} columns={timeColumns(stats).columns} everyNthLabel={timeColumns(stats).nth} />
                </Card>
                <Card title="When you listen" subtitle="Plays by hour of day">
                  <ColumnChart title="Plays by hour of day" columns={hourColumns(stats)} everyNthLabel={6} />
                </Card>
              </div>

              <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Card title="Top songs">
                  <ol className="-mx-2">
                    {stats.topSongs.map((s, i) => (
                      <li key={s.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover">
                        <span className="w-5 text-right text-sm tabular-nums text-muted">{i + 1}</span>
                        <Cover cover={s.cover} className="size-10" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{s.title}</div>
                          <div className="truncate text-xs text-muted">
                            {s.artist_id ? <Link to={`/artist/${s.artist_id}`} className="hover:text-ink hover:underline">{s.artist}</Link> : s.artist}
                          </div>
                        </div>
                        <span className="text-xs tabular-nums text-muted">{plays(s.plays)}</span>
                      </li>
                    ))}
                  </ol>
                </Card>
                <div className="flex flex-col gap-6">
                  <Card title="Top artists">
                    <div className="grid grid-cols-4 gap-3">
                      {stats.topArtists.map((a) => (
                        <Link key={a.id} to={`/artist/${a.id}`} className="group min-w-0 text-center">
                          <Cover cover={a.cover} round icon={<UserIcon className="size-1/3" />} className="aspect-square w-full" />
                          <div className="mt-1.5 truncate text-xs font-semibold group-hover:underline">{a.name}</div>
                          <div className="text-[11px] text-muted">{plays(a.plays)}</div>
                        </Link>
                      ))}
                    </div>
                  </Card>
                  {stats.topGenres.length > 0 && (
                    <Card title="Top genres">
                      <ul className="space-y-2.5">
                        {stats.topGenres.map((g) => (
                          <li key={g.name} className="flex items-center gap-3 text-sm">
                            <Link to={`/genre/${encodeURIComponent(g.name)}`} className="w-24 shrink-0 truncate hover:underline">{g.name}</Link>
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <div className="h-3 rounded-r-[4px] bg-[var(--a-chart)]" style={{ width: `${(g.plays / stats.topGenres[0].plays) * 85}%` }} />
                              <span className="shrink-0 text-xs tabular-nums text-muted">{g.plays.toLocaleString()}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </div>
              </div>
            </>
          )}

          {stats.library && <LibraryCard lib={stats.library} />}
        </div>
      )}
    </div>
  );
}

function LibraryCard({ lib }: { lib: NonNullable<Stats["library"]> }) {
  const used = lib.bytes / lib.free_bytes;
  const gb = (b: number) => (b / 1024 ** 3).toFixed(b < 1024 ** 3 ? 2 : 1);
  const tone = used > 0.95 ? "bg-red-500" : used > 0.8 ? "bg-amber-400" : "bg-[var(--a-chart)]";
  return (
    <Card title="Library & storage" subtitle="Only you (the admin) can see this" className="mt-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Songs" value={compact(lib.songs)} small />
        <Tile label="Albums" value={compact(lib.albums)} small />
        <Tile label="Artists" value={compact(lib.artists)} small />
        <Tile label="Total length" value={hours(lib.seconds)} small />
      </div>
      <div className="mt-5">
        <div className="flex justify-between text-sm">
          <span>Storage used</span>
          <span className="tabular-nums text-muted">{gb(lib.bytes)} GB of {gb(lib.free_bytes)} GB free tier</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-ink/10" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used * 100)} aria-label="Storage used">
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, Math.max(used * 100, used > 0 ? 1 : 0))}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">
          {used > 0.8
            ? "⚠ Getting close to the 10 GB free allowance. Storage past it costs about $0.015 per GB per month."
            : `About ${Math.max(0, Math.floor((lib.free_bytes - lib.bytes) / (lib.songs ? lib.bytes / lib.songs : 5 * 1024 ** 2))).toLocaleString()} more songs fit in the free allowance at your average file size.`}
        </p>
      </div>
    </Card>
  );
}

function Card({ title, subtitle, children, className = "" }: { title: string; subtitle?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg bg-elevated/60 p-5 ${className}`}>
      <h2 className="font-bold">{title}</h2>
      {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Tile({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className={`rounded-lg ${small ? "bg-ink/[0.04] p-3" : "bg-elevated/60 p-4"}`}>
      <div className="text-xs text-muted">{label}</div>
      <div className={`mt-1 font-semibold tabular-nums ${small ? "text-lg" : "text-2xl"}`}>{value}</div>
    </div>
  );
}
