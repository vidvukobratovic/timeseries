import { useEffect } from "react";
import { defaultPieces } from "react-chessboard";
import type { GameState, Highlights, Side } from "@chess-coach/shared";
import { START_FEN } from "@chess-coach/shared";
import { api } from "./api";
import { Board, PreviewBanner, usePreviewStep } from "./Board";
import { fenAt, moveSquares } from "./chess";
import { ErrorBoundary } from "./ErrorBoundary";
import { EvalBar, evalAt } from "./EvalBar";
import { PlayerBar } from "./PlayerBar";
import { ReportCard } from "./ReportCard";
import { ReviewPanel } from "./ReviewPanel";
import { useGameSocket } from "./useGameSocket";
import { VoiceHint } from "./VoiceHint";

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

const NO_HIGHLIGHTS: Highlights = { squares: [], arrows: [] };
const FLAGGED = new Set(["inaccuracy", "mistake", "blunder"]);

/** What the board highlights. The server's highlights win (explain, what-if). When it sends none and the
 *  board is on a bad move, show the engine's best move as a green arrow, so you see the better move
 *  before asking. It comes from that move's server-sent `bestMove`; the web app never picks moves itself. */
function boardHighlights(game: GameState, ply: number, allowAuto: boolean): Highlights {
  if (game.highlights.squares.length || game.highlights.arrows.length) return game.highlights;
  const move = ply > 0 ? game.moves[ply - 1] : undefined;
  if (!allowAuto || !move || !FLAGGED.has(move.classification)) return NO_HIGHLIGHTS;
  const best = moveSquares(fenAt(game, ply - 1), move.bestMove);
  return best ? { squares: [], arrows: [{ ...best, style: "best" }] } : NO_HIGHLIGHTS;
}

export function App() {
  const { connected, game, progress, preview } = useGameSocket();
  useKeyboardNav(game);

  const ready = game?.status === "ready" && game.game ? game : null;
  const mode = ready?.cursor.mode ?? "overview";
  const activePreview = ready ? preview : null;
  const previewStep = usePreviewStep(activePreview);

  // Overview always shows the final position; review shows the cursor.
  const ply = ready ? (mode === "overview" ? ready.moves.length : ready.cursor.ply) : 0;
  const fen = ready ? (mode === "overview" ? fenAt(ready, ply) : ready.cursor.fen) : START_FEN;
  const lastMove = ready && ply > 0 ? { fenBefore: fenAt(ready, ply - 1), san: ready.moves[ply - 1]!.san } : null;

  // The user sits at the bottom, like on chess sites.
  const bottom: Side = ready?.game?.userSide === "black" ? "black" : "white";
  const top: Side = bottom === "white" ? "black" : "white";
  const evaluation = ready ? evalAt(ready, ply) : { white: 0.5, label: "" };
  const highlights = ready ? boardHighlights(ready, ply, mode === "review" && !activePreview) : NO_HIGHLIGHTS;

  return (
    <div className="app">
      {!connected && (
        <div className="reconnecting" role="status">
          <span className="status-dot" />
          Reconnecting…
        </div>
      )}

      <main className="layout">
        <div className="board-col">
          <PlayerBar
            side={top}
            game={ready?.game}
            right={activePreview ? <PreviewBanner preview={activePreview} step={previewStep} /> : undefined}
          />
          <div className="board-row">
          {/* Dimmed during a what-if: the bar shows the real game position, not the previewed line. */}
          <EvalBar white={evaluation.white} label={evaluation.label} orientation={bottom} dimmed={!!activePreview} />
          <div className="board-wrap">
            <ErrorBoundary resetKey={game}>
              <Board
                fen={fen}
                lastMove={lastMove}
                orientation={bottom}
                highlights={highlights}
                preview={activePreview}
                previewStep={previewStep}
                previewStartFen={ready && activePreview ? fenAt(ready, activePreview.fromPly) : null}
              />
              {!ready && <BoardOverlay game={game} progress={progress} connected={connected} />}
            </ErrorBoundary>
          </div>
          </div>
          <PlayerBar side={bottom} game={ready?.game} />
        </div>

        <aside className="side-col">
          <ErrorBoundary resetKey={game}>
            {ready && mode === "overview" && ready.overview && (
              <ReportCard game={ready.game!} overview={ready.overview} moves={ready.moves} />
            )}
            {ready && mode === "review" && <ReviewPanel state={ready} preview={activePreview} />}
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
        <div className="overlay-title">Analysing your game</div>
        <div className="progress">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="overlay-sub">{pct}%</div>
      </div>
    );
  }
  if (!connected && !game) return null;
  return <div className="board-overlay board-overlay--soft" />;
}

const STEPS = [
  { say: "“Open this in the analysis tool”", what: "on a finished chess.com game" },
  { say: "“Where was my first mistake?”", what: "jumps the board to it" },
  { say: "“Why was that bad?”", what: "explains it, with arrows on the board" },
];

function IdlePanel({ analyzing }: { analyzing: boolean }) {
  return (
    <section className="panel idle">
      <header className="panel-head">
        <div className="eyebrow">{analyzing ? "Analysing" : "Ready"}</div>
        <div className="result">{analyzing ? "Judging every move" : "Review a game by voice"}</div>
        <div className="termination">
          {analyzing
            ? "Stockfish analyses the whole game up front. The board appears when it's done."
            : "Post-game review. Look at the board, talk to your coach."}
        </div>
      </header>
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li key={i}>
            <span className="step-num">{i + 1}</span>
            <div>
              <div className="step-say">{s.say}</div>
              <div className="step-what">{s.what}</div>
            </div>
          </li>
        ))}
      </ol>
      <VoiceHint>“Open this in the analysis tool”</VoiceHint>
    </section>
  );
}
