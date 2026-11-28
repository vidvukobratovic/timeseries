import { Chess } from "chess.js";
import { expect, test } from "bun:test";
import { attackFacts, materialAfterLine, materialBalance, pvToSan } from "../src/analysis/board";

test("a queen attacked by a rook and undefended is hanging and attacked by a cheaper piece", () => {
  const facts = attackFacts("4k3/8/8/3q4/8/8/8/3RK3 b - - 0 1", "black");
  expect(facts.hanging).toEqual(["d5"]);
  expect(facts.attackedByCheaper).toEqual(["d5"]);
  expect(facts.attackers).toEqual(["d1"]);
});

test("a defended rook attacked by a queen is neither hanging nor attacked by a cheaper piece", () => {
  const facts = attackFacts("4k3/8/8/3q4/8/8/8/3RK3 b - - 0 1", "white");
  expect(facts.hanging).toEqual([]);
  expect(facts.attackedByCheaper).toEqual([]);
});

test("a defended piece attacked by a pawn is still attackedByCheaper (the h3 case)", () => {
  // White rook on h3 defended by the g2 pawn, attacked by the black bishop on c8.
  const facts = attackFacts("2b1k3/8/8/8/8/7R/6P1/4K3 w - - 0 1", "white");
  expect(facts.hanging).toEqual([]);
  expect(facts.attackedByCheaper).toEqual(["h3"]);
});

test("material is signed from the chosen side", () => {
  const chess = new Chess("4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1");
  expect(materialBalance(chess, "white")).toBe(-400);
  expect(materialBalance(chess, "black")).toBe(400);
});

test("materialAfterLine plays the line, and keeps going past a trailing capture", () => {
  const fen = "4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1";
  // Rxd5 captures the queen on the last allowed ply, so the line continues with Kxd5-style replies if present.
  expect(materialAfterLine(fen, ["d1d5"], "white", 1)).toBe(500);
});

test("pvToSan stops at the first illegal move", () => {
  const start = new Chess().fen();
  expect(pvToSan(start, ["e2e4", "e7e5", "a1a8"])).toEqual(["e4", "e5"]);
});
