#!/usr/bin/env bun
// Manual smoke test for integration/server.ts, run over stdio exactly like VoiceOS would.
// No apps/server exists yet, so this only checks:
//   - every tool registers with the expected name and schema
//   - load_game fetches the real test game and (since it's finished) tries the backend,
//     failing with a clear "can't reach backend" error rather than a generic crash
// The live-game guard itself (looksLikeLiveGame) has deterministic fixture-based unit
// tests in integration/narration.test.ts — this test game won't stay unterminated forever.
// Run: bun run integration/verify.ts

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const TEST_GAME_URL = "https://lichess.org/game/x3yzbEtK";

async function main() {
  const transport = new StdioClientTransport({
    command: "bun",
    args: ["run", `${import.meta.dir}/server.ts`],
  });
  const client = new Client({ name: "verify", version: "0.0.0" });
  await client.connect(transport);

  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  const expected = [
    "back_to_overview",
    "explain_move",
    "go_to_move",
    "load_game",
    "next_moment",
    "open_current_game",
    "save_lesson",
    "step",
    "what_if",
  ].sort();

  console.log("Registered tools:", names);
  const missing = expected.filter((n) => !names.includes(n));
  if (missing.length > 0) {
    console.error("MISSING TOOLS:", missing);
    process.exitCode = 1;
  } else {
    console.log("OK: all expected tools registered");
  }

  console.log("\n--- calling load_game on the test game (no backend running) ---");
  const result = await client.callTool({ name: "load_game", arguments: { url: TEST_GAME_URL } });
  console.log(JSON.stringify(result, null, 2));
  const text = (result.content as any)[0]?.text ?? "";
  if (/reach the backend|still being played/i.test(text)) {
    console.log("OK: either correctly flagged a live game, or got as far as trying the backend");
  } else {
    console.error("UNEXPECTED: neither the live-game guard nor the backend call fired as expected");
    process.exitCode = 1;
  }

  console.log("\n--- calling go_to_move with no backend running (expect a clear error) ---");
  try {
    const res = await client.callTool({ name: "go_to_move", arguments: { moveNumber: 1, side: "white" } });
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.log("Threw as expected (no backend):", (err as Error).message);
  }

  console.log("\n--- calling open_current_game (reads the real active Chrome tab via osascript) ---");
  try {
    const res = await client.callTool({ name: "open_current_game", arguments: {} });
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.log("Threw as expected (stub):", (err as Error).message);
  }

  await client.close();
}

main().catch((err) => {
  console.error("verify.ts failed:", err);
  process.exit(1);
});
