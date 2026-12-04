import { useState } from "react";
import { useNavigate } from "react-router";
import { useCanManageSong } from "../lib/auth.tsx";
import { useAddToPlaylist, useCreatePlaylist, useLikedIds, useToggleLike, usePlaylists } from "../lib/playlists.ts";
import { useDeleteSong } from "../lib/queries.ts";
import { toast } from "../lib/toast.ts";
import type { Song } from "../lib/types.ts";
import { addToQueue, playNext } from "../player/engine.ts";
import { Menu } from "./Menu.tsx";
import { menuItem, useMenu } from "./useMenu.ts";
import {
  ChevronLeftIcon, ChevronRightIcon, DiscIcon, EditIcon, HeartFilledIcon, HeartIcon, ListPlusIcon,
  MinusCircleIcon, MoreIcon, PlayNextIcon, PlusIcon, TrashIcon, UserIcon,
} from "./icons.tsx";

type Props = {
  song: Song;
  onEdit?: () => void;
  /** Shown on playlist pages. */
  onRemoveFromPlaylist?: () => void;
  className?: string;
};

/** The "⋯" menu for a song: queue, playlists, like, navigation and admin actions. */
export function SongMenu({ song, onEdit, onRemoveFromPlaylist, className = "" }: Props) {
  const menu = useMenu();
  const [view, setView] = useState<"main" | "playlists">("main");
  const close = () => {
    menu.close();
    setView("main");
  };

  return (
    <>
      <button
        onClick={(e) => {
          setView("main");
          menu.toggle(e);
        }}
        className={`rounded p-1 text-muted hover:text-ink ${menu.anchor ? "!opacity-100 text-ink" : ""} ${className}`}
        title="More options"
        aria-label={`More options for ${song.title}`}
        aria-haspopup="menu"
        aria-expanded={!!menu.anchor}
      >
        <MoreIcon className="size-4" />
      </button>
      {menu.anchor && (
        <Menu anchor={menu.anchor} onClose={close}>
          {view === "main" ? (
            <MainItems song={song} onEdit={onEdit} onRemoveFromPlaylist={onRemoveFromPlaylist} close={close} showPlaylists={() => setView("playlists")} />
          ) : (
            <PlaylistPicker songs={[song]} onBack={() => setView("main")} close={close} />
          )}
        </Menu>
      )}
    </>
  );
}

function MainItems({ song, onEdit, onRemoveFromPlaylist, close, showPlaylists }: Omit<Props, "className"> & { close: () => void; showPlaylists: () => void }) {
  const canManage = useCanManageSong(song);
  const navigate = useNavigate();
  const del = useDeleteSong();
  const liked = useLikedIds()?.includes(song.id) ?? false;
  const toggleLike = useToggleLike();
  const act = (fn: () => void) => () => {
    close();
    fn();
  };

  return (
    <>
      <button onClick={showPlaylists} className={menuItem}>
        <PlusIcon className="size-4" /> <span className="flex-1">Add to playlist</span> <ChevronRightIcon className="size-4 text-muted" />
      </button>
      {onRemoveFromPlaylist && (
        <button onClick={act(onRemoveFromPlaylist)} className={menuItem}><MinusCircleIcon className="size-4" /> Remove from this playlist</button>
      )}
      <button onClick={act(() => toggleLike.mutate({ song, like: !liked }))} className={menuItem}>
        {liked ? <HeartFilledIcon className="size-4 text-accent" /> : <HeartIcon className="size-4" />}
        {liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
      </button>
      <div className="my-1 border-t border-line" />
      <button onClick={act(() => { playNext(song); toast("Playing next"); })} className={menuItem}><PlayNextIcon className="size-4" /> Play next</button>
      <button onClick={act(() => { addToQueue(song); toast("Added to queue"); })} className={menuItem}><ListPlusIcon className="size-4" /> Add to queue</button>
      {(song.artist_id || song.album_id) && <div className="my-1 border-t border-line" />}
      {song.artist_id && <button onClick={act(() => navigate(`/artist/${song.artist_id}`))} className={menuItem}><UserIcon className="size-4" /> Go to artist</button>}
      {song.album_id && <button onClick={act(() => navigate(`/album/${song.album_id}`))} className={menuItem}><DiscIcon className="size-4" /> Go to album</button>}
      {canManage && (
        <>
          <div className="my-1 border-t border-line" />
          {onEdit && <button onClick={act(onEdit)} className={menuItem}><EditIcon className="size-4" /> Edit details</button>}
          <button
            disabled={del.isPending}
            onClick={() => {
              if (confirm(`Delete "${song.title}" from the library? This removes the file permanently, for everyone.`))
                del.mutate(song.id, { onSettled: close, onSuccess: () => toast("Song deleted") });
            }}
            className={`${menuItem} text-red-600 dark:text-red-400`}
          >
            <TrashIcon className="size-4" /> {del.isPending ? "Deleting…" : "Delete from library"}
          </button>
        </>
      )}
    </>
  );
}

/** List of the user's playlists to add songs to, plus "New playlist". */
export function PlaylistPicker({ songs, onBack, close }: { songs: Song[]; onBack?: () => void; close: () => void }) {
  const { data: playlists, isPending } = usePlaylists();
  const add = useAddToPlaylist();
  const create = useCreatePlaylist();
  const navigate = useNavigate();

  return (
    <>
      {onBack && (
        <button onClick={onBack} className={`${menuItem} font-semibold`}>
          <ChevronLeftIcon className="size-4" /> Add to playlist
        </button>
      )}
      <button
        disabled={create.isPending}
        onClick={() =>
          create.mutate(
            { songIds: songs.map((s) => s.id) },
            {
              onSuccess: (p) => {
                close();
                toast(`Added to ${p.name}`);
                navigate(`/playlist/${p.id}`);
              },
            },
          )
        }
        className={menuItem}
      >
        <PlusIcon className="size-4" /> New playlist
      </button>
      <div className="my-1 border-t border-line" />
      {isPending && <p className="px-3 py-2 text-muted">Loading…</p>}
      {playlists?.length === 0 && <p className="px-3 py-2 text-xs text-muted">No playlists yet.</p>}
      {playlists?.map((p) => (
        <button key={p.id} onClick={() => { add.mutate({ playlist: p, songs }); close(); }} className={menuItem}>
          <span className="truncate">{p.name}</span>
        </button>
      ))}
    </>
  );
}
