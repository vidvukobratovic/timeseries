import type { GameState, Ply } from "@chess-coach/shared";
import { moveLabel } from "@chess-coach/shared";
import { api } from "./api";
import { CLASS_COLOR, CLASS_LABEL, CLASS_SUFFIX } from "./chess";
import { EvalGraph } from "./EvalGraph";
import { MoveList } from "./MoveList";
import { VoiceHint } from "./VoiceHint";

/** Review mode: a strip naming the move on the board (so the screen agrees with what VoiceOS
 *  just said), navigation, the eval graph with the current ply marked, and the move list. */
export function ReviewPanel({ state }: { state: GameState }) {
  const ply: Ply = state.cursor.ply;
  const move = ply > 0 ? state.moves[ply - 1] : undefined;
  const flagged = move && ["inaccuracy", "mistake", "blunder"].includes(move.classification);
  const accent = move ? CLASS_COLOR[move.classification] : "var(--border-strong)";

  return (
    <section className="panel review">
      <div className="panel-toolbar">
        <button className="back-btn" onClick={() => api.mode({ mode: "overview" })}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
            <path fill="currentColor" d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z" />
          </svg>
          Overview
        </button>
        <div className="stepper">
          <button onClick={() => api.step({ delta: -1 })} disabled={ply <= 0} aria-label="Previous move">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path fill="currentColor" d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z" />
            </svg>
          </button>
          <span className="stepper-count">
            {ply}
            <span className="stepper-total"> / {state.moves.length}</span>
          </span>
          <button onClick={() => api.step({ delta: 1 })} disabled={ply >= state.moves.length} aria-label="Next move">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path fill="currentColor" d="M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Fixed height, always two lines, so nothing below it moves while stepping. */}
      <div className="strip" style={{ ["--accent" as string]: accent }}>
        <div className="strip-top">
          <span className="strip-move">
            {move ? (
              <>
                {moveLabel(ply, move.san)}
                {CLASS_SUFFIX[move.classification]}
              </>
            ) : (
              "Start"
            )}
          </span>
          {move && <span className="class-tag">{CLASS_LABEL[move.classification]}</span>}
        </div>
        <div className="strip-sub">
          {!move
            ? "Starting position"
            : move.classification === "best"
              ? "The engine's top choice"
              : flagged
                ? `Best was ${move.bestMove}`
                : `Engine preferred ${move.bestMove}`}
        </div>
      </div>

      {state.overview && (
        <EvalGraph
          evalSeries={state.overview.evalSeries}
          moves={state.moves}
          keyMoments={state.overview.keyMoments}
          currentPly={ply}
          onSelect={(p) => api.cursor({ ply: p })}
          height={84}
        />
      )}

      <div className="section section--grow">
        <div className="section-label">Moves</div>
        <MoveList moves={state.moves} currentPly={ply} />
      </div>

      <VoiceHint>{flagged ? "“Why was that bad?”" : "“What if I'd played Nf3 instead?”"}</VoiceHint>
    </section>
  );
}
