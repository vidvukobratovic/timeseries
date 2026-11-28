import type { ReactNode } from "react";
import { defaultPieces } from "react-chessboard";
import type { GameInfo, Side } from "@chess-coach/shared";

const SCORE: Record<GameInfo["result"], Record<Side, string>> = {
  "1-0": { white: "1", black: "0" },
  "0-1": { white: "0", black: "1" },
  "1/2-1/2": { white: "½", black: "½" },
};

/** Name strip above/below the board, chess-site style. `right` replaces the score (e.g. a what-if banner). */
export function PlayerBar({ side, game, right }: { side: Side; game?: GameInfo; right?: ReactNode }) {
  const name = game ? (side === "white" ? game.white : game.black) : side === "white" ? "White" : "Black";
  const king = side === "white" ? defaultPieces.wK! : defaultPieces.bK!;
  const won = game && SCORE[game.result][side] === "1";

  return (
    <div className="player-bar">
      <div className={`pb-avatar pb-avatar--${side}`}>{king({ svgStyle: { width: "100%", height: "100%" } })}</div>
      <span className={game ? "pb-name" : "pb-name pb-name--placeholder"}>{name}</span>
      {game?.userSide === side && <span className="you-tag">You</span>}
      <div className="pb-right">
        {right ?? (game && <span className={won ? "pb-score pb-score--won" : "pb-score"}>{SCORE[game.result][side]}</span>)}
      </div>
    </div>
  );
}
