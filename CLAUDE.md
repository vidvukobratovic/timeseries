# Chess Coach × VoiceOS (hackathon project)

A free, voice-driven chess coach. You're on chess.com looking at a finished game and say "open this in the
analysis tool". VoiceOS takes the game from the active browser tab (no URL to say or paste) and opens our web
app in a new tab with that game already loaded. Stockfish has judged every move before the board appears. Then
you review by voice: "where was the first mistake?", "why was that bad?", "explain it differently",
"what if I'd played Nf3 instead?". The web app shows the board; VoiceOS answers out loud and shows small
notch cards. Post-game review only — never help during a live game.

**`user-flow.md` is the source of truth for product behaviour** (what the user says, sees and hears). If this
file or the shared plan disagrees with it, `user-flow.md` wins. Update this file to match.

Older plan (shared doc, may be out of date): https://claude.ai/artifact/3iyuLDFJB3ab8iTAkEAubA

## Product behaviour (summary of user-flow.md)

1. **Trigger:** "open this in the analysis tool" on a finished chess.com game. The game comes from the active
   tab. Never ask the user for a URL or a game ID ("load game 12345" is not a feature).
2. **Load:** the backend fetches the game and runs the full Stockfish analysis up front, caching every move.
   The board appears only once the whole game has been judged.
3. **First look:** the board opens at the **final position**, not move 1. Next to it, an **overview panel**:
   who won and how (resignation / checkmate / time), accuracy for both sides, an eval graph for the whole game,
   and counts of blunders / mistakes / good moves. No voice input needed to get here.
4. **Voice loop:** you ask, VoiceOS answers out loud, the board jumps to match, and a notch card confirms it.
   - **Navigate:** "where was the first mistake?", "go to move 12", "next blunder", "back to the overview".
     Notch card = a glance, not a report: move number + one-line verdict, e.g. "Move 14. Qh5?? — hangs the queen."
     It mirrors what VoiceOS said; it never replaces looking at the board.
   - **Explain:** "why was that bad?", "explain it differently", "what was the threat I missed?". Conversational,
     as many times as needed — not a fixed script.
   - **What-if:** "what would've been better here?", "what if I'd played Nf3 instead?". The board previews the
     line, then snaps back to the real game position when you move on.
5. **End:** no explicit end step. Stretch: "save this as a lesson", with VoiceOS confirming before saving.

Never: live-game help; requiring typing or clicking (clicking the web app is optional, voice drives the board);
loading a game by ID.

## Current milestone: the skeleton

Goal: prove the loop VoiceOS → bridge → backend → websocket → browser before any chess depth.

**Done when:** saying "go to move 12" in VoiceOS jumps the board in the browser to move 12 and shows a
card in the notch.

Skeleton scope (nothing more until it works end to end):
- Backend holds ONE hard-coded game (PGN in `apps/server/src/sample-game.ts`) and a cursor (ply index).
  The cursor starts at the final position, as in the real flow.
- Backend endpoints + websocket exactly as in `packages/shared/contract.ts`.
- Web app renders the board at the cursor position and updates live from the websocket.
- VoiceOS integration exposes `go_to_move` and `step`, each calling the backend and returning a card.

Build order after the skeleton (each layer must stay demoable):
1. **Open from chess.com:** an `open_game` tool gets the active tab's game URL, POSTs it to the backend, and
   opens the web app in a new browser tab. The backend fetches the PGN. See "Getting the game" below.
2. **Up-front analysis + overview:** Stockfish analysis of every move, cached; classify moves
   (blunder / mistake / good), accuracy per side, eval graph, result + how it ended. Web app shows a loading
   state until analysis is done, then the board at the final position with the overview panel.
   Voice navigation by moment: first mistake, next blunder, back to the overview.
3. **Coach:** compute facts with chess.js (engine line in words, material change, attacked/undefended
   pieces, the threat that was missed), then explain ONLY those facts, conversationally. Plus `what_if`
   with the board previewing the line and snapping back.
4. Stretch: save lesson (confirmation card), Lichess as a second game source.

The contract does not yet have the overview data, move classifications, `POST /api/game`, "back to the
overview", or the what-if preview/snap-back events. Add them to `packages/shared/contract.ts` as a team
before building those layers.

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
- Read-only tools (navigation, explanations, what-if) must NOT declare a confirmation. `open_game` doesn't
  either: the flow goes straight from "open this" to the new tab. Acting tools (save_lesson) MUST declare one.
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
  This saves 1–3 s per answer and an API key, but gives less control over teaching style. The flow ("it's a
  conversation, not a fixed script") leans towards letting VoiceOS do the wording. Decide after the skeleton works.

## Getting the game (unverified — test first)

- **Active tab URL:** unknown whether VoiceOS passes the browser's current URL to the model or to tools. Test
  that first. Fallback on macOS: the integration reads it itself, e.g.
  `osascript -e 'tell application "Google Chrome" to get URL of active tab of front window'` (Safari/Arc differ).
- **Opening the web app:** the integration runs `open http://localhost:5173` after the backend has the game.
- **chess.com PGN:** game URLs look like `https://www.chess.com/game/live/<id>` (or `/game/daily/<id>`). The
  official public API has no fetch-by-ID; it serves monthly archives per player
  (`https://api.chess.com/pub/player/<username>/games/<yyyy>/<mm>`, each game has `url` and `pgn`). So find the
  players and date first, then look the game up in the archive by URL. Check the real responses before coding.

## Stockfish

Measured with Stockfish 19 on a 14-core Linux machine, average over 5 positions (slowest in brackets):

| setting                        | per position         |
|--------------------------------|----------------------|
| depth 14, best move only       | ~90 ms (160 ms)      |
| depth 14, top 3 (MultiPV 3)    | ~580 ms (1.0 s)      |
| depth 18, best move only       | ~1–2 s (4.1 s)       |
| depth 18, top 3 (MultiPV 3)    | ~6 s (13.8 s)        |

- Use depth 14 everywhere. Depth 18 + MultiPV can overrun the 8 s fetch timeout, and evals from different depths aren't comparable.
- All analysis happens on game load, before the board is shown: every position with MultiPV 1 (~7–8 s for 80 plies),
  then the mistakes/blunders again with MultiPV 3 so "what would've been better?" is already cached. Stream
  `analysis.progress` over the websocket so the web app can show a loading state.
- Nothing is computed while the user asks questions. The one exception: "what if I'd played X?" for a move that
  isn't in the cache needs one new position on demand (~0.1–0.2 s); the engine's PV gives the follow-up line.
- Run native Stockfish as one long-lived UCI subprocess in the server (not WASM in the browser). Cache results by FEN.
- Lichess's PGN export can include evals (`?evals=true`) when the game was analysed on Lichess. That's a shortcut when present; don't rely on it.

## Conventions

- TypeScript everywhere, Bun as runtime and package manager.
- Hackathon code: no auth, no retries, no premature abstractions. Make it work, keep it readable.
- Chess logic uses chess.js. Never let the LLM decide what is legal or what a position contains.
