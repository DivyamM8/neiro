import { Link, useLocation, useNavigate } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { LikeButton } from "../components/LikeButton.tsx";
import { MicIcon, QueueIcon, SlidersIcon } from "../components/icons.tsx";
import { NextButton, PlayPauseButton, PrevButton, RepeatButton, ShuffleButton, VolumeControl } from "./controls.tsx";
import { openEq, useEq } from "./eq.ts";
import { set, usePlayer } from "./store.ts";
import { WaveformScrubber } from "./Waveform.tsx";

/** A small spinning record with the cover as its label. */
export function SpinningDisc({ cover, size = "size-[52px]" }: { cover: string | null | undefined; size?: string }) {
  const playing = usePlayer((s) => s.isPlaying);
  return (
    <span className={`grooves spin relative grid shrink-0 place-items-center ${playing ? "" : "paused"} ${size}`}>
      <Cover cover={cover} round className="size-[38%] ring-2 ring-[#121014]" icon={<span className="size-full rounded-full bg-accent" />} />
    </span>
  );
}

/** The floating player: a dock on desktop, a mini player above the tabs on phones. */
export function PlayerDock() {
  const song = usePlayer((s) => s.current);
  const error = usePlayer((s) => s.error);
  const progress = usePlayer((s) => (s.duration ? s.currentTime / s.duration : 0));
  const navigate = useNavigate();
  const location = useLocation();
  const onQueue = location.pathname === "/queue";
  const onLyrics = location.pathname === "/lyrics";
  const eqOn = useEq((s) => s.enabled);

  return (
    <>
      {/* Phone: mini player */}
      {song && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 px-3 md:hidden">
          <div className="card float pointer-events-auto relative overflow-hidden rounded-2xl">
            <div className="flex items-center gap-3 p-2 pr-3" onClick={() => set({ expanded: true })} role="button" aria-label="Open player">
              <SpinningDisc cover={song.cover} size="size-11" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[15px] font-semibold">{song.title}</div>
                <div className="truncate text-xs text-muted">{error ?? song.artist}</div>
              </div>
              <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-3">
                <LikeButton song={song} size={5} />
                <PlayPauseButton size="sm" />
              </div>
            </div>
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-line">
              <div className="h-full bg-accent" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        </div>
      )}

      {/* Desktop: floating dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 hidden px-6 md:block xl:px-12">
        <div className="card float pointer-events-auto mx-auto flex h-[100px] max-w-[2120px] items-center gap-6 rounded-[28px] px-6 xl:gap-8 xl:px-8">
          <div className="flex w-[240px] min-w-0 shrink-0 items-center gap-3.5 xl:w-[300px]">
            {song ? (
              <>
                <button onClick={() => set({ expanded: true })} title="Open Now Playing" aria-label="Open Now Playing" className="rounded-full">
                  <SpinningDisc cover={song.cover} size="size-[62px]" />
                </button>
                <div className="min-w-0">
                  <div className="truncate font-display text-base font-semibold">
                    {song.album_id ? <Link to={`/album/${song.album_id}`} className="hover:underline">{song.title}</Link> : song.title}
                  </div>
                  <div className="truncate text-sm text-muted">
                    {error ? (
                      <span className="text-red-600 dark:text-red-400">{error}</span>
                    ) : song.artist_id ? (
                      <Link to={`/artist/${song.artist_id}`} className="hover:text-ink hover:underline">{song.artist}</Link>
                    ) : (
                      song.artist
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <span className="grooves grid size-[62px] shrink-0 place-items-center"><span className="size-5 rounded-full bg-accent" /></span>
                <span className="text-sm text-muted">Pick a record to start</span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-6">
            <ShuffleButton className="[&>svg]:size-[18px]" />
            <PrevButton className="[&>svg]:size-6" />
            <PlayPauseButton size="dock" />
            <NextButton className="[&>svg]:size-6" />
            <RepeatButton className="[&>svg]:size-[18px]" />
          </div>

          <WaveformScrubber className="h-14 min-w-0 flex-1" bars={140} />

          <div className="flex shrink-0 items-center gap-5 xl:gap-6">
            {song && <LikeButton song={song} size={6} />}
            <DockToggle active={onLyrics} title="Lyrics" disabled={!song} onClick={() => (onLyrics ? navigate(-1) : navigate("/lyrics"))}>
              <MicIcon className="size-[22px]" />
            </DockToggle>
            <DockToggle active={onQueue} title="Queue" onClick={() => (onQueue ? navigate(-1) : navigate("/queue"))}>
              <QueueIcon className="size-[22px]" />
            </DockToggle>
            <DockToggle active={eqOn} title="Equalizer" onClick={() => openEq(true)}>
              <SlidersIcon className="size-[22px]" />
            </DockToggle>
            <div className="hidden lg:block">
              <VolumeControl />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function DockToggle({ active, title, onClick, disabled, children }: { active: boolean; title: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`relative transition-colors disabled:opacity-40 ${active ? "text-accent-ink" : "text-muted hover:text-ink"}`}
    >
      {children}
      {active && <span className="absolute -bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" />}
    </button>
  );
}
