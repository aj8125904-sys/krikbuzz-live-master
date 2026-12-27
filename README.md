# Krikbuzz Live

A real-time cricket match centre featuring a deterministic ball-by-ball scoring engine, PostgreSQL persistence via Cloud SQL and Drizzle ORM, WebSocket fan-out with monotonic sequence replay, an always-live clearly labelled `DEMO` match simulator, server-side Gemini AI (`gemini-helium`) commentary / grounded Q&A / chat moderation, free over-by-over predictions with a live leaderboard, social score sharing, dark/light broadcast theme, and an admin console.

## Key Features
- **Deterministic Cricket Engine**: Pure TypeScript domain module storing integer `legalBalls` (never floating-point overs), handling wides, no-balls, byes, leg-byes, penalties, wickets, strike rotation, milestones, innings closure, chases, ties, and idempotency.
- **Persist-Before-Broadcast + Replay**: Every ball receives a monotonically increasing `seq` per match, persists inside a PostgreSQL transaction alongside the snapshot, and broadcasts over `/ws?matchId=<id>&since=<seq>` only after commit. Reconnecting clients receive every missed ball in order before live frames resume.
- **Always-Live `DEMO` Simulator**: Continuously generates valid balls every 2.6s (configurable `800ms–5000ms` by admins) through the real scoring engine and loops cleanly after completion. Clearly labelled `DEMO · SIMULATED`.
- **Server-Side Gemini AI (`gemini-helium`)**:
  - Non-blocking one-line commentary enrichment on persisted balls.
  - Grounded **Ask the Match** Q&A (refuses missing facts, never mutates scores).
  - Real-time chat moderation blocking abuse with HTTP `422`.
  - Three-highlight innings summaries on innings completion.
- **Free Fan Predictions**: Predict `0-5`, `6-10`, or `11+` runs for the next over (`10 pts` exact, `3 pts` adjacent, locked when over starts, one per fan per over). No real money or wagering.
- **Fan Chat**: Real-time chat with `5 msgs / 10s` rate limiting, moderation, user reporting, and admin hide/restore tools.
- **Dual Broadcast Theme & PWA**: Dark midnight navy default + crisp Light mode toggle, responsive desktop and mobile thumb navigation, offline scorecard cache via service worker, and optional voice input for Ask the Match.

## Local Development
1. Install dependencies: `npm install`
2. Ensure PostgreSQL / Cloud SQL environment variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`) and `GEMINI_API_KEY` are configured (see `.env.example`).
3. Run unit tests: `npx --yes tsx --test src/lib/cricketEngine.test.ts`
4. Start full-stack server on port 3000: `npm run dev`
5. Build production bundle: `npm run build`
6. Run typecheck: `npm run lint`

## Documentation
- `docs/ARCHITECTURE.md` — System diagram, data model, replay & scaling trade-offs.
- `docs/API.md` — REST endpoints and WebSocket message contract.
- `docs/CRICKET_RULES.md` — Deterministic scoring engine rules and assumptions.
- `docs/AI_GUARDRAILS.md` — Grounding, structured output schemas, timeouts, and fallbacks.
- `docs/OPERATIONS.md` — Environment variables, simulator operations, backup/rollback notes.
