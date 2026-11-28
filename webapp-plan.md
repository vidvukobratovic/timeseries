# Web App Plan — `apps/web`

Owner: Track C. Calls Track A's (backend) REST/websocket; never touches server code. No code yet
— this is the shape of the work.

## What this track is responsible for

1. Rendering the board at the current cursor (already exists in the skeleton).
2. A new "overview" view — final position + report-card panel — shown on load and on
   "back to overview."
3. Switching between overview and review modes, driven by the websocket, not local state.
4. The eval graph and accuracy/blunder-count stats in the overview panel.
5. A lightweight what-if preview on the board (show the hypothetical line, then snap back).

## Data model dependency

This track consumes (but doesn't define) the draft additions in `backend-plan.md`:
`GameState.overview`, `GameState.mode`, and the `mode.changed` / `analysis.progress` websocket
events. Build against a mocked `GameState` matching that draft shape so this track isn't blocked
on Track A finishing Stockfish integration.

## View breakdown (draft)

**Overview view** (shown when `mode === "overview"`):
- Board frozen at the final position.
- Report-card panel: winner + how (resignation/checkmate/time, from `GameState.result`),
  accuracy for both sides, eval graph (`overview.evalSeries`, one point per ply), blunder/mistake
  counts.
- No move-by-move controls visible here — this is the "glance at the scoreboard" moment, voice is
  what moves you into review.

**Review view** (shown when `mode === "review"`):
- Board at `cursor.fen`, matches today's skeleton behavior exactly.
- Small persistent strip showing current move number + classification tag, so the screen agrees
  with whatever the notch card/voice just said.
- What-if preview: when a `whatif` response comes in (future websocket event, e.g.
  `line.preview`), temporarily render the hypothetical position with a visual marker ("preview,"
  not the real game) — reverts to the real cursor on the next `cursor.changed` or explicit
  "back" event.

## Websocket handling additions

- Listen for `mode.changed` → toggle which view renders.
- Listen for `analysis.progress` → show a simple loading state while a newly-loaded game is being
  analyzed (progress bar or percent, nothing fancy).
- Existing `game.loaded` / `cursor.changed` handling stays as today's skeleton pattern — never
  poll, always react to events.

## Open dependency, not blocking

The what-if preview event shape isn't in the current contract draft yet (`backend-plan.md` only
specifies the REST shape, not a websocket event for it). Flag this for the team contract
conversation — Track C can stub it with a fake event locally in the meantime.

## Build order for this track

1. Split the existing single board view into overview/review, hardcode `mode` locally first to
   prove the two layouts work.
2. Wire `mode` to the websocket event once Track A exposes it.
3. Report-card panel with mocked stats, then swap to real `overview` data.
4. Eval graph component.
5. What-if preview rendering, once the preview event/shape is agreed with Track A.
