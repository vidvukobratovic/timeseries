import { useEffect, useState, type CSSProperties } from "react";
import { Chessboard, defaultBoardStyle } from "react-chessboard";
import type { Highlights, LinePreview, Side } from "@chess-coach/shared";
import { ARROW_COLOR, LAST_MOVE_TINT, SQUARE_TINT, moveSquares } from "./chess";

const PREVIEW_STEP_MS = 600;

/** Steps through a what-if line one move every PREVIEW_STEP_MS, then holds on the last position.
 *  Returns -1 while showing the starting position. Restarts whenever a new preview arrives. */
export function usePreviewStep(preview: LinePreview | null): number {
  const [step, setStep] = useState(-1);
  useEffect(() => {
    setStep(-1);
    if (!preview || preview.fens.length === 0) return;
    const id = setInterval(() => {
      setStep((s) => {
        if (s + 1 >= preview.fens.length - 1) clearInterval(id);
        return Math.min(s + 1, preview.fens.length - 1);
      });
    }, PREVIEW_STEP_MS);
    return () => clearInterval(id);
  }, [preview]);
  return step;
}

export function PreviewBanner({ preview, step }: { preview: LinePreview; step: number }) {
  return (
    <div className="preview-banner">
      <span className="preview-tag">What if</span>
      {preview.san.map((san, i) => (
        <span key={i} className={i <= step ? "pv-move pv-move--on" : "pv-move"}>
          {san}
        </span>
      ))}
    </div>
  );
}

interface Props {
  fen: string;
  /** Position before the last move, so the move can be tinted. null = no tint. */
  lastMove: { fenBefore: string; san: string } | null;
  orientation: Side;
  highlights: Highlights;
  preview: LinePreview | null;
  previewStep: number;
  /** FEN the preview line starts from (the position at preview.fromPly). */
  previewStartFen: string | null;
}

export function Board({ fen, lastMove, orientation, highlights, preview, previewStep: step, previewStartFen }: Props) {
  let shownFen = fen;
  let tint = lastMove && moveSquares(lastMove.fenBefore, lastMove.san);
  if (preview && previewStartFen) {
    shownFen = step < 0 ? previewStartFen : preview.fens[step]!;
    const before = step <= 0 ? previewStartFen : preview.fens[step - 1]!;
    tint = step < 0 ? null : moveSquares(before, preview.san[step]!);
  }

  const squareStyles: Record<string, CSSProperties> = {};
  if (tint) {
    squareStyles[tint.from] = { backgroundColor: LAST_MOVE_TINT };
    squareStyles[tint.to] = { backgroundColor: LAST_MOVE_TINT };
  }
  // A what-if's highlights describe its first move; once the line plays on they'd point at stale squares.
  const shownHighlights = preview && step > 0 ? { squares: [], arrows: [] } : highlights;
  for (const { square, style } of shownHighlights.squares) {
    squareStyles[square] = {
      backgroundColor: SQUARE_TINT[style],
      boxShadow: `inset 0 0 0 4px ${SQUARE_TINT[style].replace(/[\d.]+\)$/, "1)")}`,
    };
  }

  const arrows = shownHighlights.arrows.map((a) => ({
    startSquare: a.from,
    endSquare: a.to,
    color: ARROW_COLOR[a.style],
  }));

  return (
    <div className={preview ? "board board--preview" : "board"}>
      <Chessboard
        options={{
          id: "coach-board",
          position: shownFen,
          boardOrientation: orientation,
          squareStyles,
          arrows,
          allowDragging: false,
          allowDrawingArrows: false,
          animationDurationInMs: 250,
          boardStyle: { ...defaultBoardStyle(8), borderRadius: 10 },
          darkSquareStyle: { backgroundColor: "#739552" },
          lightSquareStyle: { backgroundColor: "#ebecd0" },
          darkSquareNotationStyle: { color: "#ebecd0", fontWeight: 600, fontSize: 11 },
          lightSquareNotationStyle: { color: "#739552", fontWeight: 600, fontSize: 11 },
        }}
      />
    </div>
  );
}
