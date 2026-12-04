import type { Context } from "hono";
import type { AppEnv } from "./types";

type Actor = { id: number; name: string } | null;

/**
 * Records an event in the admin activity log. Never throws: logging must not break the action.
 * `actor` defaults to the logged-in user.
 */
export async function audit(
  c: Context<AppEnv>,
  action: string,
  target?: { type: string; id?: string | number | null; detail?: string | null },
  actor?: Actor,
) {
  try {
    const user = actor === undefined ? (c.get("user") ?? null) : actor;
    const who = user ? { id: user.id, name: "display_name" in user ? (user as { display_name: string }).display_name : user.name } : null;
    await c.env.DB.prepare(
      "INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(who?.id ?? null, who?.name ?? null, action, target?.type ?? null, target?.id != null ? String(target.id) : null, target?.detail?.slice(0, 300) ?? null, c.req.header("cf-connecting-ip") ?? null)
      .run();
    // Keep about six months of history.
    if (Math.random() < 0.02) await c.env.DB.prepare("DELETE FROM audit_log WHERE at < unixepoch() - 180 * 86400").run();
  } catch (err) {
    console.error("audit failed", err);
  }
}
