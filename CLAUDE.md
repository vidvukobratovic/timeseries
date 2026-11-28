# Chess Coach × VoiceOS (hackathon project)

A free, voice-driven chess coach. Paste a Lichess/Chess.com game URL, Stockfish analyses it, and the user
reviews the game by voice through VoiceOS: "show me the key moments", "why was that a blunder?",
"explain it differently", "what if I'd castled?". The web app shows the board; VoiceOS shows small
notch cards. Post-game review only — never help during a live game.

Full plan (shared doc): https://claude.ai/artifact/3iyuLDFJB3ab8iTAkEAubA

## Current milestone: the skeleton

Goal: prove the loop VoiceOS → bridge → backend → websocket → browser before any chess depth.

**Done when:** saying "go to move 12" in VoiceOS jumps the board in the browser to move 12 and shows a
card in the notch.

Skeleton scope (nothing more until it works end to end):
- Backend holds ONE hard-coded game (PGN in `apps/server/src/sample-game.ts`) and a cursor (ply index).
- Backend endpoints + websocket exactly as in `packages/shared/contract.ts`.
- Web app renders the board at the cursor position and updates live from the websocket.
- VoiceOS integration exposes `go_to_move` and `step`, each calling the backend and returning a card.

Build order after the skeleton (each layer must stay demoable):
1. Load a real game from a pasted Lichess URL (`https://lichess.org/game/export/<id>` returns PGN).
2. Stockfish analysis of every move, eval graph, key-moment detection (biggest win-probability swings).
3. Coach: compute facts with chess.js (engine line in words, material change, attacked/undefended
   pieces), then the LLM explains ONLY those facts, in several styles. Plus `what_if`.
4. Stretch: save lesson (confirmation card), Chess.com import, post-game notch nudge.

## Repo layout

```
apps/
  server/        Bun + Hono backend (REST + websocket via Bun.serve), port 8787
  web/           Vite + React + TypeScript, react-chessboard, port 5173
integration/     VoiceOS integration folder (voiceos.integration.json + server.ts)
packages/
  shared/        contract.ts — the API/websocket types. Source of truth. Change it only as a team.
```

## Contract rules

- `packages/shared/contract.ts` defines every endpoint body/response and websocket event.
  Server, web app and integration all import from it. Never invent fields locally.
- One "current game" session on the server. Voice tools never pass a game ID.
- Positions are addressed by `ply`: 0 = starting position, 1 = after White's first move, etc.
  Move number + side → ply: `(n - 1) * 2 + (side === "black" ? 2 : 1)`.
- Every state change on the server broadcasts a websocket event; the web app never polls.
- Server allows CORS from http://localhost:5173.

## VoiceOS integration notes

Docs: https://docs.voiceos.com/integrations/index.md (full index: https://docs.voiceos.com/llms.txt)

- Runtime `local-mcp`: VoiceOS runs `integration/server.ts` over stdio. Install via
  Settings → Agent Mode → Integrations → Install from folder; click Reload after edits.
- Scaffold (if the SDK is available): `bunx @voiceos/integration-sdk init "Chess Coach" --template fetch-and-show-list`.
  If the SDK isn't on npm yet, use plain `@modelcontextprotocol/sdk` + zod and write the card key by hand.
- Tool result = MCP text content whose body is JSON: the data the model narrates + `_voiceos_glance: { blocks: [...] }`
  (1–3 blocks: header, stats, keyValue, list...). Never put a fact only in the card.
  Strings over the caps (titles 60 chars, list subtitles 72) make blocks vanish silently — trim them.
- Read-only tools (navigation, explanations, what-if) must NOT declare a confirmation.
  Acting tools (save_lesson) MUST declare one.
- Backend URL comes from `process.env.BACKEND_URL` (default http://localhost:8787).
  The manifest needs `{ "kind": "network", "domains": [...] }` — unverified whether `localhost` is accepted.
- Use `AbortSignal.timeout(8000)` on fetches. Throw errors that say what to fix.
- Logs: write to stderr (`console.error`); VoiceOS shows them in the integration's log view. Never log secrets.
- Test with `bun verify.ts` and by typing commands into VoiceOS before speaking them.

## Conventions

- TypeScript everywhere, Bun as runtime and package manager.
- Hackathon code: no auth, no retries, no premature abstractions. Make it work, keep it readable.
- Chess logic uses chess.js. Never let the LLM decide what is legal or what a position contains.
