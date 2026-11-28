import { useEffect, useReducer } from "react";
import type { ServerEvent } from "@chess-coach/shared";
import { WS_URL } from "./api";
import { initialView, reducer, type ViewState } from "./state";

/** Connects to the server websocket and keeps the latest state. Reconnects with backoff;
 *  the server sends a fresh state.snapshot on every connect, so nothing needs replaying. */
export function useGameSocket(): ViewState {
  const [state, dispatch] = useReducer(reducer, initialView);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const connect = () => {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => {
        retry = 0;
        dispatch({ type: "connected" });
      };
      ws.onmessage = (msg) => {
        try {
          dispatch(JSON.parse(msg.data) as ServerEvent);
        } catch (err) {
          console.error("Bad websocket message", msg.data, err);
        }
      };
      ws.onclose = () => {
        if (stopped) return; // a socket closed by cleanup must not mark the live one disconnected
        dispatch({ type: "disconnected" });
        const delay = Math.min(500 * 2 ** retry++, 5000);
        timer = setTimeout(connect, delay);
      };
    };

    // Deferred one tick so React StrictMode's throwaway mount is cleaned up before it opens a socket.
    timer = setTimeout(connect, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);

  return state;
}
