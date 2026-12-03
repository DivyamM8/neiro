// Song waveforms: computed in the browser from the audio file (no server cost),
// stored with the song, and drawn as the player's progress bar.

export const WAVE_POINTS = 120;

/** Loudness profile of an audio file: `points` values from 6 to 100. */
export async function computeWaveform(data: Blob | ArrayBuffer, points = WAVE_POINTS): Promise<number[] | null> {
  try {
    const buf = data instanceof Blob ? await data.arrayBuffer() : data;
    // An offline context decodes without needing to play anything (or a user gesture).
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const audio = await ctx.decodeAudioData(buf.slice(0));
    const channels = Array.from({ length: Math.min(audio.numberOfChannels, 2) }, (_, i) => audio.getChannelData(i));
    const len = channels[0].length;
    const bucket = Math.max(1, Math.floor(len / points));
    const step = Math.max(1, Math.floor(bucket / 600)); // sample ~600 points per bucket: fast and accurate enough
    const rms: number[] = [];
    for (let p = 0; p < points; p++) {
      let sum = 0;
      let n = 0;
      for (let i = p * bucket; i < Math.min(len, (p + 1) * bucket); i += step) {
        for (const ch of channels) sum += ch[i] * ch[i];
        n += channels.length;
      }
      rms.push(Math.sqrt(sum / Math.max(1, n)));
    }
    const max = Math.max(...rms, 1e-6);
    // Gentle curve so quiet passages stay visible.
    return rms.map((v) => Math.round(6 + 94 * Math.pow(v / max, 0.8)));
  } catch {
    return null; // unsupported format in this browser: the player falls back to a placeholder shape
  }
}

/** A believable, stable placeholder shape for songs without a stored waveform. */
export function placeholderWaveform(seed: number, points = WAVE_POINTS): number[] {
  let x = (seed * 9301 + 49297) % 233280;
  const rand = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: points }, (_, i) => {
    const t = i / points;
    const env = t < 0.06 ? 0.4 + t * 8 : t > 0.92 ? 0.35 + (1 - t) * 7 : t > 0.45 && t < 0.72 ? 0.95 : 0.75;
    return Math.round(Math.max(8, Math.min(100, env * (0.55 + 0.45 * rand()) * 100)));
  });
}

/** Down-sample to `bars` values (taking the max of each group, so peaks survive). */
export function resample(values: number[], bars: number): number[] {
  if (values.length === bars) return values;
  return Array.from({ length: bars }, (_, b) => {
    const from = Math.floor((b * values.length) / bars);
    const to = Math.max(from + 1, Math.floor(((b + 1) * values.length) / bars));
    return Math.max(...values.slice(from, to));
  });
}
