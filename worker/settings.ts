// Site controls the admin changes from the console (stored in app_settings).

export type SiteSettings = {
  signupsOpen: boolean;
  maintenance: boolean;
  maintenanceMessage: string;
  announcement: string;
  announcementLevel: "info" | "warning";
  uploadsOpen: boolean;
  maxUploadMb: number;
  storageLimitGb: number;
  lyricsLookup: boolean;
};

const KEYS: Record<keyof SiteSettings, string> = {
  signupsOpen: "signups_open",
  maintenance: "maintenance",
  maintenanceMessage: "maintenance_message",
  announcement: "announcement",
  announcementLevel: "announcement_level",
  uploadsOpen: "uploads_open",
  maxUploadMb: "max_upload_mb",
  storageLimitGb: "storage_limit_gb",
  lyricsLookup: "lyrics_lookup",
};

const DEFAULTS: SiteSettings = {
  signupsOpen: true,
  maintenance: false,
  maintenanceMessage: "",
  announcement: "",
  announcementLevel: "info",
  uploadsOpen: true,
  maxUploadMb: 100,
  storageLimitGb: 9.5,
  lyricsLookup: true,
};

// Tiny per-isolate cache so every request doesn't re-read the table.
let cache: { at: number; value: SiteSettings } | null = null;

export async function getSettings(db: D1Database): Promise<SiteSettings> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  const { results } = await db.prepare("SELECT key, value FROM app_settings").all<{ key: string; value: string }>();
  const raw = new Map(results.map((r) => [r.key, r.value]));
  const s: SiteSettings = { ...DEFAULTS };
  for (const [name, key] of Object.entries(KEYS) as [keyof SiteSettings, string][]) {
    const v = raw.get(key);
    if (v === undefined) continue;
    const d = DEFAULTS[name];
    (s as Record<string, unknown>)[name] = typeof d === "boolean" ? v === "1" : typeof d === "number" ? Number(v) || d : v;
  }
  cache = { at: Date.now(), value: s };
  return s;
}

/** Validates and saves a partial update; returns the new settings. */
export async function saveSettings(db: D1Database, patch: Partial<Record<keyof SiteSettings, unknown>>) {
  const stmts: D1PreparedStatement[] = [];
  const put = (name: keyof SiteSettings, value: string) =>
    stmts.push(
      db
        .prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
        .bind(KEYS[name], value),
    );
  for (const [name, v] of Object.entries(patch) as [keyof SiteSettings, unknown][]) {
    if (!(name in KEYS)) continue;
    const d = DEFAULTS[name];
    if (typeof d === "boolean" && typeof v === "boolean") put(name, v ? "1" : "0");
    else if (name === "maxUploadMb" && Number.isFinite(Number(v))) put(name, String(Math.min(100, Math.max(1, Math.round(Number(v))))));
    else if (name === "storageLimitGb" && Number.isFinite(Number(v))) put(name, String(Math.min(1000, Math.max(0.1, Number(v)))));
    else if (name === "announcementLevel" && (v === "info" || v === "warning")) put(name, v);
    else if ((name === "announcement" || name === "maintenanceMessage") && typeof v === "string") put(name, v.trim().slice(0, 280));
  }
  if (stmts.length) await db.batch(stmts);
  cache = null;
  return getSettings(db);
}
