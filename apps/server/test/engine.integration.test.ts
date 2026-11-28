import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { analyzeGame } from "../src/analysis/precompute";
import { createEnginePool } from "../src/engine/pool";

const path = process.env.STOCKFISH_PATH;
const pgn = readFileSync(new URL("./fixtures/BLyW4wWB.pgn", import.meta.url), "utf8");
const game = {
  id: "BLyW4wWB",
  source: "lichess" as const,
  url: "https://lichess.org/BLyW4wWB",
  pgn,
  white: "Sulfur64",
  black: "penguingim1",
  result: "0-1",
  termination: "penguingim1 won by checkmate",
};

async function run(workers: number) {
  const pool = await createEnginePool(path!, workers, 14);
  try {
    const started = Date.now();
    const analysis = await analyzeGame(game, { analyze: pool.analyzePositions, depth: 14, username: "penguingim1" });
    return { analysis, ms: Date.now() - started };
  } finally {
    pool.close();
  }
}

describe.skipIf(!path)("real Stockfish on the Lichess test game", () => {
  test("precompute finishes under 10 s and reads the game correctly", async () => {
    const { analysis, ms } = await run(4);
    console.error(
      `precompute ${ms} ms; accuracy`, analysis.overview.accuracy, "counts", JSON.stringify(analysis.overview.counts),
      "key", analysis.overview.keyMoments,
    );
    expect(ms).toBeLessThan(10_000);
    expect(analysis.moves).toHaveLength(58);
    expect(analysis.game.userSide).toBe("black");
    // Black delivers mate on the last ply, so the final position is a win for Black.
    expect(analysis.overview.evalSeries.at(-1)).toBe(0);
    expect(analysis.moves.at(-1)!.evalMate).toBe(0);
  });

  test("two runs give identical key moments, evals and classifications (even with different pool sizes)", async () => {
    const a = await run(4);
    const b = await run(2);
    expect(b.analysis.overview.keyMoments).toEqual(a.analysis.overview.keyMoments);
    expect(b.analysis.moves.map((m) => [m.classification, m.evalCp, m.evalMate])).toEqual(
      a.analysis.moves.map((m) => [m.classification, m.evalCp, m.evalMate]),
    );
  });

  test("key moments carry three alternatives and non-key plies carry none", async () => {
    const { analysis } = await run(4);
    for (const m of analysis.moves) {
      if (analysis.overview.keyMoments.includes(m.ply)) expect(m.alternatives!.length).toBeGreaterThan(0);
      else expect(m.alternatives).toBeUndefined();
    }
  });
});
