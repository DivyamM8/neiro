export type User = { id: number; username: string; display_name: string; role: "admin" | "user" };
export type SiteStatus = {
  maintenance: boolean;
  maintenanceMessage: string;
  announcement: string;
  announcementLevel: "info" | "warning";
  uploadsOpen: boolean;
  maxUploadMb: number;
  lyricsLookup: boolean;
};
export type AuthStatus = { needsSetup: boolean; adminMissing?: boolean; signupsOpen?: boolean; site?: SiteStatus; user: User | null };

export type Song = {
  id: number;
  title: string;
  genre: string | null;
  track_no: number | null;
  duration: number | null;
  created_at: number;
  artist_id: number | null;
  artist: string | null;
  album_id: number | null;
  album: string | null;
  year: number | null;
  cover: string | null;
  uploaded_by: number | null;
};
export type SongDetail = Song & { lyrics: string | null; album_artist: string | null; waveform: number[] | null };

export type Album = {
  id: number;
  title: string;
  year: number | null;
  artist_id: number | null;
  artist: string | null;
  cover: string | null;
  song_count: number;
  total_duration: number;
};
export type AlbumDetail = Album & { songs: Song[] };

export type Artist = { id: number; name: string; cover: string | null; song_count: number; album_count: number };
export type ArtistDetail = Artist & { albums: Album[]; songs: Song[] };

export type Genre = { name: string; song_count: number; cover: string | null };
export type GenreDetail = { name: string; songs: Song[] };

export type Playlist = {
  id: number;
  name: string;
  description: string | null;
  created_at: number;
  updated_at: number;
  song_count: number;
  total_duration: number;
  covers: string[];
};
export type PlaylistSong = Song & { entry_id: number; added_at: number };
export type PlaylistDetail = Playlist & { songs: PlaylistSong[] };

export type SearchResults = {
  songs: Song[];
  artists: { id: number; name: string; cover: string | null; song_count: number }[];
  albums: { id: number; title: string; year: number | null; artist: string | null; cover: string | null }[];
  playlists: { id: number; name: string; song_count: number; covers: string[] }[];
};
export type HistoryEntry = Song & { history_id: number; played_at: number };

export type Account = {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "user";
  created_at: number;
  plays: number;
  last_played: number | null;
};
export type Invite = { id: number; note: string | null; created_at: number; expires_at: number; used_at: number | null; used_by: string | null };

export type StatsRange = "7d" | "30d" | "365d" | "all";
export type Stats = {
  range: StatsRange;
  totals: { plays: number; seconds: number; songs: number; artists: number };
  topSongs: (Pick<Song, "id" | "title" | "artist" | "artist_id" | "album_id" | "cover" | "duration"> & { plays: number })[];
  topArtists: { id: number; name: string; plays: number; cover: string | null }[];
  topGenres: { name: string; plays: number }[];
  perDay: { day: string; plays: number; seconds: number }[];
  perHour: { hour: number; plays: number }[];
  library: { songs: number; albums: number; artists: number; bytes: number; seconds: number; free_bytes: number } | null;
};
