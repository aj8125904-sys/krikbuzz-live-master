# Architecture

```text
Browser (React 19 + Vite + Tailwind v4 + PWA)
   │  HTTP JSON (Bearer token in memory) & WS /ws?matchId=<id>&since=<seq>
   ▼
Express + WebSocket Server (server.ts, Port 3000)
   ├── Auth & RBAC (scrypt + HMAC JWT + Firebase ID token verification)
   ├── Sliding-Window Rate Limiters (chat 5/10s, auth, ask, predictions)
   ├── BroadcastBus (in-process adapter; Redis pub/sub drop-in interface)
   ├── Deterministic Cricket Engine (src/lib/cricketEngine.ts)
   ├── Demo Simulator Worker (DEMO match, <=3s/ball, admin controlled)
   ├── Gemini AI Service (server-side gemini-helium via Interactions API)
   └── Drizzle ORM + PostgreSQL (Cloud SQL)
```

## Key Data Model Tables
- `users`: `id`, `uid`, `email`, `name`, `password_hash`, `role` (`fan` | `admin`), `avatar_url`, `auth_provider`
- `matches`: `id` (includes `"demo"`), `status`, `source_type`, `is_demo`, `current_innings`, `target`, `result_summary`
- `innings`: batting/bowling cards, extras breakdown, fall of wickets, `legal_balls`, `ai_summary_json`
- `ball_events`: unique `(match_id, seq)` monotonically increasing delivery log
- `match_snapshots`: compact state per match for instant reconnect
- `predictions`: unique `(match_id, user_id, innings_number, over_number)`, bucket, `points_awarded`
- `chat_messages`: approved, blocked, reported, and hidden messages
- `audit_logs`: privileged admin and moderation actions
- `app_settings`: persistent runtime config including one-time admin bootstrap claim hash

## Why Reconnects Never Miss or Duplicate Balls
1. Every delivery increments `seq` inside a PostgreSQL transaction before updating `match_snapshots`.
2. Broadcast occurs strictly **after** transaction commit.
3. On WebSocket connect with `?since=<seq>`, live events are temporarily buffered while all persisted balls with `seq > since` are streamed in ascending order; then buffered live events with `seq > lastSentSeq` flush cleanly.
4. The client deduplicates incoming balls by `seq`.

## What Breaks First at 100,000 Concurrent Fans
- Single-node in-process WebSocket memory and event-loop fan-out saturates first, followed by PostgreSQL read spikes on cold reconnect bursts.
- **Mitigation Path**: Switch `BroadcastBus` to Redis Pub/Sub across horizontally scaled Cloud Run instances, serve `GET /api/matches` and initial replay snapshots from a short-lived Redis/CDN cache, and keep the simulator in a single leader-elected worker.
