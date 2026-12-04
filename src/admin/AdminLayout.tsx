import { useEffect, useLayoutEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  ChartIcon, ClockIcon, CloseIcon, DiscIcon, LogoutIcon, PlaylistIcon, SettingsIcon, SlidersIcon, UploadIcon, UserIcon, UsersIcon, AlertIcon, MoreIcon,
} from "../components/icons.tsx";
import { Toasts } from "../components/Toasts.tsx";
import { useLogout, useUser } from "../lib/auth.tsx";
import { reset as resetPlayer } from "../player/engine.ts";
import { useSiteSettings } from "./data.ts";
import { stopPreview } from "./previewAudio.ts";
import { RefreshButton } from "./RefreshButton.tsx";
import { Dot } from "./ui.tsx";

const GROUPS: { label: string; items: { to: string; label: string; icon: (p: React.SVGProps<SVGSVGElement>) => React.ReactNode; end?: boolean }[] }[] = [
  { label: "Overview", items: [{ to: "/admin", label: "Dashboard", icon: ChartIcon, end: true }] },
  {
    label: "Content",
    items: [
      { to: "/admin/songs", label: "Songs", icon: DiscIcon },
      { to: "/admin/playlists", label: "Playlists", icon: PlaylistIcon },
      { to: "/admin/upload", label: "Upload", icon: UploadIcon },
    ],
  },
  {
    label: "People",
    items: [
      { to: "/admin/users", label: "Users", icon: UsersIcon },
      { to: "/admin/security", label: "Security", icon: AlertIcon },
    ],
  },
  {
    label: "System",
    items: [
      { to: "/admin/activity", label: "Activity log", icon: ClockIcon },
      { to: "/admin/controls", label: "Site controls", icon: SlidersIcon },
      { to: "/admin/health", label: "Health", icon: SettingsIcon },
      { to: "/admin/account", label: "My account", icon: UserIcon },
    ],
  },
];

const titleFor = (path: string) => {
  for (const g of GROUPS) for (const i of [...g.items].sort((a, b) => b.to.length - a.to.length)) {
    if (i.end ? path === i.to : path.startsWith(i.to)) return [g.label, i.label];
  }
  return ["Overview", "Dashboard"];
};

/** The admin console: a dark operations UI with its own theme and no music player. */
export function AdminLayout() {
  const user = useUser();
  const logout = useLogout();
  const location = useLocation();
  const { data: site } = useSiteSettings();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === location.pathname;
  const setMenuOpen = (open: boolean) => setMenuPath(open ? location.pathname : null);
  const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

  // Fixed dark console theme (also for dialogs rendered in portals); restore the member theme on leave.
  useLayoutEffect(() => {
    const html = document.documentElement;
    const hadDark = html.classList.contains("dark");
    html.classList.add("console-theme", "dark");
    return () => {
      html.classList.remove("console-theme");
      if (!hadDark) html.classList.remove("dark");
    };
  }, []);
  useEffect(() => resetPlayer(), []);
  useEffect(() => {
    stopPreview();
  }, [location.pathname]);

  const [section, page] = titleFor(location.pathname);
  const status = site?.maintenance
    ? { tone: "warn" as const, text: "Maintenance mode" }
    : site && !site.uploadsOpen
      ? { tone: "warn" as const, text: "Uploads paused" }
      : { tone: "ok" as const, text: "Operational" };

  const rail = (
    <nav className="flex flex-col gap-5 px-3 py-4" aria-label="Console">
      {GROUPS.map((g) => (
        <div key={g.label}>
          <div className="px-2 pb-1.5 text-[10px] font-semibold tracking-[0.14em] text-muted/80 uppercase">{g.label}</div>
          {g.items.map((i) => (
            <NavLink
              key={i.to}
              to={i.to}
              end={i.end}
              className={({ isActive }) =>
                `relative flex items-center gap-2.5 rounded-lg px-2 py-[7px] text-[13px] font-medium transition-colors ${
                  isActive ? "bg-hover text-ink before:absolute before:top-1.5 before:bottom-1.5 before:-left-3 before:w-0.5 before:rounded-full before:bg-accent" : "text-muted hover:bg-hover/60 hover:text-ink"
                }`
              }
            >
              <i.icon className="size-4 shrink-0" /> {i.label}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex h-full bg-page text-ink">
      {/* Left rail */}
      <aside className="hidden w-[232px] shrink-0 flex-col border-r border-line bg-[#0c0d10] md:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
          <span className="grooves grid size-7 place-items-center"><span className="size-2.5 rounded-full bg-accent" /></span>
          <span className="wordmark text-[22px]">neiro</span>
          <span className="console-mono ml-auto rounded border border-line px-1.5 py-0.5 text-[10px] tracking-wider text-muted">CONSOLE</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{rail}</div>
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
            <span className="grid size-7 place-items-center rounded-md bg-accent font-display text-xs font-bold text-on-accent">{user?.display_name.charAt(0).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold">{user?.display_name}</div>
              <div className="truncate text-[11px] text-muted">Administrator</div>
            </div>
            <button onClick={() => logout.mutate()} title="Log out" aria-label="Log out" className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink">
              <LogoutIcon className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 bg-overlay md:hidden" onClick={() => setMenuOpen(false)}>
          <aside className="h-full w-64 overflow-y-auto border-r border-line bg-[#0c0d10]" onClick={(e) => e.stopPropagation()}>
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <span className="wordmark text-[22px]">neiro</span>
              <button onClick={() => setMenuOpen(false)} aria-label="Close menu" className="p-1 text-muted"><CloseIcon className="size-5" /></button>
            </div>
            {rail}
            <button onClick={() => logout.mutate()} className="mx-5 mt-2 flex items-center gap-2 text-sm text-muted"><LogoutIcon className="size-4" /> Log out</button>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-[#0c0d10]/80 px-4 backdrop-blur md:px-6">
          <button onClick={() => setMenuOpen(true)} className="rounded-md p-1.5 text-muted md:hidden" aria-label="Open menu"><MoreIcon className="size-5" /></button>
          <div className="flex min-w-0 items-center gap-2 text-[13px]">
            <span className="hidden text-muted sm:inline">{section}</span>
            <span className="hidden text-muted/50 sm:inline">/</span>
            <span className="truncate font-semibold">{page}</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <RefreshButton />
            <span className="console-mono hidden rounded-md border border-line px-2 py-1 text-[11px] text-muted lg:inline">{isLocal ? "LOCAL" : "PRODUCTION"} · {window.location.host}</span>
            <span className={`flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-semibold ${status.tone === "ok" ? "border-[#3fb950]/30 status-ok" : "border-[#d29922]/40 status-warn"}`}>
              <Dot tone={status.tone} /> {status.text}
            </span>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div key={location.pathname} className="page-enter mx-auto max-w-[1680px] px-4 py-6 md:px-6">
            <Outlet />
          </div>
        </main>
      </div>
      <Toasts />
    </div>
  );
}
