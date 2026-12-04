import { useState } from "react";
import { Invites } from "../pages/Accounts.tsx";
import type { SiteSettings } from "./data.ts";
import { useSaveSettings, useSiteSettings } from "./data.ts";
import { Seg } from "./Songs.tsx";
import { Badge, Btn, PageHeader, Panel, Toggle } from "./ui.tsx";

function Row({ title, desc, children }: { title: string; desc: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line/70 py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        <div className="mt-0.5 text-xs text-muted">{desc}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const input = "rounded-lg border border-line bg-page px-3 py-2 text-[13px] text-ink outline-none focus:border-accent";

export function AdminControls() {
  const { data } = useSiteSettings();
  const save = useSaveSettings();
  const [edits, setEdits] = useState<Partial<SiteSettings>>({});
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const draft = { ...data, ...edits };

  const flip = (k: keyof SiteSettings) => (v: boolean) => save.mutate({ [k]: v });
  const dirty = (["maintenanceMessage", "announcement", "announcementLevel", "maxUploadMb", "storageLimitGb"] as const).some((k) => draft[k] !== data[k]);
  const set = <K extends keyof SiteSettings>(k: K, v: SiteSettings[K]) => setEdits({ ...edits, [k]: v });

  return (
    <>
      <PageHeader
        title="Site controls"
        sub="Changes apply to everyone within a few seconds."
        actions={dirty && <><Btn onClick={() => setEdits({})}>Discard</Btn><Btn tone="primary" disabled={save.isPending} onClick={() => save.mutate(edits, { onSuccess: () => setEdits({}) })}>Save changes</Btn></>}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Availability">
          <Row title="Maintenance mode" desc="Members see a maintenance screen and can't play or upload. You keep full access.">
            <div className="flex items-center gap-2">{data.maintenance && <Badge tone="warn">ON</Badge>}<Toggle on={data.maintenance} onChange={flip("maintenance")} label="Maintenance mode" /></div>
          </Row>
          <div className="pb-4">
            <label className="text-[11px] font-semibold tracking-wider text-muted uppercase" htmlFor="mm">Maintenance message</label>
            <input id="mm" maxLength={280} value={draft.maintenanceMessage} onChange={(e) => set("maintenanceMessage", e.target.value)} placeholder="neiro is getting an update. Back soon." className={`${input} mt-1 w-full`} />
          </div>
          <Row title="Allow new sign-ups" desc={data.signupsOpen ? <>Anyone can register at <span className="console-mono text-ink">{location.origin}/signup</span> (5 per network per day).</> : "Closed. Only invite links can create accounts."}>
            <Toggle on={data.signupsOpen} onChange={flip("signupsOpen")} label="Allow new sign-ups" />
          </Row>
          <Row title="Member uploads" desc="When off, only you can add songs to the library.">
            <Toggle on={data.uploadsOpen} onChange={flip("uploadsOpen")} label="Member uploads" />
          </Row>
          <Row title="Online lyrics lookup" desc="Lets the library fetch lyrics from lrclib.net. Turn off to stop all outside requests.">
            <Toggle on={data.lyricsLookup} onChange={flip("lyricsLookup")} label="Online lyrics lookup" />
          </Row>
        </Panel>

        <Panel title="Announcement banner">
          <p className="mb-3 text-xs text-muted">Shown at the top of every member's screen until they dismiss it. Leave empty to hide.</p>
          <textarea maxLength={280} rows={3} value={draft.announcement} onChange={(e) => set("announcement", e.target.value)} placeholder="New songs added this week!" className={`${input} w-full resize-none`} aria-label="Announcement text" />
          <div className="mt-3 flex items-center justify-between gap-3">
            <Seg value={draft.announcementLevel} onChange={(v) => set("announcementLevel", v)} options={[["info", "Info"], ["warning", "Warning"]]} />
            <span className="console-mono text-[11px] text-muted">{draft.announcement.length}/280</span>
          </div>
          <div className="mt-4 text-[11px] font-semibold tracking-wider text-muted uppercase">Preview</div>
          {draft.announcement.trim() ? (
            <div className={`mt-1 rounded-lg border px-3 py-2 text-[13px] ${draft.announcementLevel === "warning" ? "border-[#d29922]/40 bg-[#d29922]/10 status-warn" : "border-accent/30 bg-accent-tint text-accent-ink"}`}>{draft.announcement}</div>
          ) : (
            <p className="mt-1 text-xs text-muted">No banner.</p>
          )}
        </Panel>

        <Panel title="Limits">
          <Row title="Max upload size" desc="Per file, in MB. Cloudflare's free plan caps request bodies at 100 MB.">
            <div className="flex items-center gap-2"><input type="number" min={1} max={100} value={draft.maxUploadMb} onChange={(e) => set("maxUploadMb", Number(e.target.value))} className={`${input} w-24 text-right`} aria-label="Max upload MB" /><span className="text-xs text-muted">MB</span></div>
          </Row>
          <Row title="Storage limit" desc={<>Uploads stop when the library reaches this size. R2's free tier includes 10 GB.{draft.storageLimitGb > 10 && <span className="status-warn"> Above 10 GB you'll be billed for extra storage.</span>}</>}>
            <div className="flex items-center gap-2"><input type="number" min={0.1} max={1000} step={0.1} value={draft.storageLimitGb} onChange={(e) => set("storageLimitGb", Number(e.target.value))} className={`${input} w-24 text-right`} aria-label="Storage limit GB" /><span className="text-xs text-muted">GB</span></div>
          </Row>
        </Panel>

        <Panel>
          <Invites className="" />
        </Panel>
      </div>
    </>
  );
}
