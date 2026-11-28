// Dev-only fake of Track A's backend, so the web app can be built before the real server lands.
// Implements every endpoint and websocket event in packages/shared/contract.ts with canned data:
// a fixed game (Morphy's Opera Game, 33 plies, checkmate) and hand-made evals. No Stockfish.
//
//   bun run fake-server                 # starts "ready", in overview mode
//   FAKE_START=idle bun run fake-server # starts idle; POST /api/game to run a fake analysis
//
// Delete once apps/server serves the same contract.

import { Chess, type Square } from "chess.js";
import type {
  Classification,
  ClassificationCounts,
  CursorState,
  ErrorCode,
  ExplainResponse,
  GameState,
  GameSummary,
  Highlights,
  MoveInfo,
  ServerEvent,
  Side,
  WhatIfResponse,
} from "@chess-coach/shared";
import { EMPTY_HIGHLIGHTS, SERVER_PORT, START_FEN, WS_PATH, moveLabel, moveToPly } from "@chess-coach/shared";

const SAN = (
  "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 " +
  "Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#"
).split(" ");

// White win % after each ply (index 0 = start). Shaped to give a few of each classification.
const WIN_PCT = [
  52, 53, 52, 53, 56, 57, 63, 64, 70, 70, 71, 72, 80, 74, 82, 70, 86, 87, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
  100, 100, 100, 100, 100, 100,
];

const VALUE: Record<string, number> = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };

// ---------- Build the fake analysis ----------

function material(chess: Chess, side: "w" | "b"): number {
  let sum = 0;
  for (const row of chess.board()) for (const sq of row) if (sq) sum += (sq.color === side ? 1 : -1) * VALUE[sq.type]!;
  return sum;
}

function classify(loss: number, isBest: boolean): Classification {
  if (loss >= 15) return "blunder";
  if (loss >= 10) return "mistake";
  if (loss >= 5) return "inaccuracy";
  return isBest ? "best" : "good";
}

function cpFromWinPct(w: number): number | null {
  if (w <= 0 || w >= 100) return null;
  return Math.round(-Math.log(100 / w - 1) / 0.00368208);
}

/** Any legal move other than `played`, preferring captures. Stands in for the engine's choice. */
function otherMove(fen: string, played: string): string {
  const moves = new Chess(fen).moves({ verbose: true }).filter((m) => m.san !== played);
  return (moves.find((m) => m.captured) ?? moves[0])?.san ?? played;
}

function buildMoves(): MoveInfo[] {
  const chess = new Chess();
  const out: MoveInfo[] = [];
  SAN.forEach((san, i) => {
    const ply = i + 1;
    const fenBefore = chess.fen();
    const mover = chess.turn();
    const side: Side = mover === "w" ? "white" : "black";
    const m = chess.move(san);

    const before = WIN_PCT[ply - 1]!;
    const after = WIN_PCT[ply]!;
    const loss = Math.max(0, side === "white" ? before - after : after - before);
    const bestMove = loss < 2 ? san : otherMove(fenBefore, san);
    const classification = classify(loss, bestMove === san);

    // Mover's pieces the opponent attacks: undefended, or attacked by something cheaper.
    const opp = mover === "w" ? "b" : "w";
    const hanging: string[] = [];
    const attackedByCheaper: string[] = [];
    for (const row of chess.board()) {
      for (const sq of row) {
        if (!sq || sq.color !== mover || sq.type === "k") continue;
        const attackers = chess.attackers(sq.square as Square, opp);
        if (attackers.length === 0) continue;
        if (chess.attackers(sq.square as Square, mover).length === 0) hanging.push(sq.square);
        if (attackers.some((a) => VALUE[chess.get(a)!.type]! < VALUE[sq.type]!)) attackedByCheaper.push(sq.square);
      }
    }

    const nextSan = SAN[i + 1];
    const refutation = nextSan ?? null;
    let threat: { from: string; to: string } | null = null;
    if (nextSan) {
      const next = new Chess(chess.fen()).move(nextSan);
      threat = { from: next.from, to: next.to };
    }

    const highlights: Highlights = {
      squares: hanging.map((square) => ({ square, style: "hanging" as const })),
      arrows: [{ from: m.from, to: m.to, style: "played" as const }],
    };
    if (bestMove !== san) {
      const best = new Chess(fenBefore).move(bestMove);
      highlights.arrows.push({ from: best.from, to: best.to, style: "best" });
    }
    if (threat && classification !== "best" && classification !== "good") {
      highlights.arrows.push({ ...threat, style: "threat" });
      highlights.squares.push({ square: threat.to, style: "target" });
    }

    const mat = material(chess, mover);
    out.push({
      ply,
      san,
      fenAfter: chess.fen(),
      side,
      evalCp: cpFromWinPct(after),
      evalMate: after >= 100 ? Math.max(1, Math.ceil((SAN.length - ply) / 2)) : null,
      winPct: after,
      bestMove,
      classification,
      facts: {
        winPctLost: loss,
        materialAfterMove: mat,
        materialAfterBestLine: nextSan ? mat - (classification === "blunder" ? 300 : 0) : mat,
        refutation,
        engineLine: [bestMove, ...SAN.slice(i + 1, i + 4)],
        hanging,
        attackedByCheaper,
      },
      highlights,
      alternatives: loss >= 10 ? [{ san: bestMove, winPct: before, line: [bestMove] }] : undefined,
    });
  });
  return out;
}

const MOVES = buildMoves();

function overviewOf(moves: MoveInfo[]): NonNullable<GameState["overview"]> {
  const counts: ClassificationCounts = {
    white: { inaccuracy: 0, mistake: 0, blunder: 0 },
    black: { inaccuracy: 0, mistake: 0, blunder: 0 },
  };
  const acc = { white: [] as number[], black: [] as number[] };
  for (const m of moves) {
    if (m.classification === "inaccuracy" || m.classification === "mistake" || m.classification === "blunder")
      counts[m.side][m.classification]++;
    const a = 103.1668 * Math.exp(-0.04354 * m.facts.winPctLost) - 3.1669;
    acc[m.side].push(Math.max(0, Math.min(100, a)));
  }
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  return {
    accuracy: { white: Math.round(avg(acc.white)), black: Math.round(avg(acc.black)) },
    counts,
    evalSeries: WIN_PCT.map((w) => w / 100),
    keyMoments: moves.filter((m) => m.classification === "mistake" || m.classification === "blunder").map((m) => m.ply),
  };
}

// ---------- Session ----------

const finalPly = MOVES.length;
const fenAt = (ply: number) => (ply <= 0 ? START_FEN : MOVES[ply - 1]!.fenAfter);

function idleState(): GameState {
  return { status: "idle", moves: [], cursor: { ply: 0, fen: START_FEN, mode: "overview" }, highlights: EMPTY_HIGHLIGHTS };
}

function readyState(): GameState {
  return {
    status: "ready",
    game: {
      id: "fake-opera-game",
      source: "chesscom",
      url: "https://www.chess.com/game/live/0",
      white: "Morphy",
      black: "Duke Karl",
      result: "1-0",
      termination: "Morphy won by checkmate",
      userSide: "white",
    },
    moves: MOVES,
    overview: overviewOf(MOVES),
    cursor: { ply: finalPly, fen: fenAt(finalPly), mode: "overview" },
    highlights: EMPTY_HIGHLIGHTS,
  };
}

let state: GameState = process.env.FAKE_START === "idle" ? idleState() : readyState();
let progress = 0;

// ---------- Server ----------

const CORS = {
  "Access-Control-Allow-Origin": "http://localhost:5173",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: CORS });
const fail = (code: ErrorCode, message: string, status = 400) => json({ error: { code, message } }, status);

const server = Bun.serve({
  port: SERVER_PORT,
  async fetch(req, srv) {
    const url = new URL(req.url);
    if (url.pathname === WS_PATH) {
      return srv.upgrade(req) ? undefined : new Response("Expected a websocket", { status: 400 });
    }
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const route = `${req.method} ${url.pathname}`;
    console.log(route, req.method === "POST" ? JSON.stringify(body) : url.search);

    if (route === "GET /health") return json({ ok: true });
    if (route === "POST /api/game") return startAnalysis(body.url);
    if (route === "GET /api/summary") return json(state.status === "ready" ? summary() : { status: state.status, percent: progress });

    if (state.status === "analyzing") return fail("analyzing", "The game is still being analysed, try again in a moment.", 409);
    if (state.status !== "ready") return fail("no_game", "No game is loaded yet.", 409);

    switch (route) {
      case "POST /api/cursor": {
        const ply = "ply" in body ? Number(body.ply) : moveToPly(Number(body.moveNumber), body.side);
        return json(setCursor(ply, "review"));
      }
      case "POST /api/step":
        return json(setCursor(state.cursor.ply + Number(body.delta ?? 0), "review"));
      case "POST /api/mode":
        return json(body.mode === "overview" ? setCursor(finalPly, "overview") : setCursor(state.cursor.ply, "review"));
      case "POST /api/moment":
        return moment(body.kind, body.direction);
      case "POST /api/explain":
        return explain(body.ply ?? state.cursor.ply);
      case "POST /api/whatif":
        return whatIf(body.ply ?? state.cursor.ply, String(body.san ?? ""));
    }
    return fail("not_found", `No route for ${route}.`, 404);
  },
  websocket: {
    open(ws) {
      ws.subscribe("all");
      ws.send(JSON.stringify({ type: "state.snapshot", payload: state } satisfies ServerEvent));
    },
    message() {},
  },
});

function broadcast(event: ServerEvent) {
  server.publish("all", JSON.stringify(event));
}

function setCursor(ply: number, mode: CursorState["mode"]): CursorState {
  const p = Math.max(0, Math.min(finalPly, Math.round(ply)));
  state = { ...state, cursor: { ply: p, fen: fenAt(p), mode }, highlights: EMPTY_HIGHLIGHTS };
  broadcast({ type: "cursor.changed", payload: state.cursor });
  return state.cursor;
}

function startAnalysis(url: unknown) {
  if (typeof url !== "string" || !url.includes("chess.com")) return fail("bad_url", "That isn't a chess.com game link.");
  state = { ...idleState(), status: "analyzing" };
  progress = 0;
  broadcast({ type: "analysis.progress", payload: { percent: 0 } });
  const timer = setInterval(() => {
    progress += 10;
    broadcast({ type: "analysis.progress", payload: { percent: progress } });
    if (progress >= 100) {
      clearInterval(timer);
      state = readyState();
      broadcast({ type: "game.loaded", payload: state });
    }
  }, 300);
  return json({ status: "analyzing", gameId: "fake-opera-game" });
}

function moment(kind: string, direction: string) {
  const matches = (m: MoveInfo) =>
    kind === "blunder"
      ? m.classification === "blunder"
      : kind === "mistake"
        ? m.classification === "mistake" || m.classification === "blunder"
        : state.overview!.keyMoments.includes(m.ply);
  // From the overview, "next" starts at the beginning of the game.
  const from = state.cursor.mode === "overview" ? 0 : state.cursor.ply;
  const found =
    direction === "prev"
      ? [...MOVES].reverse().find((m) => m.ply < from && matches(m))
      : MOVES.find((m) => m.ply > from && matches(m));
  if (!found) return json({ none: true });
  return json({ ...setCursor(found.ply, "review"), move: found });
}

function explain(ply: number) {
  const m = MOVES[ply - 1];
  if (!m) return fail("not_found", "There's no move to explain at the starting position.", 404);
  state = { ...state, highlights: m.highlights };
  broadcast({ type: "highlight.changed", payload: m.highlights });
  const res: ExplainResponse = {
    ply,
    moveLabel: moveLabel(ply, m.san),
    san: m.san,
    classification: m.classification,
    bestMove: m.bestMove,
    facts: m.facts,
  };
  return json(res);
}

function whatIf(ply: number, san: string) {
  const m = MOVES[ply - 1];
  if (!m) return fail("not_found", "Pick a move first.", 404);
  const chess = new Chess(fenAt(ply - 1));
  let first;
  try {
    first = chess.move(san);
  } catch {
    return fail("illegal_move", `${san} isn't legal in that position.`);
  }
  // Fake follow-up: three more moves, captures first.
  const line = [first.san];
  const fens = [chess.fen()];
  for (let i = 0; i < 3 && !chess.isGameOver(); i++) {
    const moves = chess.moves({ verbose: true });
    const pick = moves.find((x) => x.captured) ?? moves[0]!;
    chess.move(pick.san);
    line.push(pick.san);
    fens.push(chess.fen());
  }
  const winPctPlayed = m.side === "white" ? m.winPct : 100 - m.winPct;
  const winPctAlt = first.san === m.bestMove ? winPctPlayed + m.facts.winPctLost : Math.max(0, winPctPlayed - 4);
  const highlights: Highlights = { squares: [], arrows: [{ from: first.from, to: first.to, style: "best" }] };
  state = { ...state, highlights };
  broadcast({ type: "line.preview", payload: { fromPly: ply - 1, san: line, fens } });
  broadcast({ type: "highlight.changed", payload: highlights });
  const res: WhatIfResponse = {
    ply,
    san: first.san,
    line,
    winPctPlayed,
    winPctAlt,
    delta: winPctAlt - winPctPlayed,
    cached: false,
  };
  return json(res);
}

function summary(): GameSummary {
  const g = state.game!;
  const o = state.overview!;
  return {
    result: g.result,
    termination: g.termination,
    userSide: g.userSide,
    accuracy: o.accuracy,
    counts: o.counts,
    keyMoments: o.keyMoments.map((ply) => {
      const m = MOVES[ply - 1]!;
      return {
        ply,
        moveLabel: moveLabel(ply, m.san),
        san: m.san,
        classification: m.classification,
        oneLine: `${m.classification}: best was ${m.bestMove}`,
      };
    }),
  };
}

console.log(`Fake coach server on http://localhost:${SERVER_PORT} (ws ${WS_PATH}), status: ${state.status}`);
