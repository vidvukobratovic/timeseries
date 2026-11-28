import { describe, expect, test } from "bun:test";
import { moveLabel, sideOfPly, speaker } from "./narration";

describe("sideOfPly", () => {
  test("odd ply is white, even ply is black", () => {
    expect(sideOfPly(1)).toBe("white");
    expect(sideOfPly(2)).toBe("black");
    expect(sideOfPly(27)).toBe("white");
  });
});

describe("moveLabel", () => {
  test("formats white moves without ellipsis", () => {
    expect(moveLabel(1, "e4")).toBe("1. e4");
  });

  test("formats black moves with ellipsis (ply 2 = black's move 1)", () => {
    expect(moveLabel(2, "e5")).toBe("1... e5");
  });

  test("falls back to a bare move number when san is missing", () => {
    expect(moveLabel(11, undefined)).toBe("move 6");
  });

  test("explicit side overrides the ply-derived side", () => {
    expect(moveLabel(1, "e4", "black")).toBe("1... e4");
  });
});

describe("speaker", () => {
  test("says 'you' for the user's side", () => {
    expect(speaker("white", "white", "Magnus", "Hikaru")).toBe("you");
  });

  test("uses the player's name otherwise", () => {
    expect(speaker("black", "white", "Magnus", "Hikaru")).toBe("Hikaru");
  });

  test("uses names for both sides when userSide is null", () => {
    expect(speaker("white", null, "Magnus", "Hikaru")).toBe("Magnus");
    expect(speaker("black", null, "Magnus", "Hikaru")).toBe("Hikaru");
  });
});
