import { Navigate, Route, Routes, useLocation } from "react-router";
import { Layout } from "./components/Layout.tsx";
import { useAuth } from "./lib/auth.tsx";
import { AccountsPage } from "./pages/Accounts.tsx";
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

export default function App() {
  const { data, isPending, isError, refetch } = useAuth();
  const location = useLocation();
  const inviteToken = location.pathname.match(/^\/invite\/([\w-]+)$/)?.[1];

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
    if (location.pathname === "/signup") return <Login mode="signup" />;
    return <Login mode="login" />;
  }

  const isAdmin = data.user.role === "admin";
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
        {isAdmin && <Route path="accounts" element={<AccountsPage />} />}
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
