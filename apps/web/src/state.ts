import type { GameState, LinePreview, ServerEvent } from "@chess-coach/shared";
import { EMPTY_HIGHLIGHTS } from "@chess-coach/shared";

/** Everything the web app knows: the latest server state plus transient UI from events. */
export interface ViewState {
  connected: boolean;
  game: GameState | null;      // null until the first state.snapshot
  progress: number | null;     // analysis percent, null when not analysing
  preview: LinePreview | null; // active what-if line, reverted by cursor.changed
}

export const initialView: ViewState = { connected: false, game: null, progress: null, preview: null };

export type Action = { type: "connected" } | { type: "disconnected" } | ServerEvent;

export function reducer(state: ViewState, action: Action): ViewState {
  switch (action.type) {
    case "connected":
      return { ...state, connected: true };
    case "disconnected":
      return { ...state, connected: false };

    case "state.snapshot":
      return {
        ...state,
        game: action.payload,
        preview: null,
        progress: action.payload.status === "analyzing" ? (state.progress ?? 0) : null,
      };

    case "analysis.progress": {
      // A new analysis started (POST /api/game): drop the old game so the analysing view shows.
      const game: GameState | null = state.game && {
        ...state.game,
        status: "analyzing",
        ...(state.game.status === "ready" ? { game: undefined, moves: [], overview: undefined } : {}),
      };
      return { ...state, game, preview: null, progress: action.payload.percent };
    }

    case "game.loaded":
      return { ...state, game: action.payload, progress: null, preview: null };

    case "cursor.changed":
      if (!state.game) return state;
      return {
        ...state,
        game: { ...state.game, cursor: action.payload, highlights: EMPTY_HIGHLIGHTS },
        preview: null,
      };

    case "highlight.changed":
      if (!state.game) return state;
      return { ...state, game: { ...state.game, highlights: action.payload } };

    case "line.preview":
      return { ...state, preview: action.payload };

    default:
      return state; // unknown event from a newer server: ignore
  }
}
