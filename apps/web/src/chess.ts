import { Chess } from "chess.js";
import type { ArrowStyle, Classification, GameState, Ply, SquareStyle } from "@chess-coach/shared";
import { START_FEN } from "@chess-coach/shared";

/** FEN of the position at `ply` (0 = start). */
export function fenAt(game: GameState, ply: Ply): string {
  if (ply <= 0) return START_FEN;
  return game.moves[ply - 1]?.fenAfter ?? START_FEN;
}

/** From/to squares of `san` played from `fenBefore`, for the last-move tint. Display only. */
export function moveSquares(fenBefore: string, san: string): { from: string; to: string } | null {
  try {
    const m = new Chess(fenBefore).move(san);
    return { from: m.from, to: m.to };
  } catch {
    return null;
  }
}

export const CLASS_COLOR: Record<Classification, string> = {
  best: "var(--c-best)",
  good: "var(--c-good)",
  inaccuracy: "var(--c-inaccuracy)",
  mistake: "var(--c-mistake)",
  blunder: "var(--c-blunder)",
};

export const CLASS_LABEL: Record<Classification, string> = {
  best: "Best move",
  good: "Good",
  inaccuracy: "Inaccuracy",
  mistake: "Mistake",
  blunder: "Blunder",
};

export const CLASS_SUFFIX: Record<Classification, string> = {
  best: "",
  good: "",
  inaccuracy: "?!",
  mistake: "?",
  blunder: "??",
};

// Board overlays are drawn by react-chessboard, which needs real colour strings (not CSS vars).
export const SQUARE_TINT: Record<SquareStyle, string> = {
  hanging: "rgba(229, 57, 53, 0.65)",
  attacker: "rgba(251, 140, 0, 0.6)",
  target: "rgba(253, 216, 53, 0.6)",
  good: "rgba(67, 160, 71, 0.6)",
};

export const ARROW_COLOR: Record<ArrowStyle, string> = {
  best: "rgb(46, 160, 67)",
  played: "rgb(140, 140, 140)",
  threat: "rgb(220, 50, 47)",
};

export const LAST_MOVE_TINT = "rgba(255, 213, 79, 0.42)";
