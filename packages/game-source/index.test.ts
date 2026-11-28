import { describe, expect, test } from "bun:test";
import { fetchGame, parseLichessId, GameSourceError } from "./index";

// Test game picked for this hackathon (chosen by the user, not guessed):
// https://lichess.org/game/x3yzbEtK
const TEST_GAME_URL = "https://lichess.org/game/x3yzbEtK";
const TEST_GAME_ID = "x3yzbEtK";

describe("parseLichessId", () => {
  test("parses a plain lichess.org url", () => {
    expect(parseLichessId(`https://lichess.org/${TEST_GAME_ID}`)).toBe(TEST_GAME_ID);
  });

  test("parses a /game/ url with query string", () => {
    expect(parseLichessId(`https://lichess.org/game/${TEST_GAME_ID}?foo=bar`)).toBe(TEST_GAME_ID);
  });

  test("throws bad_url for a non-lichess url", () => {
    expect(() => parseLichessId("https://www.chess.com/game/live/188107333462")).toThrow(GameSourceError);
  });
});

describe("fetchGame", () => {
  test("fetches and parses the real test game", async () => {
    const game = await fetchGame(TEST_GAME_URL);

    expect(game.id).toBe(TEST_GAME_ID);
    expect(game.source).toBe("lichess");
    expect(game.url).toBe(`https://lichess.org/${TEST_GAME_ID}`);
    expect(game.pgn).toContain(`[GameId "${TEST_GAME_ID}"]`);
    expect(game.white).toBe("MatthewG-p4p");
    expect(game.black).toBe("SnowLeopard88");
    // This game was still being played when this test was first written (Result "*",
    // "Unterminated") and finished by the time of this run. Only assert it parses as a
    // finished game now — don't pin the exact result/termination, since this is a live
    // game someone is actually playing, not a fixture. The live-game detection logic
    // itself (integration/narration.ts's looksLikeLiveGame) has its own fixture-based
    // unit tests in integration/narration.test.ts.
    expect(game.result).not.toBe("*");
    expect(game.termination.length).toBeGreaterThan(0);
    expect(game.termination).not.toBe("Unterminated");
  });
});
