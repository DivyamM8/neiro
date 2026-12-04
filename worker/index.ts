import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { admin, songs } from "./admin";
import { consoleApi } from "./console";
import { getSettings } from "./settings";
import { account, auth, requireAdmin, requireUser } from "./auth";
import { discover } from "./discover";
import { library } from "./library";
import { media } from "./media";
import { playlists } from "./playlists";
import { stats } from "./stats";
import { users } from "./users";
import type { AppEnv, Env } from "./types";

const app = new Hono<AppEnv>().basePath("/api");

// Security headers on every API response.
app.use(async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Frame-Options", "DENY");
  if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
});

// Reject cross-site state-changing requests (CSRF defence on top of SameSite cookies).
app.use(async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    let sameSite = true;
    if (origin) {
      try {
        sameSite = new URL(origin).host === new URL(c.req.url).host;
      } catch {
        sameSite = false; // "null" (sandboxed frames, file://) or garbage
      }
    }
    if (!sameSite) return c.json({ error: "Cross-origin request blocked" }, 403);
  }
  await next();
});

// Small bodies everywhere except the song upload (which streams large audio files).
const smallBodies = bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.json({ error: "Request too large" }, 413) });
// Raw audio and artwork uploads stream to storage and enforce their own size limits.
const bigUpload = (c: { req: { path: string; method: string } }) => c.req.method === "PUT" && (c.req.path === "/api/songs/file" || c.req.path === "/api/songs/cover");
app.use(async (c, next) => (bigUpload(c) ? next() : smallBodies(c, next)));

// Public liveness check: says nothing about the library or accounts.
app.get("/health", async (c) => {
  await c.env.DB.prepare("SELECT 1").first();
  return c.json({ ok: true });
});

app.route("/auth", auth);

// Everything below requires a logged-in user.
app.use("/*", requireUser);
// Maintenance mode: members get a friendly "back soon" message; the admin keeps working.
app.use("/*", async (c, next) => {
  if (c.get("user").role !== "admin" && (await getSettings(c.env.DB)).maintenance)
    return c.json({ error: "neiro is under maintenance. Back soon.", maintenance: true }, 503);
  await next();
});
app.route("/", library);
app.route("/", media);
app.route("/", playlists);
app.route("/", discover);
app.route("/", account);
app.route("/", stats);
app.route("/", songs);
app.use("/admin/*", requireAdmin);
app.route("/admin", admin);
app.route("/admin", users);
app.route("/admin", consoleApi);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((err, c) => {
  if (err instanceof SyntaxError) return c.json({ error: "Invalid request body" }, 400);
  console.error(err);
  return c.json({ error: "Something went wrong on the server" }, 500);
});

export default app satisfies ExportedHandler<Env>;
