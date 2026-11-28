import { expect, test } from "bun:test";
import { classify, moveAccuracy, winPctFromCp, winPctFromMate } from "../src/winpct";

test("win% is 50 at equality, symmetric, and bounded", () => {
  expect(winPctFromCp(0)).toBeCloseTo(50, 5);
  expect(winPctFromCp(300) + winPctFromCp(-300)).toBeCloseTo(100, 5);
  expect(winPctFromCp(100)).toBeCloseTo(59.1, 0);
  expect(winPctFromCp(5000)).toBeLessThan(100);
  expect(winPctFromMate(3)).toBe(100);
  expect(winPctFromMate(-3)).toBe(0);
});

test("accuracy is ~100 for no loss, falls with loss, never leaves 0-100", () => {
  expect(moveAccuracy(0)).toBeCloseTo(100, 0);
  expect(moveAccuracy(10)).toBeLessThan(moveAccuracy(5));
  expect(moveAccuracy(100)).toBeGreaterThanOrEqual(0);
});

test("classification thresholds are 5 / 10 / 15 win% and best needs the engine move", () => {
  expect(classify(4.9, true)).toBe("best");
  expect(classify(4.9, false)).toBe("good");
  expect(classify(5, false)).toBe("inaccuracy");
  expect(classify(10, false)).toBe("mistake");
  expect(classify(15, true)).toBe("blunder");
});
