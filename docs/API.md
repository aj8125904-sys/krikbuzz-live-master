# API & WebSocket Contract

## REST Endpoints
- `GET /api/health` → `{ status: "ok", service, provider, simulator, timestamp }`
- `POST /api/auth/signup` `{ email, password, name }` → `201 { token, user }`
- `POST /api/auth/login` `{ email, password }` → `200 { token, user }`
- `POST /api/auth/google` `{ idToken }` → `200 { token, user }`
- `GET /api/auth/me` (Bearer) → `200 { user }`
- `POST /api/admin/claim` (Bearer) `{ passcode }` → first-run claim or verify admin passcode
- `GET /api/matches` → `{ matches, simulator }`
- `GET /api/matches/:id` → `{ match, balls, leaderboard, chat, simulator }`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...] }`
- `POST /api/matches/:id/predictions` (Bearer) `{ innings, over, bucket: "0-5" | "6-10" | "11+" }`
- `GET /api/matches/:id/predictions/me` (Bearer) → `{ predictions }`
- `GET /api/matches/:id/leaderboard` → `{ leaderboard }`
- `GET /api/matches/:id/chat` → `{ messages }`
- `POST /api/matches/:id/chat` (Bearer) `{ text }` → `201` approved, `422` blocked by moderation, `429` rate limit (`5/10s`)
- `POST /api/matches/:id/chat/:msgId/report` (Bearer) → flags message for moderation
- `POST /api/matches/:id/ask` `{ question }` → `{ answer, grounded, source }`
- `POST /api/matches/:id/simulate` (Admin) `{ action: "pause" | "resume" | "step" | "reset" | "speed", intervalMs? }`
- `GET /api/rankings` → illustrative sample team & player rankings
- `GET /api/admin/overview` (Admin) → simulator status, WS counts, flagged chat, audit logs
- `POST /api/admin/matches` (Admin) → creates upcoming fixture
- `POST /api/admin/chat/:msgId/moderate` (Admin) `{ action: "hide" | "restore", reason? }`

## WebSocket Endpoint
- URL: `/ws?matchId=<id>&since=<seq>`
- Server frames:
  - `{ type: "connected", matchId, snapshot, activeClients }`
  - `{ type: "ball", matchId, seq, ball, snapshot, replayed? }`
  - `{ type: "commentary_update", matchId, seq, commentary, commentarySource }`
  - `{ type: "chat", matchId, message }`
  - `{ type: "chat_moderated", matchId, messageId, status }`
  - `{ type: "leaderboard", matchId, leaderboard }`
  - `{ type: "innings_summary", matchId, inningsNumber, summary }`
  - `{ type: "simulator_status", matchId, status }`
  - `{ type: "match_reset", matchId, snapshot }`
