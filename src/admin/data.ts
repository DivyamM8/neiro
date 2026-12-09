import type { Point } from "./charts.tsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import type { Song } from "../lib/types.ts";

export type Overview = {
  counts: {
    members: number; new_members: number; songs: number; new_songs: number; albums: number; artists: number;
    playlists: number; plays: number; plays_week: number; seconds: number; active_week: number; bytes: number; free_bytes: number;
  };
  topSongs: (Song & { plays: number })[];
  recentUploads: (Song & { uploader: string | null })[];
  recentMembers: { id: number; username: string; display_name: string; created_at: number }[];
};
export type AdminSong = Song & {
  uploader: string | null; uploader_username: string | null; file_size: number; mime_type: string;
  has_lyrics: number; has_waveform: number; plays: number; likes: number; in_playlists: number;
  hidden_at: number | null; has_hash: number;
};
export type Member = {
  id: number; username: string; display_name: string; role: "admin" | "user"; created_at: number;
  plays: number; last_played: number | null; uploads: number; upload_bytes: number; playlists: number; likes: number;
  suspended_at: number | null; last_seen: number | null; sessions: number;
};
export type MemberDetail = Member & {
  listening_seconds: number;
  playlistsList: { id: number; name: string; description: string | null; updated_at: number; song_count: number }[];
  uploadsList: Song[];
  topSongs: (Song & { plays: number })[];
  sessionsList: { id: string; created_at: number; last_seen: number | null; ip: string | null; user_agent: string | null; expires_at: number }[];
  activity: AuditEvent[];
};
export type AdminPlaylist = {
  id: number; name: string; description: string | null; created_at: number; updated_at: number;
  owner_id: number; owner: string; owner_username: string; song_count: number; total_duration: number; cover: string | null;
};
export type AdminPlaylistDetail = Omit<AdminPlaylist, "song_count" | "total_duration" | "cover"> & { songs: (Song & { entry_id: number; added_at: number })[] };

/** Auto-refresh for lists (paused while the tab is hidden). */
const LIVE = 60_000;

export const useOverview = () => useQuery({ queryKey: ["admin", "overview"], queryFn: () => api<Overview>("/admin/overview") });
export const useAdminSongs = () => useQuery({ queryKey: ["admin", "songs"], queryFn: () => api<AdminSong[]>("/admin/songs"), refetchInterval: LIVE });
export const useMembers = () => useQuery({ queryKey: ["admin", "members"], queryFn: () => api<Member[]>("/admin/members"), refetchInterval: LIVE });
export const useMember = (id: string) => useQuery({ queryKey: ["admin", "member", id], queryFn: () => api<MemberDetail>(`/admin/members/${id}`), refetchInterval: LIVE });
export const useAdminPlaylists = () => useQuery({ queryKey: ["admin", "playlists"], queryFn: () => api<AdminPlaylist[]>("/admin/playlists"), refetchInterval: LIVE });
export const useAdminPlaylist = (id: string) =>
  useQuery({ queryKey: ["admin", "playlist", id], queryFn: () => api<AdminPlaylistDetail>(`/admin/playlists/${id}`) });

/** Anything that changes data refreshes every admin view (they're small). */
function useRefreshAdmin() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
}

export function useDeleteAdminPlaylist() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (id: number) => api(`/admin/playlists/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      toast("Playlist deleted");
    },
    onError: (e) => toast(e.message),
  });
}

export function useRemoveMember() {
  const refresh = useRefreshAdmin();
  return useMutation({
    mutationFn: (id: number) => api(`/admin/users/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      toast("Member removed");
    },
    onError: (e) => toast(e.message),
  });
}

export const createResetLink = (id: number) => api<{ token: string; hours: number }>(`/admin/members/${id}/reset-link`, { method: "POST", json: {} });

export const date = (ts: number) => new Date(ts * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const ago = (ts: number | null) => {
  if (!ts) return "Never";
  const s = Date.now() / 1000 - ts;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "Yesterday" : `${d} days ago`;
};
export const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
export const hours = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

// ---- Console (ops) data ----------------------------------------------------------

export type Delta = { cur: number; prev: number };
export type AuditEvent = {
  id: number; at: number; actor_id: number | null; actor_name: string | null; action: string;
  target_type: string | null; target_id: string | null; detail: string | null; ip: string | null;
};
export type SiteSettings = {
  signupsOpen: boolean; maintenance: boolean; maintenanceMessage: string; announcement: string;
  announcementLevel: "info" | "warning"; uploadsOpen: boolean; maxUploadMb: number; storageLimitGb: number; lyricsLookup: boolean;
};
export type Dashboard = {
  range: number;
  totals: { members: number; songs: number; playlists: number; bytes: number; plays_all: number; suspended: number };
  kpis: { plays: Delta; signups: Delta; uploads: Delta; active: Delta; listened: Delta };
  series: { plays: { d: string; plays: number; active: number }[]; signups: { d: string; n: number }[]; uploads: { d: string; n: number; bytes: number }[]; storageBase: number };
  hourly: { h: number; n: number }[];
  topSongs: (Song & { plays: number })[];
  topListeners: { id: number; display_name: string; username: string; plays: number; seconds: number }[];
  topUploaders: { id: number; display_name: string; username: string; songs: number; bytes: number }[];
  recent: AuditEvent[];
  site: SiteSettings;
  dbMs: number;
};
export type Session = { id: string; user_id: number; username: string; display_name: string; role: string; created_at: number; last_seen: number | null; ip: string | null; user_agent: string | null; expires_at: number };
export type Security = {
  counts: { failed_24h: number; failed_7d: number; logins_24h: number; sessions: number; suspended: number };
  failed: { id: number; at: number; detail: string | null; ip: string | null; target_id: string | null }[];
  locked: { key: string; attempts: number; last: number }[];
  sessions: Session[];
  suspended: { id: number; username: string; display_name: string; suspended_at: number }[];
  events: AuditEvent[];
};
export type Health = {
  checkedAt: number;
  db: { ok: boolean; ms: number; sizeBytes: number | null };
  storage: { ok: boolean; ms: number; objects: number; bytes: number; limitBytes: number };
  tables: { name: string; n: number }[];
  orphans: { count: number; bytes: number; sample: string[] };
  missing: { count: number; sample: { id: number; title: string }[] };
  version: { id: string; tag?: string; timestamp?: string } | null;
  site: SiteSettings;
};

const tz = () => -new Date().getTimezoneOffset();
export const useDashboard = (range: number) =>
  useQuery({ queryKey: ["admin", "dashboard", range], queryFn: () => api<Dashboard>(`/admin/dashboard?range=${range}&tz=${tz()}`), refetchInterval: 60_000 });
export const useSecurity = () => useQuery({ queryKey: ["admin", "security"], queryFn: () => api<Security>("/admin/security"), refetchInterval: 30_000 });
export const useHealth = () => useQuery({ queryKey: ["admin", "health"], queryFn: () => api<Health>("/admin/health"), staleTime: 30_000, refetchInterval: 5 * 60_000 });
export const useSiteSettings = () => useQuery({ queryKey: ["admin", "settings"], queryFn: () => api<SiteSettings>("/admin/settings") });

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<SiteSettings>) => api<SiteSettings>("/admin/settings", { method: "PUT", json: patch }),
    onSuccess: (s) => {
      qc.setQueryData(["admin", "settings"], s);
      qc.invalidateQueries({ queryKey: ["auth"] });
      qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
      toast("Saved");
    },
    onError: (e) => toast(e.message),
  });
}

/** Generic admin mutation that refreshes all console data afterwards. */
export function useAdminAction<V>(fn: (v: V) => Promise<unknown>, done?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      if (done) toast(done);
    },
    onError: (e) => toast((e as Error).message),
  });
}

export const memberAction = (id: number, action: "suspend" | "unsuspend" | "signout") => api(`/admin/members/${id}/${action}`, { method: "POST", json: {} });
export const bulk = (what: "songs" | "members" | "playlists", ids: number[], action: string, value?: string) =>
  api<{ affected: number }>(`/admin/${what}/bulk`, { method: "POST", json: { ids, action, value } });
export const revokeSession = (sid: string) => api(`/admin/sessions/${sid}`, { method: "DELETE" });
export const clearLock = (key: string) => api(`/admin/locks/${encodeURIComponent(key)}`, { method: "DELETE" });
export const cleanupStorage = () => api<{ removed: number }>("/admin/health/cleanup", { method: "POST", json: {} });
export const fetchAudit = (params: { type?: string; actor?: number | null; q?: string; before?: number | null }) => {
  const sp = new URLSearchParams();
  if (params.type) sp.set("type", params.type);
  if (params.actor) sp.set("actor", String(params.actor));
  if (params.q) sp.set("q", params.q);
  if (params.before) sp.set("before", String(params.before));
  return api<{ events: AuditEvent[]; next: number | null }>(`/admin/audit?${sp}`);
};

export const pct = (d: Delta) => (d.prev ? Math.round(((d.cur - d.prev) / d.prev) * 100) : d.cur ? null : 0);
export const device = (ua: string | null) => {
  if (!ua) return "Unknown device";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : /curl/i.test(ua) ? "curl" : "Other";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? `${br} · ${os}` : os;
};

/** Fills every day in the range (oldest → today) from sparse {d: "YYYY-MM-DD"} rows. */
export function daily<T extends { d: string }>(rows: T[], days: number, pick: (r: T) => number, fmt: (v: number, date: Date) => string): Point[] {
  const by = new Map(rows.map((r) => [r.d, r]));
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.now() - (days - 1 - i) * 86400_000);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const r = by.get(key);
    const v = r ? pick(r) : 0;
    return { label: date.toLocaleDateString(undefined, { day: "numeric", month: "short" }), value: v, tip: fmt(v, date) };
  });
}
