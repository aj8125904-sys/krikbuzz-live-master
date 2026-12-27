# AI Guardrails (`src/server/geminiService.ts`)

- **Model**: Server-side `@google/genai` Interactions API using `gemini-helium` with `store: false` and structured JSON `response_format` schemas.
- **No Authority Over Scores**: Gemini never updates runs, wickets, overs, targets, or predictions. All math comes exclusively from the deterministic scoring engine.
- **Non-Blocking Live Feed**: Ball events persist and broadcast immediately with deterministic commentary. Gemini enrichment runs asynchronously afterwards and pushes a `commentary_update` frame only if it returns a valid response before timeout.
- **Grounding for Ask the Match**: The server builds a compact JSON fact pack from persisted DB state (`score`, `overs`, `runRate`, `target`, `topBatters`, `topBowlers`, `recentDeliveries`). System instructions forbid inventing stats and require explicit refusal when data is missing.
- **Chat Moderation**: Fast deterministic profanity/link filter followed by structured Gemini safety check; abusive posts are logged as `blocked` and rejected with HTTP `422`.
- **Resilience**: Strict timeouts (`3.5s–6.5s`), server-only `GEMINI_API_KEY`, and deterministic fallbacks when the API key is missing or rate-limited.
