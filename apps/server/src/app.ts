import { Hono } from "hono";
import { cors } from "hono/cors";
import { ApiError } from "./errors";
import type { Session } from "./session";
import type { ErrorCode, Mode, MomentKind, Side } from "./types";

async function body(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown>> {
  try {
    const parsed = await c.req.json();
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError("not_found", "The request body must be a JSON object.");
}

const need = <T>(value: unknown, ok: (v: unknown) => v is T, what: string): T => {
  if (!ok(value)) throw new ApiError("not_found", `Missing or invalid ${what}.`);
  return value;
};
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isSide = (v: unknown): v is Side => v === "white" || v === "black";

export function createApp(session: Session, webOrigin: string): Hono {
  const app = new Hono();
  app.use("*", cors({ origin: webOrigin }));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: { code: err.code as ErrorCode, message: err.message } }, err.status as 400);
    }
    console.error(err);
    return c.json({ error: { code: "fetch_failed", message: "Something went wrong on the server." } }, 500);
  });

  app.get("/health", (c) => c.json({ ok: true }));
  app.get("/api/state", (c) => c.json(session.snapshot()));

  app.post("/api/game", async (c) => {
    const { url } = await body(c);
    return c.json(await session.loadGame(need(url, isStr, "url")));
  });

  app.get("/api/summary", async (c) => {
    const waitMs = Math.min(Number(c.req.query("waitMs") ?? 0) || 0, 30000);
    return c.json(await session.summary(waitMs));
  });

  app.post("/api/cursor", async (c) => {
    const b = await body(c);
    if (b.ply !== undefined) return c.json(session.goToPly(need(b.ply, isNum, "ply")));
    return c.json(session.goToMove(need(b.moveNumber, isNum, "moveNumber"), need(b.side, isSide, "side")));
  });

  app.post("/api/step", async (c) => {
    const { delta } = await body(c);
    return c.json(session.step(need(delta, isNum, "delta")));
  });

  app.post("/api/moment", async (c) => {
    const { kind, direction, side } = await body(c);
    return c.json(
      session.moment(
        need(kind, (v): v is MomentKind => ["inaccuracy", "mistake", "blunder", "key"].includes(v as string), "kind"),
        need(direction, (v): v is "next" | "prev" => v === "next" || v === "prev", "direction"),
        side === undefined ? undefined : need(side, isSide, "side"),
      ),
    );
  });

  app.post("/api/mode", async (c) => {
    const { mode } = await body(c);
    return c.json(session.setMode(need(mode, (v): v is Mode => v === "overview" || v === "review", "mode")));
  });

  app.post("/api/explain", async (c) => {
    const { ply } = await body(c).catch(() => ({}) as Record<string, unknown>);
    return c.json(session.explain(ply === undefined ? undefined : need(ply, isNum, "ply")));
  });

  app.post("/api/whatif", async (c) => {
    const { ply, san } = await body(c);
    return c.json(await session.whatIf(ply === undefined ? undefined : need(ply, isNum, "ply"), need(san, isStr, "san")));
  });

  return app;
}
