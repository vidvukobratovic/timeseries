// Lichess-only game source. chess.com support is cancelled for this project.

export interface FetchedGame {
  id: string;
  source: "lichess";
  url: string;
  pgn: string;
  white: string;
  black: string;
  result: string;
  termination: string;
}

export class GameSourceError extends Error {
  code: "bad_url" | "fetch_failed";
  constructor(code: "bad_url" | "fetch_failed", message: string) {
    super(message);
    this.code = code;
  }
}

const LICHESS_ID_RE = /lichess\.org\/(?:game\/export\/|game\/)?([a-zA-Z0-9]{8})(?:[/?#].*)?$/;

export function parseLichessId(url: string): string {
  const match = url.match(LICHESS_ID_RE);
  if (!match) {
    throw new GameSourceError("bad_url", `Could not find a Lichess game id in "${url}"`);
  }
  return match[1];
}

function readTag(pgn: string, tag: string): string {
  const match = pgn.match(new RegExp(`\\[${tag}\\s+"([^"]*)"\\]`));
  return match ? match[1] : "";
}

export async function fetchGame(url: string): Promise<FetchedGame> {
  const id = parseLichessId(url);

  let response: Response;
  try {
    response = await fetch(`https://lichess.org/game/export/${id}`, {
      headers: { Accept: "application/x-chess-pgn" },
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw new GameSourceError("fetch_failed", `Failed to reach Lichess for game ${id}: ${(err as Error).message}`);
  }

  if (!response.ok) {
    throw new GameSourceError("fetch_failed", `Lichess returned ${response.status} for game ${id}`);
  }

  const pgn = await response.text();

  return {
    id,
    source: "lichess",
    url: `https://lichess.org/${id}`,
    pgn,
    white: readTag(pgn, "White"),
    black: readTag(pgn, "Black"),
    result: readTag(pgn, "Result"),
    termination: readTag(pgn, "Termination"),
  };
}
