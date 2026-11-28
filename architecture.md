# Chess Coach x VoiceOS — Architecture

Nov 28, 2026 · @Vid

## Overview

Three people build in parallel against one frozen contract (`packages/shared/contract.ts`): backend, VoiceOS layer, web app. Each track section below is self-contained, so its owner can hand it to their agent as the brief.

**What we're building:** a post-game chess coach driven by voice. On a finished chess.com game, the user says "open this in the analysis tool". VoiceOS reads the game id from the active tab, the backend fetches and analyses the game with Stockfish, and the web app shows a report card. The user then talks through the game ("show me my blunders", "why was that bad?", "what if I'd castled?"). VoiceOS narrates, and the board highlights the squares it's talking about.

**Source of truth:** `user-flow.md` in the repo for product behaviour; this doc for architecture; `contract.ts` for every shape that crosses a track boundary. Where this doc and the older plan overview disagree, this doc wins.

**Ground rules (from CLAUDE.md):**

- Stockfish and chess.js decide what is true; the language model only decides wording.
- Everything is precomputed at load. Questions are cache lookups, except a what-if on a move nobody analysed.
- The web app never keeps its own state: it renders what the server broadcasts and never polls.
- Review is post-game only. The assistant never acts during a live game.
- Only acting tools (save-lesson, deferred) ask for confirmation.

**Team split:**

| Track | Owner | Folder | Owns |
| --- | --- | --- | --- |
| A — Backend | TBD | `apps/server` | Stockfish pool, precompute, session state, REST, websocket |
| B — VoiceOS + game source | TBD | `integration/`, `packages/game-source` | Voice tools, narration rules, tab URL parsing, chess.com fetch |
| C — Web app | TBD | `apps/web` | Overview and review views, board highlights, eval graph, what-if preview |

The one change from a plain frontend/backend/voice split: the chess.com fetch moves to Track B as a standalone package that Track A imports. The backend is the heaviest track (engine pool, precompute, facts, endpoints), and the VoiceOS layer is thin. The fetch is self-contained, testable on its own, and sits next to the URL parsing VoiceOS already does. If you'd rather keep a strict three-way split, move `packages/game-source` back to Track A; nothing else changes.

## System diagram

The backend is the hub: VoiceOS calls its REST endpoints, the web app listens to its websocket, and neither talks to the other directly.

![System architecture: 3 tracks, 1 contract](architecture-diagram.webp)

The game-source package is built by Track B but runs inside the backend process. Dashed lines show that every track imports the shared contract.

**One request, end to end** ("why was that a blunder?"):

1. VoiceOS picks `explain_move` and calls `POST /api/explain` with no `ply`, so the backend uses the current cursor.
2. The backend reads that ply's precomputed `facts` and `highlights` from the session cache (under 1 ms).
3. It broadcasts `highlight.changed`; the web app draws the squares and arrows.
4. It returns the facts; VoiceOS narrates them, naming the same squares the board shows.

## Shared contract

All three tracks import these shapes from `packages/shared/contract.ts`; nobody codes against a shape that isn't in it. The contract is frozen together on day 0 (see Integration plan). Any later change goes through a short message to all three owners, then one PR to `contract.ts`.

### Types

```ts
type Side = 'white' | 'black';
type Mode = 'overview' | 'review';
type Classification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

interface Highlights {
  squares: { square: string; style: 'hanging' | 'attacker' | 'target' | 'good' }[];
  arrows: { from: string; to: string; style: 'best' | 'played' | 'threat' }[];
}

interface ExplainFacts {
  winPctLost: number;            // by the mover, 0-100
  materialAfterMove: number;     // centipawns, mover's POV
  materialAfterBestLine: number; // after the engine's best continuation
  refutation: string | null;     // opponent's best reply, SAN
  engineLine: string[];          // best line from the position before the move, SAN
  hanging: string[];             // squares of the mover's undefended attacked pieces
  attackedByCheaper: string[];   // squares of pieces attacked by a lower-value piece
}

interface Alternative { san: string; winPct: number; line: string[] }

interface MoveInfo {
  ply: number;                   // 1-based
  san: string;
  fenAfter: string;
  side: Side;
  evalCp: number | null;         // White POV
  evalMate: number | null;       // White POV
  winPct: number;                // White win %, 0-100
  bestMove: string;              // SAN
  classification: Classification;
  facts: ExplainFacts;
  highlights: Highlights;
  alternatives?: Alternative[];  // top 3, key moments only
}

interface CursorState { ply: number; fen: string; mode: Mode }  // ply 0 = start

interface GameState {
  status: 'idle' | 'analyzing' | 'ready';
  game?: {
    id: string; source: 'chesscom' | 'lichess'; url: string;
    white: string; black: string; result: '1-0' | '0-1' | '1/2-1/2';
    termination: string;         // e.g. 'VIDPRIME won by checkmate'
    userSide: Side | null;       // from CHESS_USERNAME; null if the user didn't play
  };
  moves: MoveInfo[];
  overview?: {
    accuracy: { white: number; black: number };
    counts: Record<Side, { inaccuracy: number; mistake: number; blunder: number }>;
    evalSeries: number[];        // White win probability 0-1, one per ply, index 0 = start
    keyMoments: number[];        // plies
  };
  cursor: CursorState;
  highlights: Highlights;        // what the board shows right now
}

interface GameSummary {           // what VoiceOS gets after load; no per-ply cache
  result: string; termination: string; userSide: Side | null;
  accuracy: { white: number; black: number };
  counts: GameState['overview']['counts'];
  keyMoments: { ply: number; moveLabel: string; san: string; classification: Classification; oneLine: string }[];
}
```

### REST endpoints

Every endpoint that moves the cursor also sets `mode` to `review`. `ply` is optional wherever listed and defaults to the current cursor.

| Endpoint | Body or query | Returns | Broadcasts |
| --- | --- | --- | --- |
| `POST /api/game` | `{ url }` | `{ status: 'analyzing', gameId }` at once | `analysis.progress`, then `game.loaded` |
| `GET /api/summary` | `?waitMs=7000` | `GameSummary` once ready, else `{ status, percent }` | — |
| `POST /api/cursor` | `{ ply }` or `{ moveNumber, side }` | `CursorState` | `cursor.changed` |
| `POST /api/step` | `{ delta }` | `CursorState` | `cursor.changed` |
| `POST /api/moment` | `{ kind: 'blunder' \| 'mistake' \| 'key', direction: 'next' \| 'prev' }` | `CursorState` + that move's `MoveInfo`, or `{ none: true }` | `cursor.changed` |
| `POST /api/mode` | `{ mode }` | `CursorState` | `cursor.changed` |
| `POST /api/explain` | `{ ply? }` | `{ ply, moveLabel, san, classification, bestMove, facts }` | `highlight.changed` |
| `POST /api/whatif` | `{ ply?, san }` | `{ ply, san, line, winPctPlayed, winPctAlt, delta, cached }` | `line.preview`, `highlight.changed` |

Errors are `{ error: { code, message } }` with codes `no_game`, `analyzing`, `illegal_move`, `bad_url`, `fetch_failed`, `not_found`. VoiceOS reads `message` aloud, so keep it one plain sentence.

### Websocket events

One socket at `/ws`; every message is `{ type, payload }`.

| Event | Payload | When |
| --- | --- | --- |
| `state.snapshot` | `GameState` | Immediately on connect, so a refresh mid-analysis isn't blank |
| `analysis.progress` | `{ percent }` | During analysis, at least every 10% |
| `game.loaded` | `GameState` | Only when analysis is ready |
| `cursor.changed` | `CursorState` | Any cursor or mode change; also clears highlights and any preview |
| `highlight.changed` | `Highlights` | With each explain or what-if answer |
| `line.preview` | `{ fromPly, san: string[], fens: string[] }` | With a what-if answer; reverted by the next `cursor.changed` |

`mode` lives on `CursorState`, so entering review is one event, not two that can arrive out of order. There is no separate `mode.changed`.

### Config

| Variable | Used by | Purpose |
| --- | --- | --- |
| `CHESS_USERNAME` | A, B | Who "I" is: sets `userSide`, board orientation, and narration ("your blunder") |
| `STOCKFISH_PATH` | A | Path to the Stockfish 19 binary |
| `STOCKFISH_WORKERS` | A | Pool size, default 4 |
| `STOCKFISH_DEPTH` | A | Default 14 |
| `SERVER_URL` | B, C | Backend base URL for tools and the web app |

## Track A — Backend (`apps/server`)

Track A owns every endpoint and event in the contract, the Stockfish pool, the precompute pass and the single session's state. No other track writes server code; Track A imports `packages/game-source` (Track B) to fetch the PGN.

### Load pipeline

1. `POST /api/game { url }` → call `fetchGame(url)` from `packages/game-source`, which returns PGN plus headers. Reply `{ status: 'analyzing' }` straight away.
2. Replay the PGN with chess.js to get every FEN.
3. Judge every position on the Stockfish pool (single PV, depth 14). Broadcast `analysis.progress` as positions finish.
4. Compute win%, classification, accuracy, counts and `evalSeries`. Pick key moments (every mistake and blunder, at most about 10; if fewer than 3, take the largest swings).
5. At key moments only, run MultiPV 3 for `alternatives`.
6. Build `facts` and `highlights` for every ply (below).
7. Set `status: 'ready'`, broadcast `game.loaded`, release any waiting `GET /api/summary`.
8. If no web client is connected to `/ws`, open the web app in a new browser tab. Otherwise do nothing, so reloads don't stack tabs.

### Stockfish

Decided and measured: a local native binary (Stockfish 19), run as a pool of `STOCKFISH_WORKERS` (default 4) single-threaded processes that each take the next position from a shared queue. One multi-threaded process was slower (27 s vs. 12 s) and picked different key moments between runs, so don't use it.

| Measured on a 41-ply game (14-core Linux, depth 14) | Time |
| --- | --- |
| Judge every move | \~2.9 s |
| Top-3 alternatives at 9 key moments | \~2.9 s |
| Total precompute | \~6 s (est. \~9 s for 80 plies) |
| Cached explain or best move | < 1 ms |
| Live what-if, one move | \~90 ms |
| Live what-if with 3 alternative replies | \~340 ms |

Wrap the pool behind `analyzePositions(fens, { depth, multiPv }) -> EngineResult[]`, so tests can swap in a fake. Restart a worker that dies mid-game and requeue its position.

### Classification and accuracy

Use Lichess's formulas, so results are stable and documented. They won't match chess.com's numbers; say so if anyone asks. Win% from centipawns (White POV; mate counts as 100 or 0):

```latex
\text{win\%} = 50 + 50\left(\frac{2}{1 + e^{-0.00368208 \cdot cp}} - 1\right)
```

Per move, take the win% the mover lost (from their own POV). Loss of at least 5 / 10 / 15 points = inaccuracy / mistake / blunder; the played move equal to the engine's best = `best`; anything else = `good`. Per-move accuracy is `103.1668 × e^(−0.04354 × loss) − 3.1669`, clamped to 0–100, averaged per side. The test game gave 78 (White) and 73 (Black) with 4 blunders each. Keep the thresholds in one constants file; they may need tuning.

### Explain facts

The simple "attacked and undefended" check is not enough. On the test game it missed why 6. Rxh3 was bad: the rook was defended by the g2 pawn, but Bxh3 still won a rook for a bishop. So for every ply, `facts` carries:

- `refutation`: the opponent's best reply, from the next position's engine result
- `materialAfterBestLine`: material after playing out the engine line, not just after the move
- `attackedByCheaper`: pieces attacked by a lower-value piece (chess.js attack maps)
- `hanging`, `materialAfterMove`, `engineLine`, `winPctLost`

`highlights` come from the same facts: `hanging` squares red, the refutation as a `threat` arrow, the best move as a `best` arrow, the played move as a `played` arrow. The voice model never chooses squares.

### What-if

`POST /api/whatif { ply?, san }`: validate with chess.js (`illegal_move` if not legal). If `san` is one of that ply's cached alternatives, answer from cache (`cached: true`). Otherwise run one short live eval at depth 14 (\~90 ms), plus the opponent's best reply line. Broadcast `line.preview` and `highlight.changed`. Don't move the cursor.

### Build order

1. Skeleton server, `/ws` with `state.snapshot`, in-memory session, all endpoints returning contract-shaped mock data. Do this first: B and C test against it.
2. Stockfish pool + `analyzePositions`, with a timing test on the 41-ply test game.
3. Load pipeline end to end, using `packages/game-source` (or a saved PGN until it lands).
4. Classification, accuracy, `evalSeries`, key moments, `GET /api/summary`.
5. Navigation: cursor, step, moment, mode.
6. Facts + highlights, `/api/explain`, `highlight.changed`.
7. `/api/whatif` with cache-first and live fallback, `line.preview`.
8. The "open a tab only if no client" behaviour.

### Done when

- Posting the test game URL produces `game.loaded` in under 10 s, with accuracy 78 / 73 and 4 / 4 blunders.
- Every endpoint's response and every event validates against `contract.ts` types (a type-level test is enough).
- Explaining ply 11 (6. Rxh3) returns `refutation: 'Bxh3'` and a negative `materialAfterBestLine` for White.
- Two runs on the same game give identical key moments.

## Track B — VoiceOS layer and game source (`integration/`, `packages/game-source`)

Track B owns everything between the user's voice and the backend: the VoiceOS tools, how answers are spoken, reading the active tab, and fetching the game from chess.com. It calls the backend only through the contract and never writes server code.

### Game source package

`packages/game-source` exports one function that Track A calls:

```ts
fetchGame(url: string): Promise<{
  id: string; source: 'chesscom' | 'lichess'; url: string;
  pgn: string; white: string; black: string; result: string; termination: string;
}>
```

**Parse the URL.** Accept chess.com `/game/live/{id}`, `/analysis/game/live/{id}` (ignore query strings like `?username=&move=`), and Lichess `lichess.org/{8-char id}`. Anything else throws `bad_url`.

**chess.com.** The official public API cannot fetch a game by id. What worked on the test game:

1. `https://www.chess.com/callback/live/game/{id}`: an internal endpoint, not the public API, and it could change. It returns `pgnHeaders` with White, Black, Date and Termination.
2. `https://api.chess.com/pub/player/{white}/games/{yyyy}/{mm}`: find the game whose `url` ends in `/{id}` and take its `pgn`. Try Black's archive if White's misses, and the previous month if the game crossed midnight on the 1st.

Send a `User-Agent` header (403 is common without one). Make requests one at a time; parallel requests get 429. The PGN's `Termination` header is the "how it ended" text.

**Lichess (optional, cheap to add).** `GET https://lichess.org/game/export/{id}` returns the PGN directly, no token needed for public games.

**Unverified, test early:** how soon a just-finished chess.com game appears in the monthly archive. The docs say endpoints refresh at most every 12 hours, which would break a "just finished" demo. If it's slow, fall back to building the PGN from the callback response, or pick a demo game in advance.

### Voice tools

The goal trigger is "open this in the analysis tool" on a finished chess.com game, with the URL taken from the active tab. Day one, before tab reading works, ship `load_game({ url })`; both tools call the same endpoint.

| Tool | Calls | Speaks |
| --- | --- | --- |
| `open_current_game()` | Read active tab URL → `POST /api/game`, then `GET /api/summary?waitMs=7000` | Result, how it ended, the user's accuracy, the worst moment |
| `load_game({ url })` | Same, with a given URL (day-one fallback) | Same |
| `go_to_move({ moveNumber, side })` | `POST /api/cursor` | Move label + classification |
| `step({ delta })` | `POST /api/step` | Move label + SAN |
| `next_moment({ kind, direction })` | `POST /api/moment` | Move label + one-line fact |
| `back_to_overview()` | `POST /api/mode { mode: 'overview' }` | Nothing, or "back to the summary" |
| `explain_move({ ply? })` | `POST /api/explain` | The key fact first, then offer more |
| `what_if({ ply?, san })` | `POST /api/whatif` | Better / worse / about the same, plus the line |
| `save_lesson()` | Deferred | Confirmation required (the only acting tool) |

None of the tools above needs a confirmation. "Explain it differently" re-narrates the last facts without a new call.

**Waiting on analysis.** Analysis takes \~6–9 s, close to the 8 s fetch timeout. So `open_current_game` posts, says "Analysing your game…", then long-polls `/api/summary`. If it comes back still analysing, poll once more before saying it's taking longer than usual.

**Context budget.** The summary is the only bulk data VoiceOS holds. Per-move tools return one ply's facts. Never pull the full per-ply cache into the model.

### Narration rules

- Speak only facts present in the tool JSON. No engine opinions the backend didn't return.
- Use classifications ("a blunder"), never centipawns. Use win% only as "from winning to roughly equal".
- Name squares and pieces ("your knight on e5") so speech matches the board highlights.
- Say "you" and "your" using `userSide`; if it's null, use the players' names.
- Keep each answer short: the one key fact first, then offer more.
- Never act during a live game; if the tab shows a game in progress, say review is post-game only.

### Build order

1. `packages/game-source`: URL parsing + chess.com fetch, with a test on game 188107333462 (VIDPRIME vs. JokerDance). Check archive freshness on a game you just played.
2. `load_game` + spoken summary against Track A's mock server.
3. Navigation tools.
4. `explain_move` with the narration rules, once real facts are flowing.
5. `what_if`.
6. `open_current_game` once reading the active tab works; keep `load_game` as the fallback.
7. Lichess support, if time allows.

### Done when

- `fetchGame` returns the test game's PGN with `termination: 'VIDPRIME won by checkmate'`.
- On the real backend, "open this in the analysis tool" leads to a spoken summary in under 10 s.
- "Why was that a blunder?" on 6. Rxh3 mentions Bxh3 winning the rook, with the board highlighting h3.
- Every spoken fact can be traced to a field in the tool response.

## Track C — Web app (`apps/web`)

Track C owns the only visual in the product: a board page that renders whatever the server broadcasts. It keeps no state of its own beyond the latest `GameState`, never polls, and never writes server code. It builds against Track A's mock server from day 1.

### State handling

- Connect to `/ws`; the first message is `state.snapshot`. Replace local state with it. Reconnect with backoff and expect a fresh snapshot.
- `game.loaded` replaces the whole state. `cursor.changed` replaces `cursor`, clears highlights and any preview. `highlight.changed` replaces highlights. `line.preview` starts a preview. `analysis.progress` updates the loading bar.
- Clicks and arrow keys call `POST /api/cursor` and `POST /api/step`, then wait for `cursor.changed`. The web app never moves its own cursor.
- Orient the board from `game.userSide` (Black at the bottom if the user played Black).

### Views

| `status` / `cursor.mode` | What renders |
| --- | --- |
| `idle` | Empty board with "Say *open this in the analysis tool* on a finished chess.com game" |
| `analyzing` | Board at the start position, progress bar from `analysis.progress` |
| `ready` + `overview` | Board frozen on the final position; report card: players, result, `termination`, accuracy both sides, inaccuracy / mistake / blunder counts, eval graph |
| `ready` + `review` | Board at `cursor.fen`; a strip with move label ("14… Nxe5") and classification tag; the eval graph with the current ply marked |

**Eval graph:** plot `overview.evalSeries` (White win probability 0–1, one point per ply) as an area around 0.5. Mark key moments with dots coloured by classification. Clicking a point calls `POST /api/cursor`.

**Highlight layer:** draw `highlights.squares` as tinted squares (`hanging` red, `attacker` orange, `target` yellow, `good` green) and `highlights.arrows` as arrows (`best` green, `played` grey, `threat` red). Clear them on `cursor.changed` or when a new set arrives. With no VoiceOS card on screen, this is the main visual during narration, so make it clearly visible. When the server sends no highlights and the cursor is on an inaccuracy, mistake or blunder, show that move's `bestMove` as a `best` arrow, so the better move is visible before anyone asks; any `highlight.changed` replaces it. This uses only server-sent data, so the web app still never picks squares or moves itself.

**What-if preview:** on `line.preview`, step through `fens` on the board (about 600 ms a move) with a "What if" banner and a dashed border. Revert to `cursor.fen` on the next `cursor.changed`.

### Build order

1. Socket client + state store driven by `state.snapshot` (mock server or a local fake).
2. Split the board view into overview and review, driven by `cursor.mode`.
3. Report card with mock data, then real.
4. Eval graph.
5. Highlight layer.
6. Click and keyboard navigation through the REST endpoints.
7. What-if preview.
8. Loading and empty states, reconnect handling.

### Done when

- Refreshing during analysis shows the progress bar, not a blank page.
- Saying "go to move 6" (via VoiceOS or a direct API call) moves the board and strip within one event, with no flicker between modes.
- An explain on 6. Rxh3 shows h3 highlighted and the Bxh3 threat arrow, cleared on the next move.
- The web app works with only the websocket and REST contract; no import from server code.

## Integration plan, open decisions and risks

The tracks only block each other at the contract, so freeze it first and integrate in four vertical slices, each demoable end to end on the test game.

### Milestones

1. **Day 0 — contract freeze (all three, \~1 hour).** Merge `contract.ts` as written above, settle the open decisions below, and agree the test game (chess.com 188107333462). Track A ships the mock server the same day.
2. **Slice 1 — load and overview.** Saying the URL (via `load_game`) loads the real game; the web app shows the report card; VoiceOS speaks the summary.
3. **Slice 2 — navigate.** "Show me my blunders" and "go to move 12" move the board and strip; VoiceOS names the move.
4. **Slice 3 — explain.** "Why was that bad?" speaks the facts while the board highlights them.
5. **Slice 4 — what-if and tab trigger.** "What if I'd castled?" previews the line; "open this in the analysis tool" works from the active tab.

### Open decisions (settle on day 0)

| Decision | Recommendation | Why it matters |
| --- | --- | --- |
| `/api/moment`: GET with query params (CLAUDE.md draft) or POST with a body (older plan) | POST | It moves the cursor, so it changes state; GET responses can be cached or replayed |
| Is the "MCP server" that fetches with saved credentials the same process as `apps/server`? | Same process; `packages/game-source` runs inside it | Decides where chess.com requests and credentials live |
| Do chess.com fetches need the logged-in user's credentials? | Assume no: the public API needs none | If the callback endpoint needs cookies, game-source needs a way to get them |
| Alternatives on every ply, or only at key moments | Key moments only (as measured); live fallback elsewhere | Every ply roughly doubles precompute time |
| Classification thresholds (5 / 10 / 15 win%) | Ship as is, tune after playtesting | Our numbers won't match chess.com's |
| Runtime: the stack assumes Bun, which isn't installed on the dev machine | Install Bun, or switch to Node before anyone writes code | Every track's scripts depend on it |

### Risks

| Risk | Fallback |
| --- | --- |
| A just-finished chess.com game takes hours to appear in the monthly archive | Build the PGN from the callback response, or use a game played the day before for the demo |
| The internal `callback/live/game` endpoint changes or blocks us | Archive scan by month using the players from the URL page; Lichess games as a backup demo |
| Precompute on a long game nears the 8 s fetch timeout | The POST returns at once and VoiceOS long-polls `/api/summary`; drop depth to 12 if needed |
| Explain facts read wrong to a strong player | Add more fact types (pins, forks) only after the three listed are solid |
| Reading the active tab URL isn't ready in time | Ship `load_game({ url })` as the demo path |

### Deferred

Save-lesson (an in-memory flag, not a database, and the one tool that asks for confirmation), Lichess as a full source, and multiple users or sessions.
