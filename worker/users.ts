import { Hono } from "hono";
import { signupsOpen } from "./auth";
import { randomToken, sha256Hex } from "./crypto";
import type { AppEnv } from "./types";

/** Admin-only: friend accounts and invite links. */
export const users = new Hono<AppEnv>();

const INVITE_DAYS = 7;

users.get("/users", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.username, u.display_name, u.role, u.created_at,
            (SELECT COUNT(*) FROM play_history WHERE user_id = u.id) AS plays,
            (SELECT MAX(played_at) FROM play_history WHERE user_id = u.id) AS last_played
       FROM users u ORDER BY u.role = 'admin' DESC, u.created_at`,
  ).all();
  return c.json(results);
});

users.delete("/users/:id{[0-9]+}", async (c) => {
  const id = Number(c.req.param("id"));
  if (id === c.get("user").id) return c.json({ error: "You can't remove your own account" }, 400);
  // Their playlists, likes, history and sessions go with them (ON DELETE CASCADE).
  const res = await c.env.DB.prepare("DELETE FROM users WHERE id = ? AND role <> 'admin'").bind(id).run();
  if (!res.meta.changes) return c.json({ error: "Account not found" }, 404);
  return c.json({ ok: true });
});

users.get("/invites", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT i.id, i.note, i.created_at, i.expires_at, i.used_at, u.username AS used_by
       FROM invites i LEFT JOIN users u ON u.id = i.used_by
      ORDER BY i.created_at DESC LIMIT 50`,
  ).all();
  return c.json(results);
});

users.post("/invites", async (c) => {
  const { note } = await c.req.json<{ note?: string }>();
  const token = randomToken();
  const row = await c.env.DB.prepare(
    "INSERT INTO invites (token_hash, note, created_by, expires_at) VALUES (?, ?, ?, unixepoch() + ?) RETURNING id, expires_at",
  )
    .bind(await sha256Hex(token), (note ?? "").trim().slice(0, 60) || null, c.get("user").id, INVITE_DAYS * 86400)
    .first<{ id: number; expires_at: number }>();
  // The token is only ever returned here; the database keeps just its hash.
  return c.json({ id: row!.id, token, expires_at: row!.expires_at }, 201);
});

users.delete("/invites/:id{[0-9]+}", async (c) => {
  await c.env.DB.prepare("DELETE FROM invites WHERE id = ? AND used_at IS NULL").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

// ---- App settings ---------------------------------------------------------------

users.get("/settings", async (c) => c.json({ signupsOpen: await signupsOpen(c.env.DB) }));

users.put("/settings", async (c) => {
  const body = await c.req.json<{ signupsOpen?: boolean }>();
  if (typeof body.signupsOpen === "boolean") {
    await c.env.DB.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('signups_open', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    )
      .bind(body.signupsOpen ? "1" : "0")
      .run();
  }
  return c.json({ signupsOpen: await signupsOpen(c.env.DB) });
});
