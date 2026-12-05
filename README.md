# neiro 音色

A small, self-hosted music streaming app for my own collection. No ads, no subscription, just my music, my playlists and a player I actually like using.

*Neiro* is Japanese for "tone colour": the quality that makes a sound recognisable as itself.

## What it does

- Upload music (MP3, M4A, FLAC, OGG, WAV). Tags, cover art and embedded lyrics are read in the browser.
- Library by songs, albums, artists and genres, plus search.
- Player with queue, shuffle, repeat, a waveform seek bar, lyrics (synced `.lrc` scrolls with the song) and a 5-band equalizer.
- Playlists ("crates"), liked songs, listening history and stats.
- Missing lyrics can be looked up on [LRCLIB](https://lrclib.net).
- Accounts: one admin who uploads, friends join through single-use invite links.
- Daylight and dark themes, six accent colours, installable on phones.

## Stack

- React + TypeScript + Tailwind, built with Vite
- One Cloudflare Worker (Hono) serving the API and the site
- Cloudflare D1 for data, R2 for audio files and covers

## Running locally

```bash
npm install
npm run db:migrate:local
npm run dev
```

Open http://localhost:5173. The first visit asks you to create the admin account. Local data lives in `.wrangler/` and never leaves your machine.

## Deploying

1. `npx wrangler login`
2. Create the database and bucket (`wrangler d1 create`, `wrangler r2 bucket create`) and put the database id in `wrangler.jsonc`.
3. Set the `ADMIN_USERNAME` and `ADMIN_PASSWORD` secrets (dashboard → Worker → Settings → Variables and Secrets). The admin account is created from them on first visit.
4. `npm run db:migrate:remote`
5. `npm run deploy`

## Scripts

| Command | |
|---|---|
| `npm run dev` | Dev server with local D1/R2 |
| `npm run build` | Type-check and build |
| `npm run lint` | Lint |
| `npm run deploy` | Build and deploy to Cloudflare |

## License

MIT. See [LICENSE](LICENSE).
