// packages/shared/contract.ts
// The single source of truth for the server API and websocket events.
// Server, web app and VoiceOS integration all import these types.
// Mirrors the "Shared contract" section of architecture.md. Change only as a team —
// a renamed field breaks two other people.

export const SERVER_PORT = 8787;
export const WS_PATH = "/ws";

// ---------- Core types ----------

export type Side = "white" | "black";
export type Mode = "overview" | "review";
export type Classification = "best" | "good" | "inaccuracy" | "mistake" | "blunder";

/** ply: 0 = start position, 1 = after White's first move, 2 = after Black's first move, ... */
export type Ply = number;

export type SquareStyle = "hanging" | "attacker" | "target" | "good";
export type ArrowStyle = "best" | "played" | "threat";

export interface Highlights {
  squares: { square: string; style: SquareStyle }[];
  arrows: { from: string; to: string; style: ArrowStyle }[];
}

export interface ExplainFacts {
  winPctLost: number;            // by the mover, 0-100
  materialAfterMove: number;     // centipawns, mover's POV
  materialAfterBestLine: number; // after the engine's best continuation
  refutation: string | null;     // opponent's best reply, SAN
  engineLine: string[];          // best line from the position before the move, SAN
  hanging: string[];             // squares of the mover's undefended attacked pieces
  attackedByCheaper: string[];   // squares of pieces attacked by a lower-value piece
}

export interface Alternative {
  san: string;
  winPct: number;
  line: string[];
}

export interface MoveInfo {
  ply: Ply;                      // 1-based: position index AFTER this move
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

export interface CursorState {
  ply: Ply;                      // 0 = start
  fen: string;
  mode: Mode;
}

export type GameStatus = "idle" | "analyzing" | "ready";

export interface GameInfo {
  id: string;
  source: "chesscom" | "lichess";
  url: string;
  white: string;
  black: string;
  result: "1-0" | "0-1" | "1/2-1/2";
  termination: string;           // e.g. 'VIDPRIME won by checkmate'
  userSide: Side | null;         // from CHESS_USERNAME; null if the user didn't play
}

export type ClassificationCounts = Record<Side, { inaccuracy: number; mistake: number; blunder: number }>;

export interface Overview {
  accuracy: { white: number; black: number };
  counts: ClassificationCounts;
  evalSeries: number[];          // White win probability 0-1, one per ply, index 0 = start
  keyMoments: Ply[];
}

export interface GameState {
  status: GameStatus;
  game?: GameInfo;
  moves: MoveInfo[];
  overview?: Overview;
  cursor: CursorState;
  highlights: Highlights;        // what the board shows right now
}

/** What VoiceOS gets after load; no per-ply cache. */
export interface GameSummary {
  result: string;
  termination: string;
  userSide: Side | null;
  accuracy: { white: number; black: number };
  counts: ClassificationCounts;
  keyMoments: {
    ply: Ply;
    moveLabel: string;
    san: string;
    classification: Classification;
    oneLine: string;
  }[];
}

// ---------- REST ----------
// Every endpoint that moves the cursor also sets mode to "review".
// `ply` is optional wherever listed and defaults to the current cursor.
//
// GET  /health                         -> { ok: true }
// POST /api/game     GameRequest       -> GameStartResponse          broadcasts analysis.progress, then game.loaded
// GET  /api/summary  ?waitMs=7000      -> GameSummary | SummaryPending
// POST /api/cursor   CursorRequest     -> CursorResponse              broadcasts cursor.changed
// POST /api/step     StepRequest       -> CursorResponse              broadcasts cursor.changed
// POST /api/moment   MomentRequest     -> MomentResponse             broadcasts cursor.changed
// POST /api/mode     ModeRequest       -> CursorState                broadcasts cursor.changed
// POST /api/explain  ExplainRequest    -> ExplainResponse            broadcasts highlight.changed
// POST /api/whatif   WhatIfRequest     -> WhatIfResponse             broadcasts line.preview, highlight.changed

export interface GameRequest {
  url: string;
}

export interface GameStartResponse {
  status: "analyzing";
  gameId: string;
}

export interface SummaryPending {
  status: GameStatus;
  percent: number;
}

export type CursorRequest = { ply: Ply } | { moveNumber: number; side: Side };

export interface StepRequest {
  delta: number; // +1 next, -1 back, clamped to [0, moves.length]
}

export type MomentKind = "blunder" | "mistake" | "key";

export interface MomentRequest {
  kind: MomentKind;
  direction: "next" | "prev";
}

export type MomentResponse = (CursorState & { move: MoveInfo }) | { none: true };

/** REST response for POST /api/cursor and POST /api/step (the websocket cursor.changed broadcast stays plain CursorState). */
export type CursorResponse = CursorState & { san: string | null; classification: Classification | null };

export interface ModeRequest {
  mode: Mode;
}

export interface ExplainRequest {
  ply?: Ply;
}

export interface ExplainResponse {
  ply: Ply;
  moveLabel: string;
  san: string;
  classification: Classification;
  bestMove: string;
  facts: ExplainFacts;
}

export interface WhatIfRequest {
  ply?: Ply;
  san: string;
}

export interface WhatIfResponse {
  ply: Ply;
  san: string;
  line: string[];
  winPctPlayed: number;
  winPctAlt: number;
  delta: number;
  cached: boolean;
}

export type ErrorCode =
  | "no_game"
  | "analyzing"
  | "illegal_move"
  | "bad_url"
  | "fetch_failed"
  | "not_found"
  | "game_in_progress";

export interface ErrorResponse {
  error: { code: ErrorCode; message: string }; // message is one plain sentence; VoiceOS reads it aloud
}

// ---------- Websocket (server -> browser) ----------
// One socket at WS_PATH; every message is { type, payload }.

export interface LinePreview {
  fromPly: Ply;    // position the line starts from; san[0] replaces the game's move fromPly + 1
  san: string[];   // the hypothetical line, SAN
  fens: string[];  // fens[i] = position after san[i]
}

export type ServerEvent =
  | { type: "state.snapshot"; payload: GameState }        // immediately on connect
  | { type: "analysis.progress"; payload: { percent: number } }
  | { type: "game.loaded"; payload: GameState }            // only when analysis is ready
  | { type: "cursor.changed"; payload: CursorState }       // also clears highlights and any preview
  | { type: "highlight.changed"; payload: Highlights }
  | { type: "line.preview"; payload: LinePreview };        // reverted by the next cursor.changed

// ---------- Helpers ----------

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const EMPTY_HIGHLIGHTS: Highlights = { squares: [], arrows: [] };

/** "go to move 12 (black)" -> ply */
export function moveToPly(moveNumber: number, side: Side = "white"): Ply {
  return (moveNumber - 1) * 2 + (side === "black" ? 2 : 1);
}

/** ply -> "14. Nxe5" (White) or "14… Nxe5" (Black) */
export function moveLabel(ply: Ply, san: string): string {
  const n = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${n}. ${san}` : `${n}… ${san}`;
}
