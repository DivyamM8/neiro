import { useState } from "react";
import { MuteIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, RepeatOneIcon, ShuffleIcon, VolumeIcon, VolumeLowIcon } from "../components/icons.tsx";
import { Slider } from "../components/Slider.tsx";
import { formatDuration } from "../lib/format.ts";
import { cycleRepeat, next, previous, seek, setVolume, toggleMute, togglePlay, toggleShuffle } from "./engine.ts";
import { usePlayer } from "./store.ts";

export function PlayPauseButton({ size = "md" }: { size?: "sm" | "md" | "dock" | "lg" }) {
  const isPlaying = usePlayer((s) => s.isPlaying);
  const isLoading = usePlayer((s) => s.isLoading);
  const hasSong = usePlayer((s) => !!s.current);
  const cls = size === "lg" ? "size-[72px] [&>svg]:size-7" : size === "dock" ? "size-14 [&>svg]:size-6" : size === "sm" ? "size-10 [&>svg]:size-4" : "size-12 [&>svg]:size-5";
  return (
    <button
      onClick={togglePlay}
      disabled={!hasSong}
      title={isPlaying ? "Pause" : "Play"}
      aria-label={isPlaying ? "Pause" : "Play"}
      className={`play-btn relative grid shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-transform hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 ${cls}`}
    >
      {isPlaying ? <PauseIcon /> : <PlayIcon />}
      {isLoading && isPlaying && <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-on-accent" />}
    </button>
  );
}

const iconBtn = "relative grid place-items-center text-muted transition-colors hover:text-ink disabled:opacity-40 disabled:hover:text-muted";

export function PrevButton({ className = "" }: { className?: string }) {
  const hasSong = usePlayer((s) => !!s.current);
  return <button onClick={previous} disabled={!hasSong} title="Previous" aria-label="Previous" className={`${iconBtn} ${className}`}><PrevIcon className="size-5" /></button>;
}

export function NextButton({ className = "" }: { className?: string }) {
  const canNext = usePlayer((s) => s.upNext.length > 0 || s.index + 1 < s.queue.length || (s.repeat === "all" && s.queue.length > 0));
  return <button onClick={() => next()} disabled={!canNext} title="Next" aria-label="Next" className={`${iconBtn} ${className}`}><NextIcon className="size-5" /></button>;
}

/** Small tangerine dot under active toggles. */
const Dot = () => <span className="absolute -bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" />;

export function ShuffleButton({ className = "" }: { className?: string }) {
  const shuffle = usePlayer((s) => s.shuffle);
  return (
    <button onClick={toggleShuffle} title={shuffle ? "Turn off shuffle" : "Shuffle"} aria-pressed={shuffle} className={`${iconBtn} ${shuffle ? "!text-accent-ink" : ""} ${className}`}>
      <ShuffleIcon className="size-4" />
      {shuffle && <Dot />}
    </button>
  );
}

export function RepeatButton({ className = "" }: { className?: string }) {
  const repeat = usePlayer((s) => s.repeat);
  const title = repeat === "off" ? "Repeat all" : repeat === "all" ? "Repeat one" : "Turn off repeat";
  return (
    <button onClick={cycleRepeat} title={title} aria-label={title} className={`${iconBtn} ${repeat !== "off" ? "!text-accent-ink" : ""} ${className}`}>
      {repeat === "one" ? <RepeatOneIcon className="size-4" /> : <RepeatIcon className="size-4" />}
      {repeat !== "off" && <Dot />}
    </button>
  );
}

export function SeekBar({ className = "", touch }: { className?: string; touch?: boolean }) {
  const currentTime = usePlayer((s) => s.currentTime);
  const duration = usePlayer((s) => s.duration);
  const hasSong = usePlayer((s) => !!s.current);
  const [preview, setPreview] = useState<number | null>(null);
  const time = preview ?? currentTime;

  return (
    <div className={`flex w-full items-center gap-2 text-[11px] tabular-nums text-muted ${className}`}>
      <span className="w-10 text-right">{hasSong ? formatDuration(time) : "0:00"}</span>
      <Slider
        className="flex-1"
        label="Seek"
        showThumb={touch}
        value={duration ? time / duration : 0}
        valueText={`${formatDuration(time)} of ${formatDuration(duration)}`}
        onChange={(v) => setPreview(v * duration)}
        onCommit={(v) => {
          setPreview(null);
          seek(v * duration);
        }}
      />
      <span className="w-10">{hasSong && duration ? formatDuration(duration) : "0:00"}</span>
    </div>
  );
}

export function VolumeControl() {
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const effective = muted ? 0 : volume;
  const Icon = effective === 0 ? MuteIcon : effective < 0.5 ? VolumeLowIcon : VolumeIcon;
  return (
    <div className="flex items-center gap-2">
      <button onClick={toggleMute} title={muted ? "Unmute" : "Mute"} aria-label={muted ? "Unmute" : "Mute"} className={iconBtn}>
        <Icon className="size-[22px]" />
      </button>
      <Slider className="w-28 xl:w-32" label="Volume" value={effective} onChange={setVolume} onCommit={setVolume} valueText={`${Math.round(effective * 100)}%`} />
    </div>
  );
}

/** Animated equaliser bars marking the playing song. */
export function PlayingBars({ paused }: { paused?: boolean }) {
  return (
    <span className={`playing-bars inline-flex h-3.5 items-end gap-[2px] ${paused ? "paused" : ""}`} aria-label="Now playing">
      <span /><span /><span /><span />
    </span>
  );
}
