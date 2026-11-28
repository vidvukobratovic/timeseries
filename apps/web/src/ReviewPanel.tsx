import type { GameState, Ply } from "@chess-coach/shared";
import { moveLabel } from "@chess-coach/shared";
import { api } from "./api";
import { CLASS_COLOR, CLASS_LABEL, CLASS_SUFFIX } from "./chess";
import { EvalGraph } from "./EvalGraph";

/** Review mode: a strip naming the move on the board (so the screen agrees with what VoiceOS
 *  just said) and the eval graph with the current ply marked. */
export function ReviewPanel({ state }: { state: GameState }) {
  const ply: Ply = state.cursor.ply;
  const move = ply > 0 ? state.moves[ply - 1] : undefined;
  const flagged = move && ["inaccuracy", "mistake", "blunder"].includes(move.classification);

  return (
    <section className="panel review">
      <div className="strip" style={move ? { borderLeftColor: CLASS_COLOR[move.classification] } : undefined}>
        {move ? (
          <>
            <div className="strip-move">
              {moveLabel(ply, move.san)}
              {CLASS_SUFFIX[move.classification]}
            </div>
            <span className="class-tag" style={{ background: CLASS_COLOR[move.classification] }}>
              {CLASS_LABEL[move.classification]}
            </span>
          </>
        ) : (
          <div className="strip-move">Start</div>
        )}
        {/* Always rendered, one line, so the strip (and the nav below it) never changes height. */}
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

      <div className="nav-row">
        <button onClick={() => api.step({ delta: -1 })} disabled={ply <= 0} aria-label="Previous move">
          ◀
        </button>
        <span className="nav-count">
          {ply} / {state.moves.length}
        </span>
        <button onClick={() => api.step({ delta: 1 })} disabled={ply >= state.moves.length} aria-label="Next move">
          ▶
        </button>
        <button className="nav-overview" onClick={() => api.mode({ mode: "overview" })}>
          Overview
        </button>
      </div>

      {state.overview && (
        <>
          <div className="section-label">Evaluation</div>
          <EvalGraph
            evalSeries={state.overview.evalSeries}
            moves={state.moves}
            keyMoments={state.overview.keyMoments}
            currentPly={ply}
            onSelect={(p) => api.cursor({ ply: p })}
          />
        </>
      )}

      <p className="hint">Ask “why was that bad?” or “what if I'd played Nf3 instead?”.</p>
    </section>
  );
}
