/** One principal variation. Scores are from White's point of view; exactly one of cp/mate is set. */
export interface EngineLine {
  cp: number | null;
  mate: number | null;
  /** Moves in UCI notation, e.g. ["e2e4", "e7e5"]. */
  pv: string[];
}

export interface EngineResult {
  fen: string;
  /** lines[0] is the best line; MultiPV > 1 gives up to that many. Empty when the position has no legal move. */
  lines: EngineLine[];
}

export interface AnalyzeOptions {
  depth?: number;
  multiPv?: number;
  onProgress?: (done: number, total: number) => void;
}

/** The seam tests swap a fake into. */
export type AnalyzePositions = (fens: string[], opts?: AnalyzeOptions) => Promise<EngineResult[]>;
