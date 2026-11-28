import type { GameInfo, MoveInfo, Overview, Side } from "@chess-coach/shared";
import { moveLabel } from "@chess-coach/shared";
import { api } from "./api";
import { CLASS_COLOR, CLASS_LABEL, CLASS_SUFFIX } from "./chess";
import { EvalGraph } from "./EvalGraph";
import { VoiceHint } from "./VoiceHint";

interface Props {
  game: GameInfo;
  overview: Overview;
  moves: MoveInfo[];
}

const KINDS = [
  { key: "inaccuracy", label: "Inaccuracies" },
  { key: "mistake", label: "Mistakes" },
  { key: "blunder", label: "Blunders" },
] as const;

const RESULT_TEXT: Record<GameInfo["result"], string> = {
  "1-0": "White won",
  "0-1": "Black won",
  "1/2-1/2": "Draw",
};

function AccuracyCard({ game, side, value }: { game: GameInfo; side: Side; value: number }) {
  return (
    <div className={game.userSide === side ? "acc-card acc-card--you" : "acc-card"}>
      <div className="acc-value">{value.toFixed(0)}</div>
      <div className="acc-name">
        <span className={`piece-dot piece-dot--${side}`} />
        <span className="acc-name-text">{side === "white" ? game.white : game.black}</span>
      </div>
    </div>
  );
}

export function ReportCard({ game, overview, moves }: Props) {
  return (
    <section className="panel report">
      <header className="panel-head">
        <div className="eyebrow">Game report</div>
        <div className="result">{RESULT_TEXT[game.result]}</div>
        <div className="termination">{game.termination}</div>
      </header>

      <div className="section">
        <div className="section-label">Accuracy</div>
        <div className="acc-cards">
          <AccuracyCard game={game} side="white" value={overview.accuracy.white} />
          <AccuracyCard game={game} side="black" value={overview.accuracy.black} />
        </div>
        <div className="compare">
          {KINDS.map(({ key, label }) => (
            <div className="compare-row" key={key}>
              <span className={overview.counts.white[key] ? "compare-n" : "compare-n compare-n--zero"} style={overview.counts.white[key] ? { color: CLASS_COLOR[key] } : undefined}>
                {overview.counts.white[key]}
              </span>
              <span className="compare-label">
                <span className="class-dot" style={{ background: CLASS_COLOR[key] }} />
                {label}
              </span>
              <span className={overview.counts.black[key] ? "compare-n" : "compare-n compare-n--zero"} style={overview.counts.black[key] ? { color: CLASS_COLOR[key] } : undefined}>
                {overview.counts.black[key]}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-label">Evaluation</div>
        <EvalGraph
          evalSeries={overview.evalSeries}
          moves={moves}
          keyMoments={overview.keyMoments}
          currentPly={null}
          onSelect={(ply) => api.cursor({ ply })}
          height={92}
        />
      </div>

      {overview.keyMoments.length > 0 && (
        <div className="section section--grow">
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
                    <span className="moment-class" style={{ color: CLASS_COLOR[m.classification] }}>
                      {CLASS_LABEL[m.classification]}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <VoiceHint>“Where was the first mistake?”</VoiceHint>
    </section>
  );
}
