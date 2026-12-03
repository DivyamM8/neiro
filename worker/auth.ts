import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { hashPassword, randomToken, sha256Hex, verifyPassword } from "./crypto";
import type { AppEnv, User } from "./types";

// On HTTPS the "__Host-" prefix makes browsers refuse the cookie unless it is Secure, host-only and Path=/.
const cookieName = (c: Context<AppEnv>) => (new URL(c.req.url).protocol === "https:" ? "__Host-sid" : "sid");
const isLocal = (c: Context<AppEnv>) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(c.req.url).hostname);
const SESSION_DAYS = 30;

async function createSession(c: Context<AppEnv>, userId: number) {
  const token = randomToken();
  const expires = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  // Only a hash of the token is stored, so a leaked DB can't be used to log in.
  await c.env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(token), userId, expires)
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
  return c.env.DB.prepare(
    `SELECT u.id, u.username, u.display_name, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > unixepoch()`,
  )
    .bind(await sha256Hex(token))
    .first<User>();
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

auth.get("/status", async (c) => {
  const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<number>("n");
  return c.json({ needsSetup: count === 0, setupCodeRequired: count === 0 && !isLocal(c), user: await currentUser(c) });
});

// First-run only: creates the administrator account.
auth.post("/setup", async (c) => {
  const body = await c.req.json<{ username?: string; password?: string; displayName?: string; setupCode?: string }>();
  const existing = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<number>("n");
  if (existing) return c.json({ error: "Setup already completed" }, 409);
  // On the live site, creating the admin needs the SETUP_SECRET; otherwise whoever
  // opened the URL first after deploying would become the administrator.
  if (!isLocal(c)) {
    const secret = c.env.SETUP_SECRET;
    if (!secret) return c.json({ error: "Setup is locked. Set the SETUP_SECRET on the server first." }, 403);
    const given = new TextEncoder().encode(body.setupCode ?? "");
    const want = new TextEncoder().encode(secret);
    let diff = given.length ^ want.length;
    for (let i = 0; i < want.length; i++) diff |= want[i] ^ (given[i] ?? 0);
    if (diff !== 0) return c.json({ error: "Wrong setup code" }, 403);
  }
  const { username, password } = validCredentials(body);
  const problem = checkNewAccount(username, password);
  if (problem) return c.json({ error: problem }, 400);

  const displayName = (body.displayName ?? "").trim().slice(0, 50) || username;
  const hash = await hashPassword(password);
  // The WHERE NOT EXISTS makes this atomic: a second setup attempt inserts nothing.
  const res = await c.env.DB.prepare(
    `INSERT INTO users (username, display_name, password_hash, role)
     SELECT ?, ?, ?, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users)`,
  )
    .bind(username, displayName, hash)
    .run();
  if (!res.meta.changes) return c.json({ error: "Setup already completed" }, 409);

  await createSession(c, res.meta.last_row_id);
  return c.json({ ok: true });
});

auth.post("/login", async (c) => {
  const { username, password } = validCredentials(await c.req.json());
  const ip = clientIp(c);
  if (await tooManyAttempts(c.env.DB, username, ip))
    return c.json({ error: "Too many failed attempts. Try again in 15 minutes." }, 429);
  if (password.length > 200 || username.length > 64) {
    await recordFailure(c.env.DB, username.slice(0, 64), ip);
    return c.json({ error: "Wrong username or password" }, 401);
  }
  const row = await c.env.DB.prepare("SELECT id, password_hash FROM users WHERE username = ?")
    .bind(username)
    .first<{ id: number; password_hash: string }>();
  // Verify against a dummy hash when the user doesn't exist, so timing doesn't reveal valid usernames.
  const ok = await verifyPassword(
    password,
    row?.password_hash ?? "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  );
  if (!row || !ok) {
    await recordFailure(c.env.DB, username, ip);
    return c.json({ error: "Wrong username or password" }, 401);
  }

  await c.env.DB.prepare("DELETE FROM sessions WHERE expires_at <= unixepoch()").run(); // housekeeping
  await createSession(c, row.id);
  return c.json({ ok: true });
});

auth.post("/logout", async (c) => {
  const token = getCookie(c, cookieName(c));
  if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256Hex(token)).run();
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
    return c.json({ ok: true }, 201);
  } catch (err) {
    // Username race or other failure: release the invite again.
    await c.env.DB.prepare("UPDATE invites SET used_at = NULL WHERE id = ?").bind(invite.id).run();
    if (String(err).includes("UNIQUE")) return c.json({ error: "That username is taken" }, 409);
    throw err;
  }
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
  return c.json({ ok: true });
});
