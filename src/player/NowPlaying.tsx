import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { Cover } from "../components/Cover.tsx";
import { LikeButton } from "../components/LikeButton.tsx";
import { ChevronDownIcon, MicIcon, QueueIcon, SlidersIcon } from "../components/icons.tsx";
import { activeLine, parseLyrics } from "../lib/lrc.ts";
import { useSong } from "../lib/queries.ts";
import { NextButton, PlayPauseButton, PrevButton, RepeatButton, ShuffleButton, VolumeControl } from "./controls.tsx";
import { openEq, useEq } from "./eq.ts";
import { LyricsView } from "./LyricsView.tsx";
import { set, usePlayer } from "./store.ts";
import { WaveformScrubber } from "./Waveform.tsx";

/** The turntable: the record spins and the tonearm swings onto it while playing. */
function Turntable({ cover }: { cover: string | null }) {
  const playing = usePlayer((s) => s.isPlaying);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[min(100%,44vh)]">
      <div className={`grooves spin absolute inset-[4%] shadow-[0_18px_40px_rgb(0_0_0/0.35)] ${playing ? "" : "paused"}`}>
        <span className="absolute inset-[31%] overflow-hidden rounded-full ring-[5px] ring-[#121014]">
          <Cover cover={cover} round className="size-full" icon={<span className="size-full rounded-full bg-accent" />} />
        </span>
        <span className="absolute top-1/2 left-1/2 size-[3%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#121014]" />
      </div>
      {/* Tonearm: pivots at the top right, swings onto the record while playing */}
      <div
        className="absolute top-[3%] right-[7%] h-[56%] w-[4%] origin-top transition-transform duration-700 ease-out"
        style={{ transform: `rotate(${playing ? 24 : 6}deg)` }}
        aria-hidden="true"
      >
        <span className="absolute -top-[2%] left-1/2 aspect-square w-[180%] -translate-x-1/2 rounded-full bg-ink/90 ring-4 ring-stage" />
        <span className="absolute top-[6%] bottom-[8%] left-1/2 w-[30%] -translate-x-1/2 rounded-full bg-ink/90" />
        <span className="absolute bottom-0 left-1/2 h-[11%] w-[110%] -translate-x-1/2 rounded-[3px] bg-ink/90" />
      </div>
    </div>
  );
}

/** One line of synced lyrics under the controls; tap to open the full lyrics. */
function LyricPeek({ songId, onOpen }: { songId: number; onOpen: () => void }) {
  const { data } = useSong(songId);
  const time = usePlayer((s) => s.currentTime);
  const lyrics = parseLyrics(data?.lyrics);
  if (!lyrics) return null;
  const i = lyrics.synced ? Math.max(0, activeLine(lyrics.lines, time)) : 0;
  const line = lyrics.lines.slice(i).find((l) => l.text)?.text ?? lyrics.lines[0].text;
  return (
    <button onClick={onOpen} className="w-full rounded-2xl bg-lyric px-4 py-3 text-left">
      <div className="text-[11px] font-semibold tracking-wider text-lyric-muted">LYRICS · TAP TO OPEN</div>
      <div className="mt-1 truncate font-display text-[17px] font-semibold text-lyric-ink">{line}</div>
    </button>
  );
}

/** Full-screen player: the main player on phones, an immersive view on desktop. */
export function NowPlaying() {
  const expanded = usePlayer((s) => s.expanded);
  const song = usePlayer((s) => s.current);
  const source = usePlayer((s) => s.source);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const close = () => set({ expanded: false });
  const [showLyrics, setShowLyrics] = useState(false);
  const eqOn = useEq((s) => s.enabled);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  if (!expanded || !song) return null;

  return createPortal(
    <div className="slide-up fixed inset-0 z-50 flex flex-col overflow-y-auto bg-page text-ink">
      <div className="mx-auto flex h-full w-full max-w-md flex-col px-5 pt-[max(env(safe-area-inset-top),1rem)] pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <header className="flex items-center justify-between">
          <button onClick={close} className="grid size-10 place-items-center rounded-full border border-line text-muted hover:text-ink" aria-label="Close player">
            <ChevronDownIcon className="size-5" />
          </button>
          <div className="min-w-0 px-3 text-center">
            <div className="text-[10px] font-semibold tracking-[0.18em] text-muted">PLAYING FROM</div>
            {source ? (
              <Link to={source.href} onClick={close} className="block truncate font-display text-sm font-semibold hover:underline">{source.label}</Link>
            ) : (
              <div className="font-display text-sm font-semibold">Your library</div>
            )}
          </div>
          <Link to="/queue" onClick={close} className="grid size-10 place-items-center rounded-full border border-line text-muted hover:text-ink" aria-label="Queue">
            <QueueIcon className="size-5" />
          </Link>
        </header>

        <div className="relative mt-5 rounded-[28px] bg-stage p-5">
          {isPlaying && !showLyrics && (
            <span className="absolute top-4 left-4 z-10 -rotate-3 rounded-lg bg-butter px-2.5 py-0.5 font-display text-[11px] font-bold tracking-wide text-butter-ink">ON THE DECK</span>
          )}
          {showLyrics ? (
            <LyricsView size="md" className="h-[44vh] min-h-0" />
          ) : (
            <Turntable cover={song.cover} />
          )}
        </div>

        <div className="mt-6 flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[28px] leading-tight font-bold tracking-[-0.03em]">{song.title}</h2>
            <p className="truncate text-[15px] text-muted">
              {song.artist_id ? <Link to={`/artist/${song.artist_id}`} onClick={close} className="hover:text-ink hover:underline">{song.artist}</Link> : song.artist}
              {song.album_id && (
                <>
                  {" · "}
                  <Link to={`/album/${song.album_id}`} onClick={close} className="hover:text-ink hover:underline">{song.album}</Link>
                </>
              )}
            </p>
          </div>
          <LikeButton song={song} size={6} />
        </div>

        <WaveformScrubber className="mt-5 h-14" bars={56} />

        <div className="mt-4 flex items-center justify-between px-1">
          <ShuffleButton className="[&>svg]:size-5" />
          <PrevButton className="[&>svg]:size-7" />
          <PlayPauseButton size="lg" />
          <NextButton className="[&>svg]:size-7" />
          <RepeatButton className="[&>svg]:size-5" />
        </div>

        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            onClick={() => setShowLyrics((v) => !v)}
            aria-pressed={showLyrics}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${showLyrics ? "border-ink bg-ink text-page" : "border-line text-muted hover:text-ink"}`}
          >
            <MicIcon className="size-4" /> Lyrics
          </button>
          <button
            onClick={() => openEq(true)}
            className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${eqOn ? "border-accent bg-accent-tint text-accent-ink" : "border-line text-muted hover:text-ink"}`}
          >
            <SlidersIcon className="size-4" /> EQ{eqOn ? " on" : ""}
          </button>
          <div className="hidden md:block"><VolumeControl /></div>
        </div>

        {!showLyrics && (
          <div className="mt-auto pt-5">
            <LyricPeek songId={song.id} onOpen={() => setShowLyrics(true)} />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
