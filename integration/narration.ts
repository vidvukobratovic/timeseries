// Pure narration/formatting helpers — no network, no MCP, so they're unit-testable
// without spinning up the stdio server.

import type { Side } from "@chess-coach/shared";

export function glanceResult(blocks: unknown[]) {
  return { _voiceos_glance: { blocks } };
}

export function trimTitle(s: string): string {
  return s.length > 60 ? s.slice(0, 59) + "…" : s;
}

export function trimSubtitle(s: string): string {
  return s.length > 72 ? s.slice(0, 71) + "…" : s;
}

export function sideOfPly(ply: number): Side {
  return ply % 2 === 1 ? "white" : "black";
}

export function moveLabel(ply: number, san: string | undefined, side?: Side): string {
  const moveNumber = Math.ceil(ply / 2);
  const resolvedSide = side ?? sideOfPly(ply);
  const prefix = resolvedSide === "white" ? `${moveNumber}.` : `${moveNumber}...`;
  return san ? `${prefix} ${san}` : `move ${moveNumber}`;
}

/** "you" if this side is the user's side, else the player's name. */
export function speaker(side: Side, userSide: Side | null, white: string, black: string): string {
  if (userSide === side) return "you";
  return side === "white" ? white : black;
}
