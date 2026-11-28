import { readFileSync } from "node:fs";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createEnginePool } from "./engine/pool";
import { scriptedAnalyze } from "./engine/fake";
import { fetchGame as fetchGameFromSource, GameSourceError } from "game-source";
import { ApiError } from "./errors";
import { openWebApp } from "./open-web-app";
import { startServer } from "./server";
import { Session } from "./session";

const config = loadConfig();

const fixturePgn = readFileSync(new URL("../test/fixtures/BLyW4wWB.pgn", import.meta.url), "utf8");
let analyze = scriptedAnalyze(fixturePgn);
if (!config.mock) {
  if (!config.stockfishPath) throw new Error("Set STOCKFISH_PATH to the Stockfish binary, or run with MOCK=1.");
  analyze = (await createEnginePool(config.stockfishPath, config.stockfishWorkers, config.stockfishDepth)).analyzePositions;
}

const fetchGame = config.mock
  ? async () => ({
      id: "BLyW4wWB",
      source: "lichess" as const,
      url: "https://lichess.org/BLyW4wWB",
      pgn: fixturePgn,
      white: "Sulfur64",
      black: "penguingim1",
      result: "0-1",
      termination: "penguingim1 won by checkmate",
    })
  : async (url: string) => {
      try {
        return await fetchGameFromSource(url);
      } catch (err) {
        if (err instanceof GameSourceError) throw new ApiError(err.code, err.message);
        throw err;
      }
    };

const session = new Session({
  analyze,
  fetchGame,
  depth: config.stockfishDepth,
  username: config.chessUsername,
  openWebApp: () => openWebApp(config.webUrl),
});

startServer(createApp(session, config.webUrl), session, config.port);
console.error(`Server on http://localhost:${config.port} (${config.mock ? "mock engine" : "Stockfish"})`);

// Mock mode starts with a game already loaded so the other tracks can build against ready data.
if (config.mock) await session.loadGame("https://lichess.org/BLyW4wWB");
