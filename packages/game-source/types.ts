// Local types for Track B (VoiceOS layer + game source).
// packages/shared/contract.ts is off-limits — these are duplicated/adapted from
// architecture.md's "Shared contract" section, Lichess-only.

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

export type MomentResult = (CursorState & MoveInfo) | { none: true };

export interface GameSummary {
  result: string;
  termination: string;
  userSide: Side | null;
  accuracy: { white: number; black: number };
  counts: Record<Side, { inaccuracy: number; mistake: number; blunder: number }>;
  keyMoments: {
    ply: number;
    moveLabel: string;
    san: string;
    classification: Classification;
    oneLine: string;
  }[];
}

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

export interface ApiError {
  error: { code: "no_game" | "analyzing" | "illegal_move" | "bad_url" | "fetch_failed" | "not_found"; message: string };
}
