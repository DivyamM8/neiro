import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import type { Album, AlbumDetail, Artist, ArtistDetail, Genre, GenreDetail, Song, SongDetail } from "./types.ts";

export type SongSort = "recent" | "title" | "artist" | "album";

export const useSongs = (sort: SongSort = "recent") =>
  useQuery({ queryKey: ["songs", sort], queryFn: () => api<Song[]>(`/songs?sort=${sort}`) });
export const useSong = (id: number | null) =>
  useQuery({ queryKey: ["song", id], queryFn: () => api<SongDetail>(`/songs/${id}`), enabled: id !== null });
export const useAlbums = () => useQuery({ queryKey: ["albums"], queryFn: () => api<Album[]>("/albums") });
export const useAlbum = (id: string) =>
  useQuery({ queryKey: ["album", id], queryFn: () => api<AlbumDetail>(`/albums/${id}`) });
export const useArtists = () => useQuery({ queryKey: ["artists"], queryFn: () => api<Artist[]>("/artists") });
export const useArtist = (id: string) =>
  useQuery({ queryKey: ["artist", id], queryFn: () => api<ArtistDetail>(`/artists/${id}`) });
export const useGenres = () => useQuery({ queryKey: ["genres"], queryFn: () => api<Genre[]>("/genres") });
export const useGenre = (name: string) =>
  useQuery({ queryKey: ["genre", name], queryFn: () => api<GenreDetail>(`/genres/${encodeURIComponent(name)}`) });

export type SongEdit = {
  title: string;
  artist: string;
  albumArtist: string;
  album: string;
  year: string;
  genre: string;
  trackNo: string;
  lyrics: string;
};

/** Library data changes touch many views (album, artist, genre lists), so refresh them all. */
function useInvalidateLibrary() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
}

export function useUpdateSong() {
  const invalidate = useInvalidateLibrary();
  return useMutation({
    mutationFn: ({ id, ...body }: SongEdit & { id: number }) => api(`/admin/songs/${id}`, { method: "PATCH", json: body }),
    onSuccess: invalidate,
  });
}

export function useDeleteSong() {
  const invalidate = useInvalidateLibrary();
  return useMutation({
    mutationFn: (id: number) => api(`/admin/songs/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}

export { useInvalidateLibrary };
