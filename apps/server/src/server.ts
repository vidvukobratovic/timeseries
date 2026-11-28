import type { Hono } from "hono";
import { WS_PATH } from "./constants";
import type { Session } from "./session";

/** Bun.serve wrapper: the Hono app for REST, and one websocket at /ws that mirrors the session's events. */
export function startServer(app: Hono, session: Session, port: number) {
  return Bun.serve<{ unsubscribe?: () => void }>({
    port,
    fetch(req, server) {
      if (new URL(req.url).pathname === WS_PATH && server.upgrade(req, { data: {} })) return undefined;
      return app.fetch(req);
    },
    websocket: {
      open(ws) {
        ws.data.unsubscribe = session.subscribe((event) => ws.send(JSON.stringify(event)));
      },
      close(ws) {
        ws.data.unsubscribe?.();
      },
      message() {
        // The socket is server -> browser only; clients act through REST.
      },
    },
  });
}
