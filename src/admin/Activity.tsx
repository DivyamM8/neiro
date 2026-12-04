import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { SearchIcon } from "../components/icons.tsx";
import { fetchAudit, useMembers } from "./data.ts";
import { Seg } from "./Songs.tsx";
import { Btn, EventRow, PageHeader, Panel } from "./ui.tsx";

type Type = "" | "auth" | "song" | "playlist" | "admin" | "account";

export function AdminActivity() {
  const [params] = useSearchParams();
  const [type, setType] = useState<Type>("");
  const [actor, setActor] = useState<number | null>(Number(params.get("user")) || null);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const { data: members } = useMembers();

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const log = useInfiniteQuery({
    queryKey: ["admin", "audit", type, actor, q],
    queryFn: ({ pageParam }) => fetchAudit({ type, actor, q, before: pageParam }),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next,
    refetchInterval: 20_000,
  });
  const events = log.data?.pages.flatMap((p) => p.events) ?? [];

  return (
    <>
      <PageHeader title="Activity log" sub="Every sign-up, login, upload, edit, deletion and admin action. Kept for 180 days." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Seg value={type} onChange={setType} options={[["", "All"], ["auth", "Auth"], ["song", "Songs"], ["playlist", "Playlists"], ["account", "Account"], ["admin", "Admin"]]} />
        <select value={actor ?? ""} onChange={(e) => setActor(Number(e.target.value) || null)} className="rounded-lg border border-line bg-surface px-2 py-2 text-[13px]" aria-label="User">
          <option value="">Everyone</option>
          {(members ?? []).map((m) => <option key={m.id} value={m.id}>{m.display_name} (@{m.username})</option>)}
        </select>
        <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-muted focus-within:border-accent">
          <SearchIcon className="size-4" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search details, names, actions…" aria-label="Search activity" className="w-full bg-transparent text-ink outline-none" />
        </label>
      </div>
      <Panel pad={false} title={`${events.length}${log.hasNextPage ? "+" : ""} events`} sub="Newest first · refreshes every 20 s">
        {log.isPending && <p className="p-4 text-sm text-muted">Loading…</p>}
        {log.error && <p className="p-4 text-sm status-bad">{log.error.message}</p>}
        {!log.isPending && events.length === 0 && <p className="p-4 text-sm text-muted">No events match.</p>}
        <ul className="divide-y divide-line/60 py-1">{events.map((e) => <EventRow key={e.id} e={e} />)}</ul>
        {log.hasNextPage && (
          <div className="border-t border-line p-3 text-center">
            <Btn onClick={() => log.fetchNextPage()} disabled={log.isFetchingNextPage}>{log.isFetchingNextPage ? "Loading…" : "Load older"}</Btn>
          </div>
        )}
      </Panel>
    </>
  );
}
