import { useSyncExternalStore } from "react";
import { PauseIcon, PlayIcon } from "../components/icons.tsx";
import { currentPreview, listeners, togglePreview } from "./previewAudio.ts";

/** ▶ / ❚❚ button that previews a song. */
export function PreviewButton({ songId, title }: { songId: number; title: string }) {
  const current = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    currentPreview,
  );
  const on = current === songId;
  return (
    <button
      onClick={() => togglePreview(songId)}
      title={on ? "Stop preview" : "Preview"}
      aria-label={on ? `Stop preview of ${title}` : `Preview ${title}`}
      className={`grid size-8 shrink-0 place-items-center rounded-full transition-colors ${on ? "bg-accent text-on-accent" : "border border-line text-muted hover:border-ink hover:text-ink"}`}
    >
      {on ? <PauseIcon className="size-3.5" /> : <PlayIcon className="size-3.5" />}
    </button>
  );
}
