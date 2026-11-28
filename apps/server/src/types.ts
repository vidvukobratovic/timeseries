// Stand-in for packages/shared/contract.ts until the day-0 contract freeze.
// Shapes are copied verbatim from architecture.md ("Shared contract"). When the real
// contract lands, replace this file's body with `export * from "../../../packages/shared/contract"`.
// Anything marked SERVER-ONLY is not part of the contract.

export type Side = "white" | "black";
export type Mode = "overview" | "review";
export type Classification = "best" | "good" | "inaccuracy" | "mistake" | "blunder";

export interface Highlights {
  squares: { square: string; style: "hanging" | "attacker" | "target" | "good" }[];
  arrows: { from: string; to: string; style: "best" | "played" | "threat" }[];
}

export interface ExplainFacts {
  winPctLost: number;
  materialAfterMove: number;
  materialAfterBestLine: number;
  refutation: string | null;
  engineLine: string[];
  hanging: string[];
  attackedByCheaper: string[];
}

export interface Alternative {
  san: string;
  winPct: number;
  line: string[];
}

export interface MoveInfo {
  ply: number;
  san: string;
  fenAfter: string;
  side: Side;
  evalCp: number | null;
  evalMate: number | null;
  winPct: number;
  bestMove: string;
  classification: Classification;
  facts: ExplainFacts;
  highlights: Highlights;
  alternatives?: Alternative[];
}

export interface CursorState {
  ply: number;
  fen: string;
  mode: Mode;
}

export interface Counts {
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface GameInfo {
  id: string;
  source: "chesscom" | "lichess";
  url: string;
  white: string;
  black: string;
  result: "1-0" | "0-1" | "1/2-1/2";
  termination: string;
  userSide: Side | null;
}

export interface Overview {
  accuracy: { white: number; black: number };
  counts: Record<Side, Counts>;
  evalSeries: number[];
  keyMoments: number[];
}

export interface GameState {
  status: "idle" | "analyzing" | "ready";
  game?: GameInfo;
  moves: MoveInfo[];
  overview?: Overview;
  cursor: CursorState;
  highlights: Highlights;
}

export interface GameSummary {
  result: string;
  termination: string;
  userSide: Side | null;
  accuracy: { white: number; black: number };
  counts: Record<Side, Counts>;
  keyMoments: {
    ply: number;
    moveLabel: string;
    san: string;
    classification: Classification;
    oneLine: string;
  }[];
}

// ---------- REST bodies and responses ----------

export type ErrorCode =
  | "no_game"
  | "analyzing"
  | "illegal_move"
  | "bad_url"
  | "fetch_failed"
  | "not_found";

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}

export type MomentKind = "inaccuracy" | "mistake" | "blunder" | "key";

export interface ExplainResponse {
  ply: number;
  moveLabel: string;
  san: string;
  classification: Classification;
  bestMove: string;
  facts: ExplainFacts;
}

export interface WhatIfResponse {
  ply: number;
  san: string;
  line: string[];
  winPctPlayed: number;
  winPctAlt: number;
  delta: number;
  cached: boolean;
}

export type MomentResponse = (CursorState & { move: MoveInfo }) | { none: true };

export type SummaryResponse = GameSummary | { status: "idle" | "analyzing"; percent: number };

// ---------- Websocket ----------

export type ServerEvent =
  | { type: "state.snapshot"; payload: GameState }
  | { type: "analysis.progress"; payload: { percent: number } }
  | { type: "game.loaded"; payload: GameState }
  | { type: "cursor.changed"; payload: CursorState }
  | { type: "highlight.changed"; payload: Highlights }
  | { type: "line.preview"; payload: { fromPly: number; san: string[]; fens: string[] } };

// ---------- SERVER-ONLY: game source (Track B's package replaces the stub) ----------

export interface FetchedGame {
  id: string;
  source: "chesscom" | "lichess";
  url: string;
  pgn: string;
  white: string;
  black: string;
  result: string;
  termination: string;
}
