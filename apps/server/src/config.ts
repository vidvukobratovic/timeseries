export interface Config {
  port: number;
  webUrl: string;
  chessUsername: string | null;
  stockfishPath: string | null;
  stockfishWorkers: number;
  stockfishDepth: number;
  lichessToken: string | null;
  mock: boolean;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  return {
    port: Number(env.PORT ?? 8787),
    webUrl: env.WEB_URL ?? "http://localhost:5173",
    chessUsername: env.CHESS_USERNAME?.trim() || null,
    stockfishPath: env.STOCKFISH_PATH || null,
    stockfishWorkers: Number(env.STOCKFISH_WORKERS ?? 4),
    stockfishDepth: Number(env.STOCKFISH_DEPTH ?? 14),
    lichessToken: env.LICHESS_TOKEN || null,
    mock: env.MOCK === "1",
  };
}
