import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";
import { createApp } from "../src/app";
import { scriptedAnalyze } from "../src/engine/fake";
import { ApiError } from "../src/errors";
import { Session } from "../src/session";

const pgn = readFileSync(new URL("./fixtures/BLyW4wWB.pgn", import.meta.url), "utf8");
const session = new Session({
  analyze: scriptedAnalyze(pgn),
  fetchGame: async (url) => {
    if (!url.includes("lichess.org")) throw new ApiError("bad_url", "That doesn't look like a Lichess game link.");
    return { id: "BLyW4wWB", source: "lichess", url, pgn, white: "Sulfur64", black: "penguingim1", result: "0-1", termination: "x" };
  },
  depth: 14,
  username: null,
  openWebApp: () => {},
});
const app = createApp(session, "http://localhost:5173");
const post = (path: string, body: unknown) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("errors are { error: { code, message } } with a sensible status", async () => {
  const before = await post("/api/step", { delta: 1 });
  expect(before.status).toBe(404);
  expect(await before.json()).toEqual({ error: { code: "no_game", message: "No game is loaded yet." } });

  const bad = await post("/api/game", { url: "https://example.com" });
  expect(bad.status).toBe(400);
  expect((await bad.json()).error.code).toBe("bad_url");

  expect((await post("/api/game", {})).status).toBe(404);
});

test("the full REST flow works and long-polling the summary waits for analysis", async () => {
  const started = await post("/api/game", { url: "https://lichess.org/BLyW4wWB" });
  expect(await started.json()).toEqual({ status: "analyzing", gameId: "BLyW4wWB" });

  const summary = await (await app.request("/api/summary?waitMs=5000")).json();
  expect(summary.termination).toBe("x");

  expect(await (await post("/api/cursor", { moveNumber: 6, side: "white" })).json()).toMatchObject({ ply: 11, mode: "review" });
  expect(await (await post("/api/step", { delta: 1 })).json()).toMatchObject({ ply: 12 });
  expect(await (await post("/api/mode", { mode: "overview" })).json()).toMatchObject({ ply: 58, mode: "overview" });

  const moment = await (await post("/api/moment", { kind: "blunder", direction: "next" })).json();
  expect(moment.move.classification).toBe("blunder");
  const explain = await (await post("/api/explain", {})).json();
  expect(explain.ply).toBe(moment.ply);
  expect(explain.moveLabel).toContain(explain.san);

  expect((await post("/api/whatif", { san: "zz" })).status).toBe(400);
  expect((await post("/api/moment", { kind: "nope", direction: "next" })).status).toBe(404);
  expect((await post("/api/moment", { kind: "blunder", direction: "next", side: "green" })).status).toBe(404);
});

test("CORS allows the web app origin", async () => {
  const res = await app.request("/health", { headers: { Origin: "http://localhost:5173" } });
  expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
});
