import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Cloudflare plugin runs worker/index.ts inside the real Workers runtime
// during `npm run dev`, with local D1 + R2 stored in .wrangler/.
// Set CF_PERSIST=<dir> to use a separate local database (e.g. for automated tests).
const persistPath = process.env.CF_PERSIST;

export default defineConfig({
  // Test servers get their own dependency cache, so they never disturb the main dev server's.
  cacheDir: persistPath ? "node_modules/.vite-test" : undefined,
  plugins: [react(), tailwindcss(), cloudflare(persistPath ? { persistState: { path: persistPath } } : {})],
});
