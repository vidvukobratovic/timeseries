import { Chess } from "chess.js";
import { emptyHighlights } from "./analysis/highlights";
import { evalOf, moveLabel, analyzeGame, type Analysis } from "./analysis/precompute";
import { pvToSan } from "./analysis/board";
import type { AnalyzePositions } from "./engine/types";
import { ApiError } from "./errors";
import type {
  Classification,
  CursorResponse,
  CursorState,
  ExplainResponse,
  FetchedGame,
  GameState,
  GameSummary,
  Highlights,
  Mode,
  MomentResponse,
  MomentKind,
  ServerEvent,
  Side,
  SummaryPending,
  WhatIfResponse,
} from "./types";
import { round1 } from "./winpct";

export interface SessionDeps {
  analyze: AnalyzePositions;
  fetchGame: (url: string) => Promise<FetchedGame>;
  depth: number;
  username: string | null;
  /** Called once a game is ready and no web client is connected. */
  openWebApp: () => void;
}

type Listener = (event: ServerEvent) => void;

const START_FEN = new Chess().fen();
const SEVERITY: Record<Classification, number> = { best: 0, good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };
const povWinPct = (whitePct: number, side: Side): number => (side === "white" ? whitePct : 100 - whitePct);
const LIVE_GAME_RE = /unterminated|in progress|ongoing/i;

/** The one current game: its precomputed analysis, the cursor, and who is listening. */
export class Session {
  private state: GameState = Session.idleState();
  private analysis: Analysis | null = null;
  private percent = 0;
  private generation = 0;
  private failed = false;
  private listeners = new Set<Listener>();
  private readyWaiters: (() => void)[] = [];

  constructor(private readonly deps: SessionDeps) {}

  private static idleState(): GameState {
    return {
      status: "idle",
      moves: [],
      cursor: { ply: 0, fen: START_FEN, mode: "overview" },
      highlights: emptyHighlights(),
    };
  }

  // ---------- events ----------

  /** Register a listener and send it the current state, so a late or refreshed client is never blank. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener({ type: "state.snapshot", payload: this.snapshot() });
    return () => this.listeners.delete(listener);
  }

  hasClients(): boolean {
    return this.listeners.size > 0;
  }

  private emit(event: ServerEvent): void {
    this.listeners.forEach((l) => l(event));
  }

  snapshot(): GameState {
    return this.state;
  }

  // ---------- load ----------

  async loadGame(url: string): Promise<{ status: "analyzing"; gameId: string }> {
    const fetched = await this.deps.fetchGame(url);
    if (fetched.result === "*" || LIVE_GAME_RE.test(fetched.termination)) {
      throw new ApiError("game_in_progress", "That game looks like it's still being played. I only review finished games.");
    }
    const generation = ++this.generation;
    this.analysis = null;
    this.failed = false;
    this.percent = 0;
    this.state = { ...Session.idleState(), status: "analyzing" };
    void this.runAnalysis(fetched, generation);
    return { status: "analyzing", gameId: fetched.id };
  }

  private async runAnalysis(fetched: FetchedGame, generation: number): Promise<void> {
    try {
      const analysis = await analyzeGame(fetched, {
        analyze: this.deps.analyze,
        depth: this.deps.depth,
        username: this.deps.username,
        onProgress: (percent) => {
          if (generation !== this.generation) return;
          this.percent = percent;
          this.emit({ type: "analysis.progress", payload: { percent } });
        },
      });
      if (generation !== this.generation) return; // a newer game replaced this one
      this.analysis = analysis;
      this.percent = 100;
      this.state = {
        status: "ready",
        game: analysis.game,
        moves: analysis.moves,
        overview: analysis.overview,
        cursor: { ply: analysis.moves.length, fen: analysis.finalFen, mode: "overview" },
        highlights: emptyHighlights(),
      };
      this.emit({ type: "game.loaded", payload: this.state });
      if (!this.hasClients()) this.deps.openWebApp();
    } catch (err) {
      if (generation !== this.generation) return;
      console.error("Analysis failed:", err);
      this.failed = true;
      this.state = Session.idleState();
      this.emit({ type: "state.snapshot", payload: this.state });
    }
    this.readyWaiters.splice(0).forEach((resolve) => resolve());
  }

  // ---------- summary ----------

  async summary(waitMs = 0): Promise<GameSummary | SummaryPending> {
    if (this.state.status === "analyzing" && waitMs > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, waitMs);
        this.readyWaiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (this.failed) throw new ApiError("fetch_failed", "Something went wrong analysing that game.");
    if (this.state.status === "ready") return this.analysis!.summary;
    return { status: this.state.status, percent: this.percent };
  }

  // ---------- navigation ----------

  private requireReady(): Analysis {
    if (this.state.status === "idle") throw new ApiError("no_game", "No game is loaded yet.");
    if (this.state.status === "analyzing") throw new ApiError("analyzing", "The game is still being analysed.");
    return this.analysis!;
  }

  private fenAt(ply: number): string {
    return ply === 0 ? this.analysis!.startFen : this.state.moves[ply - 1].fenAfter;
  }

  private setCursor(ply: number, mode: Mode): CursorResponse {
    this.state.cursor = { ply, fen: this.fenAt(ply), mode };
    this.state.highlights = emptyHighlights();
    this.emit({ type: "cursor.changed", payload: this.state.cursor });
    const move = ply === 0 ? null : this.state.moves[ply - 1];
    return { ...this.state.cursor, san: move?.san ?? null, classification: move?.classification ?? null };
  }

  goToPly(ply: number): CursorResponse {
    const a = this.requireReady();
    if (!Number.isInteger(ply) || ply < 0 || ply > a.moves.length) {
      throw new ApiError("not_found", `This game only has ${a.moves.length} half-moves.`);
    }
    return this.setCursor(ply, "review");
  }

  goToMove(moveNumber: number, side: Side): CursorResponse {
    return this.goToPly((moveNumber - 1) * 2 + (side === "black" ? 2 : 1));
  }

  step(delta: number): CursorResponse {
    const a = this.requireReady();
    const ply = Math.min(a.moves.length, Math.max(0, this.state.cursor.ply + delta));
    return this.setCursor(ply, "review");
  }

  setMode(mode: Mode): CursorState {
    const a = this.requireReady();
    return this.setCursor(mode === "overview" ? a.moves.length : this.state.cursor.ply, mode);
  }

  /**
   * Jump to the next or previous moment of `kind`, optionally only moves by `side`. A kind means
   * "at least that severe": mistake includes blunders and inaccuracy includes both. "key" uses the
   * precomputed key moments. From the overview, "next" means the first one in the game and "prev"
   * the last one, so "where was my first mistake?" works straight after load.
   */
  moment(kind: MomentKind, direction: "next" | "prev", side?: Side): MomentResponse {
    const a = this.requireReady();
    const matches = (p: number): boolean => {
      const m = a.moves[p - 1];
      if (side && m.side !== side) return false;
      if (kind === "key") return a.overview.keyMoments.includes(p);
      return SEVERITY[m.classification] >= SEVERITY[kind];
    };
    const total = a.moves.length;
    const overview = this.state.cursor.mode === "overview";
    const from = overview ? (direction === "next" ? 0 : total + 1) : this.state.cursor.ply;
    const plies = Array.from({ length: total }, (_, i) => i + 1);
    const found =
      direction === "next"
        ? plies.find((p) => p > from && matches(p))
        : plies.reverse().find((p) => p < from && matches(p));
    if (found === undefined) return { none: true };
    const cursor = this.setCursor(found, "review");
    return { ...cursor, move: a.moves[found - 1] };
  }

  // ---------- explain ----------

  /** Facts for one ply. Asking about a ply other than the cursor (or from the overview) moves the cursor there first. */
  explain(ply?: number): ExplainResponse {
    const a = this.requireReady();
    const p = ply ?? this.state.cursor.ply;
    if (!Number.isInteger(p) || p < 1 || p > a.moves.length) {
      throw new ApiError("not_found", "There is no move to explain at that point in the game.");
    }
    if (p !== this.state.cursor.ply || this.state.cursor.mode === "overview") this.setCursor(p, "review");
    const move = a.moves[p - 1];
    this.state.highlights = move.highlights;
    this.emit({ type: "highlight.changed", payload: move.highlights });
    return {
      ply: p,
      moveLabel: moveLabel(move),
      san: move.san,
      classification: move.classification,
      bestMove: move.bestMove,
      facts: move.facts,
    };
  }

  // ---------- what-if ----------

  /**
   * Compare the move actually played at `ply` with `san`. Answers from the cache when the move is the
   * played move, the engine's best move or a stored alternative; otherwise runs one short live eval.
   * winPctPlayed, winPctAlt and delta are from the mover's point of view (positive delta = better).
   */
  async whatIf(ply: number | undefined, san: string): Promise<WhatIfResponse> {
    const a = this.requireReady();
    const p = ply ?? this.state.cursor.ply;
    if (!Number.isInteger(p) || p < 1 || p > a.moves.length) {
      throw new ApiError("not_found", "There is no move to replace at that point in the game.");
    }
    const move = a.moves[p - 1];
    const before = this.fenAt(p - 1);
    const board = new Chess(before);
    let alt;
    try {
      alt = board.move(san);
    } catch {
      throw new ApiError("illegal_move", `${san} isn't a legal move in that position.`);
    }

    const winPctPlayed = povWinPct(move.winPct, move.side);
    let line: string[];
    let winPctAlt: number;
    let cached = true;
    const stored = move.alternatives?.find((x) => x.san === alt.san);

    if (alt.san === move.san) {
      winPctAlt = winPctPlayed;
      line = [move.san, ...(move.facts.refutation ? [move.facts.refutation] : [])];
    } else if (stored) {
      winPctAlt = stored.winPct;
      line = stored.line;
    } else if (alt.san === move.bestMove) {
      winPctAlt = povWinPct(a.overview.evalSeries[p - 1] * 100, move.side);
      line = move.facts.engineLine;
    } else {
      cached = false;
      const [result] = await this.deps.analyze([board.fen()], { depth: this.deps.depth, multiPv: 1 });
      const top = result.lines[0];
      winPctAlt = povWinPct(evalOf(board.fen(), top).winPct, move.side);
      line = [alt.san, ...pvToSan(board.fen(), (top?.pv ?? []).slice(0, 7))];
    }

    // Replay the line for the board preview and the arrows.
    const preview = new Chess(before);
    const fens: string[] = [];
    const played = line.map((s) => {
      const m = preview.move(s);
      fens.push(preview.fen());
      return m;
    });
    const arrows: Highlights["arrows"] = [{ from: played[0].from, to: played[0].to, style: "best" }];
    if (played[1]) arrows.push({ from: played[1].from, to: played[1].to, style: "threat" });
    const highlights: Highlights = { squares: [], arrows };

    this.state.highlights = highlights;
    this.emit({ type: "line.preview", payload: { fromPly: p - 1, san: line, fens } });
    this.emit({ type: "highlight.changed", payload: highlights });

    return {
      ply: p,
      san: alt.san,
      line,
      winPctPlayed: round1(winPctPlayed),
      winPctAlt: round1(winPctAlt),
      delta: round1(winPctAlt - winPctPlayed),
      cached,
    };
  }
}
