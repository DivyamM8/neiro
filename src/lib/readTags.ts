// Reads tags + artwork from an audio file entirely in the browser.
// music-metadata is loaded on demand so it only downloads when uploading.

import { computeWaveform } from "./waveform.ts";

export type ParsedTrack = {
  title: string;
  artist: string;
  albumArtist: string;
  album: string;
  year: string;
  genre: string;
  trackNo: string;
  duration: number | null;
  lyrics: string;
  cover: Blob | null;
  waveform: number[] | null;
};

const lrcTime = (ms: number) => {
  const total = ms / 1000;
  const m = Math.floor(total / 60);
  const s = (total % 60).toFixed(2).padStart(5, "0");
  return `[${String(m).padStart(2, "0")}:${s}]`;
};

/** Fallback for files whose headers don't state a duration. */
function probeDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    const done = (v: number | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    audio.src = url;
  });
}

export async function readTags(file: File): Promise<ParsedTrack> {
  const fallbackTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
  try {
    const { parseBlob, selectCover } = await import("music-metadata");
    const { common, format } = await parseBlob(file, { duration: false, skipPostHeaders: true });

    const pic = selectCover(common.picture);
    const coverType = pic?.format === "image/jpg" ? "image/jpeg" : pic?.format;
    const lyricTag = common.lyrics?.[0];
    const lyrics = lyricTag?.syncText?.length
      ? lyricTag.syncText.map((l) => `${l.timestamp !== undefined ? lrcTime(l.timestamp) : ""}${l.text}`).join("\n")
      : (lyricTag?.text ?? "");

    return {
      title: common.title?.trim() || fallbackTitle,
      artist: common.artist ?? common.artists?.join(", ") ?? "",
      albumArtist: common.albumArtist ?? "",
      album: common.album ?? "",
      year: common.year ? String(common.year) : "",
      genre: common.genres?.[0] ?? "",
      trackNo: common.trackNumber ? String(common.trackNumber) : "",
      duration: format.duration ?? (await probeDuration(file)),
      lyrics,
      cover: pic && coverType ? new Blob([pic.data as Uint8Array<ArrayBuffer>], { type: coverType }) : null,
      waveform: await computeWaveform(file),
    };
  } catch {
    // Untagged or unreadable file: let the admin fill it in.
    return {
      title: fallbackTitle, artist: "", albumArtist: "", album: "", year: "", genre: "", trackNo: "",
      duration: await probeDuration(file), lyrics: "", cover: null, waveform: await computeWaveform(file),
    };
  }
}
