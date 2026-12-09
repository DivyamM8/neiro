import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { toast } from "./toast.ts";
import type { Playlist, PlaylistDetail, Song } from "./types.ts";

export const usePlaylists = (enabled = true) => useQuery({ queryKey: ["playlists"], queryFn: () => api<Playlist[]>("/playlists"), enabled });
export const usePlaylist = (id: string) =>
  useQuery({ queryKey: ["playlist", id], queryFn: () => api<PlaylistDetail>(`/playlists/${id}`) });

function useRefreshPlaylists() {
  const qc = useQueryClient();
  return (id?: number | string) => {
    qc.invalidateQueries({ queryKey: ["playlists"] });
    if (id !== undefined) qc.invalidateQueries({ queryKey: ["playlist", String(id)] });
  };
}

export function useCreatePlaylist() {
  const refresh = useRefreshPlaylists();
  return useMutation({
    mutationFn: (body: { name?: string; description?: string; songIds?: number[] }) =>
      api<{ id: number; name: string }>("/playlists", { method: "POST", json: body }),
    onSuccess: () => refresh(),
  });
}

export function useUpdatePlaylist() {
  const refresh = useRefreshPlaylists();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: number; name: string; description: string }) =>
      api(`/playlists/${id}`, { method: "PATCH", json: body }),
    onSuccess: (_d, v) => refresh(v.id),
  });
}

export function useDeletePlaylist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/playlists/${id}`, { method: "DELETE" }),
    // The deleted playlist's cached page is left to expire on its own: removing it while
    // the page is still mounted would trigger a refetch (and a 404) before navigation.
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playlists"] }),
  });
}

export function useAddToPlaylist() {
  const refresh = useRefreshPlaylists();
  return useMutation({
    mutationFn: ({ playlist, songs }: { playlist: Pick<Playlist, "id" | "name">; songs: Song[] }) =>
      api<{ added: number; skipped: number }>(`/playlists/${playlist.id}/songs`, {
        method: "POST",
        json: { songIds: songs.map((s) => s.id) },
      }),
    onSuccess: (res, { playlist }) => {
      refresh(playlist.id);
      if (res.added === 0) toast(`Already in ${playlist.name}`);
      else toast(`Added to ${playlist.name}`);
    },
    onError: (err) => toast(err.message),
  });
}

export function useRemoveFromPlaylist(playlistId: number) {
  const qc = useQueryClient();
  const key = ["playlist", String(playlistId)];
  return useMutation({
    mutationFn: (entryId: number) => api(`/playlists/${playlistId}/songs/${entryId}`, { method: "DELETE" }),
    // Optimistic: the row disappears immediately.
    onMutate: async (entryId) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<PlaylistDetail>(key);
      if (prev) qc.setQueryData<PlaylistDetail>(key, { ...prev, songs: prev.songs.filter((s) => s.entry_id !== entryId), song_count: prev.song_count - 1 });
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast(err.message);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["playlists"] });
    },
  });
}

export function useReorderPlaylist(playlistId: number) {
  const qc = useQueryClient();
  const key = ["playlist", String(playlistId)];
  return useMutation({
    mutationFn: (songs: PlaylistDetail["songs"]) =>
      api(`/playlists/${playlistId}/order`, { method: "PUT", json: { entryIds: songs.map((s) => s.entry_id) } }),
    onMutate: async (songs) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<PlaylistDetail>(key);
      if (prev) qc.setQueryData<PlaylistDetail>(key, { ...prev, songs });
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast(err.message);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["playlists"] });
    },
  });
}

// ---- Likes ------------------------------------------------------------------

export const useLikedSongs = () => useQuery({ queryKey: ["likes"], queryFn: () => api<Song[]>("/likes") });

export function useLikedIds() {
  const { data } = useQuery({ queryKey: ["likes", "ids"], queryFn: () => api<number[]>("/likes/ids"), staleTime: Infinity });
  return data;
}

export function useToggleLike() {
  const qc = useQueryClient();
  const key = ["likes", "ids"];
  return useMutation({
    mutationFn: ({ song, like }: { song: Song; like: boolean }) => api(`/likes/${song.id}`, { method: like ? "PUT" : "DELETE" }),
    onMutate: async ({ song, like }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<number[]>(key) ?? [];
      qc.setQueryData<number[]>(key, like ? [...prev, song.id] : prev.filter((id) => id !== song.id));
      return { prev };
    },
    onSuccess: (_d, { like }) => toast(like ? "Added to Liked Songs" : "Removed from Liked Songs"),
    onError: (err, _v, ctx) => {
      if (ctx) qc.setQueryData(key, ctx.prev);
      toast(err.message);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["likes"], exact: true }),
  });
}
