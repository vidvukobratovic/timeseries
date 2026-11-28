import type { GameState, Ply, Side } from "@chess-coach/shared";

function formatCp(cp: number): string {
  const pawns = Math.abs(cp) / 100;
  return (cp >= 0 ? "+" : "−") + (pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1));
}

/** White win probability (0-1) and a short label for the position at `ply`. All from server data. */
export function evalAt(game: GameState, ply: Ply): { white: number; label: string } {
  // The starting position is shown as even. Stockfish says about +0.3 (the first-move edge),
  // but to a player the start is level.
  if (ply === 0) return { white: 0.5, label: "0.0" };
  const white = game.overview?.evalSeries[ply] ?? 0.5;
  const move = ply > 0 ? game.moves[ply - 1] : undefined;
  if (move?.evalMate === 0) return { white, label: game.game?.result === "1/2-1/2" ? "½" : game.game?.result ?? "" };
  if (move?.evalMate != null) return { white, label: `M${Math.abs(move.evalMate)}` };
  if (move?.evalCp != null) return { white, label: formatCp(move.evalCp) };
  return { white, label: "" };
}

/** Vertical bar left of the board: white's share fills from White's side of the board. */
export function EvalBar({
  white,
  label,
  orientation,
  dimmed,
}: {
  white: number;
  label: string;
  orientation: Side;
  dimmed?: boolean;
}) {
  const pct = Math.min(Math.max(white, 0), 1) * 100;
  const whiteAhead = white >= 0.5;
  // White's end of the bar is at the bottom when White is at the bottom of the board.
  const whiteAtBottom = orientation === "white";
  const labelAtBottom = whiteAhead === whiteAtBottom;

  return (
    <div className={dimmed ? "eval-bar eval-bar--dim" : "eval-bar"} aria-label={`Evaluation ${label}`}>
      <div
        className="eval-bar-white"
        style={{ height: `${pct}%`, [whiteAtBottom ? "bottom" : "top"]: 0 }}
      />
      {label && (
        <span
          className={whiteAhead ? "eval-bar-label eval-bar-label--on-white" : "eval-bar-label"}
          style={labelAtBottom ? { bottom: 6 } : { top: 6 }}
        >
          {label}
        </span>
      )}
    </div>
  );
}
