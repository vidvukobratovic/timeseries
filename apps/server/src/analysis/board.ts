import { Chess, type Color, type Square } from "chess.js";
import { ATTACKER_VALUE, PIECE_VALUE } from "../constants";

export const colorOf = (side: "white" | "black"): Color => (side === "white" ? "w" : "b");

/** Material balance in centipawns from `side`'s point of view. */
export function materialBalance(chess: Chess, side: "white" | "black"): number {
  const mine = colorOf(side);
  let total = 0;
  for (const row of chess.board())
    for (const sq of row) if (sq) total += (sq.color === mine ? 1 : -1) * PIECE_VALUE[sq.type];
  return total;
}

export interface UciMove {
  from: string;
  to: string;
  promotion?: string;
}

export function parseUci(uci: string): UciMove {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
}

/** Convert a UCI principal variation to SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: string[]): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv) {
    try {
      out.push(chess.move(parseUci(uci)).san);
    } catch {
      break;
    }
  }
  return out;
}

export interface AttackFacts {
  /** Squares of `owner`'s pieces (not the king) that are attacked and have no defender. */
  hanging: string[];
  /** Squares of `owner`'s pieces attacked by a lower-value enemy piece. */
  attackedByCheaper: string[];
  /** Squares of the enemy pieces behind those two lists. */
  attackers: string[];
}

export function attackFacts(fen: string, owner: "white" | "black"): AttackFacts {
  const chess = new Chess(fen);
  const mine = colorOf(owner);
  const theirs: Color = mine === "w" ? "b" : "w";
  const hanging: string[] = [];
  const attackedByCheaper: string[] = [];
  const attackers = new Set<string>();

  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== mine || sq.type === "k") continue;
      const enemy = chess.attackers(sq.square, theirs);
      if (!enemy.length) continue;
      const defended = chess.attackers(sq.square, mine).length > 0;
      const cheapest = Math.min(...enemy.map((s) => ATTACKER_VALUE[chess.get(s as Square)!.type]));
      const cheaper = cheapest < ATTACKER_VALUE[sq.type];
      if (!defended) hanging.push(sq.square);
      if (cheaper) attackedByCheaper.push(sq.square);
      if (!defended || cheaper) enemy.forEach((s) => attackers.add(s));
    }
  }
  return { hanging, attackedByCheaper, attackers: [...attackers] };
}

/**
 * Material for `side` after playing out an engine line from `fen`. If the line ends on a capture,
 * keep going while moves remain, so we don't score a half-finished exchange.
 */
export function materialAfterLine(
  fen: string,
  pv: string[],
  side: "white" | "black",
  plies: number,
): number {
  const chess = new Chess(fen);
  let lastWasCapture = false;
  for (let i = 0; i < pv.length && (i < plies || lastWasCapture); i++) {
    try {
      lastWasCapture = chess.move(parseUci(pv[i])).isCapture();
    } catch {
      break;
    }
  }
  return materialBalance(chess, side);
}
