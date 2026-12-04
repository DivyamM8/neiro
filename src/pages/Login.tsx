import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../lib/api.ts";
import { Wordmark } from "../components/Wordmark.tsx";
import { useAuth, useLogin } from "../lib/auth.tsx";

type Mode = "login" | "setup" | "register" | "signup" | "reset";

const COPY: Record<Mode, { title: string; subtitle: string; button: string }> = {
  login: { title: "Welcome back", subtitle: "Your records are waiting.", button: "Log in" },
  setup: { title: "Welcome! Let's set up", subtitle: "Create the administrator account. You can invite friends later.", button: "Create account" },
  register: { title: "You're invited", subtitle: "Create your account to start listening.", button: "Create account" },
  reset: { title: "Choose a new password", subtitle: "Your admin sent you this link. It works once.", button: "Save password" },
  signup: { title: "Join neiro", subtitle: "Create your account to listen, upload and make playlists.", button: "Create account" },
};

export function Login({ mode, token }: { mode: Mode; token?: string }) {
  const login = useLogin(mode);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const status = useAuth().data;
  const navigate = useNavigate();
  const creating = mode !== "login";
  const copy = COPY[mode];

  // Reset links: check the link and show whose account it is.
  const reset = useQuery({
    queryKey: ["reset", token],
    queryFn: () => api<{ ok: true; username: string }>(`/auth/reset/${token}`),
    enabled: mode === "reset",
    retry: false,
  });

  // Invite links: check the link is still valid before showing the form.
  const invite = useQuery({
    queryKey: ["invite", token],
    queryFn: () => api<{ ok: true; note: string | null }>(`/auth/invite/${token}`),
    enabled: mode === "register",
    retry: false,
  });

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-clip bg-page p-4">
      {/* A big record peeking in from the corner */}
      <div className="grooves spin pointer-events-none absolute -right-40 -bottom-40 grid size-[520px] place-items-center opacity-90 max-md:hidden" aria-hidden="true">
        <span className="size-40 rounded-full bg-accent" />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setLocalError(null);
          if (creating && password !== confirm) return setLocalError("Passwords don't match");
          login.mutate({ username, password, displayName, token }, {
            // Leave the invite / sign-up URL once the account exists.
            onSuccess: () => (mode === "register" || mode === "signup" || mode === "reset") && navigate("/", { replace: true }),
          });
        }}
        className="card page-enter relative w-full max-w-sm rounded-3xl p-8"
      >
        <div className="flex justify-center"><Wordmark size="lg" /></div>
        <h1 className="mt-5 text-center text-[26px] font-bold tracking-[-0.03em]">{copy.title}</h1>
        <p className="mt-2 text-center text-sm text-muted">{copy.subtitle}</p>

        {mode === "register" && invite.isPending && <p className="mt-8 text-center text-sm text-muted">Checking your invite…</p>}
        {mode === "reset" && reset.isPending && <p className="mt-8 text-center text-sm text-muted">Checking your link…</p>}
        {mode === "reset" && reset.isError ? (
          <div className="mt-8 text-center">
            <p className="text-sm text-red-600 dark:text-red-400">{reset.error.message}</p>
            <p className="mt-2 text-xs text-muted">Ask the admin for a new reset link.</p>
            <Link to="/" className="mt-6 inline-block text-sm font-semibold text-accent-ink hover:underline">Go to login</Link>
          </div>
        ) : mode === "reset" && reset.isSuccess ? (
          <>
            <div className="mt-7 space-y-4">
              <div className="rounded-xl bg-hover px-3 py-2.5 text-sm">Account: <span className="font-semibold">@{reset.data.username}</span></div>
              <Field label="New password" type="password" value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
              <Field label="Confirm new password" type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            </div>
            {(localError || login.error) && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{localError ?? login.error?.message}</p>}
            <button disabled={login.isPending || !password} className="play-btn mt-6 w-full rounded-full bg-accent py-3 font-display text-[15px] font-bold text-on-accent disabled:opacity-50">
              {login.isPending ? "Please wait…" : copy.button}
            </button>
            <p className="mt-4 text-center text-xs text-muted">At least 8 characters. You'll be signed out on other devices.</p>
          </>
        ) : null}
        {mode === "register" && invite.isError ? (
          <div className="mt-8 text-center">
            <p className="text-sm text-red-600 dark:text-red-400">{invite.error.message}</p>
            <p className="mt-2 text-xs text-muted">Ask whoever invited you for a new link.</p>
            <a href="/" className="mt-6 inline-block text-sm font-semibold text-ink hover:underline">Go to login</a>
          </div>
        ) : mode === "signup" && status && !status.signupsOpen ? (
          <div className="mt-8 text-center">
            <p className="text-sm text-muted">New sign-ups are closed right now. Ask the admin for an invite link.</p>
            <Link to="/" className="mt-6 inline-block text-sm font-semibold text-accent-ink hover:underline">Go to login</Link>
          </div>
        ) : mode !== "reset" && (mode !== "register" || invite.isSuccess) && (
          <>
            <div className="mt-7 space-y-4">
              <Field label="Username" value={username} onChange={setUsername} autoComplete="username" autoFocus autoCapitalize="none" />
              {creating && <Field label="Display name" value={displayName} onChange={setDisplayName} placeholder="Optional" autoComplete="name" />}
              <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete={creating ? "new-password" : "current-password"} />
              {creating && <Field label="Confirm password" type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" />}
            </div>

            {(localError || login.error) && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{localError ?? login.error?.message}</p>}

            <button
              disabled={login.isPending || !username || !password}
              className="play-btn mt-6 w-full rounded-full bg-accent py-3 font-display text-[15px] font-bold text-on-accent transition hover:scale-[1.02] disabled:opacity-50 disabled:hover:scale-100"
            >
              {login.isPending ? "Please wait…" : copy.button}
            </button>
            {creating && <p className="mt-4 text-center text-xs text-muted">Password: at least 8 characters.</p>}
            {(mode === "register" || mode === "signup") && (
              <p className="mt-4 text-center text-sm text-muted">Already have an account? <Link to="/" className="font-semibold text-accent-ink hover:underline">Log in</Link></p>
            )}
            {mode === "login" && status?.signupsOpen && (
              <p className="mt-5 text-center text-sm text-muted">New here? <Link to="/signup" className="font-semibold text-accent-ink hover:underline">Create an account</Link></p>
            )}
            {mode === "login" && status?.adminMissing && (
              <p className="mt-5 rounded-xl bg-butter/60 px-3 py-2 text-center text-xs text-butter-ink dark:bg-surface dark:text-muted">
                The admin account isn't configured yet. Add the ADMIN_USERNAME and ADMIN_PASSWORD secrets in Cloudflare.
              </p>
            )}
          </>
        )}
      </form>
    </div>
  );
}

function Field({ label, onChange, ...props }: { label: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-muted">{label}</span>
      <input {...props} onChange={(e) => onChange(e.target.value)} className="input py-2.5" />
    </label>
  );
}
