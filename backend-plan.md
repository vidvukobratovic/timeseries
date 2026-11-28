# Backend Plan — `apps/server`

Owner: Track A. Everyone else calls this layer's endpoints/websocket; they never touch this code.
No code yet — this is the shape of the work.

## What this track is responsible for

1. Loading a real game from a URL (not just the hardcoded sample).
2. Running Stockfish over every move, once, up front, and caching the result.
3. Deriving key moments (blunders/mistakes) from that cached analysis.
4. Serving explain / what-if data so VoiceOS's own model can narrate from facts, not guesses.
5. Holding session state (current game, cursor, overview-vs-review mode) and broadcasting every
   change over the websocket, same pattern as today.

## Open research items (resolve before committing to an approach)

- **Where Stockfish runs is undecided.** Candidates: a local binary shelled out to, or an
  in-process WASM build. This needs a quick spike (install it, time a full-game analysis, check
  what output it gives us — eval cp/mate, best move, PV line) before locking in. Until resolved,
  build the rest of the pipeline against an interface (`analyzeGame(pgn) -> MoveAnalysis[]`) so the
  implementation underneath is swappable.
- **What depth/time per move** Stockfish runs at is a tuning question once we know where it runs —
  balance "demoable without long waits" against "accurate enough that key-moment detection isn't
  noisy."

## Data model additions (draft — team confirms before anyone codes)

Extend `GameState`/`MoveInfo` with per-move analysis, and add explicit move-classification tags
(not just a raw eval number) since VoiceOS needs to say "blunder" out loud, not a centipawn count:

```
MoveInfo += {
  evalCp: number | null;      // from White's POV, null if mate score
  evalMate: number | null;
  bestMove: string;           // SAN of engine's preferred move
  classification: "best" | "good" | "inaccuracy" | "mistake" | "blunder";
}

GameState += {
  overview: {
    accuracyWhite: number;
    accuracyBlack: number;
    blunderCount: number;
    mistakeCount: number;
    evalSeries: number[];     // one entry per ply, for the eval graph
  };
  mode: "overview" | "review";
}
```

Classification comes from the eval swing between consecutive plies (simple threshold buckets —
no move-quality model beyond that). Key-moment lookups ("first mistake," "next blunder") are just
filtered scans over `moves[]` by `classification`, keyed off the current cursor.

## Endpoint additions (draft)

```
POST /api/game            { url: string }        -> GameState   (fetches PGN, runs analysis, replaces session)
POST /api/mode            { mode: "overview" | "review" } -> GameState
GET  /api/moment          { kind: "mistake" | "blunder", direction: "next" | "first" } -> CursorState
POST /api/explain         { ply: Ply }            -> ExplainFacts   (facts only, no prose — VoiceOS's model writes the sentence)
POST /api/whatif          { ply: Ply, san: string } -> WhatIfResult (evaluates the hypothetical move, reuses cached data if the line was already analyzed, else analyzes on the fly)
```

`ExplainFacts` and `WhatIfResult` shapes are TBD in detail but must be **facts only**: material
change, what's attacked/undefended (via chess.js), the engine's line and eval delta. No prose —
per CLAUDE.md, the LLM (VoiceOS's own model) decides wording, chess.js and Stockfish decide truth.

## Websocket additions (draft)

```
{ type: "analysis.progress"; percent: number }   // while a newly-loaded game is being analyzed
{ type: "mode.changed"; mode: "overview" | "review" }
```

`cursor.changed` and `game.loaded` stay as-is.

## Save-lesson

Explicitly deferred. Not building persistence now — when it's picked up later, default to an
in-memory flag (matches hackathon scope), not a database, unless that changes.

## Build order for this track

1. Real game load from URL (`POST /api/game`), replacing the hardcoded sample — proves the fetch
   step works independently of analysis.
2. Stockfish spike (resolve the open research item above), wire up `analyzeGame`.
3. Classification + overview stats + eval series, surfaced on `GameState`.
4. `/api/moment` lookups.
5. `/api/explain` facts endpoint.
6. `/api/whatif`, with "reuse cached eval if we already analyzed that line, else run Stockfish live."
