import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { audit } from "./audit";
import { hashPassword, randomToken, sha256Hex, verifyPassword } from "./crypto";
import { getSettings } from "./settings";
import type { AppEnv, User } from "./types";

// On HTTPS the "__Host-" prefix makes browsers refuse the cookie unless it is Secure, host-only and Path=/.
const cookieName = (c: Context<AppEnv>) => (new URL(c.req.url).protocol === "https:" ? "__Host-sid" : "sid");
const isLocal = (c: Context<AppEnv>) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(c.req.url).hostname);
const SESSION_DAYS = 30;

async function createSession(c: Context<AppEnv>, userId: number) {
  const token = randomToken();
  const expires = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  // Only a hash of the token is stored, so a leaked DB can't be used to log in.
  await c.env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at, last_seen, ip, user_agent) VALUES (?, ?, ?, unixepoch(), ?, ?)")
    .bind(await sha256Hex(token), userId, expires, c.req.header("cf-connecting-ip") ?? null, (c.req.header("user-agent") ?? "").slice(0, 200) || null)
    .run();
  setCookie(c, cookieName(c), token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

async function currentUser(c: Context<AppEnv>): Promise<User | null> {
  const token = getCookie(c, cookieName(c));
  if (!token) return null;
  const id = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.username, u.display_name, u.role, s.last_seen
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > unixepoch() AND u.suspended_at IS NULL`,
  )
    .bind(id)
    .first<User & { last_seen: number | null }>();
  if (!row) return null;
  // "Last seen" for the console's sessions view, refreshed at most every 5 minutes.
  if (!row.last_seen || row.last_seen < Date.now() / 1000 - 300) {
    // Written in the background so the request doesn't wait for it.
    const write = c.env.DB.prepare("UPDATE sessions SET last_seen = unixepoch() WHERE id = ?").bind(id).run();
    try {
      c.executionCtx.waitUntil(write);
    } catch {
      await write;
    }
  }
  const { last_seen: _ls, ...user } = row;
  return user;
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "Not logged in" }, 401);
  c.set("user", user);
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("user")?.role !== "admin") return c.json({ error: "Admin only" }, 403);
  await next();
};

function validCredentials(body: { username?: unknown; password?: unknown }) {
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  return { username, password };
}

/** Returns an error message, or null if the new account details are acceptable. */
function checkNewAccount(username: string, password: string) {
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) return "Username: 3–32 letters, numbers, _ . -";
  if (password.length < 8) return "Password must be at least 8 characters";
  if (password.length > 200) return "Password is too long";
  return null;
}

// ---- Login throttling -------------------------------------------------------
const WINDOW = 15 * 60; // seconds
const MAX_PER_USER = 10;
const MAX_PER_IP = 30;

const clientIp = (c: Context<AppEnv>) => c.req.header("cf-connecting-ip") ?? "local";

async function tooManyAttempts(db: D1Database, username: string, ip: string) {
  const row = await db
    .prepare(
      `SELECT SUM(key = ?1) AS user, SUM(key = ?2) AS ip FROM login_attempts
        WHERE key IN (?1, ?2) AND attempt_at > unixepoch() - ?3`,
    )
    .bind(`u:${username.toLowerCase()}`, `ip:${ip}`, WINDOW)
    .first<{ user: number | null; ip: number | null }>();
  return (row?.user ?? 0) >= MAX_PER_USER || (row?.ip ?? 0) >= MAX_PER_IP;
}

async function recordFailure(db: D1Database, username: string, ip: string) {
  await db.batch([
    db.prepare("INSERT INTO login_attempts (key) VALUES (?), (?)").bind(`u:${username.toLowerCase()}`, `ip:${ip}`),
    db.prepare("DELETE FROM login_attempts WHERE attempt_at < unixepoch() - ?").bind(WINDOW),
  ]);
}

export const auth = new Hono<AppEnv>();

export async function signupsOpen(db: D1Database) {
  return (await getSettings(db)).signupsOpen;
}

/**
 * Live site: when there are no accounts yet, create the admin from the ADMIN_USERNAME /
 * ADMIN_PASSWORD secrets. Returns false if the secrets are missing or invalid.
 */
let adminExists = false; // once true it stays true, so later requests skip the check

async function ensureAdmin(c: Context<AppEnv>) {
  if (adminExists) return true;
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<number>("n");
  if (count) return (adminExists = true);
  const username = (c.env.ADMIN_USERNAME ?? "").trim();
  const password = c.env.ADMIN_PASSWORD ?? "";
  if (!username || checkNewAccount(username, password)) return false;
  // WHERE NOT EXISTS keeps this atomic if two first requests arrive together.
  await c.env.DB.prepare(
    `INSERT INTO users (username, display_name, password_hash, role)
     SELECT ?, ?, ?, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users)`,
  )
    .bind(username, username, await hashPassword(password))
    .run();
  return true;
}

auth.get("/status", async (c) => {
  const local = isLocal(c);
  const adminReady = local ? true : await ensureAdmin(c);
  // Only localhost has a "create the admin" screen, so only it needs the count.
  const count = local ? await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<number>("n") : 1;
  const s = await getSettings(c.env.DB);
  return c.json({
    // The "create the admin" screen only exists on your own machine (localhost).
    needsSetup: local && count === 0,
    // Live site without the admin secrets configured yet.
    adminMissing: !local && !adminReady,
    signupsOpen: s.signupsOpen,
    // Site controls the member app needs to know about.
    site: {
      maintenance: s.maintenance,
      maintenanceMessage: s.maintenanceMessage,
      announcement: s.announcement,
      announcementLevel: s.announcementLevel,
      uploadsOpen: s.uploadsOpen,
      maxUploadMb: s.maxUploadMb,
      lyricsLookup: s.lyricsLookup,
    },
    user: await currentUser(c),
  });
});

// Local development only: create the administrator account on first run.
auth.post("/setup", async (c) => {
  if (!isLocal(c)) return c.json({ error: "Not available" }, 404);
  const body = await c.req.json<{ username?: string; password?: string; displayName?: string }>();
  const existing = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<number>("n");
  if (existing) return c.json({ error: "Setup already completed" }, 409);
  const { username, password } = validCredentials(body);
  const problem = checkNewAccount(username, password);
  if (problem) return c.json({ error: problem }, 400);

  const displayName = (body.displayName ?? "").trim().slice(0, 50) || username;
  const res = await c.env.DB.prepare(
    `INSERT INTO users (username, display_name, password_hash, role)
     SELECT ?, ?, ?, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users)`,
  )
    .bind(username, displayName, await hashPassword(password))
    .run();
  if (!res.meta.changes) return c.json({ error: "Setup already completed" }, 409);

  await createSession(c, res.meta.last_row_id);
  return c.json({ ok: true });
});

// Open sign-up: anyone can create a member account while the admin allows it.
const SIGNUPS_PER_IP_PER_DAY = 5;
auth.post("/signup", async (c) => {
  if (!(await signupsOpen(c.env.DB))) return c.json({ error: "New sign-ups are closed. Ask the admin for an invite link." }, 403);
  const ip = clientIp(c);
  const recent = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND attempt_at > unixepoch() - 86400")
    .bind(`signup:${ip}`)
    .first<number>("n");
  if ((recent ?? 0) >= SIGNUPS_PER_IP_PER_DAY) return c.json({ error: "Too many new accounts from this network today. Try again tomorrow." }, 429);

  const body = await c.req.json<{ username?: string; password?: string; displayName?: string }>();
  const { username, password } = validCredentials(body);
  const problem = checkNewAccount(username, password);
  if (problem) return c.json({ error: problem }, 400);
  const taken = await c.env.DB.prepare("SELECT 1 FROM users WHERE username = ?").bind(username).first();
  if (taken) return c.json({ error: "That username is taken" }, 409);

  try {
    const user = await c.env.DB.prepare(
      "INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, 'user') RETURNING id",
    )
      .bind(username, (body.displayName ?? "").trim().slice(0, 50) || username, await hashPassword(password))
      .first<{ id: number }>();
    // Counted in the same table as login throttling; cleaned up after a day.
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO login_attempts (key) VALUES (?)").bind(`signup:${ip}`),
      c.env.DB.prepare("DELETE FROM login_attempts WHERE key LIKE 'signup:%' AND attempt_at < unixepoch() - 86400"),
    ]);
    await createSession(c, user!.id);
    await audit(c, "auth.signup", { type: "user", id: user!.id, detail: `@${username}` }, { id: user!.id, name: (body.displayName ?? "").trim() || username });
    return c.json({ ok: true }, 201);
  } catch (err) {
    if (String(err).includes("UNIQUE")) return c.json({ error: "That username is taken" }, 409);
    throw err;
  }
});

auth.post("/login", async (c) => {
  if (!isLocal(c)) await ensureAdmin(c);
  const { username, password } = validCredentials(await c.req.json());
  const ip = clientIp(c);
  if (await tooManyAttempts(c.env.DB, username, ip))
    return c.json({ error: "Too many failed attempts. Try again in 15 minutes." }, 429);
  if (password.length > 200 || username.length > 64) {
    await recordFailure(c.env.DB, username.slice(0, 64), ip);
    return c.json({ error: "Wrong username or password" }, 401);
  }
  const row = await c.env.DB.prepare("SELECT id, display_name, password_hash, suspended_at FROM users WHERE username = ?")
    .bind(username)
    .first<{ id: number; display_name: string; password_hash: string; suspended_at: number | null }>();
  // Verify against a dummy hash when the user doesn't exist, so timing doesn't reveal valid usernames.
  const ok = await verifyPassword(
    password,
    row?.password_hash ?? "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  );
  if (!row || !ok) {
    await recordFailure(c.env.DB, username, ip);
    await audit(c, "auth.login_failed", { type: "user", id: row?.id ?? null, detail: `username "${username.slice(0, 40)}"` }, null);
    return c.json({ error: "Wrong username or password" }, 401);
  }
  if (row.suspended_at) {
    await audit(c, "auth.login_blocked", { type: "user", id: row.id, detail: "suspended account" }, { id: row.id, name: row.display_name });
    return c.json({ error: "This account is suspended. Contact the admin." }, 403);
  }

  await c.env.DB.prepare("DELETE FROM sessions WHERE expires_at <= unixepoch()").run(); // housekeeping
  await createSession(c, row.id);
  await audit(c, "auth.login", { type: "user", id: row.id }, { id: row.id, name: row.display_name });
  return c.json({ ok: true });
});

auth.post("/logout", async (c) => {
  const token = getCookie(c, cookieName(c));
  if (token) {
    const who = await currentUser(c);
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256Hex(token)).run();
    if (who) await audit(c, "auth.logout", { type: "user", id: who.id }, { id: who.id, name: who.display_name });
  }
  deleteCookie(c, cookieName(c), { path: "/", secure: new URL(c.req.url).protocol === "https:" });
  return c.json({ ok: true });
});

// ---- Invites ----------------------------------------------------------------

async function findInvite(db: D1Database, token: string) {
  return db
    .prepare("SELECT id, note FROM invites WHERE token_hash = ? AND used_at IS NULL AND expires_at > unixepoch()")
    .bind(await sha256Hex(token))
    .first<{ id: number; note: string | null }>();
}

auth.get("/invite/:token", async (c) => {
  const invite = await findInvite(c.env.DB, c.req.param("token"));
  if (!invite) return c.json({ error: "This invite link is invalid, expired or already used." }, 404);
  return c.json({ ok: true, note: invite.note });
});

auth.post("/register", async (c) => {
  const body = await c.req.json<{ token?: string; username?: string; password?: string; displayName?: string }>();
  const invite = await findInvite(c.env.DB, body.token ?? "");
  if (!invite) return c.json({ error: "This invite link is invalid, expired or already used." }, 404);

  const { username, password } = validCredentials(body);
  const problem = checkNewAccount(username, password);
  if (problem) return c.json({ error: problem }, 400);
  const taken = await c.env.DB.prepare("SELECT 1 FROM users WHERE username = ?").bind(username).first();
  if (taken) return c.json({ error: "That username is taken" }, 409);

  const displayName = (body.displayName ?? "").trim().slice(0, 50) || username;
  const hash = await hashPassword(password);
  // Claim the invite first (atomically), so one link can't create two accounts.
  const claim = await c.env.DB.prepare("UPDATE invites SET used_at = unixepoch() WHERE id = ? AND used_at IS NULL")
    .bind(invite.id)
    .run();
  if (!claim.meta.changes) return c.json({ error: "This invite link was just used." }, 409);

  try {
    const user = await c.env.DB.prepare(
      "INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, 'user') RETURNING id",
    )
      .bind(username, displayName, hash)
      .first<{ id: number }>();
    await c.env.DB.prepare("UPDATE invites SET used_by = ? WHERE id = ?").bind(user!.id, invite.id).run();
    await createSession(c, user!.id);
    await audit(c, "auth.signup", { type: "user", id: user!.id, detail: `@${username} via invite` }, { id: user!.id, name: displayName });
    return c.json({ ok: true }, 201);
  } catch (err) {
    // Username race or other failure: release the invite again.
    await c.env.DB.prepare("UPDATE invites SET used_at = NULL WHERE id = ?").bind(invite.id).run();
    if (String(err).includes("UNIQUE")) return c.json({ error: "That username is taken" }, 409);
    throw err;
  }
});

// ---- Password reset links (created by the admin) --------------------------------

async function findReset(db: D1Database, token: string) {
  return db
    .prepare(
      `SELECT r.id, r.user_id, u.username FROM password_resets r JOIN users u ON u.id = r.user_id
        WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > unixepoch()`,
    )
    .bind(await sha256Hex(token))
    .first<{ id: number; user_id: number; username: string }>();
}

auth.get("/reset/:token", async (c) => {
  const reset = await findReset(c.env.DB, c.req.param("token"));
  if (!reset) return c.json({ error: "This reset link is invalid, expired or already used." }, 404);
  return c.json({ ok: true, username: reset.username });
});

auth.post("/reset", async (c) => {
  const body = await c.req.json<{ token?: string; password?: string }>();
  const reset = await findReset(c.env.DB, body.token ?? "");
  if (!reset) return c.json({ error: "This reset link is invalid, expired or already used." }, 404);
  const problem = checkNewAccount(reset.username, body.password ?? "");
  if (problem) return c.json({ error: problem }, 400);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(body.password!), reset.user_id),
    c.env.DB.prepare("UPDATE password_resets SET used_at = unixepoch() WHERE id = ?").bind(reset.id),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(reset.user_id), // sign out everywhere
  ]);
  await createSession(c, reset.user_id);
  await audit(c, "auth.password_reset", { type: "user", id: reset.user_id, detail: `@${reset.username} used a reset link` }, { id: reset.user_id, name: reset.username });
  return c.json({ ok: true });
});

// ---- Own account --------------------------------------------------------------

export const account = new Hono<AppEnv>();

account.patch("/account", async (c) => {
  const body = await c.req.json<{ displayName?: string }>();
  const displayName = (body.displayName ?? "").trim().slice(0, 50);
  if (!displayName) return c.json({ error: "Display name can't be empty" }, 400);
  await c.env.DB.prepare("UPDATE users SET display_name = ? WHERE id = ?").bind(displayName, c.get("user").id).run();
  return c.json({ ok: true });
});

account.post("/account/password", async (c) => {
  const body = await c.req.json<{ current?: string; password?: string }>();
  const user = c.get("user");
  const row = await c.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(body.current ?? "", row.password_hash)))
    return c.json({ error: "Current password is wrong" }, 400);
  const problem = checkNewAccount(user.username, body.password ?? "");
  if (problem) return c.json({ error: problem }, 400);
  // New password: sign out every other device, keep this one.
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(body.password!), user.id),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND id <> ?").bind(user.id, await sha256Hex(getCookie(c, cookieName(c)) ?? "")),
  ]);
  await audit(c, "account.password_change", { type: "user", id: user.id });
  return c.json({ ok: true });
});
