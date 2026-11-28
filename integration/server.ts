#!/usr/bin/env bun
// VoiceOS MCP stdio server for Chess Coach — Track B.
// Owns: voice tools, narration, active-tab reading, game-source Lichess fetch.
// Never writes server code; calls apps/server only through the REST contract
// in architecture.md.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { fetchGame, GameSourceError } from "game-source";
import type {
  CursorState,
  GameSummary,
  ExplainResponse,
  WhatIfResponse,
  MomentResult,
  ApiError,
} from "game-source/types";
import {
  glanceResult,
  trimTitle,
  trimSubtitle,
  moveLabel,
  speaker,
  looksLikeLiveGame,
} from "./narration";

const BACKEND_URL = process.env.BACKEND_URL ?? process.env.SERVER_URL ?? "http://localhost:8787";

// ---------- small helpers ----------

async function backendFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch (err) {
    console.error(`[backend] ${path} failed:`, err);
    throw new Error(
      `Could not reach the backend at ${BACKEND_URL}${path} (${(err as Error).message}). Is apps/server running?`,
    );
  }

  const body = await res.json().catch(() => ({}) as unknown);

  if (!res.ok || (body && typeof body === "object" && "error" in (body as object))) {
    const apiErr = (body as ApiError).error;
    const message = apiErr ? apiErr.message : `backend returned HTTP ${res.status} for ${path}`;
    console.error(`[backend] ${path} error:`, apiErr?.code ?? res.status, message);
    throw new Error(message);
  }

  return body as T;
}

// ---------- shared load + summarize flow (open_current_game, load_game) ----------

interface LoadOutcome {
  text: string;
  glance: ReturnType<typeof glanceResult>;
}

async function loadAndSummarize(url: string): Promise<LoadOutcome> {
  // Track B owns game-source, so it checks liveness itself before ever touching the
  // backend — review is post-game only, and there's no other signal available for that
  // from just a URL.
  let fetched;
  try {
    fetched = await fetchGame(url);
  } catch (err) {
    if (err instanceof GameSourceError) {
      throw new Error(`${err.message} (${err.code})`);
    }
    throw err;
  }

  if (looksLikeLiveGame(fetched.result, fetched.termination)) {
    const text =
      "That game looks like it's still being played. I only review finished games — come back once it's over.";
    return {
      text,
      glance: glanceResult([{ type: "header", title: "Game in progress" }]),
    };
  }

  await backendFetch("/api/game", { method: "POST", body: JSON.stringify({ url }) });

  let summary: GameSummary | null = null;
  for (const waitMs of [7000, 7000]) {
    const res = await backendFetch<GameSummary | { status: string; percent?: number }>(
      `/api/summary?waitMs=${waitMs}`,
    );
    if ("result" in res) {
      summary = res;
      break;
    }
  }

  if (!summary) {
    return {
      text: "Still analysing your game — this is taking a bit longer than usual. Ask me again in a few seconds.",
      glance: glanceResult([{ type: "header", title: "Still analysing…" }]),
    };
  }

  const rank: Record<string, number> = { blunder: 3, mistake: 2, inaccuracy: 1 };
  const worst = [...summary.keyMoments].sort((a, b) => (rank[b.classification] ?? 0) - (rank[a.classification] ?? 0))[0];

  const white = fetched.white;
  const black = fetched.black;
  const userSide = summary.userSide;

  const accuracyText =
    userSide != null
      ? `Your accuracy was ${summary.accuracy[userSide]}, ${speaker(
          userSide === "white" ? "black" : "white",
          userSide,
          white,
          black,
        )}'s was ${summary.accuracy[userSide === "white" ? "black" : "white"]}.`
      : `${white}'s accuracy was ${summary.accuracy.white}, ${black}'s was ${summary.accuracy.black}.`;

  const worstText = worst
    ? ` The low point was ${worst.moveLabel} — ${worst.oneLine}`
    : "";

  const text = `${summary.result} (${summary.termination}). ${accuracyText}${worstText}`;

  const glance = glanceResult([
    { type: "header", title: trimTitle(summary.termination) },
    {
      type: "stats",
      stats: [
        { label: "White accuracy", value: String(summary.accuracy.white) },
        { label: "Black accuracy", value: String(summary.accuracy.black) },
      ],
    },
    ...(worst
      ? [
          {
            type: "keyValue",
            key: trimTitle(worst.moveLabel),
            value: trimSubtitle(worst.oneLine),
          },
        ]
      : []),
  ]);

  return { text, glance };
}

// ---------- server ----------

const server = new McpServer({ name: "chess-coach", version: "0.1.0" });

async function readActiveChromeTabUrl(): Promise<string> {
  const proc = Bun.spawn(
    ["osascript", "-e", 'tell application "Google Chrome" to get URL of active tab of front window'],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (exitCode !== 0) {
    throw new Error(`Could not read the active Chrome tab (osascript: ${stderr.trim() || "unknown error"})`);
  }
  return stdout.trim();
}

server.registerTool(
  "open_current_game",
  {
    title: "Open current game in the analysis tool",
    description:
      "Reads the active browser tab's Lichess game URL and loads it into the chess coach for post-game review.",
  },
  async () => {
    // Fallback per architecture.md's risk list: read the active Chrome tab via osascript
    // (macOS only). Unverified whether VoiceOS instead passes the tab URL directly to tools
    // or to the model — test against real VoiceOS before trusting this as the only path.
    const url = await readActiveChromeTabUrl();
    console.error(`[open_current_game] active tab url: ${url}`);
    const outcome = await loadAndSummarize(url);
    return { content: [{ type: "text", text: JSON.stringify({ message: outcome.text, ...outcome.glance }) }] };
  },
);

server.registerTool(
  "load_game",
  {
    title: "Load a Lichess game by URL",
    description:
      "Loads a finished Lichess game by URL into the chess coach and speaks a summary once analysis finishes.",
    inputSchema: { url: z.string().describe("A lichess.org game URL") },
  },
  async ({ url }) => {
    const outcome = await loadAndSummarize(url);
    return { content: [{ type: "text", text: JSON.stringify({ message: outcome.text, ...outcome.glance }) }] };
  },
);

server.registerTool(
  "go_to_move",
  {
    title: "Go to a specific move",
    description: "Jumps the board to a given move number and side.",
    inputSchema: {
      moveNumber: z.number().int().positive(),
      side: z.enum(["white", "black"]),
    },
  },
  async ({ moveNumber, side }) => {
    // Assumes the backend's /api/cursor response carries san/classification alongside
    // CursorState — see REQUIREMENTS-FOR-TRACK-A.md for why; degrades gracefully if not.
    const res = await backendFetch<CursorState & { san?: string; classification?: string }>(
      "/api/cursor",
      { method: "POST", body: JSON.stringify({ moveNumber, side }) },
    );
    const label = moveLabel(res.ply, res.san, side);
    const text = res.classification
      ? `${label} — ${res.classification}.`
      : `${label}.`;
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            message: text,
            ply: res.ply,
            ...glanceResult([{ type: "header", title: trimTitle(label) }]),
          }),
        },
      ],
    };
  },
);

server.registerTool(
  "step",
  {
    title: "Step forward or backward one or more moves",
    description: "Moves the cursor forward (positive delta) or backward (negative delta) by plies.",
    inputSchema: { delta: z.number().int() },
  },
  async ({ delta }) => {
    const res = await backendFetch<CursorState & { san?: string }>("/api/step", {
      method: "POST",
      body: JSON.stringify({ delta }),
    });
    const label = moveLabel(res.ply, res.san);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            message: `${label}.`,
            ply: res.ply,
            ...glanceResult([{ type: "header", title: trimTitle(label) }]),
          }),
        },
      ],
    };
  },
);

server.registerTool(
  "next_moment",
  {
    title: "Jump to the next or previous blunder/mistake/key moment",
    description: "Moves the cursor to the next or previous moment of a given kind.",
    inputSchema: {
      kind: z.enum(["blunder", "mistake", "key"]),
      direction: z.enum(["next", "prev"]),
    },
  },
  async ({ kind, direction }) => {
    const res = await backendFetch<MomentResult>("/api/moment", {
      method: "POST",
      body: JSON.stringify({ kind, direction }),
    });
    if ("none" in res) {
      const text = `There's no ${direction === "next" ? "next" : "previous"} ${kind} to jump to.`;
      return { content: [{ type: "text", text: JSON.stringify({ message: text }) }] };
    }
    const label = moveLabel(res.ply, res.san, res.side);
    const fact = res.facts?.refutation ? ` ${res.facts.refutation} was the refutation.` : "";
    const text = `${label} — ${res.classification}.${fact}`;
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            message: text,
            ply: res.ply,
            classification: res.classification,
            ...glanceResult([{ type: "header", title: trimTitle(label) }]),
          }),
        },
      ],
    };
  },
);

server.registerTool(
  "back_to_overview",
  {
    title: "Back to the overview",
    description: "Returns to the game overview/report-card view.",
  },
  async () => {
    await backendFetch<CursorState>("/api/mode", {
      method: "POST",
      body: JSON.stringify({ mode: "overview" }),
    });
    return { content: [{ type: "text", text: JSON.stringify({ message: "Back to the summary." }) }] };
  },
);

server.registerTool(
  "explain_move",
  {
    title: "Explain why a move was good or bad",
    description: "Explains the current (or given) move using the engine's facts.",
    inputSchema: { ply: z.number().int().optional() },
  },
  async ({ ply }) => {
    const res = await backendFetch<ExplainResponse>("/api/explain", {
      method: "POST",
      body: JSON.stringify(ply != null ? { ply } : {}),
    });
    const { facts } = res;
    const label = res.moveLabel || moveLabel(res.ply, res.san);

    const pieces: string[] = [`${label} is ${res.classification}.`];
    if (facts.hanging.length > 0) {
      pieces.push(`It leaves ${facts.hanging.join(" and ")} hanging.`);
    }
    if (facts.attackedByCheaper.length > 0) {
      pieces.push(`${facts.attackedByCheaper.join(" and ")} ${facts.attackedByCheaper.length > 1 ? "are" : "is"} attacked by a cheaper piece.`);
    }
    if (facts.refutation) {
      pieces.push(`${facts.refutation} refutes it.`);
    }
    pieces.push("Want the better line?");

    const text = pieces.join(" ");

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            message: text,
            facts,
            ...glanceResult([
              { type: "header", title: trimTitle(label) },
              { type: "keyValue", key: "Classification", value: res.classification },
            ]),
          }),
        },
      ],
    };
  },
);

server.registerTool(
  "what_if",
  {
    title: "What if a different move had been played",
    description: "Previews an alternative move and compares it to what was actually played.",
    inputSchema: {
      ply: z.number().int().optional(),
      san: z.string(),
    },
  },
  async ({ ply, san }) => {
    const res = await backendFetch<WhatIfResponse>("/api/whatif", {
      method: "POST",
      body: JSON.stringify(ply != null ? { ply, san } : { san }),
    });

    const verdict = res.delta > 2 ? "better" : res.delta < -2 ? "worse" : "about the same";
    const line = res.line.length > 0 ? ` The line continues ${res.line.join(" ")}.` : "";
    const text = `${res.san} would have been ${verdict}.${line}`;

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            message: text,
            verdict,
            line: res.line,
            ...glanceResult([
              { type: "header", title: trimTitle(`What if ${res.san}?`) },
              { type: "keyValue", key: "Verdict", value: verdict },
            ]),
          }),
        },
      ],
    };
  },
);

server.registerTool(
  "save_lesson",
  {
    title: "Save this as a lesson",
    description: "Saves the current game review as a lesson for later. Deferred scope — stub only.",
    annotations: { destructiveHint: false },
  },
  async () => {
    // Deferred per architecture.md's "Deferred" section: no real persistence yet. This is
    // wired up as the one acting tool requiring confirmation; the manifest marks it as such.
    console.error("[save_lesson] stub called — no persistence implemented yet");
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ message: "Saving lessons isn't implemented yet — this is a placeholder." }),
        },
      ],
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[chess-coach] MCP server up, BACKEND_URL=${BACKEND_URL}`);
