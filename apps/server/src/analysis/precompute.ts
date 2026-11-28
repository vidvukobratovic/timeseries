import { Chess } from "chess.js";
import { BEST_LINE_PLIES, MAX_KEY_MOMENTS, MIN_KEY_MOMENTS } from "../constants";
import type { AnalyzePositions, EngineLine, EngineResult } from "../engine/types";
import type {
  Alternative,
  Classification,
  Counts,
  FetchedGame,
  GameInfo,
  GameSummary,
  MoveInfo,
  Overview,
  Side,
} from "../types";
import { classify, moveAccuracy, round1, winPctFromCp, winPctFromMate } from "../winpct";
import { attackFacts, materialAfterLine, materialBalance, parseUci, pvToSan } from "./board";
import { buildHighlights } from "./highlights";

export interface PrecomputeDeps {
  analyze: AnalyzePositions;
  depth: number;
  /** Who "I" is; sets userSide. */
  username: string | null;
  onProgress?: (percent: number) => void;
}

export interface Analysis {
  game: GameInfo;
  moves: MoveInfo[];
  overview: Overview;
  summary: GameSummary;
  startFen: string;
  finalFen: string;
}

interface Eval {
  cp: number | null;
  mate: number | null;
  winPct: number;
}

export const moveLabel = (m: Pick<MoveInfo, "ply" | "san" | "side">): string =>
  `${Math.ceil(m.ply / 2)}${m.side === "black" ? "…" : "."} ${m.san}`;

const sideOfPly = (ply: number): Side => (ply % 2 === 1 ? "white" : "black");

/** White-POV win% for an engine line; terminal positions have no line and are scored from the board. */
export function evalOf(fen: string, line: EngineLine | undefined): Eval {
  if (line) {
    const winPct = line.mate !== null ? winPctFromMate(line.mate) : winPctFromCp(line.cp!);
    return { cp: line.cp, mate: line.mate, winPct };
  }
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    // The side to move has been mated.
    return { cp: null, mate: 0, winPct: chess.turn() === "w" ? 0 : 100 };
  }
  return { cp: 0, mate: null, winPct: 50 };
}

const isTerminal = (fen: string): boolean => new Chess(fen).moves().length === 0;

/** Win% from the mover's own point of view. */
const povWinPct = (whitePct: number, side: Side): number => (side === "white" ? whitePct : 100 - whitePct);

function selectKeyMoments(moves: MoveInfo[], loss: number[]): number[] {
  const byLoss = (a: number, b: number) => loss[b] - loss[a] || a - b;
  const bad = moves
    .filter((m) => m.classification === "mistake" || m.classification === "blunder")
    .map((m) => m.ply)
    .sort(byLoss)
    .slice(0, MAX_KEY_MOMENTS);
  if (bad.length < MIN_KEY_MOMENTS) {
    const rest = moves
      .map((m) => m.ply)
      .filter((p) => !bad.includes(p) && loss[p] > 0)
      .sort(byLoss);
    bad.push(...rest.slice(0, MIN_KEY_MOMENTS - bad.length));
  }
  return bad.sort((a, b) => a - b);
}

function oneLine(m: MoveInfo): string {
  const article = m.classification === "inaccuracy" ? "an" : "a";
  const verdict = ["inaccuracy", "mistake", "blunder"].includes(m.classification)
    ? `${article} ${m.classification}`
    : "a missed chance";
  return `${m.san} was ${verdict}; ${m.bestMove} was the best move.`;
}

export async function analyzeGame(fetched: FetchedGame, deps: PrecomputeDeps): Promise<Analysis> {
  const progress = (() => {
    let last = -1;
    return (percent: number) => {
      const step = Math.min(99, Math.floor(percent / 10) * 10);
      if (step > last) deps.onProgress?.((last = step));
    };
  })();

  // 1. Replay the PGN.
  const replay = new Chess();
  replay.loadPgn(fetched.pgn);
  const played = replay.history({ verbose: true });
  if (played.length === 0) throw new Error("That game has no moves to analyse.");
  const fens = [played[0].before, ...played.map((m) => m.after)];
  const total = played.length;

  // 2. Judge every position (single PV). Terminal positions have no engine result.
  const toAnalyse = fens.filter((f) => !isTerminal(f));
  const results = await deps.analyze(toAnalyse, {
    depth: deps.depth,
    multiPv: 1,
    onProgress: (done, all) => progress((done / all) * 80),
  });
  const byFen = new Map<string, EngineResult>(results.map((r) => [r.fen, r]));
  const evals: Eval[] = fens.map((f) => evalOf(f, byFen.get(f)?.lines[0]));
  const bestLine = (ply: number): EngineLine | undefined => byFen.get(fens[ply])?.lines[0];

  // 3. Per-move loss and classification.
  const loss: number[] = [0];
  const bestSan: string[] = [""];
  const bestUci: (string | null)[] = [null];
  for (let p = 1; p <= total; p++) {
    const side = sideOfPly(p);
    const before = evals[p - 1].winPct;
    const after = evals[p].winPct;
    loss[p] = Math.max(0, side === "white" ? before - after : after - before);
    const uci = bestLine(p - 1)?.pv[0] ?? null;
    bestUci[p] = uci;
    bestSan[p] = uci ? pvToSan(fens[p - 1], [uci])[0] ?? played[p - 1].san : played[p - 1].san;
  }

  // 4. Build MoveInfo for every ply (facts and highlights included).
  const moves: MoveInfo[] = played.map((mv, idx) => {
    const p = idx + 1;
    const side = sideOfPly(p);
    const playedIsBest = mv.san === bestSan[p];
    const classification = classify(loss[p], playedIsBest);

    const after = new Chess(fens[p]);
    const refutationUci = bestLine(p)?.pv[0] ?? null;
    const refutation = refutationUci ? pvToSan(fens[p], [refutationUci])[0] ?? null : null;
    const attack = attackFacts(fens[p], side);

    return {
      ply: p,
      san: mv.san,
      fenAfter: fens[p],
      side,
      evalCp: evals[p].cp,
      evalMate: evals[p].mate,
      winPct: round1(evals[p].winPct),
      bestMove: bestSan[p],
      classification,
      facts: {
        winPctLost: round1(loss[p]),
        materialAfterMove: materialBalance(after, side),
        materialAfterBestLine: materialAfterLine(fens[p], bestLine(p)?.pv ?? [], side, BEST_LINE_PLIES),
        refutation,
        engineLine: pvToSan(fens[p - 1], (bestLine(p - 1)?.pv ?? []).slice(0, 10)),
        hanging: attack.hanging,
        attackedByCheaper: attack.attackedByCheaper,
      },
      highlights: buildHighlights({
        classification,
        played: { from: mv.from, to: mv.to, promotion: mv.promotion },
        best: bestUci[p] ? parseUci(bestUci[p]!) : null,
        playedIsBest,
        refutation: refutationUci ? parseUci(refutationUci) : null,
        attack,
      }),
    };
  });

  // 5. Key moments, then MultiPV 3 alternatives there only.
  const keyMoments = selectKeyMoments(moves, loss);
  const altFens = keyMoments.map((p) => fens[p - 1]);
  const altResults = await deps.analyze(altFens, {
    depth: deps.depth,
    multiPv: 3,
    onProgress: (done, all) => progress(80 + (done / all) * 15),
  });
  keyMoments.forEach((p, i) => {
    const mover = sideOfPly(p);
    const alts: Alternative[] = altResults[i].lines.flatMap((line) => {
      const san = pvToSan(fens[p - 1], line.pv.slice(0, 8));
      if (!san.length) return [];
      const white = evalOf(fens[p - 1], line).winPct;
      return [{ san: san[0], winPct: round1(povWinPct(white, mover)), line: san }];
    });
    moves[p - 1].alternatives = alts;
  });

  // 6. Overview.
  const counts: Record<Side, Counts> = {
    white: { inaccuracy: 0, mistake: 0, blunder: 0 },
    black: { inaccuracy: 0, mistake: 0, blunder: 0 },
  };
  const accSum: Record<Side, number> = { white: 0, black: 0 };
  const accN: Record<Side, number> = { white: 0, black: 0 };
  for (const m of moves) {
    if (m.classification in counts[m.side]) counts[m.side][m.classification as keyof Counts]++;
    accSum[m.side] += moveAccuracy(loss[m.ply]);
    accN[m.side]++;
  }
  const avg = (s: Side) => round1(accN[s] ? accSum[s] / accN[s] : 100);
  const overview: Overview = {
    accuracy: { white: avg("white"), black: avg("black") },
    counts,
    evalSeries: evals.map((e) => e.winPct / 100),
    keyMoments,
  };

  const game = describeGame(fetched, deps.username);
  const summary: GameSummary = {
    result: game.result,
    termination: game.termination,
    userSide: game.userSide,
    accuracy: overview.accuracy,
    counts,
    keyMoments: keyMoments.map((p) => ({
      ply: p,
      moveLabel: moveLabel(moves[p - 1]),
      san: moves[p - 1].san,
      classification: moves[p - 1].classification as Classification,
      oneLine: oneLine(moves[p - 1]),
    })),
  };

  return { game, moves, overview, summary, startFen: fens[0], finalFen: fens[total] };
}

function describeGame(f: FetchedGame, username: string | null): GameInfo {
  const me = username?.toLowerCase();
  const userSide: Side | null =
    me && f.white.toLowerCase() === me ? "white" : me && f.black.toLowerCase() === me ? "black" : null;
  const result = (["1-0", "0-1", "1/2-1/2"].includes(f.result) ? f.result : "1/2-1/2") as GameInfo["result"];
  return {
    id: f.id,
    source: f.source,
    url: f.url,
    white: f.white,
    black: f.black,
    result,
    termination: f.termination,
    userSide,
  };
}
