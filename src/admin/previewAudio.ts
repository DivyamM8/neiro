// One tiny audio element for previewing uploads in the console (separate from the member player).
const audio = typeof Audio !== "undefined" ? new Audio() : null;
let playingId: number | null = null;
export const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
audio?.addEventListener("ended", () => {
  playingId = null;
  emit();
});

export function stopPreview() {
  if (!audio || playingId === null) return;
  audio.pause();
  playingId = null;
  emit();
}

export function togglePreview(id: number) {
  if (!audio) return;
  if (playingId === id) return stopPreview();
  audio.src = `/api/stream/${id}`;
  void audio.play();
  playingId = id;
  emit();
}

export const currentPreview = () => playingId;
