# VoiceOS Plan — `integration/`

Owner: Track B. Calls Track A's (backend) endpoints; never touches server code. No code yet —
this is the shape of the work.

## What this track is responsible for

1. The voice tools VoiceOS exposes: navigate, explain, what-if, (later) save-lesson.
2. Turning backend facts into spoken narration — per the clarified approach, **VoiceOS's own
   model does the explaining**, not a separate LLM call from our backend. Our tools return
   structured facts; VoiceOS narrates them.
3. The notch card for each tool result.
4. The trigger mechanism — starting with manual paste, with tab-capture as a research spike.

## Open research item: browser tab capture

Whether VoiceOS can read the active browser tab's URL is **unverified**. Treat it as a spike, not
a dependency:

- Day one: the trigger tool takes a URL as an explicit argument (user pastes it, or says it, or a
  "load game" tool just takes `{ url: string }`). This works regardless of the research outcome
  and keeps the rest of the flow demoable.
- Spike in parallel: check VoiceOS docs/capabilities for tab/context reading. If it exists, add a
  zero-argument "open this in the analysis tool" tool on top that fills in the URL automatically
  and calls the same backend endpoint. If it doesn't exist or isn't exposed to local-mcp
  integrations, the manual-paste tool stays the primary (and only) trigger.

Don't block other tool-building on this — it's additive, not foundational.

## Tool surface (draft — matches backend-plan.md's draft endpoints)

**Load**
- `load_game({ url })` → calls `POST /api/game`, returns overview card (winner, accuracy, blunder
  count). This is the first thing said after the trigger.

**Navigate** (read-only, no confirmation)
- `go_to_move({ moveNumber, side })` → `POST /api/cursor`
- `step({ delta })` → `POST /api/step`
- `next_moment({ kind: "mistake" | "blunder" })` → `GET /api/moment`
- `back_to_overview()` → `POST /api/mode { mode: "overview" }`

All four return the same card shape: move number + one-line verdict, matching what's spoken.

**Explain** (read-only, no confirmation, conversational — can be asked repeatedly about the same
position)
- `explain_move({ ply })` → `POST /api/explain`, returns structured facts (material change,
  attacked/undefended pieces, engine line, eval delta). VoiceOS's model turns this into prose;
  re-asking "explain it differently" just re-invokes with the same facts and lets the model vary
  phrasing — no new backend call needed unless the position changed.

**What-if** (read-only, no confirmation)
- `what_if({ ply, move })` → `POST /api/whatif`, returns the hypothetical line + eval delta vs.
  the actual move played. Card previews the line; board snaps back to the real position once the
  user moves on (navigate tools reset it).

**Save lesson** (stretch, deferred — not building now)
- `save_lesson()` — the only tool that needs a VoiceOS confirmation step, since CLAUDE.md requires
  confirmations on acting tools. Design note for later, not part of this pass.

## Notch card design

Per tool-result type, respecting VoiceOS's glance-block limits (titles 60 chars, list subtitles 72
chars, 1-3 blocks):

- **Nav card**: header block (move number) + keyValue block (one-line verdict). Mirrors spoken
  line exactly — it's a glance, not a transcript.
- **Explain card**: header (move number) + short stat/keyValue restating the one key fact (e.g.
  "Hangs the queen") — not the full spoken explanation, which can be longer and is narrated, not
  shown.
- **What-if card**: header ("What if Nf3?") + keyValue (eval delta, e.g. "+1.2 better").
- **Overview card** (on load): stats block — accuracy both sides, blunder/mistake counts.

Every card body must also carry the fact in the JSON the model narrates — never a fact that's
*only* in the card (per CLAUDE.md rule).

## Build order for this track

1. `load_game` tool + overview card, against whatever the backend's `/api/game` returns at the
   time (mocked response shape is fine before Track A finishes the real pipeline).
2. Navigate tools + nav card — these map directly to the skeleton's existing `go_to_move`/`step`.
3. Explain tool, once backend's `/api/explain` facts shape is settled.
4. What-if tool.
5. Tab-capture spike, bolted on if it pans out.
