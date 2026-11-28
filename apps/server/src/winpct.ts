import { LOSS_THRESHOLDS } from "./constants";
import type { Classification } from "./types";

/** Lichess formula. cp is from White's point of view; returns White win% 0-100. */
export function winPctFromCp(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Mate counts as a certain result: White mating = 100, Black mating = 0. */
export function winPctFromMate(mate: number): number {
  return mate > 0 ? 100 : 0;
}

/** Per-move accuracy from the win% the mover lost, clamped to 0-100. */
export function moveAccuracy(winPctLost: number): number {
  const acc = 103.1668 * Math.exp(-0.04354 * winPctLost) - 3.1669;
  return Math.min(100, Math.max(0, acc));
}

export function classify(winPctLost: number, playedIsBest: boolean): Classification {
  if (winPctLost >= LOSS_THRESHOLDS.blunder) return "blunder";
  if (winPctLost >= LOSS_THRESHOLDS.mistake) return "mistake";
  if (winPctLost >= LOSS_THRESHOLDS.inaccuracy) return "inaccuracy";
  return playedIsBest ? "best" : "good";
}

export const round1 = (n: number): number => Math.round(n * 10) / 10;
