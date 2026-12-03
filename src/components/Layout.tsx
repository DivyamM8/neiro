import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useIsAdmin, useLogout, useUser } from "../lib/auth.tsx";
import { useSongs } from "../lib/queries.ts";
import { setSearchText, useSearchText } from "../lib/searchText.ts";
import { toggleTheme, useTheme } from "../lib/theme.ts";
import { restore, syncSongs, togglePlay } from "../player/engine.ts";
import { EqualizerDialog } from "../player/EqualizerDialog.tsx";
import { NowPlaying } from "../player/NowPlaying.tsx";
import { PlayerDock } from "../player/PlayerBar.tsx";
import {
  ChartIcon, ClockIcon, CloseIcon, CrateIcon, HomeIcon, LibraryIcon, LogoutIcon, MoonIcon, SearchIcon, SettingsIcon, SunIcon, UploadIcon, UsersIcon,
} from "./icons.tsx";
import { Toasts } from "./Toasts.tsx";
import { Logo } from "./Wordmark.tsx";

/** Which top-level section a path belongs to (for the active tab). */
function sectionOf(path: string) {
  if (path === "/") return "home";
  if (path.startsWith("/search")) return "search";
  if (path.startsWith("/library/playlists") || path.startsWith("/playlist/") || path === "/liked") return "crates";
  if (path.startsWith("/library") || path.startsWith("/album/") || path.startsWith("/artist/") || path.startsWith("/genre/")) return "library";
  if (path.startsWith("/stats")) return "stats";
  return "";
}

const NAV = [
  { id: "home", to: "/", label: "Home", icon: HomeIcon },
  { id: "library", to: "/library/songs", label: "Library", icon: LibraryIcon },
  { id: "crates", to: "/library/playlists", label: "Crates", icon: CrateIcon },
  { id: "stats", to: "/stats", label: "Stats", icon: ChartIcon },
];
const MOBILE_NAV = [
  { id: "home", to: "/", label: "Home", icon: HomeIcon },
  { id: "search", to: "/search", label: "Search", icon: SearchIcon },
  { id: "library", to: "/library/songs", label: "Library", icon: LibraryIcon },
  { id: "crates", to: "/library/playlists", label: "Crates", icon: CrateIcon },
];


export function Layout() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const { data: allSongs } = useSongs("recent");
  const section = sectionOf(location.pathname);

  // Bring back the last queue (paused) after a reload.
  useEffect(() => restore(), []);

  // Keep the queue in step with library edits/deletions.
  useEffect(() => {
    if (allSongs) syncSongs(allSongs);
  }, [allSongs]);

  // Space bar = play/pause (unless typing or a button/slider has focus).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, button, a, [role=slider], [contenteditable=true]")) return;
      e.preventDefault();
      togglePlay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // New page: start at the top.
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="flex h-full flex-col">
      <header className="z-30 shrink-0 border-b border-line bg-page/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[2200px] items-center gap-4 px-4 md:h-[76px] md:gap-6 md:px-8 xl:px-12">
          <Logo />
          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.id}
                to={n.to}
                className={`rounded-full px-4 py-2 font-display text-[15px] transition-colors ${
                  section === n.id ? "bg-ink font-semibold text-page" : "font-medium text-muted hover:text-ink"
                }`}
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:gap-3">
            <HeaderSearch />
            <IsAdminUpload />
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>

      <main ref={mainRef} className="relative min-h-0 flex-1 overflow-y-auto">
        <div key={location.pathname} className="page-enter mx-auto max-w-[2200px] pb-44 md:pb-40 xl:px-4">
          <Outlet />
        </div>
      </main>

      <PlayerDock />

      {/* Bottom tabs (phone) */}
      <nav className="z-30 grid shrink-0 grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {MOBILE_NAV.map((n) => (
          <NavLink key={n.id} to={n.to} className="flex flex-col items-center gap-1 py-2 text-[11px] font-semibold">
            <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${section === n.id ? "bg-ink text-page" : "text-muted"}`}>
              <n.icon className="size-5" />
            </span>
            <span className={section === n.id ? "text-ink" : "text-muted"}>{n.label}</span>
          </NavLink>
        ))}
      </nav>

      <NowPlaying />
      <Toasts />
      <EqualizerDialog />
    </div>
  );
}

function HeaderSearch() {
  const text = useSearchText((s) => s.text);
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <label className="hidden w-64 items-center gap-2 rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-muted transition-colors focus-within:border-accent md:flex lg:w-72">
      <SearchIcon className="size-4 shrink-0" />
      <input
        type="search"
        value={text}
        onChange={(e) => {
          setSearchText(e.target.value);
          if (!location.pathname.startsWith("/search")) navigate("/search");
        }}
        placeholder="Search songs, artists, albums"
        aria-label="Search"
        className="w-full bg-transparent text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button onClick={() => setSearchText("")} className="text-muted hover:text-ink" aria-label="Clear search">
          <CloseIcon className="size-4" />
        </button>
      )}
    </label>
  );
}

function IsAdminUpload() {
  const isAdmin = useIsAdmin();
  if (!isAdmin) return null;
  return (
    <Link to="/upload" title="Upload music" aria-label="Upload music" className="hidden size-10 place-items-center rounded-full border border-line text-muted transition-colors hover:border-ink hover:text-ink md:grid">
      <UploadIcon className="size-[18px]" />
    </Link>
  );
}

function ThemeToggle() {
  const theme = useTheme((s) => s.theme);
  const dark = theme === "dark";
  return (
    <button
      onClick={toggleTheme}
      title={dark ? "Switch to Daylight" : "Switch to After Hours"}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="grid size-10 place-items-center rounded-full border border-line text-muted transition-colors hover:border-ink hover:text-ink"
    >
      {dark ? <SunIcon className="size-[18px]" /> : <MoonIcon className="size-[18px]" />}
    </button>
  );
}

function AccountMenu() {
  const user = useUser();
  const isAdmin = useIsAdmin();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!user) return null;
  const go = () => setOpen(false);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title={user.display_name}
        aria-label="Account menu"
        aria-expanded={open}
        className="grid size-10 place-items-center rounded-full bg-lilac font-display text-base font-bold text-lilac-ink transition-transform hover:scale-105"
      >
        {user.display_name.charAt(0).toUpperCase()}
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 w-60 rounded-2xl p-1.5 text-sm shadow-xl">
          <div className="border-b border-line px-3 py-2.5">
            <div className="font-display font-semibold">{user.display_name}</div>
            <div className="text-xs text-muted">@{user.username} · {user.role === "admin" ? "Administrator" : "Listener"}</div>
          </div>
          <div className="py-1">
            <MenuLink to="/stats" icon={<ChartIcon className="size-4" />} onClick={go} className="md:hidden">Your stats</MenuLink>
            <MenuLink to="/history" icon={<ClockIcon className="size-4" />} onClick={go}>Listening history</MenuLink>
            <MenuLink to="/settings" icon={<SettingsIcon className="size-4" />} onClick={go}>Settings</MenuLink>
            {isAdmin && (
              <>
                <MenuLink to="/upload" icon={<UploadIcon className="size-4" />} onClick={go} className="md:hidden">Upload music</MenuLink>
                <MenuLink to="/accounts" icon={<UsersIcon className="size-4" />} onClick={go}>Accounts &amp; invites</MenuLink>
              </>
            )}
          </div>
          <div className="border-t border-line pt-1">
            <button onClick={() => logout.mutate()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-hover">
              <LogoutIcon className="size-4" /> Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuLink({ to, icon, children, onClick, className = "" }: { to: string; icon: React.ReactNode; children: React.ReactNode; onClick: () => void; className?: string }) {
  return (
    <Link to={to} onClick={onClick} className={`flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-hover ${className}`}>
      {icon} {children}
    </Link>
  );
}
