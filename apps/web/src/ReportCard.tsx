import type { GameInfo, MoveInfo, Overview, Side } from "@chess-coach/shared";
import { moveLabel } from "@chess-coach/shared";
import { api } from "./api";
import { CLASS_COLOR, CLASS_LABEL, CLASS_SUFFIX } from "./chess";
import { EvalGraph } from "./EvalGraph";

interface Props {
  game: GameInfo;
  overview: Overview;
  moves: MoveInfo[];
}

const PLURAL = { inaccuracy: "Inaccuracies", mistake: "Mistakes", blunder: "Blunders" } as const;

const RESULT_TEXT: Record<GameInfo["result"], string> = {
  "1-0": "White won",
  "0-1": "Black won",
  "1/2-1/2": "Draw",
};

function PlayerName({ game, side }: { game: GameInfo; side: Side }) {
  return (
    <span className="player">
      <span className={`piece-dot piece-dot--${side}`} />
      {side === "white" ? game.white : game.black}
      {game.userSide === side && <span className="you-tag">you</span>}
    </span>
  );
}

export function ReportCard({ game, overview, moves }: Props) {
  const sides: Side[] = ["white", "black"];
  const kinds = ["inaccuracy", "mistake", "blunder"] as const;

  return (
    <section className="panel report">
      <header className="report-head">
        <div className="result">{RESULT_TEXT[game.result]}</div>
        <div className="termination">{game.termination}</div>
      </header>

      <table className="report-table">
        <thead>
          <tr>
            <th />
            {sides.map((s) => (
              <th key={s}>
                <PlayerName game={game} side={s} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="accuracy-row">
            <td>Accuracy</td>
            {sides.map((s) => (
              <td key={s} className="accuracy">
                {overview.accuracy[s].toFixed(0)}
              </td>
            ))}
          </tr>
          {kinds.map((k) => (
            <tr key={k}>
              <td>
                <span className="class-dot" style={{ background: CLASS_COLOR[k] }} />
                {PLURAL[k]}
              </td>
              {sides.map((s) => (
                <td key={s} className="count" style={overview.counts[s][k] ? { color: CLASS_COLOR[k] } : undefined}>
                  {overview.counts[s][k]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="section-label">Evaluation</div>
      <EvalGraph
        evalSeries={overview.evalSeries}
        moves={moves}
        keyMoments={overview.keyMoments}
        currentPly={null}
        onSelect={(ply) => api.cursor({ ply })}
      />

      {overview.keyMoments.length > 0 && (
        <>
          <div className="section-label">Key moments</div>
          <ul className="moments">
            {overview.keyMoments.map((ply) => {
              const m = moves[ply - 1];
              if (!m) return null;
              return (
                <li key={ply}>
                  <button onClick={() => api.cursor({ ply })}>
                    <span className="class-dot" style={{ background: CLASS_COLOR[m.classification] }} />
                    <span className="moment-label">
                      {moveLabel(ply, m.san)}
                      {CLASS_SUFFIX[m.classification]}
                    </span>
                    <span className="moment-class">{CLASS_LABEL[m.classification]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="hint">Say “where was the first mistake?” or “go to move 12”.</p>
    </section>
  );
}
