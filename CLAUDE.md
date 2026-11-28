# Chess Coach × VoiceOS (hackathon project)

A free, voice-driven chess coach. You're on chess.com looking at a finished game and say "open this in the
analysis tool". VoiceOS takes the game from the active browser tab (no URL to say or paste) and opens our web
app in a new tab with that game already loaded. Stockfish has judged every move before the board appears. Then
you review by voice: "where was the first mistake?", "why was that bad?", "explain it differently",
"what if I'd played Nf3 instead?". The web app shows the board; VoiceOS answers out loud and shows small
notch cards. Post-game review only — never help during a live game.

**`user-flow.md` is the source of truth for product behaviour** (what the user says, sees and hears).
**`architecture.md` is the source of truth for architecture.** If this file disagrees with either, they win.
Update this file to match.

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

## Architecture and tracks

**`architecture.md` is the source of truth for architecture** (tracks, contract, endpoints, events, build order
per track). `user-flow.md` still wins on product behaviour. If this file disagrees with `architecture.md`,
`architecture.md` wins; update this file to match.

Three tracks build in parallel and meet only at `packages/shared/contract.ts`. A track never edits another
track's code.

| Track | Folder | Owns |
|---|---|---|
| A — Backend | `apps/server` | Stockfish pool, precompute, session state, REST, websocket |
| B — VoiceOS + game source | `integration/`, `packages/game-source` | Voice tools, narration rules, tab URL parsing, chess.com fetch |
| C — Web app | `apps/web` | Overview and review views, board highlights, eval graph, what-if preview |

The backend is the hub: VoiceOS calls its REST endpoints, the web app listens to its websocket (and calls
REST for optional clicks), and neither talks to the other directly.

**Two modes, switched by voice:** `CursorState.mode` is `"overview"` or `"review"`. Mode lives on the cursor,
so entering review is one `cursor.changed` event, not two that can arrive out of order. There is no
`mode.changed` event.
- `overview`: board frozen on the final position + report card (players, result, termination, accuracy both
  sides, inaccuracy/mistake/blunder counts, eval graph). Shown on load and on "back to the overview".
- `review`: entered by any navigation. Board at `cursor.fen`, a strip with the move label ("14… Nxe5") and
  its classification, and the eval graph with the current ply marked.

**Decided:**
- **Explanations:** VoiceOS's own model does the wording. `/api/explain` and `/api/whatif` return facts only
  (`ExplainFacts`: win% lost, material after move and after the best line, refutation, engine line, hanging and
  attacked-by-cheaper squares). The backend never writes prose. "Explain it differently" re-narrates the same
  facts without a new call. The voice model never chooses squares: `highlights` come from the same facts.
- **Stockfish:** native Stockfish 19, a pool of `STOCKFISH_WORKERS` (default 4) single-threaded processes,
  depth 14, behind `analyzePositions(fens, { depth, multiPv }) -> EngineResult[]`.
- **Classification:** Lichess formulas. Win% lost by the mover ≥ 5 / 10 / 15 = inaccuracy / mistake / blunder;
  played move = engine best → `best`; otherwise `good`. Key moments: every mistake and blunder (at most ~10;
  if fewer than 3, the largest swings). MultiPV 3 alternatives at key moments only.
- **Trigger, phased:** day one ships `load_game({ url })`; `open_current_game()` (reads the active tab) is the
  goal and calls the same endpoint.
- **What-if preview:** `line.preview` steps the board through the line with a "What if" marker; the next
  `cursor.changed` reverts it. What-if never moves the cursor.
- **Opening the web app:** after analysis, the backend opens it in a new tab only if no client is connected to
  `/ws`, so reloads don't stack tabs.
- **Save lesson:** deferred. When picked up: an in-memory flag, and the only tool with a confirmation.

**Voice tools (Track B) → endpoints (Track A):**

| Tool | Calls | Speaks |
|---|---|---|
| `open_current_game()` | read active tab → `POST /api/game`, then `GET /api/summary?waitMs=7000` | result, how it ended, user's accuracy, worst moment |
| `load_game({ url })` | same, with a given URL (day-one fallback) | same |
| `go_to_move({ moveNumber, side })` | `POST /api/cursor` | move label + classification |
| `step({ delta })` | `POST /api/step` | move label + SAN |
| `next_moment({ kind, direction })` | `POST /api/moment` | move label + one-line fact |
| `back_to_overview()` | `POST /api/mode { mode: "overview" }` | nothing, or "back to the summary" |
| `explain_move({ ply? })` | `POST /api/explain` | the key fact first, then offer more |
| `what_if({ ply?, san })` | `POST /api/whatif` | better / worse / about the same, plus the line |
| `save_lesson()` (deferred) | TBD | confirmation required |

`ply` is optional and defaults to the current cursor. `/api/moment` is a POST with a JSON body (it moves the
cursor). Websocket events: `state.snapshot` (on connect), `analysis.progress`, `game.loaded`,
`cursor.changed`, `highlight.changed`, `line.preview`; every message is `{ type, payload }`.

**Config:** `CHESS_USERNAME` (A, B: sets `userSide`, board orientation, "your blunder"), `STOCKFISH_PATH`,
`STOCKFISH_WORKERS`, `STOCKFISH_DEPTH` (A), `SERVER_URL` (B, C: backend base URL, default http://localhost:8787).

**Test game:** chess.com 188107333462 (VIDPRIME vs. JokerDance, 41 plies). Expected: accuracy 78 / 73,
4 / 4 blunders; 6. Rxh3 (ply 11) refuted by Bxh3.

## Repo layout

```
apps/
  server/          Bun + Hono backend (REST + websocket via Bun.serve), port 8787
  web/             Vite + React + TypeScript, react-chessboard, port 5173 (has a dev-only fake server)
integration/       VoiceOS integration folder (voiceos.integration.json + server.ts)
packages/
  shared/          contract.ts — the API/websocket types. Source of truth. Change it only as a team.
  game-source/     fetchGame(url) — chess.com/Lichess PGN fetch (Track B, runs inside the backend)
architecture.md    architecture — tracks, contract, build order per track
user-flow.md       product behaviour — what the user says, sees and hears
```

## Contract rules

- `packages/shared/contract.ts` defines every endpoint body/response and websocket event, and mirrors the
  "Shared contract" section of `architecture.md`. Server, web app and integration all import from it.
  Never invent fields locally. Changes: message all three owners, then one PR to `contract.ts`.
- One "current game" session on the server. Voice tools never pass a game ID.
- Positions are addressed by `ply`: 0 = starting position, 1 = after White's first move, etc.
  Move number + side → ply: `(n - 1) * 2 + (side === "black" ? 2 : 1)` (`moveToPly`).
- Every endpoint that moves the cursor sets `mode` to `review`.
- Errors are `{ error: { code, message } }`; VoiceOS reads `message` aloud, so keep it one plain sentence.
- Every state change on the server broadcasts a websocket event; the web app never polls and never moves its
  own cursor (clicks call REST and wait for `cursor.changed`).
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
- Read-only tools (navigation, explanations, what-if) must NOT declare a confirmation. `load_game` (and the later
  "open this" tool) doesn't either: the flow goes straight from "open this" to the board. Acting tools
  (save_lesson) MUST declare one.
- Backend URL comes from `process.env.SERVER_URL` (default http://localhost:8787).
  The docs give the permission as `{ "kind": "network", "domains": ["api.example.com"] }` and say nothing about
  localhost, ports, IPs or http://, or whether local-mcp integrations are restricted to the listed domains at all.
  **Unverified — test first** with a one-tool probe that fetches `/health`, trying in turn: `["localhost"]`,
  `["localhost:8787"]`, `["127.0.0.1"]`, and no `permissions` field. If all are blocked, put the backend
  behind an HTTPS tunnel (cloudflared/ngrok) and list that domain.
- Use `AbortSignal.timeout(8000)` on fetches. Throw errors that say what to fix.
- Logs: write to stderr (`console.error`); VoiceOS shows them in the integration's log view. Never log secrets.
- VoiceOS runs on macOS only, so the real-app tests need a Mac. On Linux, test the tools by calling the MCP
  server over stdio from a hand-written `verify.ts`; then type commands into VoiceOS before speaking them.
- Explanation tools return computed facts only; VoiceOS's model narrates them (decided, see above). So every fact
  the user might hear must be in the tool JSON, in plain field names the model can read aloud.
- Analysis takes ~6–9 s, close to the 8 s timeout: `POST /api/game` returns at once, then long-poll
  `GET /api/summary?waitMs=7000` (poll once more if still analysing). The summary is the only bulk data
  VoiceOS holds; per-move tools return one ply.

## Getting the game (unverified — test first)

- **Active tab URL (Track B spike, not a dependency):** unknown whether VoiceOS passes the browser's current URL
  to the model or to tools. Until that's known, `load_game({ url })` is the trigger. Fallback on macOS: the integration reads it itself, e.g.
  `osascript -e 'tell application "Google Chrome" to get URL of active tab of front window'` (Safari/Arc differ).
- **Opening the web app:** the backend opens it after analysis, only if no client is connected to `/ws`.
- **chess.com PGN** (`packages/game-source`): accept `/game/live/{id}` and `/analysis/game/live/{id}` (ignore
  query strings). The public API has no fetch-by-ID, so: `https://www.chess.com/callback/live/game/{id}`
  (internal, may change) gives White, Black, Date and Termination; then find the game in
  `https://api.chess.com/pub/player/{white}/games/{yyyy}/{mm}` by `url` (try Black's archive, and the previous
  month). Send a `User-Agent`; make requests one at a time (parallel gets 429). Unverified: how fast a
  just-finished game reaches the archive (docs say up to 12 h).

## Stockfish

Measured with Stockfish 19 on a 14-core Linux machine, average over 5 positions (slowest in brackets):

| setting                        | per position         |
|--------------------------------|----------------------|
| depth 14, best move only       | ~90 ms (160 ms)      |
| depth 14, top 3 (MultiPV 3)    | ~580 ms (1.0 s)      |
| depth 18, best move only       | ~1–2 s (4.1 s)       |
| depth 18, top 3 (MultiPV 3)    | ~6 s (13.8 s)        |

- Use depth 14 everywhere. Depth 18 + MultiPV can overrun the 8 s fetch timeout, and evals from different depths aren't comparable.
- All analysis happens on game load, before the board is shown: every position with MultiPV 1, then the key
  moments with MultiPV 3. On the 41-ply test game with the 4-worker pool: ~2.9 s + ~2.9 s, ~6 s total
  (est. ~9 s for 80 plies). Stream `analysis.progress` (at least every 10%) so the web app can show a loading state.
- Nothing is computed while the user asks questions. The one exception: "what if I'd played X?" for a move that
  isn't in the cache needs one new position on demand (~0.1–0.2 s); the engine's PV gives the follow-up line.
- Run native Stockfish as a pool of 4 single-threaded UCI processes sharing one queue (not WASM in the browser).
  One multi-threaded process was slower (27 s vs. 12 s) and picked different key moments between runs.
  Restart a worker that dies and requeue its position. Cache results by FEN.
- Lichess's PGN export can include evals (`?evals=true`) when the game was analysed on Lichess. That's a shortcut when present; don't rely on it.

## Conventions

- TypeScript everywhere, Bun as runtime and package manager.
- Hackathon code: no auth, no retries, no premature abstractions. Make it work, keep it readable.
- Chess logic uses chess.js. Never let the LLM decide what is legal or what a position contains.
