// TEMPORARY. Track B owns packages/game-source and its `fetchGame`; when it lands, delete this file
// and import fetchGame from there in index.ts. Same signature, same error codes (bad_url, fetch_failed).
import { ApiError } from "./errors";
import type { FetchedGame } from "./types";

const LICHESS_URL = /^https?:\/\/(?:www\.)?lichess\.org\/(?:game\/export\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:[/?#]|$)/;

interface LichessGame {
  id: string;
  status: string;
  winner?: "white" | "black";
  pgn: string;
  players: Record<"white" | "black", { user?: { name: string }; aiLevel?: number }>;
}

const nameOf = (p: LichessGame["players"]["white"]): string =>
  p.user?.name ?? (p.aiLevel ? `Stockfish level ${p.aiLevel}` : "Anonymous");

function terminationOf(g: LichessGame, winnerName: string | null): string {
  switch (g.status) {
    case "mate":
      return `${winnerName} won by checkmate`;
    case "resign":
      return `${winnerName} won by resignation`;
    case "timeout":
    case "outoftime":
      return winnerName ? `${winnerName} won on time` : "Draw by timeout";
    case "stalemate":
      return "Draw by stalemate";
    case "draw":
      return "Draw";
    default:
      return winnerName ? `${winnerName} won` : "Game ended";
  }
}

export function makeLichessFetch(token: string | null) {
  return async function fetchGame(url: string): Promise<FetchedGame> {
    const id = LICHESS_URL.exec(url.trim())?.[1];
    if (!id) throw new ApiError("bad_url", "That doesn't look like a Lichess game link.");

    let res: Response;
    try {
      res = await fetch(`https://lichess.org/game/export/${id}?pgnInJson=true&clocks=false&evals=false`, {
        headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ApiError("fetch_failed", "I couldn't reach Lichess to get that game.");
    }
    if (res.status === 404) throw new ApiError("fetch_failed", "Lichess has no game with that id.");
    if (!res.ok) throw new ApiError("fetch_failed", `Lichess answered with an error (${res.status}).`);

    const g = (await res.json()) as LichessGame;
    const white = nameOf(g.players.white);
    const black = nameOf(g.players.black);
    const winnerName = g.winner === "white" ? white : g.winner === "black" ? black : null;
    return {
      id: g.id,
      source: "lichess",
      url: `https://lichess.org/${g.id}`,
      pgn: g.pgn,
      white,
      black,
      result: g.winner === "white" ? "1-0" : g.winner === "black" ? "0-1" : "1/2-1/2",
      termination: terminationOf(g, winnerName),
    };
  };
}
