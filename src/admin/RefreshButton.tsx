import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { RefreshIcon } from "../components/icons.tsx";

const isConsole = (key: readonly unknown[]) => key[0] === "admin" || key[0] === "auth";

function since(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 5 ? "just now" : s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`;
}

/** Top-bar button: reloads every console panel on screen and shows when data was last fetched. */
export function RefreshButton() {
  const qc = useQueryClient();
  const fetching = useIsFetching({ predicate: (q) => isConsole(q.queryKey) }) > 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);
  // Newest fetch among the console queries currently shown on this page.
  const updated = Math.max(
    0,
    ...qc.getQueryCache().findAll({ predicate: (q) => q.queryKey[0] === "admin" && q.getObserversCount() > 0 }).map((q) => q.state.dataUpdatedAt),
  );

  return (
    <button
      onClick={() => {
        void qc.refetchQueries({ predicate: (q) => isConsole(q.queryKey), type: "active" });
        setNow(Date.now());
      }}
      disabled={fetching}
      title="Refresh data on this page"
      aria-label="Refresh data"
      className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-muted transition hover:border-muted/60 hover:text-ink disabled:opacity-70"
    >
      <RefreshIcon className={`size-3.5 ${fetching ? "animate-spin" : ""}`} />
      <span className="hidden sm:inline">{fetching ? "Refreshing…" : updated ? `Updated ${since(updated, now)}` : "Refresh"}</span>
    </button>
  );
}
