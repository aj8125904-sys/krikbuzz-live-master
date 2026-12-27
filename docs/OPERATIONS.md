# Operations & Deployment

## Environment Variables
See `.env.example` for placeholders:
- `GEMINI_API_KEY` — server-side Gemini API key (configured via Secrets panel).
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — injected Cloud SQL PostgreSQL connection parameters.
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` — dev schema management (`src/db/drizzle.config.ts`).
- `ADMIN_PASSCODE` — optional server-side passcode for admin role verification. If unset on first run, the first signed-in user can claim admin via the Admin Console one-time setup form.
- `CRICKET_DATA_PROVIDER`, `CRICKET_DATA_API_KEY` — optional licensed feed adapter credentials.
- `SIMULATOR_ENABLED` (`true` by default) & `SIMULATOR_INTERVAL_MS` (`2600` ms default).

## Health & Monitoring
- Check readiness via `GET /api/health`.
- Monitor audit entries via Admin Console (`GET /api/admin/overview`).
- Graceful shutdown stops simulator timers, closes WebSocket hub, and drains HTTP connections on `SIGINT`/`SIGTERM`.

## Cloud Run Deployment Notes
- Run `npm run build` and start with `npm start` (`tsx server.ts`).
- Enable WebSocket session affinity / long request timeout on Cloud Run.
- Never commit `.env` or secret values to version control.
