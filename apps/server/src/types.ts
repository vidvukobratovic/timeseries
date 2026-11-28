// Re-export the frozen contract; everything the server shares with the web app and
// VoiceOS integration lives in packages/shared/contract.ts. Only genuinely server-only
// types (never seen outside this process) are added below.
export * from "@chess-coach/shared";

/** SERVER-ONLY: what packages/game-source hands back after fetching a PGN. */
export interface FetchedGame {
  id: string;
  source: "chesscom" | "lichess";
  url: string;
  pgn: string;
  white: string;
  black: string;
  result: string;
  termination: string;
}

/** SERVER-ONLY: per-side classification counts, used while building the Overview/GameSummary. */
export interface Counts {
  inaccuracy: number;
  mistake: number;
  blunder: number;
}
