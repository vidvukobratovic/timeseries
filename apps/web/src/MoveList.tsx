import { useEffect, useRef } from "react";
import type { MoveInfo, Ply } from "@chess-coach/shared";
import { api } from "./api";
import { CLASS_COLOR, CLASS_SUFFIX } from "./chess";

/** Two-column move list. The current move is highlighted and kept in view; clicking asks the server. */
export function MoveList({ moves, currentPly }: { moves: MoveInfo[]; currentPly: Ply }) {
  const listRef = useRef<HTMLDivElement>(null);

  // Scroll only the list (not the page) so the current move stays visible.
  useEffect(() => {
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(".ml-move--current");
    if (!list || !el) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop + 8 || top + el.offsetHeight > list.scrollTop + list.clientHeight - 8) {
      list.scrollTo({ top: top - list.clientHeight / 2 + el.offsetHeight / 2, behavior: "smooth" });
    }
  }, [currentPly]);

  const rows: [MoveInfo, MoveInfo | undefined][] = [];
  for (let i = 0; i < moves.length; i += 2) rows.push([moves[i]!, moves[i + 1]]);

  const cell = (m: MoveInfo | undefined) => {
    if (!m) return <span />;
    const flagged = m.classification === "inaccuracy" || m.classification === "mistake" || m.classification === "blunder";
    return (
      <button
        className={m.ply === currentPly ? "ml-move ml-move--current" : "ml-move"}
        onClick={() => api.cursor({ ply: m.ply })}
      >
        {m.san}
        {flagged && (
          <span className="ml-suffix" style={{ color: CLASS_COLOR[m.classification] }}>
            {CLASS_SUFFIX[m.classification]}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="move-list" ref={listRef}>
      {rows.map(([w, b], i) => (
        <div className="ml-row" key={i}>
          <span className="ml-num">{i + 1}.</span>
          {cell(w)}
          {cell(b)}
        </div>
      ))}
    </div>
  );
}
