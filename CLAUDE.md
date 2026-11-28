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
- No SDK: `@voiceos/integration-sdk` is not on public npm (404 as of 2026-11-28; the docs say it is in
  developer preview and ships inside the VoiceOS repo). Write `integration/server.ts` as a plain MCP stdio server
  with `@modelcontextprotocol/sdk` + zod (`McpServer`, `registerTool`, `StdioServerTransport`), and copy the
  manifest by hand from the minimal example in https://docs.voiceos.com/integrations/reference/manifest.md.
  There is no `validate` command, so check the manifest carefully.
- Tool result = `{ content: [{ type: "text", text: JSON.stringify(payload) }] }`, where payload holds the data the model
  narrates plus `_voiceos_glance: { blocks: [...] }` (1–3 blocks: header, stats, keyValue, list...). Helper from the docs:
  `const glanceResult = (blocks) => ({ _voiceos_glance: { blocks } })`, spread into the payload.
  Never put a fact only in the card.
  Strings over the caps (titles 60 chars, list subtitles 72) make blocks vanish silently — trim them.
- Read-only tools (navigation, explanations, what-if) must NOT declare a confirmation.
  Acting tools (save_lesson) MUST declare one.
- Backend URL comes from `process.env.BACKEND_URL` (default http://localhost:8787).
  The docs give the permission as `{ "kind": "network", "domains": ["api.example.com"] }` and say nothing about
  localhost, ports, IPs or http://, or whether local-mcp integrations are restricted to the listed domains at all.
  **Unverified — test first** with a one-tool probe that fetches `/health`, trying in turn: `["localhost"]`,
  `["localhost:8787"]`, `["127.0.0.1"]`, and no `permissions` field. If all are blocked, put the backend
  behind an HTTPS tunnel (cloudflared/ngrok) and list that domain.
- Use `AbortSignal.timeout(8000)` on fetches. Throw errors that say what to fix.
- Logs: write to stderr (`console.error`); VoiceOS shows them in the integration's log view. Never log secrets.
- VoiceOS runs on macOS only, so the real-app tests need a Mac. On Linux, test the tools by calling the MCP
  server over stdio from a hand-written `verify.ts`; then type commands into VoiceOS before speaking them.
- Open question: VoiceOS's own model already narrates tool JSON. Explanation tools could return computed facts only
  and let it do the wording ("explain it differently" then needs no tool call), instead of calling our own LLM.
  This saves 1–3 s per answer and an API key, but gives less control over teaching style. Decide after the skeleton works.

## Stockfish

Measured with Stockfish 19 on a 14-core Linux machine, average over 5 positions (slowest in brackets):

| setting                        | per position         |
|--------------------------------|----------------------|
| depth 14, best move only       | ~90 ms (160 ms)      |
| depth 14, top 3 (MultiPV 3)    | ~580 ms (1.0 s)      |
| depth 18, best move only       | ~1–2 s (4.1 s)       |
| depth 18, top 3 (MultiPV 3)    | ~6 s (13.8 s)        |

- Use depth 14 everywhere. Depth 18 + MultiPV can overrun the 8 s fetch timeout, and evals from different depths aren't comparable.
- On game load, analyse every position with MultiPV 1 (~7–8 s for 80 plies) and stream `analysis.progress` over the websocket.
  Then re-analyse only the key moments with MultiPV 3, for the better-move lines.
- What-ifs analyse one new position on demand (~0.1–0.2 s), and the engine's PV gives the follow-up line.
- Run native Stockfish as one long-lived UCI subprocess in the server (not WASM in the browser). Cache results by FEN.
- Lichess's PGN export can include evals (`?evals=true`) when the game was analysed on Lichess. That's a shortcut when present; don't rely on it.

## Conventions

- TypeScript everywhere, Bun as runtime and package manager.
- Hackathon code: no auth, no retries, no premature abstractions. Make it work, keep it readable.
- Chess logic uses chess.js. Never let the LLM decide what is legal or what a position contains.
