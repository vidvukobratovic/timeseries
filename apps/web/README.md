# apps/web — Track C

The board page. It renders whatever the server broadcasts over `/ws` and never keeps its own cursor:
clicks and arrow keys call REST and wait for `cursor.changed`. All shapes come from
`packages/shared/contract.ts`.

## Run

```sh
bun install                      # from the repo root
cd apps/web
bun run fake-server              # dev-only fake backend on :8787 (skip once apps/server runs)
bun run dev                      # http://localhost:5173
```

`SERVER_URL` (see `.env.example`) points the app at another backend; default `http://localhost:8787`.

## Drive it like VoiceOS would

```sh
p() { curl -s -XPOST localhost:8787$1 -H 'content-type: application/json' -d "$2"; echo; }
p /api/game    '{"url":"https://www.chess.com/game/live/1"}'  # analysing → overview
p /api/cursor  '{"moveNumber":8,"side":"black"}'              # review mode at 8… c6
p /api/moment  '{"kind":"mistake","direction":"next"}'
p /api/explain '{}'                                           # highlights on the board
p /api/whatif  '{"san":"Qd7"}'                                # what-if preview
p /api/step    '{"delta":1}'                                  # snaps back to the game
p /api/mode    '{"mode":"overview"}'
```

`FAKE_START=idle bun run fake-server` starts with no game loaded, to see the empty state.

Keyboard: ← → step, Home / End, Esc = overview.

## Files

| File | What |
|---|---|
| `src/state.ts` | Reducer: websocket event → view state |
| `src/useGameSocket.ts` | Socket with reconnect/backoff |
| `src/api.ts` | REST calls (cursor, step, mode) |
| `src/App.tsx` | Picks the view from `status` and `cursor.mode` |
| `src/Board.tsx` | Board, highlights, last-move tint, what-if playback |
| `src/ReportCard.tsx` | Overview: result, accuracy, counts, graph, key moments |
| `src/ReviewPanel.tsx` | Review: move strip, nav, graph with cursor |
| `src/EvalGraph.tsx` | SVG eval graph, click to jump |
| `dev/fake-server.ts` | Fake backend. Delete once Track A's server lands |
