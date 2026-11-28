import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { MoveInfo, Ply } from "@chess-coach/shared";
import { moveLabel } from "@chess-coach/shared";
import { CLASS_COLOR } from "./chess";

interface Props {
  evalSeries: number[];   // White win probability 0-1, index 0 = start
  moves: MoveInfo[];
  keyMoments: Ply[];
  currentPly: Ply | null; // marked in review mode
  onSelect: (ply: Ply) => void;
  height?: number;
}

const DEFAULT_HEIGHT = 110;
const PAD = 6;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function EvalGraph({ evalSeries, moves, keyMoments, currentPly, onSelect, height: HEIGHT = DEFAULT_HEIGHT }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Ply | null>(null);

  const n = evalSeries.length;
  const x = (ply: number) => (n <= 1 ? 0 : (ply / (n - 1)) * width);
  const y = (p: number) => PAD + (1 - p) * (HEIGHT - 2 * PAD);
  const plyAt = (e: MouseEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    return Math.max(0, Math.min(n - 1, Math.round((px / width) * (n - 1))));
  };

  const line = evalSeries.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join("");
  const area = `${line}L${x(n - 1)},${HEIGHT}L0,${HEIGHT}Z`;

  const hoverMove = hover && hover > 0 ? moves[hover - 1] : null;

  return (
    <div className="eval-graph" ref={ref} style={{ height: HEIGHT }}>
      {width > 0 && n > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          onMouseMove={(e) => setHover(plyAt(e))}
          onMouseLeave={() => setHover(null)}
          onClick={(e) => onSelect(plyAt(e))}
        >
          <rect width={width} height={HEIGHT} rx={8} className="eg-bg" />
          <path d={area} className="eg-area" />
          <line x1={0} x2={width} y1={y(0.5)} y2={y(0.5)} className="eg-mid" />
          <path d={line} className="eg-line" />
          {currentPly !== null && (
            <line x1={x(currentPly)} x2={x(currentPly)} y1={0} y2={HEIGHT} className="eg-cursor" />
          )}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={HEIGHT} className="eg-hover" />}
          {keyMoments.map((ply) => {
            const m = moves[ply - 1];
            if (!m || evalSeries[ply] === undefined) return null;
            return (
              <circle
                key={ply}
                cx={x(ply)}
                cy={y(evalSeries[ply]!)}
                r={ply === currentPly ? 6 : 4.5}
                fill={CLASS_COLOR[m.classification]}
                className="eg-dot"
              />
            );
          })}
        </svg>
      )}
      {hover !== null && (
        <div className="eg-tip" style={{ left: Math.min(Math.max(x(hover), 50), width - 50) }}>
          {hoverMove ? moveLabel(hover, hoverMove.san) : "Start"} · White {Math.round(evalSeries[hover]! * 100)}%
        </div>
      )}
    </div>
  );
}
