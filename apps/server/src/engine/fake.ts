import { Chess } from "chess.js";
import { PIECE_VALUE } from "../constants";
import type { AnalyzePositions, EngineResult } from "./types";

const materialCp = (chess: Chess): number => {
  let cp = 0;
  for (const row of chess.board())
    for (const sq of row) if (sq) cp += (sq.color === "w" ? 1 : -1) * PIECE_VALUE[sq.type];
  return cp;
};

/**
 * Deterministic stand-in for Stockfish: "plays" the first legal moves and scores each position with
 * `cpFor` (White POV), by default the material balance. Used by unit tests and by MOCK=1 so the other
 * tracks can build before a real engine is wired in.
 */
export function createFakeAnalyze(cpFor: (chess: Chess) => number = materialCp): AnalyzePositions {
  return async (fens, opts = {}) => {
    const multiPv = opts.multiPv ?? 1;
    const out: EngineResult[] = [];
    fens.forEach((fen, i) => {
      const chess = new Chess(fen);
      const cp = cpFor(chess);
      out.push({
        fen,
        lines: chess
          .moves({ verbose: true })
          .slice(0, multiPv)
          .map((m) => ({ cp, mate: null, pv: [m.from + m.to + (m.promotion ?? "")] })),
      });
      opts.onProgress?.(i + 1, fens.length);
    });
    return out;
  };
}

export const fakeAnalyze = createFakeAnalyze();

/**
 * Fake engine for a known PGN with scripted swings, so mock data contains blunders:
 * White's 6th move (ply 11) hangs material and Black's 10th move (ply 20) gives it back.
 */
export function scriptedAnalyze(pgn: string): AnalyzePositions {
  const replay = new Chess();
  replay.loadPgn(pgn);
  const history = replay.history({ verbose: true });
  const plyOf = new Map<string, number>([[history[0].before, 0], ...history.map((m, i) => [m.after, i + 1] as [string, number])]);
  return createFakeAnalyze((chess) => {
    const ply = plyOf.get(chess.fen()) ?? 0;
    return ply >= 11 && ply < 20 ? -400 : ply >= 20 ? 400 : 0;
  });
}
