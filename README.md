# Krikbuzz Live

Mobile-first real-time cricket match centre running on a single port (`process.env.PORT`, default `3000`) with a React client, Node.js + Express backend, `ws` WebSockets, local JSON file persistence, server-side Gemini AI, and an offline-capable PWA scorecard.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The built-in simulator for match ID `"demo"` automatically starts on boot (one ball every 2.5 seconds, looping cleanly with strictly increasing `seq`).

## Environment Variables

Copy `.env.example` to `.env` (or configure Secrets in your hosting platform):

- `PORT` — HTTP + WebSocket port (defaults to `3000`).
- `GEMINI_API_KEY` — Server-side Gemini API key used for commentary, chat moderation, grounded Q&A, and innings summaries. All AI features degrade gracefully to deterministic logic if the key is unset or hits rate limits.
- `ADMIN_EMAIL` & `ADMIN_PASSWORD` — Optional credentials for seeding the server-side `admin` account on startup. If unset, the UI offers a one-time **Admin Setup** tab to claim the first admin account.

## API Contract

- `GET /api/health` → `{"status":"ok"}`
- `POST /api/auth/signup` `{email, password, name}` → `{"token","user"}` (role `"fan"` enforced on server)
- `POST /api/auth/login` `{email, password}` → `{"token","user"}`
- `GET /api/auth/me` (Bearer token) → `{"user"}`
- `GET /api/matches` → `{"matches":[...]}`
- `GET /api/matches/:id/balls?since=<seq>` → `{"balls":[...]}`
- `GET /api/matches/:id/scorecard` → full batting, bowling, extras, fall of wickets, and over summaries
- `WebSocket /ws?matchId=<id>&since=<seq>` — replays missed balls (`seq > since`) in order before streaming live `{"type":"ball","seq":...}` events, async `{"type":"commentary"}` upgrades, `{"type":"chat"}`, and `{"type":"leaderboard"}`
- `POST /api/matches/:id/predictions` (Bearer auth) `{innings, over, bucket}` (`"0-5"`, `"6-10"`, `"11+"`) — 1 pick per over, locked when the over starts; 10 pts exact, 3 pts adjacent
- `GET /api/matches/:id/leaderboard` → `{"leaderboard":[...]}`
- `GET /api/matches/:id/chat` → recent chat messages
- `POST /api/matches/:id/chat` (Bearer auth) `{text}` — 5 messages per 10s rate limit (`429`), abuse moderation (`422`)
- `POST /api/matches/:id/ask` `{question}` → `{"answer"}` (strictly grounded in stored match data)
- `POST /api/matches/:id/summary` `{innings?}` → innings summary with 3 highlights
- `POST /api/matches/:id/simulate` (Admin only — `401`/`403` otherwise) `{action?: "start" | "stop" | "step", intervalMs?}`

## Running Tests

```bash
npm test
```

Runs:
- `tests/engine.test.ts` — scoring rules, overs formatting (legal balls only), run rate, prediction buckets/points, over locking, moderation blocklist, grounded Q&A refusal, innings summary highlights, and chat rate limiting.
- `tests/contract.test.ts` — full HTTP API + WebSocket contract tests against an ephemeral single-port server instance.

## Architecture & Persistence Notes

- **No external database**: state is kept in memory and persisted atomically to `./data/krikbuzz.json` (loaded on startup). Run a single server instance only.
- **Hosting note**: platforms with ephemeral disks may reset `./data/krikbuzz.json` on restart or redeploy. GitHub stores the source code only — deploy to a Node.js host that supports WebSockets and a single port (not GitHub Pages).
- **Offline PWA Scorecard**: `vite-plugin-pwa` generates the service worker and web manifest (`public/` icons included), and the client caches the latest public scorecard snapshot so it stays readable offline.
- **Auth tokens**: stored in React memory only (never in `localStorage`).
