import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Menu } from "../components/Menu.tsx";
import { menuItem, useMenu } from "../components/useMenu.ts";
import { PlaylistCover } from "../components/PlaylistCover.tsx";
import { PlaylistDialog } from "../components/PlaylistDialog.tsx";
import { SongTable } from "../components/SongTable.tsx";
import { EditIcon, MoreIcon, TrashIcon } from "../components/icons.tsx";
import { useUser } from "../lib/auth.tsx";
import { formatTotal, plural } from "../lib/format.ts";
import { useDeletePlaylist, usePlaylist, useRemoveFromPlaylist, useReorderPlaylist } from "../lib/playlists.ts";
import { toast } from "../lib/toast.ts";
import { PlayButtons } from "../player/PlayButtons.tsx";
import { ErrorView, Loading, PageHeader } from "./PageHeader.tsx";

export function PlaylistPage() {
  const { id = "" } = useParams();
  const { data: playlist, error } = usePlaylist(id);
  const user = useUser();
  const [editing, setEditing] = useState(false);
  const menu = useMenu();
  const remove = useRemoveFromPlaylist(Number(id));
  const reorder = useReorderPlaylist(Number(id));
  const del = useDeletePlaylist();
  const navigate = useNavigate();

  if (error) return <ErrorView error={error} />;
  if (!playlist) return <Loading />;
  const source = { label: playlist.name, href: `/playlist/${playlist.id}` };

  return (
    <div className="pb-10">
      <PageHeader
        kind="Playlist"
        title={playlist.name}
        art={<PlaylistCover covers={playlist.covers} alt={playlist.name} className="size-44 rounded-2xl shadow-[0_18px_40px_rgb(43_27_61/0.25)] md:size-52" />}
        tint="sage"
        onTitleClick={() => setEditing(true)}
        meta={
          <>
            {playlist.description && <p className="mb-2 text-ink/70">{playlist.description}</p>}
            <span className="font-bold text-ink">{user?.display_name}</span>
            {playlist.song_count > 0 && <span> • {plural(playlist.song_count, "song")}, {formatTotal(playlist.total_duration)}</span>}
          </>
        }
      />
      <div className="flex items-center gap-6 px-4 pt-6 pb-4 md:px-8">
        <PlayButtons songs={playlist.songs} source={source} />
        <button onClick={menu.toggle} className="text-muted hover:text-ink" title="More options for playlist" aria-label="More options for playlist">
          <MoreIcon className="size-7" />
        </button>
        {menu.anchor && (
          <Menu anchor={menu.anchor} onClose={menu.close}>
            <button onClick={() => { menu.close(); setEditing(true); }} className={menuItem}><EditIcon className="size-4" /> Edit details</button>
            <button
              onClick={() => {
                menu.close();
                if (confirm(`Delete "${playlist.name}"? The songs stay in your library.`))
                  del.mutate(playlist.id, { onSuccess: () => { toast("Playlist deleted"); navigate("/library/playlists"); } });
              }}
              className={`${menuItem} text-red-600 dark:text-red-400`}
            >
              <TrashIcon className="size-4" /> Delete playlist
            </button>
          </Menu>
        )}
      </div>

      {playlist.songs.length === 0 ? (
        <div className="mx-4 rounded-lg border border-dashed border-line px-6 py-10 text-center md:mx-8">
          <h3 className="text-lg font-bold">This playlist is empty</h3>
          <p className="mt-1 text-sm text-muted">Add songs with the <span className="font-semibold text-ink">⋯ → Add to playlist</span> menu on any song.</p>
          <Link to="/library/songs" className="mt-5 inline-block rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-page transition-transform hover:scale-105">
            Browse your library
          </Link>
        </div>
      ) : (
        <div className="px-2 md:px-4">
          <SongTable
            songs={playlist.songs}
            source={source}
            onRemove={(song) => remove.mutate(song.entry_id, { onSuccess: () => toast(`Removed from ${playlist.name}`) })}
            onReorder={(from, to) => {
              const songs = [...playlist.songs];
              const [moved] = songs.splice(from, 1);
              songs.splice(to, 0, moved);
              reorder.mutate(songs);
            }}
          />
          <p className="mt-4 hidden px-4 text-xs text-muted md:block">Tip: drag songs to reorder them.</p>
        </div>
      )}
      {editing && <PlaylistDialog playlist={playlist} onClose={() => setEditing(false)} />}
    </div>
  );
}
