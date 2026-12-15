import { useState } from "react";
import { useUser } from "../lib/auth.tsx";
import { useChangePassword, useUpdateAccount } from "../lib/social.ts";
import { CheckIcon, MoonIcon, PlayIcon, SunIcon } from "../components/icons.tsx";
import { ACCENTS, setAccent, setTheme, useAccent, useTheme } from "../lib/theme.ts";
import { openEq, useEq } from "../player/eq.ts";
import { toggleAutoplay } from "../player/engine.ts";
import { usePlayer } from "../player/store.ts";

/** `admin`: the admin console version (no equalizer: the admin account doesn't listen). */
export function SettingsPage({ admin = false }: { admin?: boolean }) {
  const user = useUser();
  const update = useUpdateAccount();
  const changePw = useChangePassword();
  const eq = useEq();
  const [name, setName] = useState(user?.display_name ?? "");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  return (
    <div className={admin ? "[&>form:first-child]:mt-0" : "max-w-xl px-4 pt-6 md:pt-8 pb-10 md:px-8"}>
      {!admin && <h1 className="text-2xl font-bold md:text-3xl">Settings</h1>}

      {/* The console has its own fixed theme. */}
      {!admin && <Appearance />}

      <form
        className="mt-8 rounded-lg bg-elevated/60 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(name);
        }}
      >
        <h2 className="font-bold">Profile</h2>
        <p className="mt-1 text-xs text-muted">Signed in as @{user?.username} · {user?.role === "admin" ? "Administrator" : "Listener"}</p>
        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-semibold text-muted">Display name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} className="input" />
        </label>
        {update.error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{update.error.message}</p>}
        <button disabled={update.isPending || !name.trim() || name === user?.display_name} className="mt-4 rounded-full bg-ink px-5 py-2 text-sm font-bold text-page disabled:opacity-40">
          Save
        </button>
      </form>

      {!admin && <AutoplaySetting />}

      {!admin && (
      <section className="mt-6 flex items-center justify-between gap-4 rounded-lg bg-elevated/60 p-5">
        <div>
          <h2 className="font-bold">Equalizer</h2>
          <p className="mt-1 text-xs text-muted">Currently {eq.enabled ? `on (${eq.preset})` : "off"}. Saved per device.</p>
        </div>
        <button type="button" onClick={() => openEq(true)} className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold hover:border-ink/40">Open</button>
      </section>
      )}

      <form
        className="mt-6 rounded-lg bg-elevated/60 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          setPwError(null);
          if (password !== confirm) return setPwError("New passwords don't match");
          changePw.mutate({ current, password }, { onSuccess: () => { setCurrent(""); setPassword(""); setConfirm(""); } });
        }}
      >
        <h2 className="font-bold">Change password</h2>
        <p className="mt-1 text-xs text-muted">You'll stay signed in here; other devices will be signed out.</p>
        <div className="mt-4 space-y-3">
          <PwField label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
          <PwField label="New password" value={password} onChange={setPassword} autoComplete="new-password" />
          <PwField label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        </div>
        {(pwError || changePw.error) && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{pwError ?? changePw.error?.message}</p>}
        <button disabled={changePw.isPending || !current || !password} className="mt-4 rounded-full bg-ink px-5 py-2 text-sm font-bold text-page disabled:opacity-40">
          {changePw.isPending ? "Saving…" : "Change password"}
        </button>
      </form>
    </div>
  );
}

function PwField({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      <input type="password" value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} className="input" />
    </label>
  );
}

function Appearance() {
  const theme = useTheme((s) => s.theme);
  const accent = useAccent((s) => s.accent);
  const current = ACCENTS.find((a) => a.id === accent)!;

  return (
    <section className="card mt-8 rounded-2xl p-5" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" className="font-bold">Appearance</h2>
      <p className="mt-1 text-xs text-muted">Saved on this device.</p>

      <div className="mt-5 text-xs font-semibold text-muted">Theme</div>
      <div className="mt-2 inline-flex rounded-full border border-line p-1" role="radiogroup" aria-label="Theme">
        {([
          ["light", "Daylight", SunIcon],
          ["dark", "After Hours", MoonIcon],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            role="radio"
            aria-checked={theme === id}
            onClick={() => setTheme(id)}
            className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${theme === id ? "bg-ink text-page" : "text-muted hover:text-ink"}`}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      <div className="mt-6 flex items-baseline justify-between">
        <span className="text-xs font-semibold text-muted">Accent colour</span>
        <span className="text-xs font-semibold text-accent-ink">{current.name}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-3" role="radiogroup" aria-label="Accent colour">
        {ACCENTS.map((a) => (
          <button
            key={a.id}
            role="radio"
            aria-checked={accent === a.id}
            aria-label={a.name}
            title={a.name}
            onClick={() => setAccent(a.id)}
            className={`grid size-11 place-items-center rounded-full transition-transform hover:scale-110 ${
              accent === a.id ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""
            }`}
            style={{ background: a.color }}
          >
            {accent === a.id && <CheckIcon className="size-5 text-[#1f1622]" />}
          </button>
        ))}
      </div>

      {/* Live preview of where the accent shows up */}
      <div className="mt-6 flex items-center gap-4 rounded-2xl border border-line bg-page p-4" aria-hidden="true">
        <span className="grooves grid size-14 shrink-0 place-items-center">
          <span className="size-5 rounded-full bg-accent" />
        </span>
        <span className="play-btn grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
          <PlayIcon className="size-5" />
        </span>
        <span className="flex h-10 min-w-0 flex-1 items-center gap-[3px]">
          {PREVIEW_WAVE.map((h, i) => (
            <span
              key={i}
              className="flex-1 rounded-full"
              style={{
                height: `${h}%`,
                background: i < 14 ? `color-mix(in oklab, var(--a-strong), var(--a-soft) ${Math.round((i / 13) * 100)}%)` : "var(--c-wave-off)",
              }}
            />
          ))}
        </span>
        <span className="hidden rounded-full bg-accent-tint px-2.5 py-0.5 text-xs font-semibold text-accent-ink sm:inline">On repeat</span>
      </div>
    </section>
  );
}

const PREVIEW_WAVE = [40, 62, 78, 55, 90, 70, 84, 60, 95, 72, 58, 80, 66, 88, 52, 74, 92, 64, 50, 76, 86, 58, 44, 68];

function AutoplaySetting() {
  const on = usePlayer((s) => s.autoplay);
  return (
    <section className="mt-6 flex items-center justify-between gap-4 rounded-lg bg-elevated/60 p-5">
      <div>
        <h2 className="font-bold">Autoplay</h2>
        <p className="mt-1 text-xs text-muted">When your album, playlist or queue ends, keep playing similar songs from the library. Saved per device.</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Autoplay"
        onClick={toggleAutoplay}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-line"}`}
      >
        <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
      </button>
    </section>
  );
}
