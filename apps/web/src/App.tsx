import { useEffect } from "react";
import { defaultPieces } from "react-chessboard";
import type { GameState } from "@chess-coach/shared";
import { START_FEN } from "@chess-coach/shared";
import { api } from "./api";
import { Board } from "./Board";
import { ErrorBoundary } from "./ErrorBoundary";
import { fenAt } from "./chess";
import { ReportCard } from "./ReportCard";
import { ReviewPanel } from "./ReviewPanel";
import { useGameSocket } from "./useGameSocket";

/** Arrow keys, Home/End and Escape ask the server to move; the board follows cursor.changed. */
function useKeyboardNav(game: GameState | null) {
  useEffect(() => {
    if (game?.status !== "ready") return;
    const last = game.moves.length;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft") api.step({ delta: -1 });
      else if (e.key === "ArrowRight") api.step({ delta: 1 });
      else if (e.key === "Home") api.cursor({ ply: 0 });
      else if (e.key === "End") api.cursor({ ply: last });
      else if (e.key === "Escape") api.mode({ mode: "overview" });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game?.status, game?.moves.length]);
}

export function App() {
  const { connected, game, progress, preview } = useGameSocket();
  useKeyboardNav(game);

  const ready = game?.status === "ready" && game.game ? game : null;
  const mode = ready?.cursor.mode ?? "overview";

  // Overview always shows the final position; review shows the cursor.
  const ply = ready ? (mode === "overview" ? ready.moves.length : ready.cursor.ply) : 0;
  const fen = ready ? (mode === "overview" ? fenAt(ready, ply) : ready.cursor.fen) : START_FEN;
  const lastMove = ready && ply > 0 ? { fenBefore: fenAt(ready, ply - 1), san: ready.moves[ply - 1]!.san } : null;

  return (
    <div className="app">
      {!connected && <div className="conn-banner">Connecting to the coach server…</div>}

      <main className="layout">
        <div className="board-col">
          {ready && (
            <div className="players-bar">
              {ready.game!.white} <span className="vs">vs</span> {ready.game!.black}
            </div>
          )}
          <div className="board-wrap">
            <ErrorBoundary resetKey={game}>
            <Board
              fen={fen}
              lastMove={lastMove}
              orientation={ready?.game?.userSide === "black" ? "black" : "white"}
              highlights={ready?.highlights ?? { squares: [], arrows: [] }}
              preview={ready ? preview : null}
              previewStartFen={ready && preview ? fenAt(ready, preview.fromPly) : null}
            />
            {!ready && <BoardOverlay game={game} progress={progress} connected={connected} />}
            </ErrorBoundary>
          </div>
        </div>

        <aside className="side-col">
          <ErrorBoundary resetKey={game}>
          {ready && mode === "overview" && ready.overview && (
            <ReportCard game={ready.game!} overview={ready.overview} moves={ready.moves} />
          )}
          {ready && mode === "review" && <ReviewPanel state={ready} />}
          {!ready && <IdlePanel analyzing={game?.status === "analyzing"} />}
          </ErrorBoundary>
        </aside>
      </main>
    </div>
  );
}

function BoardOverlay({
  game,
  progress,
  connected,
}: {
  game: GameState | null;
  progress: number | null;
  connected: boolean;
}) {
  if (game?.status === "analyzing") {
    const pct = Math.round(progress ?? 0);
    return (
      <div className="board-overlay">
        <div className="loader-queen" aria-hidden>
          <div className="loader-queen-piece">{defaultPieces.wQ!({ svgStyle: { width: "100%", height: "100%" } })}</div>
          <div className="loader-queen-shadow" />
        </div>
        <div className="overlay-title">Analysing your game…</div>
        <div className="progress">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="overlay-sub">{pct}%</div>
      </div>
    );
  }
  if (!connected && !game) return null;
  return (
    <div className="board-overlay">
      <div className="overlay-title">
        Say <em>“open this in the analysis tool”</em>
      </div>
      <div className="overlay-sub">on a finished chess.com game</div>
    </div>
  );
}

function IdlePanel({ analyzing }: { analyzing: boolean }) {
  return (
    <section className="panel idle">
      <h1>Chess Coach</h1>
      <p>
        {analyzing
          ? "Stockfish is judging every move. The board appears once the whole game has been analysed."
          : "Voice-driven post-game review. Open a finished game on chess.com and ask VoiceOS to open it here."}
      </p>
    </section>
  );
}
