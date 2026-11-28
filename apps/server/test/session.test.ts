import { readFileSync } from "node:fs";
import { beforeEach, expect, test } from "bun:test";
import { scriptedAnalyze } from "../src/engine/fake";
import { ApiError } from "../src/errors";
import { Session } from "../src/session";
import type { ServerEvent } from "../src/types";

const pgn = readFileSync(new URL("./fixtures/BLyW4wWB.pgn", import.meta.url), "utf8");
const fetchGame = async (url: string) => {
  if (!url.includes("lichess.org")) throw new ApiError("bad_url", "That doesn't look like a Lichess game link.");
  return {
    id: "BLyW4wWB",
    source: "lichess" as const,
    url,
    pgn,
    white: "Sulfur64",
    black: "penguingim1",
    result: "0-1",
    termination: "penguingim1 won by checkmate",
  };
};

let session: Session;
let events: ServerEvent[];
let opened: number;

beforeEach(() => {
  opened = 0;
  events = [];
  session = new Session({ analyze: scriptedAnalyze(pgn), fetchGame, depth: 14, username: "rradaideh", openWebApp: () => opened++ });
});

const load = async () => {
  await session.loadGame("https://lichess.org/BLyW4wWB");
  return session.summary(5000);
};

test("a fresh session is idle and a subscriber gets a snapshot first", () => {
  session.subscribe((e) => events.push(e));
  expect(events[0]).toMatchObject({ type: "state.snapshot", payload: { status: "idle" } });
  expect(() => session.step(1)).toThrow(/No game/);
});

test("loading replies at once, then broadcasts progress and game.loaded, and ends at the final position in overview", async () => {
  session.subscribe((e) => events.push(e));
  const reply = await session.loadGame("https://lichess.org/BLyW4wWB");
  expect(reply).toEqual({ status: "analyzing", gameId: "BLyW4wWB" });
  expect(session.snapshot().status).toBe("analyzing");
  expect(() => session.step(1)).toThrow(/still being analysed/);

  const summary = await session.summary(5000);
  expect(summary).toHaveProperty("accuracy");
  const types = events.map((e) => e.type);
  expect(types).toContain("analysis.progress");
  expect(types.at(-1)).toBe("game.loaded");

  const state = session.snapshot();
  expect(state.status).toBe("ready");
  expect(state.moves).toHaveLength(58);
  expect(state.cursor).toMatchObject({ ply: 58, mode: "overview" });
  expect(state.overview!.evalSeries).toHaveLength(59);
  expect(state.game!.userSide).toBeNull(); // rradaideh isn't in this game
});

test("a bad url is rejected before anything is analysed", async () => {
  await expect(session.loadGame("https://example.com/x")).rejects.toMatchObject({ code: "bad_url" });
  expect(session.snapshot().status).toBe("idle");
});

test("the web app opens only when no client is connected", async () => {
  await load();
  expect(opened).toBe(1);
  session.subscribe(() => {});
  await load();
  expect(opened).toBe(1);
});

test("navigation moves the cursor, switches to review, clears highlights and broadcasts once", async () => {
  await load();
  session.subscribe((e) => events.push(e));
  events.length = 0;

  expect(session.goToMove(6, "black")).toMatchObject({ ply: 12, mode: "review" });
  expect(events).toHaveLength(1);
  expect(events[0].type).toBe("cursor.changed");
  expect(session.step(-100).ply).toBe(0);
  expect(session.step(+1000).ply).toBe(58);
  expect(() => session.goToPly(999)).toThrow(ApiError);
  expect(session.setMode("overview")).toMatchObject({ ply: 58, mode: "overview" });
});

test("moment search: next from overview finds the first match, and none leaves the cursor alone", async () => {
  await load();
  const first = session.moment("key", "next");
  expect("none" in first).toBe(false);
  const ply = (first as { ply: number }).ply;
  expect(session.snapshot().overview!.keyMoments[0]).toBe(ply);
  const before = session.snapshot().cursor.ply;
  const last = session.snapshot().overview!.keyMoments.at(-1)!;
  session.goToPly(last);
  expect(session.moment("key", "next")).toEqual({ none: true });
  expect(session.snapshot().cursor.ply).toBe(last);
  expect(before).toBe(ply);
});

test("explain returns the ply's facts, broadcasts highlight.changed after any cursor move", async () => {
  await load();
  session.subscribe((e) => events.push(e));
  events.length = 0;
  const res = session.explain(11);
  expect(res).toMatchObject({ ply: 11, moveLabel: "6. " + res.san });
  expect(events.map((e) => e.type)).toEqual(["cursor.changed", "highlight.changed"]);
  expect(session.explain().ply).toBe(11);
  expect(() => session.explain(0)).toThrow(ApiError);
});

test("what-if: illegal move is rejected, played move is cached, unknown move is evaluated live", async () => {
  await load();
  await expect(session.whatIf(1, "Qh5")).rejects.toMatchObject({ code: "illegal_move" });

  const same = await session.whatIf(1, "e4");
  expect(same).toMatchObject({ san: "e4", cached: true, delta: 0 });

  session.subscribe((e) => events.push(e));
  events.length = 0;
  const live = await session.whatIf(1, "d4");
  expect(live).toMatchObject({ san: "d4", cached: false });
  expect(live.line[0]).toBe("d4");
  expect(events.map((e) => e.type)).toEqual(["line.preview", "highlight.changed"]);
  expect(session.snapshot().cursor.ply).toBe(58); // the cursor does not move
});

test("loading a second game while the first is analysing leaves only the second", async () => {
  await session.loadGame("https://lichess.org/AAAAAAAA");
  await session.loadGame("https://lichess.org/BLyW4wWB");
  await session.summary(5000);
  expect(session.snapshot().game!.id).toBe("BLyW4wWB");
});

test("moment filters by severity (at least that severe) and by side", async () => {
  await load(); // scripted: White blunders on ply 11, Black blunders on ply 20
  expect(session.moment("blunder", "next")).toMatchObject({ ply: 11 });
  expect(session.moment("blunder", "next")).toMatchObject({ ply: 20 });
  expect(session.moment("blunder", "next")).toEqual({ none: true });

  session.setMode("overview");
  expect(session.moment("mistake", "next", "black")).toMatchObject({ ply: 20 });
  session.setMode("overview");
  expect(session.moment("inaccuracy", "next", "white")).toMatchObject({ ply: 11 });
  session.setMode("overview");
  expect(session.moment("blunder", "prev", "white")).toMatchObject({ ply: 11 });
});
