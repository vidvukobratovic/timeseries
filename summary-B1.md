# Track B — Status and File Guide

Track B is the "voice layer" of the project: it's the code that lets you talk to the chess
coach. It doesn't know anything about chess analysis itself (Stockfish, move classification —
that's Track A's job) and it doesn't draw the board (that's Track C's job). Its only jobs are:
(1) get the PGN of a Lichess game, (2) expose a set of voice-callable "tools" that ask the
backend questions and speak the answers back, in a way VoiceOS understands.

This file explains what each created file does and why it exists, then lists what's still
missing or blocked.

---

## File-by-file

### `packages/game-source/index.ts`

**Plain English:** This is the only piece of code that talks to Lichess directly. Give it a
game URL, it hands back the raw game data (who played, who won, how it ended, the full move
list).

**Technical:** Exports `fetchGame(url: string)`. It:
1. Regex-matches `lichess.org/{8-char-id}` out of the URL (handles `/game/`, `/game/export/`,
   and trailing query strings/paths). Throws `GameSourceError` with code `bad_url` if nothing
   matches — this is why a non-Lichess link (e.g. a GitHub URL) fails loudly instead of
   silently.
2. Calls `GET https://lichess.org/game/export/{id}` with `Accept: application/x-chess-pgn`,
   wrapped in an 8-second timeout. No auth — Lichess serves public games without a token.
3. Pulls `White`, `Black`, `Result`, `Termination` out of the PGN's tag section with a small
   regex helper (`readTag`) — no PGN parsing library, because that's overkill for reading four
   tag lines.
4. Returns `{ id, source: 'lichess', url, pgn, white, black, result, termination }`.

**Why it's a separate package and not inline in `integration/`:** so it's independently
testable (see below) and so Track A can eventually import it too, per architecture.md's team
split — the backend calls the same `fetchGame` to do its own PGN fetch when `POST /api/game`
comes in.

### `packages/game-source/types.ts`

**Plain English:** A shared vocabulary file — the names and shapes of all the chess-review
concepts (a "move", a "blunder", a "cursor position") that both the game-source package and
the voice tools need to agree on.

**Technical:** TypeScript interfaces/types copied and adapted from architecture.md's "Shared
contract" section (`Side`, `Mode`, `Classification`, `Highlights`, `ExplainFacts`, `MoveInfo`,
`CursorState`, `GameSummary`, `ExplainResponse`, `WhatIfResponse`, `MomentResult`, `ApiError`),
with `source` narrowed to the literal `'lichess'` instead of `'chesscom' | 'lichess'`, since
chess.com is cancelled for this project. This file exists instead of importing
`packages/shared/contract.ts` because you told me contract.ts is off-limits/stale for this
work, and you chose "new local file" over duplicating these shapes inline inside
`integration/server.ts`.

### `packages/game-source/index.test.ts`

**Plain English:** Proof that `fetchGame` actually works against a real game, not just in
theory.

**Technical:** Uses `bun:test` against the real network (no mocking) with the test game
`https://lichess.org/game/x3yzbEtK`. Checks the parsed id/source/url/white/black are correct,
and that the game is not live (`result !== '*'`, has a real termination string — not pinned to
an exact value, because this specific game was mid-game when first chosen for testing and
finished by the time of a later test run; pinning an exact result would make the test flaky on
re-runs of a game that's still a live object on Lichess, not a fixed fixture).

### `integration/narration.ts`

**Plain English:** The "how to phrase it" toolbox — small functions that turn raw chess data
(a ply number, a side, a SAN move) into the words VoiceOS will actually speak, kept separate so
they can be tested without needing a running server or network.

**Technical:** Pure functions, no I/O:
- `sideOfPly(ply)` — odd ply = white's move, even = black's, per architecture.md's ply
  convention (ply 0 = start position).
- `moveLabel(ply, san, side?)` — formats `"14. Nf3"` for white or `"14... Nxe5"` for black;
  falls back to `"move N"` if no SAN is available yet.
- `speaker(side, userSide, white, black)` — returns `"you"` if this side is the user's side
  (from `userSide`, sourced from `CHESS_USERNAME`), otherwise the player's name — this is what
  makes the coach say "your blunder" instead of "MatthewG-p4p's blunder" when you're the one
  reviewing.
- `looksLikeLiveGame(result, termination)` — the **post-game-only guard**: a Lichess PGN's
  `Result` tag is literally `"*"` until the game ends; this function is the single source of
  truth for "is this game still being played," which the whole product must never act on
  during.
- `glanceResult`, `trimTitle`, `trimSubtitle` — build the `_voiceos_glance` card payload and
  enforce VoiceOS's silent-truncation limits (60 chars for titles, 72 for list subtitles) so
  cards don't vanish without explanation.

### `integration/narration.test.ts`

**Plain English:** Proof the phrasing logic handles the tricky cases correctly — especially
the "don't act on a live game" rule, which is a safety-relevant behavior, not just cosmetic.

**Technical:** 11 `bun:test` cases covering `moveLabel` formatting (white/black/missing-SAN/
explicit-side-override), `speaker` (user's side, opponent's side, no `userSide` at all), and
`looksLikeLiveGame` (unterminated, finished-by-checkmate/time-forfeit/draw, and termination text
that mentions "in progress"). These are fixture-based and deterministic — unlike the real
Lichess game in `game-source`, they can't become stale just because a real game finished.

### `integration/server.ts`

**Plain English:** The actual voice assistant backend — this is the program VoiceOS runs when
you talk to it. It defines every voice command ("open this in the analysis tool," "go to move
12," "why was that bad?") and what each one does: call the real chess backend, get an answer,
and phrase it as speech.

**Technical:** An MCP (Model Context Protocol) stdio server built with
`@modelcontextprotocol/sdk`'s `McpServer` + `StdioServerTransport` — the standard way to expose
tools to an MCP-compatible host like VoiceOS, since there's no VoiceOS-specific SDK on npm.
Reads `BACKEND_URL`/`SERVER_URL` (defaults to `http://localhost:8787`).

Key building blocks:
- `backendFetch<T>(path, init)` — wraps every call to `apps/server`: adds an 8-second timeout
  (`AbortSignal.timeout(8000)`), parses JSON, and if the backend returns its documented
  `{ error: { code, message } }` shape, throws using that `message` directly (so what VoiceOS
  reads aloud is always the backend's own plain-English explanation, never a generic "it
  failed").
- `readActiveChromeTabUrl()` — shells out to `osascript -e 'tell application "Google Chrome" to
  get URL of active tab of front window'` to get the URL of whatever Chrome tab you're looking
  at. This is the macOS fallback from architecture.md's risk list, used because it's still
  unverified whether VoiceOS passes the active tab URL to tools automatically.
- `loadAndSummarize(url)` — the shared logic behind both `load_game` and `open_current_game`:
  1. Calls `fetchGame(url)` and checks `looksLikeLiveGame` **before touching the backend at
     all** — if the game's still being played, it returns "come back once it's over" and
     stops, satisfying the "never act during a live game" rule.
  2. `POST /api/game { url }` to tell the backend to start analysing.
  3. Long-polls `GET /api/summary?waitMs=7000` up to twice (so ~14s total) — matches
     architecture.md's note that analysis takes 6–9s, close to the 8s fetch timeout, so one
     poll might legitimately come back "still analyzing."
  4. Once ready, picks the worst move (ranked blunder > mistake > inaccuracy) and builds both
     a spoken sentence and a `_voiceos_glance` card (header + accuracy stats + worst-moment
     key/value).

The 9 tools, each registered with `server.registerTool(name, config, handler)`:
| Tool | What it actually does |
|---|---|
| `open_current_game` | Reads the active Chrome tab via osascript, then runs `loadAndSummarize`. |
| `load_game({url})` | Same as above, but you give it the URL directly — the fallback path if tab-reading isn't available yet. |
| `go_to_move({moveNumber, side})` | `POST /api/cursor`, speaks the move label + classification (see "known gap" below). |
| `step({delta})` | `POST /api/step`, speaks the move label + SAN after moving forward/back by `delta` plies. |
| `next_moment({kind, direction})` | `POST /api/moment`, jumps to the next/previous blunder, mistake, or key moment and speaks what it finds (or says there isn't one). |
| `back_to_overview()` | `POST /api/mode { mode: 'overview' }`, says "back to the summary." |
| `explain_move({ply?})` | `POST /api/explain`, speaks the classification plus whatever facts the backend actually returned (hanging pieces, cheaper-piece attacks, refutation) — never invents a reason that isn't in the response. |
| `what_if({ply?, san})` | `POST /api/whatif`, speaks whether the alternative move would've been better/worse/about the same, plus the resulting line. |
| `save_lesson()` | Stub only — logs to stderr and returns a placeholder message. No real saving yet (deferred scope). |

Every tool's result is shaped `{ content: [{ type: "text", text: JSON.stringify({ message,
...data, ..._voiceos_glance }) }] }` — `message` is what gets narrated, `_voiceos_glance` is
the small on-screen card, and every fact in the card also appears in `message` so nothing is
card-only.

### `integration/voiceos.integration.json`

**Plain English:** The install file VoiceOS reads to know this integration exists — its name,
how to launch it, what tools it offers, and what permissions it needs.

**Technical:** `schemaVersion: 1`, `runtime: { kind: "local-mcp", command: "bun", args: ["run",
"server.ts"] }` — tells VoiceOS to run `server.ts` as a local stdio subprocess. Declares a
`network` permission for `localhost` (so it can reach `apps/server`) and `lichess.org` (so
`fetchGame` can reach Lichess directly) — flagged in a `note` field as unverified, since the
docs don't confirm whether VoiceOS's network permission even recognizes `localhost`. Lists all
9 tools with JSON-schema input definitions matching `server.ts`'s zod schemas. Only
`save_lesson` has a `confirmation` block — every read-only tool (navigation, explanation,
what-if) deliberately has none, per the rule that only acting tools ask for confirmation.

### `integration/verify.ts`

**Plain English:** A stand-in for VoiceOS, so I (and you) can sanity-check the tools without
needing the real app or a running backend.

**Technical:** Uses the MCP SDK's `Client` + `StdioClientTransport` to spawn `server.ts` as a
subprocess exactly like a real MCP host would, then: lists tools and checks all 9 expected
names are registered; calls `load_game` on the test game (expects either the live-game refusal
or, since the backend doesn't exist, a clear "can't reach the backend" error — not a crash);
calls `go_to_move` with no backend running (same clear-error check); calls `open_current_game`
and confirms it genuinely reads whatever Chrome tab is currently open. Run with
`bun run integration/verify.ts`.

### `REQUIREMENTS-FOR-TRACK-A.md`

**Plain English:** A handoff note for whoever builds the actual backend (`apps/server`),
listing exactly what Track B needs from it, since that doesn't exist yet.

**Technical:** Endpoint-by-endpoint checklist (every REST call `server.ts` makes, in call
order), the expected response shape for each, the default `SERVER_URL`
(`http://localhost:8787`), the error shape Track B expects (`{ error: { code, message } }`),
and — most importantly — a flagged **contract gap**: architecture.md says `/api/cursor` and
`/api/step` return bare `CursorState` (`ply, fen, mode`), but `go_to_move`/`step` are supposed
to narrate a move's SAN/classification, which isn't in that shape. Track B currently *assumes*
the real backend response includes those extra fields; this doc tells Track A's builder that
assumption exists so it isn't a surprise later.

### Root `package.json`, `bun.lock`, workspace `package.json`s

**Plain English:** The plumbing that lets this project actually install and run its
dependencies.

**Technical:** Root `package.json` declares a Bun workspace (`packages/*`, `integration`).
`packages/game-source/package.json` exports `.` (→ `index.ts`) and `./types` (→ `types.ts`) so
`integration/server.ts` can `import { fetchGame } from "game-source"` and `import type {...}
from "game-source/types"`. `integration/package.json` depends on `@modelcontextprotocol/sdk`,
`zod`, and `game-source` (as a workspace link). Bun itself was installed via Homebrew for this
work, since only Node was present before.

---

## Not done / blocked

- **No live VoiceOS test.** Everything above is built and manifest-ready, but actually
  installing it in VoiceOS (Settings → Agent Mode → Integrations → Install from folder →
  `integration/`, click Reload, then speak a command) is a manual step only you can do — I
  can't drive the native VoiceOS app myself.
- **No `apps/server` exists.** Every backend-calling tool currently fails with a clear "Is
  apps/server running?" error — that's correct, expected behavior right now, not a bug.
  Nothing end-to-end can be demoed until Track A ships at least the Day-0 mock server.
- **Contract gap, unresolved** (see `REQUIREMENTS-FOR-TRACK-A.md`): `go_to_move`/`step` assume
  `/api/cursor`/`/api/step` return more than the documented bare `CursorState`. If the real
  backend doesn't send `san`/`classification` along with it, those two tools will narrate just
  "move N" with no extra detail — a silent degradation, not a crash.
- **Active-tab reading is osascript + Chrome only**, and still unverified against VoiceOS
  itself — it works standalone (proven against your real Chrome tab), but whether VoiceOS also
  or instead hands tools the tab URL directly is unknown until you test it live.
- **`save_lesson` has no real persistence** — stub only, by design (deferred scope).
- **The sample game is a live Lichess game, not a fixture** — it was in progress when first
  chosen and finished mid-session. The safety-critical logic (`looksLikeLiveGame`) is covered
  by deterministic fixtures in `narration.test.ts` so this can't recur there, but
  `game-source/index.test.ts`'s real-network test only checks "the game has finished," not an
  exact result/termination string, since that value will keep changing if this URL gets reused
  later for a different game.
