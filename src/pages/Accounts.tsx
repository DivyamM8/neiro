import { useState } from "react";
import { CheckIcon, PlusIcon, TrashIcon } from "../components/icons.tsx";
import { useUser } from "../lib/auth.tsx";
import { useAccounts, useAppSettings, useCreateInvite, useInvites, useRemoveAccount, useRevokeInvite, useSetSignups } from "../lib/social.ts";
import { toast } from "../lib/toast.ts";

const date = (ts: number) => new Date(ts * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const ago = (ts: number | null) => {
  if (!ts) return "Never";
  const d = Math.floor((Date.now() / 1000 - ts) / 86400);
  return d <= 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`;
};

export function AccountsPage() {
  return (
    <div className="max-w-3xl px-4 pt-6 md:pt-8 pb-10 md:px-8">
      <h1 className="text-2xl font-bold md:text-3xl">Accounts</h1>
      <p className="mt-1 text-sm text-muted">Everyone shares one library and can upload to it; playlists, likes and history are personal. Members can edit or delete only the songs they uploaded.</p>
      <SignupSwitch />
      <Invites />
      <Users />
    </div>
  );
}

export function Invites({ className = "mt-8 rounded-lg bg-elevated/60 p-5" }: { className?: string }) {
  const { data: invites } = useInvites();
  const create = useCreateInvite();
  const revoke = useRevokeInvite();
  const [note, setNote] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now] = useState(() => Date.now() / 1000);
  const pending = invites?.filter((i) => !i.used_at && i.expires_at > now) ?? [];

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Couldn't copy, select the link and copy it manually");
    }
  };

  return (
    <section className={className}>
      <h2 className="font-bold">Invite a friend</h2>
      <p className="mt-1 text-xs text-muted">Each link works once and expires after 7 days. Send it privately (WhatsApp, Signal…).</p>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(note, {
            onSuccess: (r) => {
              const url = `${location.origin}/invite/${r.token}`;
              setLink(url);
              setNote("");
              void copy(url);
            },
          });
        }}
      >
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who is it for? (optional)" maxLength={60} className="input flex-1" />
        <button disabled={create.isPending} className="flex items-center justify-center gap-2 rounded-full bg-accent px-5 py-2 text-sm font-bold text-on-accent hover:bg-accent-strong disabled:opacity-50">
          <PlusIcon className="size-4" /> Create invite link
        </button>
      </form>

      {link && (
        <div className="mt-4 rounded-md border border-accent/40 bg-accent/10 p-3">
          <div className="text-xs font-semibold text-accent">New invite link: copy it now, it won't be shown again</div>
          <div className="mt-2 flex items-center gap-2">
            <input readOnly value={link} onFocus={(e) => e.target.select()} className="input flex-1 font-mono text-xs" />
            <button onClick={() => copy(link)} className="flex shrink-0 items-center gap-1 rounded-full bg-ink px-4 py-2 text-xs font-bold text-page">
              {copied ? <><CheckIcon className="size-4" /> Copied</> : "Copy"}
            </button>
          </div>
        </div>
      )}

      {pending.length > 0 && (
        <>
          <h3 className="mt-6 text-xs font-semibold tracking-wide text-muted uppercase">Waiting to be used</h3>
          <ul className="mt-2 divide-y divide-line">
            {pending.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <div className="font-medium">{i.note || "Invite"}</div>
                  <div className="text-xs text-muted">Created {date(i.created_at)} · expires {date(i.expires_at)}</div>
                </div>
                <button onClick={() => revoke.mutate(i.id)} className="rounded-full px-3 py-1 text-xs font-semibold text-muted hover:bg-hover hover:text-ink">Revoke</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Users() {
  const { data: users, error } = useAccounts();
  const me = useUser();
  const remove = useRemoveAccount();

  return (
    <section className="mt-6 rounded-lg bg-elevated/60 p-5">
      <h2 className="font-bold">People with access</h2>
      {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error.message}</p>}
      <ul className="mt-3 divide-y divide-line">
        {users?.map((u) => (
          <li key={u.id} className="flex items-center gap-3 py-3">
            <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold text-on-accent ${u.role === "admin" ? "bg-accent" : "bg-sky-300"}`}>
              {u.display_name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">
                {u.display_name} <span className="text-muted">@{u.username}</span>
                {u.id === me?.id && <span className="ml-2 rounded bg-hover px-1.5 py-0.5 text-[10px] font-semibold text-muted">YOU</span>}
              </div>
              <div className="text-xs text-muted">
                {u.role === "admin" ? "Administrator" : "Listener"} · joined {date(u.created_at)} · {u.plays} plays · last listened {ago(u.last_played)}
              </div>
            </div>
            {u.role !== "admin" && (
              <button
                onClick={() => confirm(`Remove ${u.display_name}? Their playlists, likes and history are deleted and they're signed out immediately.`) && remove.mutate(u.id)}
                className="rounded-full p-2 text-muted hover:bg-hover hover:text-red-600 dark:text-red-400"
                title="Remove account"
                aria-label={`Remove ${u.display_name}`}
              >
                <TrashIcon className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SignupSwitch() {
  const { data } = useAppSettings();
  const set = useSetSignups();
  const open = data?.signupsOpen ?? true;
  const link = `${location.origin}/signup`;
  return (
    <section className="card mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
      <div className="min-w-0">
        <h2 className="font-bold">Allow new sign-ups</h2>
        <p className="mt-1 text-xs text-muted">
          {open ? (
            <>Anyone with the link can create an account: <span className="font-mono text-ink">{link}</span> (max 5 new accounts per day from one network).</>
          ) : (
            "Closed. Only invite links can create new accounts."
          )}
        </p>
      </div>
      <button
        role="switch"
        aria-checked={open}
        aria-label="Allow new sign-ups"
        disabled={!data || set.isPending}
        onClick={() => set.mutate(!open)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${open ? "bg-accent" : "bg-line"}`}
      >
        <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${open ? "left-6" : "left-1"}`} />
      </button>
    </section>
  );
}
