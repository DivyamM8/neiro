import { CheckIcon } from "../components/icons.tsx";
import type { AuditEvent } from "./data.ts";
import { actionLabel, actionTone } from "./actions.ts";
import { ago } from "./data.ts";

/** Dark console panel. */
export function Panel({ title, sub, action, children, className = "", pad = true }: { title?: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`rounded-xl border border-line bg-surface ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="truncate text-[13px] font-semibold tracking-wide text-ink uppercase">{title}</h2>}
            {sub && <p className="truncate text-xs text-muted">{sub}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Dot({ tone }: { tone: "ok" | "warn" | "bad" | "off" }) {
  const c = tone === "ok" ? "bg-[#3fb950]" : tone === "warn" ? "bg-[#d29922]" : tone === "bad" ? "bg-[#f85149]" : "bg-muted/50";
  return <span className={`inline-block size-2 shrink-0 rounded-full ${c} ${tone === "ok" ? "shadow-[0_0_0_3px_rgb(63_185_80/0.15)]" : ""}`} aria-hidden="true" />;
}

export function Badge({ tone = "off", children }: { tone?: "ok" | "warn" | "bad" | "off" | "accent"; children: React.ReactNode }) {
  const cls = {
    ok: "border-[#3fb950]/30 bg-[#3fb950]/10 status-ok",
    warn: "border-[#d29922]/30 bg-[#d29922]/10 status-warn",
    bad: "border-[#f85149]/30 bg-[#f85149]/10 status-bad",
    off: "border-line bg-hover text-muted",
    accent: "border-accent/30 bg-accent-tint text-accent-ink",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${cls}`}>{children}</span>;
}

export function Btn({ children, tone = "default", ...props }: { tone?: "default" | "primary" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const cls = {
    default: "border-line bg-elevated text-ink hover:border-muted/60",
    primary: "border-transparent bg-accent text-on-accent hover:brightness-110",
    danger: "border-[#f85149]/40 bg-transparent status-bad hover:bg-[#f85149]/10",
  }[tone];
  return (
    <button {...props} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition disabled:opacity-40 ${cls} ${props.className ?? ""}`}>
      {children}
    </button>
  );
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? "bg-accent" : "bg-line"}`}
    >
      <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function Checkbox({ checked, onChange, label, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: string; indeterminate?: boolean }) {
  return (
    <button
      role="checkbox"
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`grid size-4 shrink-0 place-items-center rounded border transition-colors ${checked || indeterminate ? "border-accent bg-accent text-on-accent" : "border-muted/50 hover:border-ink"}`}
    >
      {checked && <CheckIcon className="size-3" />}
      {!checked && indeterminate && <span className="h-0.5 w-2 rounded bg-on-accent" />}
    </button>
  );
}

/** Sticky bar that appears when rows are selected. */
export function BulkBar({ count, onClear, children }: { count: number; onClear: () => void; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-elevated px-3 py-2 shadow-[0_10px_30px_rgb(0_0_0/0.4)]">
      <span className="console-mono text-sm font-semibold text-accent-ink">{count} selected</span>
      <span className="mx-1 h-4 w-px bg-line" />
      {children}
      <button onClick={onClear} className="ml-auto text-xs text-muted hover:text-ink">Clear</button>
    </div>
  );
}

/** Table shell with dense rows. */
export function Table({ children, minWidth = 900 }: { children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-left text-[13px]" style={{ minWidth }}>{children}</table>
    </div>
  );
}
export const th = "px-3 py-2.5 text-[11px] font-semibold tracking-wider text-muted uppercase whitespace-nowrap";
export const td = "px-3 py-2 whitespace-nowrap";
export const tr = "border-t border-line/70 hover:bg-hover/60";

// ---- Activity feed --------------------------------------------------------------

export function EventRow({ e, compact }: { e: AuditEvent; compact?: boolean }) {
  return (
    <li className="flex items-start gap-3 px-4 py-2 text-[13px]">
      <span className="console-mono w-16 shrink-0 pt-0.5 text-[11px] text-muted" title={new Date(e.at * 1000).toLocaleString()}>{ago(e.at).replace(" ago", "")}</span>
      <span className="pt-1"><Dot tone={(() => { const t = actionTone(e.action); return t === "accent" ? "ok" : t; })()} /></span>
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{e.actor_name ?? (e.action === "auth.login_failed" ? "Someone" : "System")}</span>{" "}
        <span className="text-muted">{actionLabel(e.action)}</span>
        {e.detail && <span className={`text-ink ${compact ? "" : ""}`}> {e.detail}</span>}
      </span>
      {!compact && e.ip && <span className="console-mono shrink-0 text-[11px] text-muted">{e.ip}</span>}
    </li>
  );
}
