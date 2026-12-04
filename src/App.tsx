import { Navigate, Route, Routes, useLocation } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { useAuth, useLogout } from "./lib/auth.tsx";
import { reset as resetPlayer } from "./player/engine.ts";
import { useEffect } from "react";
import { AlbumPage } from "./pages/Album.tsx";
import { HistoryPage } from "./pages/History.tsx";
import { LyricsPage } from "./pages/Lyrics.tsx";
import { SearchPage } from "./pages/Search.tsx";
import { StatsPage } from "./pages/Stats.tsx";
import { SettingsPage } from "./pages/Settings.tsx";
import { ArtistPage } from "./pages/Artist.tsx";
import { GenrePage } from "./pages/Genre.tsx";
import { Home } from "./pages/Home.tsx";
import { Library } from "./pages/Library.tsx";
import { Login } from "./pages/Login.tsx";
import { LikedPage } from "./pages/Liked.tsx";
import { Placeholder } from "./pages/Placeholder.tsx";
import { PlaylistPage } from "./pages/Playlist.tsx";
import { Queue } from "./pages/Queue.tsx";
import { Upload } from "./pages/Upload.tsx";
import { AdminLayout } from "./admin/AdminLayout.tsx";
import { AdminAccount } from "./admin/Account.tsx";
import { AdminActivity } from "./admin/Activity.tsx";
import { AdminControls } from "./admin/Controls.tsx";
import { AdminDashboard } from "./admin/Dashboard.tsx";
import { AdminHealth } from "./admin/Health.tsx";
import { AdminPlaylistDetail, AdminPlaylists } from "./admin/Playlists.tsx";
import { AdminSecurity } from "./admin/Security.tsx";
import { AdminSongs } from "./admin/Songs.tsx";
import { AdminUserDetail, AdminUsers } from "./admin/Users.tsx";

export default function App() {
  const { data, isPending, isError, refetch } = useAuth();
  const location = useLocation();
  const inviteToken = location.pathname.match(/^\/invite\/([\w-]+)$/)?.[1];
  const resetToken = location.pathname.match(/^\/reset\/([\w-]+)$/)?.[1];

  if (isPending) return <Splash />;
  if (isError)
    return (
      <Splash>
        <p className="text-sm text-muted">Can't reach the server.</p>
        <button onClick={() => refetch()} className="mt-4 rounded-full bg-ink px-5 py-2 text-sm font-semibold text-page">
          Try again
        </button>
      </Splash>
    );
  if (data.needsSetup) return <Login mode="setup" />;
  if (!data.user) {
    if (inviteToken) return <Login mode="register" token={inviteToken} />;
    if (resetToken) return <Login mode="reset" token={resetToken} />;
    if (location.pathname === "/signup") return <Login mode="signup" />;
    return <Login mode="login" />;
  }

  // The admin account gets the admin console instead of the music app.
  if (data.user.role === "admin") {
    return (
      <Routes>
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="songs" element={<AdminSongs />} />
          <Route path="upload" element={<Upload />} />
          <Route path="playlists" element={<AdminPlaylists />} />
          <Route path="playlists/:id" element={<AdminPlaylistDetail />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="users/:id" element={<AdminUserDetail />} />
          <Route path="security" element={<AdminSecurity />} />
          <Route path="activity" element={<AdminActivity />} />
          <Route path="controls" element={<AdminControls />} />
          <Route path="health" element={<AdminHealth />} />
          <Route path="account" element={<AdminAccount />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    );
  }

  if (data.site?.maintenance) return <Maintenance message={data.site.maintenanceMessage} />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="stats" element={<StatsPage />} />
        <Route path="lyrics" element={<LyricsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        {/* Opening an invite link while logged in: nothing to do. */}
        <Route path="invite/:token" element={<Navigate to="/" replace />} />
        <Route path="signup" element={<Navigate to="/" replace />} />
        <Route path="library" element={<Navigate to="/library/playlists" replace />} />
        <Route path="library/:tab" element={<Library />} />
        <Route path="album/:id" element={<AlbumPage />} />
        <Route path="artist/:id" element={<ArtistPage />} />
        <Route path="genre/:name" element={<GenrePage />} />
        <Route path="queue" element={<Queue />} />
        <Route path="liked" element={<LikedPage />} />
        <Route path="playlist/:id" element={<PlaylistPage />} />
        <Route path="upload" element={<Upload />} />
        <Route path="reset/:token" element={<Navigate to="/" replace />} />
        <Route path="admin/*" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Placeholder title="Page not found" />} />
      </Route>
    </Routes>
  );
}

function Splash({ children }: { children?: React.ReactNode }) {
  return (
    <div className="grid h-full place-items-center">
      <div className="flex flex-col items-center">
        <span className="grooves spin grid size-14 place-items-center"><span className="size-5 rounded-full bg-accent" /></span>
        <div className="mt-4 text-center">{children}</div>
      </div>
    </div>
  );
}

function Maintenance({ message }: { message: string }) {
  const logout = useLogout();
  useEffect(() => resetPlayer(), []);
  return (
    <div className="grid h-full place-items-center px-6">
      <div className="max-w-sm text-center">
        <span className="grooves mx-auto grid size-14 place-items-center"><span className="size-5 rounded-full bg-accent" /></span>
        <h1 className="mt-6 font-display text-2xl font-bold">Down for maintenance</h1>
        <p className="mt-2 text-sm text-muted">{message || "neiro is getting an update. Back soon."}</p>
        <p className="mt-6 text-xs text-muted">This page reloads on its own when we're back.</p>
        <button onClick={() => logout.mutate()} className="mt-6 text-xs font-semibold text-muted underline hover:text-ink">Log out</button>
      </div>
    </div>
  );
}
