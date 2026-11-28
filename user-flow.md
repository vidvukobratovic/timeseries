# User Flow — Chess Coach × VoiceOS

No technicals here — this is the feel of the product. What the user says, sees, and hears, in order.

## 1. Trigger: "open this in the analysis tool"

You're on chess.com looking at a finished game. You talk to VoiceOS:

> "Hey, open this in the analysis tool."

VoiceOS reads the active browser tab, pulls the game ID/URL straight from chess.com — you never
have to say the URL or paste anything. A new tab opens: our web app, running locally, already
loading that specific game.

Behind the scenes (not part of the feel, just so it's clear): the backend fetches the game, runs
it through Stockfish fully up front, and caches the analysis for every move. Nothing is computed
on the fly while you're asking questions — by the time the board appears, the whole game has
already been judged.

## 2. First look: the webapp loads

The web app opens showing:

- **The board at the final position** — the game as it ended, not move 1. You're looking at the
  result first, like glancing at the scoreboard before watching the replay.
- **An overview panel** next to the board: who won, how (resignation/checkmate/time), and a
  report-card style summary — accuracy for both sides, an eval graph across the whole game, and a
  count of blunders/mistakes/good moves. Enough to know *where to look* without asking yet.

No voice input needed to get here. This is the "here's your game" moment — everything after this
is driven by your voice.

## 3. Driving the review by voice

This is the core loop. You ask, VoiceOS answers out loud, the board jumps to match, and a small
card appears in the notch confirming what was said.

Three kinds of things you can ask:

**Navigate** — move around the game by voice instead of clicking:
> "Where was the first mistake?"
> "Go to move 12."
> "Next blunder."
> "Back to the overview."

The board snaps to that position. The notch card is short — a glance, not a report: the move
number and a one-line verdict (e.g. "Move 14. Qh5?? — hangs the queen."). It mirrors what VoiceOS
just said out loud; it doesn't try to replace looking at the board.

**Explain** — ask why, in your own words, as many times as you need:
> "Why was that bad?"
> "Explain it differently."
> "What was the threat I missed?"

VoiceOS answers conversationally. If the first explanation doesn't land, you just ask again
differently — it's a conversation, not a fixed script.

**What-if** — explore alternatives without leaving the flow:
> "What would've been better here?"
> "What if I'd played Nf3 instead?"

The board can preview the suggested line, then snaps back to the real game position when you move
on.

Throughout, the web app never needs manual interaction — clicking around is optional. Voice is the
primary driver of the board; the board is just the visual the voice is narrating over.

## 4. End of a review session

You stop whenever you're done — there's no explicit "end" step required. (Stretch, not core to
this flow: being able to say "save this as a lesson" to flag the session for later, with VoiceOS
confirming before it saves — since that's an action, not just a question.)

## What this flow deliberately does NOT do

- No live-game help. This is post-game review only, ever.
- No typing or clicking required to drive the review — voice is the primary interface, the board
  is the visual companion.
- No asking VoiceOS to "load game 12345" by ID — the trigger is always "what's on my screen right
  now."
