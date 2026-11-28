// packages/shared/contract.ts
// The single source of truth for the server API and websocket events.
// Server, web app and VoiceOS integration all import these types.
// Change only as a team — a renamed field breaks two other people.

export const SERVER_PORT = 8787;
export const WS_PATH = "/ws";

// ---------- Core types ----------

/** ply: 0 = start position, 1 = after White's first move, 2 = after Black's first move, ... */
export type Ply = number;

export interface MoveInfo {
  ply: Ply;            // position index AFTER this move (1-based)
  moveNumber: number;  // 1, 1, 2, 2, ...
  side: "white" | "black";
  san: string;         // "Nf3"
  fen: string;         // position after the move
}

export interface GameState {
  id: string;
  white: string;
  black: string;
  result: string;      // "1-0" | "0-1" | "1/2-1/2" | "*"
  startFen: string;
  moves: MoveInfo[];
  cursor: Ply;         // current position shown on the board
}

/** Position summary returned to voice tools and shown in notch cards. */
export interface CursorState {
  ply: Ply;
  fen: string;
  lastMove: MoveInfo | null; // null at the start position
  totalPlies: number;
}

// ---------- REST ----------
// GET  /health                 -> { ok: true }
// GET  /api/game               -> GameState
// POST /api/cursor  CursorRequest -> CursorState   (jump to a ply)
// POST /api/step    StepRequest   -> CursorState   (move relative to cursor, clamped)
// Later layers (shapes TBD as a team): POST /api/game {url}, POST /api/explain, POST /api/whatif

export interface CursorRequest {
  ply: Ply;
}

export interface StepRequest {
  delta: number; // +1 next, -1 back, clamp to [0, totalPlies]
}

export interface ErrorResponse {
  error: string; // human-readable, says what to fix
}

// ---------- Websocket (server -> browser) ----------

export type ServerEvent =
  | { type: "game.loaded"; game: GameState }
  | { type: "cursor.changed"; cursor: CursorState };
// Later: { type: "analysis.progress" }, { type: "line.play" }, { type: "coach.message" }

// ---------- Helpers ----------

/** "go to move 12 (black)" -> ply */
export function moveToPly(moveNumber: number, side: "white" | "black" = "white"): Ply {
  return (moveNumber - 1) * 2 + (side === "black" ? 2 : 1);
}
