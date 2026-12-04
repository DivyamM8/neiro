import { useState } from "react";
import { useSite } from "../lib/auth.tsx";
import { CloseIcon } from "./icons.tsx";

const KEY = "neiro:dismissed-announcement";

/** Site-wide message set from the admin console. Dismissing hides that exact text only. */
export function Announcement() {
  const site = useSite();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(KEY));
  const text = site?.announcement.trim();
  if (!text || dismissed === text) return null;
  const warn = site?.announcementLevel === "warning";
  return (
    <div role="status" className={`flex items-center gap-3 px-4 py-2 text-[13px] md:px-6 ${warn ? "bg-[#d29922]/15 text-ink" : "bg-accent-tint text-accent-ink"}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${warn ? "bg-[#d29922]" : "bg-accent"}`} aria-hidden="true" />
      <p className="min-w-0 flex-1">{text}</p>
      <button
        onClick={() => { localStorage.setItem(KEY, text); setDismissed(text); }}
        aria-label="Dismiss announcement"
        className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-ink/10"
      >
        <CloseIcon className="size-3.5" />
      </button>
    </div>
  );
}
