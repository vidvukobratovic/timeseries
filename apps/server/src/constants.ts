// Tunable numbers in one place (architecture.md: "Keep the thresholds in one constants file").

/** Win% points lost by the mover at or above which a move gets this label. */
export const LOSS_THRESHOLDS = { inaccuracy: 5, mistake: 10, blunder: 15 } as const;

export const MAX_KEY_MOMENTS = 10;
export const MIN_KEY_MOMENTS = 3;

/** Centipawn piece values for the material facts. */
export const PIECE_VALUE: Record<string, number> = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };

/** Value used to compare attackers; the king never counts as a "cheaper" attacker. */
export const ATTACKER_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** How many plies of the engine line to play out for materialAfterBestLine. */
export const BEST_LINE_PLIES = 8;

export const WS_PATH = "/ws";
