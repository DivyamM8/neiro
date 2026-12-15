// The audio engine: one <audio> element for the whole app, driven by the player store.
// Lives outside React so playback never restarts when pages change.

import { api } from "../lib/api.ts";
import { coverUrl } from "../lib/format.ts";
import type { Song } from "../lib/types.ts";
import { get, set, shuffled, type QueueSource, type RepeatMode } from "./store.ts";

const audio = new Audio();
audio.preload = "auto";

/** The single <audio> element (the equalizer routes it through Web Audio). */
export const audioElement = audio;

// Set by the equalizer: prepares/resumes its audio graph before playback starts.
let beforePlay: (() => void) | null = null;
export function onBeforePlay(fn: () => void) {
  beforePlay = fn;
}

const STORAGE_KEY = "player:v1";
const PREV_RESTART_THRESHOLD = 3; // seconds: "previous" restarts the song if past this point

// ---- Play counting (listening history) -------------------------------------
// A play counts once you've listened to 30 s or half the song, whichever comes first.
// After that, the real listening time keeps being reported (every 15 s, on pause, on skip and
// when the tab closes), so stats show time actually listened, not song length.
let listened = 0;      // seconds actually played for the current load (seeks and pauses excluded)
let lastTick = 0;
let counted = false;
let historyId: number | null = null; // the play's row on the server, once counted
let reported = 0;      // listened seconds last sent to the server
let playSeq = 0;       // guards against a slow response landing after the song changed

function flushListening(beacon = false) {
  if (!historyId || listened - reported < 1) return;
  const url = `/api/history/entry/${historyId}`;
  const body = JSON.stringify({ seconds: Math.round(listened) });
  reported = listened;
  if (beacon && navigator.sendBeacon) navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
  else api(`/history/entry/${historyId}`, { method: "POST", json: { seconds: Math.round(listened) } }).catch(() => {});
}

function resetPlayCount() {
  flushListening();
  listened = 0;
  lastTick = 0;
  counted = false;
  historyId = null;
  reported = 0;
  playSeq++;
}

function trackListening() {
  const t = audio.currentTime;
  const delta = t - lastTick;
  if (delta > 0 && delta < 2) listened += delta; // ignore seeks
  lastTick = t;
  const song = get().current;
  if (!counted && song && listened >= Math.min(30, (audio.duration || 60) / 2)) {
    counted = true;
    const seq = playSeq;
    reported = listened;
    api<{ id: number }>(`/history/${song.id}`, { method: "POST", json: { seconds: Math.round(listened) } })
      .then((r) => {
        if (seq === playSeq) historyId = r.id;
      })
      .catch(() => {});
  } else if (historyId && listened - reported >= 15) {
    flushListening();
  }
}

audio.addEventListener("pause", () => flushListening());
window.addEventListener("pagehide", () => flushListening(true));
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushListening(true));

// ---- Loading & transport ----------------------------------------------------

function load(song: Song, autoplay: boolean, startAt = 0) {
  resetPlayCount();
  set({ current: song, currentTime: startAt, duration: song.duration ?? 0, isLoading: autoplay, error: null });
  audio.src = `/api/stream/${song.id}`;
  if (startAt) audio.currentTime = startAt;
  lastTick = startAt;
  updateMediaSession(song);
  if (autoplay) void play();
  persist();
  void topUpQueue();
}

// ---- Autoplay: keep the music going when the queue runs out ----------------
// While the last song of the queue plays, similar songs from the library are appended,
// so the next one is ready (and starts even with the phone locked) when it ends.

const AUTOPLAY_BATCH = 20;
let toppingUp: Promise<boolean> | null = null;

const queueEnding = () => {
  const { upNext, queue, index, repeat, autoplay, current } = get();
  return autoplay && repeat === "off" && !!current && !upNext.length && index + 1 >= queue.length;
};

/** Appends songs to the queue if it's about to run out. Resolves true if songs were added. */
function topUpQueue(): Promise<boolean> {
  if (!queueEnding()) return Promise.resolve(false);
  toppingUp ??= (async () => {
    try {
      const library = await api<Song[]>("/songs");
      if (!queueEnding()) return false; // the user changed the queue meanwhile
      const { queue, current } = get();
      const seed = current!;
      const recent = new Set([...queue.slice(-50), seed].map((s) => s.id));
      let pool = library.filter((s) => !recent.has(s.id));
      // Small library, everything already played: start over (anything but this song).
      if (!pool.length) pool = library.filter((s) => s.id !== seed.id);
      if (!pool.length) return false;
      // Same artist / album / genre first, then the rest, each group in random order.
      const score = (s: Song) =>
        (s.artist_id && s.artist_id === seed.artist_id ? 3 : 0) +
        (s.album_id && s.album_id === seed.album_id ? 2 : 0) +
        (s.genre && seed.genre && s.genre.toLowerCase() === seed.genre.toLowerCase() ? 2 : 0);
      const picks = shuffled(pool)
        .map((s) => ({ s, k: score(s) }))
        .sort((a, b) => b.k - a.k)
        .slice(0, AUTOPLAY_BATCH)
        .map((x) => x.s);
      // If the user is on the very last song, add after it; otherwise just extend the end.
      set({ queue: [...get().queue, ...picks], originalQueue: [...get().originalQueue, ...picks] });
      persist();
      return true;
    } catch {
      return false;
    } finally {
      toppingUp = null;
    }
  })();
  return toppingUp;
}

export function toggleAutoplay() {
  set({ autoplay: !get().autoplay });
  persist();
  void topUpQueue();
}

export async function play() {
  if (!get().current) return;
  beforePlay?.();
  try {
    await audio.play();
  } catch (err) {
    const name = (err as DOMException).name;
    // Autoplay can be blocked until the user interacts with the page; that's not an error.
    if (name !== "NotAllowedError" && name !== "AbortError") set({ error: "Couldn't play this song" });
    set({ isPlaying: false, isLoading: false });
  }
}

export function pause() {
  audio.pause();
}

export function togglePlay() {
  if (audio.paused) void play();
  else pause();
}

/** Start playing a list. `startIndex` picks the song; with shuffle on, that song plays first. */
export function playList(songs: Song[], startIndex = 0, source: QueueSource = null, opts: { shuffle?: boolean } = {}) {
  if (!songs.length) return;
  const shuffle = opts.shuffle ?? get().shuffle;
  // "Shuffle play" from a header button: start on a random song.
  const start = opts.shuffle && startIndex === 0 ? Math.floor(Math.random() * songs.length) : startIndex;
  const first = songs[start] ?? songs[0];
  const queue = shuffle ? [first, ...shuffled(songs.filter((_, i) => i !== start))] : songs;
  set({ queue, originalQueue: songs, index: shuffle ? 0 : start, source, shuffle });
  load(first, true);
}

export function next(auto = false) {
  const { upNext, queue, index, repeat } = get();
  if (upNext.length) {
    const [song, ...rest] = upNext;
    set({ upNext: rest });
    return load(song, true);
  }
  if (index + 1 < queue.length) {
    set({ index: index + 1 });
    return load(queue[index + 1], true);
  }
  if (repeat === "all" && queue.length) {
    set({ index: 0 });
    return load(queue[0], true);
  }
  // End of queue: autoplay adds more songs (usually already done while this one played).
  if (queueEnding()) {
    void topUpQueue().then((added) => {
      const { queue, index } = get();
      if (added && index + 1 < queue.length) {
        set({ index: index + 1 });
        load(queue[index + 1], true);
      } else if (auto) {
        audio.currentTime = 0;
        set({ isPlaying: false, currentTime: 0 });
      }
    });
    return;
  }
  // Nothing more to play: stop, rewound to the start of the last song.
  if (auto) {
    audio.currentTime = 0;
    set({ isPlaying: false, currentTime: 0 });
  }
}

export function previous() {
  const { queue, index, repeat } = get();
  if (audio.currentTime > PREV_RESTART_THRESHOLD) return seek(0);
  if (index > 0) {
    set({ index: index - 1 });
    return load(queue[index - 1], true);
  }
  if (repeat === "all" && queue.length > 1) {
    set({ index: queue.length - 1 });
    return load(queue[queue.length - 1], true);
  }
  seek(0);
}

export function seek(seconds: number) {
  if (!get().current) return;
  const t = Math.max(0, Math.min(seconds, audio.duration || get().duration || 0));
  audio.currentTime = t;
  lastTick = t;
  set({ currentTime: t });
  updatePositionState();
}

export function setVolume(volume: number) {
  const v = Math.max(0, Math.min(1, volume));
  audio.volume = v;
  audio.muted = false;
  set({ volume: v, muted: false });
  persist();
}

export function toggleMute() {
  const muted = !get().muted;
  audio.muted = muted;
  set({ muted });
  persist();
}

export function toggleShuffle() {
  const { shuffle, queue, originalQueue, index } = get();
  const current = queue[index];
  if (!shuffle) {
    // Keep the current song where it is, shuffle everything else after it.
    const rest = originalQueue.filter((s) => s !== current);
    set({ shuffle: true, queue: current ? [current, ...shuffled(rest)] : shuffled(rest), index: current ? 0 : -1 });
  } else {
    set({ shuffle: false, queue: originalQueue, index: current ? originalQueue.indexOf(current) : -1 });
  }
  persist();
}

export function cycleRepeat() {
  const order: RepeatMode[] = ["off", "all", "one"];
  set({ repeat: order[(order.indexOf(get().repeat) + 1) % order.length] });
  persist();
  void topUpQueue();
}

export function playNext(song: Song) {
  set({ upNext: [song, ...get().upNext] });
  if (!get().current) next();
  persist();
}

export function addToQueue(song: Song) {
  set({ upNext: [...get().upNext, song] });
  if (!get().current) next();
  persist();
}

export function removeFromUpNext(i: number) {
  set({ upNext: get().upNext.filter((_, j) => j !== i) });
  persist();
  void topUpQueue();
}

/** Jump to a song in the main queue (from the queue page). */
export function jumpTo(i: number) {
  const { queue } = get();
  if (!queue[i]) return;
  set({ index: i });
  load(queue[i], true);
}

/** Jump to a song in "Next in queue", dropping the ones before it. */
export function jumpToUpNext(i: number) {
  const { upNext } = get();
  if (!upNext[i]) return;
  set({ upNext: upNext.slice(i + 1) });
  load(upNext[i], true);
}

/** Library data changed (song edited or deleted): refresh it in, or drop it from, the queue. */
export function syncSongs(songs: Song[]) {
  const byId = new Map(songs.map((s) => [s.id, s]));
  const fix = (list: Song[]) => list.filter((s) => byId.has(s.id)).map((s) => byId.get(s.id)!);
  const { queue, index, current } = get();
  const currentInQueue = queue[index];
  const newQueue = fix(queue);
  const newOriginal = fix(get().originalQueue);
  // Keep object identity between queue and originalQueue (shuffle toggling relies on it).
  const canonical = new Map(newOriginal.map((s) => [s.id, s]));
  const queueSameRefs = newQueue.map((s) => canonical.get(s.id) ?? s);
  set({
    queue: queueSameRefs,
    originalQueue: newOriginal,
    upNext: fix(get().upNext),
    index: currentInQueue ? queueSameRefs.findIndex((s) => s.id === currentInQueue.id) : -1,
    current: current ? (byId.get(current.id) ?? current) : null,
  });
  if (current && !byId.has(current.id)) {
    // The playing song was deleted.
    pause();
    if (get().upNext.length || get().index + 1 < get().queue.length) next();
    else reset();
  } else if (current) {
    updateMediaSession(get().current!);
  }
  persist();
}

// ---- Audio element events -------------------------------------------------

audio.addEventListener("play", () => set({ isPlaying: true }));
audio.addEventListener("pause", () => set({ isPlaying: false }));
audio.addEventListener("playing", () => set({ isLoading: false }));
audio.addEventListener("waiting", () => set({ isLoading: true }));
audio.addEventListener("canplay", () => set({ isLoading: false }));
audio.addEventListener("loadedmetadata", () => {
  if (Number.isFinite(audio.duration)) set({ duration: audio.duration });
  updatePositionState();
});

let lastSaved = 0;
audio.addEventListener("timeupdate", () => {
  set({ currentTime: audio.currentTime });
  trackListening();
  if (Date.now() - lastSaved > 5000) persist();
});

audio.addEventListener("ended", () => {
  if (get().repeat === "one") {
    audio.currentTime = 0;
    resetPlayCount();
    void play();
  } else {
    next(true);
  }
});

let consecutiveErrors = 0;
audio.addEventListener("error", () => {
  if (!audio.getAttribute("src") || !get().current) return;
  set({ isLoading: false, isPlaying: false, error: "Couldn't load this song" });
  // Skip broken files, but don't loop forever if everything fails (e.g. logged out).
  if (++consecutiveErrors < 3) setTimeout(() => next(true), 800);
});
audio.addEventListener("playing", () => (consecutiveErrors = 0));

// ---- Lock screen / media keys (Media Session API) ---------------------------

function updateMediaSession(song: Song) {
  if (!("mediaSession" in navigator)) return;
  const art = coverUrl(song.cover);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: song.title,
    artist: song.artist ?? "",
    album: song.album ?? "",
    artwork: art ? [{ src: new URL(art, location.origin).href, sizes: "512x512" }] : [],
  });
}

function updatePositionState() {
  if (!("mediaSession" in navigator) || !Number.isFinite(audio.duration)) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: audio.duration,
      position: Math.min(audio.currentTime, audio.duration),
      playbackRate: audio.playbackRate,
    });
  } catch {
    /* some browsers reject transient states */
  }
}

if ("mediaSession" in navigator) {
  const ms = navigator.mediaSession;
  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ["play", () => void play()],
    ["pause", () => pause()],
    ["previoustrack", () => previous()],
    ["nexttrack", () => next()],
    ["seekto", (d) => d.seekTime !== undefined && seek(d.seekTime)],
    ["seekbackward", (d) => seek(audio.currentTime - (d.seekOffset ?? 10))],
    ["seekforward", (d) => seek(audio.currentTime + (d.seekOffset ?? 10))],
  ];
  for (const [action, handler] of handlers) {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      /* unsupported action */
    }
  }
  audio.addEventListener("play", () => (ms.playbackState = "playing"));
  audio.addEventListener("pause", () => (ms.playbackState = "paused"));
}

// ---- Persistence: restore the queue (paused) after a reload ------------------

function persist() {
  lastSaved = Date.now();
  const s = get();
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        queue: s.queue,
        originalQueue: s.originalQueue,
        index: s.index,
        upNext: s.upNext,
        current: s.current,
        source: s.source,
        currentTime: audio.currentTime || s.currentTime,
        volume: s.volume,
        muted: s.muted,
        shuffle: s.shuffle,
        repeat: s.repeat,
        autoplay: s.autoplay,
        // So a reload continues the same play instead of counting it again.
        play: s.current ? { songId: s.current.id, listened, counted, historyId } : null,
      }),
    );
  } catch {
    /* storage full or disabled */
  }
}

let restored = false;
export function restore() {
  if (restored) return;
  restored = true;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved) return;
    const { current, currentTime, play: savedPlay, ...rest } = saved;
    // JSON loses object identity; re-link queue entries to originalQueue entries.
    const canonical = new Map<number, Song>((rest.originalQueue ?? []).map((s: Song) => [s.id, s]));
    rest.queue = (rest.queue ?? []).map((s: Song) => canonical.get(s.id) ?? s);
    set(rest);
    audio.volume = rest.volume ?? 0.8;
    audio.muted = !!rest.muted;
    if (current) {
      load(current, false, currentTime ?? 0);
      if (savedPlay?.songId === current.id) {
        listened = savedPlay.listened ?? 0;
        counted = !!savedPlay.counted;
        historyId = savedPlay.historyId ?? null;
        reported = listened;
      }
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

/** Logging out: stop and forget everything. */
export function reset() {
  flushListening(true);
  pause();
  audio.removeAttribute("src");
  audio.load();
  localStorage.removeItem(STORAGE_KEY);
  restored = false;
  set({
    queue: [], originalQueue: [], index: -1, upNext: [], current: null, source: null,
    isPlaying: false, isLoading: false, currentTime: 0, duration: 0, error: null, expanded: false,
  });
}

audio.volume = get().volume;
