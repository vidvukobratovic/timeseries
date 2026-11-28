# What Track B needs from `apps/server`

Track B (`packages/game-source`, `integration/`) is built and tested, but **`apps/server`
does not exist yet** — there is no backend process, not even a mock. This doc lists exactly
what Track B calls, so whoever builds `apps/server` knows what to ship first (the Day-0 mock
from `architecture.md`) and what "done" looks like for Track B to actually run end to end.

Full contract: see `architecture.md` → "Shared contract" and "Track A — Backend". This file
is a narrower checklist, not a replacement.

## Config Track B assumes

- `SERVER_URL` (Track B's env var, per architecture.md's Config table) defaults to
  `http://localhost:8787` if unset. **If the real server binds a different port, tell us —
  we'll change the default or you match it.**
- `source` is hardcoded to `'lichess'` everywhere Track B calls or expects it (chess.com is
  cancelled for this project; see CLAUDE.md override). If `apps/server`'s `GameState.game.source`
  type still says `'chesscom' | 'lichess'`, that's fine as long as it accepts/returns `'lichess'`.

## Endpoints Track B calls, in the order it calls them

1. **`POST /api/game { url }`** — called by `open_current_game()` / `load_game({url})`.
   Must reply `{ status: 'analyzing', gameId }` immediately (not after analysis finishes).
2. **`GET /api/summary?waitMs=7000`** — long-polled right after step 1. Must return
   `GameSummary` (see architecture.md) once `status: 'ready'`, or `{ status, percent }` while
   still analyzing. Track B polls this **at most twice** (first for 7s, then once more) before
   telling the user it's taking longer than usual — so a request that never resolves within
   ~14s total will read as broken to Track B.
3. **`POST /api/cursor { ply }` or `{ moveNumber, side }`** — `go_to_move`. architecture.md says
   this returns bare `CursorState` (`ply, fen, mode`), but `go_to_move` is supposed to narrate
   "move label + classification" — not derivable from `CursorState` alone. **Track B assumes
   the real response also includes that ply's `san` and `classification` (i.e.
   `CursorState & Partial<MoveInfo>`), not just the three bare fields.** If the real response
   is bare `CursorState`, `go_to_move`'s narration silently degrades to "move N" with no
   classification — flagging this now so it isn't a surprise.
4. **`POST /api/step { delta }`** — `step`. Same assumption as above: narrates "move label + SAN",
   so Track B assumes `san` rides along on the `CursorState` response here too.
5. **`POST /api/moment { kind, direction }`** — `next_moment`. Returns `CursorState & MoveInfo`,
   or `{ none: true }` if there's no next/prev moment of that kind.
6. **`POST /api/mode { mode: 'overview' | 'review' }`** — `back_to_overview`. Returns `CursorState`.
7. **`POST /api/explain { ply? }`** — `explain_move`. Returns
   `{ ply, moveLabel, san, classification, bestMove, facts }` where `facts` is the full
   `ExplainFacts` shape (winPctLost, materialAfterMove, materialAfterBestLine, refutation,
   engineLine, hanging, attackedByCheaper). **Every field Track B narrates must be here** — we
   don't invent facts the response doesn't contain.
8. **`POST /api/whatif { ply?, san }`** — `what_if`. Returns
   `{ ply, san, line, winPctPlayed, winPctAlt, delta, cached }`. Illegal `san` → `illegal_move`
   error, not a 500.

`save_lesson()` is a Track-B-side stub only (confirmation wiring, no backend call yet) — nothing
needed from `apps/server` for it right now.

## Error shape Track B expects

```ts
{ error: { code: 'no_game' | 'analyzing' | 'illegal_move' | 'bad_url' | 'fetch_failed' | 'not_found', message: string } }
```

`message` gets read aloud verbatim by VoiceOS — please keep it one plain sentence, no jargon,
no stack traces.

## What "done" looks like for Track B to actually run

- A server (even the Day-0 mock with contract-shaped fake data) listening on `SERVER_URL`
  with the endpoints above wired up.
- Until that exists, Track B's tools are implemented and unit-tested with mocked `fetch()`
  calls, but nobody can run `load_game` against a real backend or test in VoiceOS end to end.
