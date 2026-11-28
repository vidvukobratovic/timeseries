import type { Highlights, Classification } from "../types";
import type { AttackFacts, UciMove } from "./board";

const NOISY: Classification[] = ["inaccuracy", "mistake", "blunder"];

export const emptyHighlights = (): Highlights => ({ squares: [], arrows: [] });

interface Input {
  classification: Classification;
  played: UciMove;
  best: UciMove | null;
  playedIsBest: boolean;
  refutation: UciMove | null;
  attack: AttackFacts;
}

/**
 * Squares and arrows for one ply, derived only from the computed facts. Threat squares are drawn
 * for inaccuracies and worse; on a normal move almost every piece is "attacked by something"
 * and the board would be all red.
 */
export function buildHighlights(i: Input): Highlights {
  const h = emptyHighlights();
  h.arrows.push({ from: i.played.from, to: i.played.to, style: "played" });
  if (i.best && !i.playedIsBest) h.arrows.push({ from: i.best.from, to: i.best.to, style: "best" });
  if (i.playedIsBest) h.squares.push({ square: i.played.to, style: "good" });

  if (NOISY.includes(i.classification)) {
    const bad = new Set([...i.attack.hanging, ...i.attack.attackedByCheaper]);
    bad.forEach((square) => h.squares.push({ square, style: "hanging" }));
    i.attack.attackers.forEach((square) => h.squares.push({ square, style: "attacker" }));
    if (i.refutation) {
      h.arrows.push({ from: i.refutation.from, to: i.refutation.to, style: "threat" });
      if (!bad.has(i.refutation.to)) h.squares.push({ square: i.refutation.to, style: "target" });
    }
  }
  return h;
}
