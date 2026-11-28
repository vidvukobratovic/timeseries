import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import type { EngineLine, EngineResult } from "./types";

const INFO_RE = /^info .*?\bdepth (\d+) .*?\bmultipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)$/;

export class WorkerDied extends Error {}

/** One single-threaded Stockfish process speaking UCI. Handles one job at a time. */
export class UciWorker {
  private proc!: ChildProcessWithoutNullStreams;
  private waiters: ((line: string) => boolean)[] = [];
  private onDeath: ((err: Error) => void) | null = null;
  dead = false;

  constructor(private readonly path: string) {}

  async start(): Promise<void> {
    this.dead = false;
    this.proc = spawn(this.path, [], { stdio: ["pipe", "pipe", "pipe"] });
    this.proc.stderr.on("data", (d) => console.error(`[stockfish] ${String(d).trim()}`));
    this.proc.on("error", (e) => this.die(e));
    this.proc.on("exit", (code) => this.die(new WorkerDied(`Stockfish exited (code ${code}).`)));
    createInterface({ input: this.proc.stdout }).on("line", (line) => {
      this.waiters = this.waiters.filter((w) => !w(line));
    });
    this.send("uci");
    await this.waitFor((l) => l === "uciok");
    this.send("setoption name Threads value 1");
    this.send("setoption name Hash value 16");
    await this.ready();
  }

  private die(err: Error): void {
    if (this.dead) return;
    this.dead = true;
    this.waiters = [];
    this.onDeath?.(err);
  }

  private send(cmd: string): void {
    this.proc.stdin.write(cmd + "\n");
  }

  private waitFor(match: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.onDeath = reject;
      this.waiters.push((line) => {
        if (!match(line)) return false;
        resolve();
        return true;
      });
    });
  }

  private async ready(): Promise<void> {
    this.send("isready");
    await this.waitFor((l) => l === "readyok");
  }

  /** Analyse one position. The hash is cleared first so the result never depends on earlier jobs. */
  async analyze(fen: string, depth: number, multiPv: number): Promise<EngineResult> {
    if (this.dead) throw new WorkerDied("Stockfish worker is not running.");
    this.send("ucinewgame");
    this.send(`setoption name MultiPV value ${multiPv}`);
    await this.ready();

    const best = new Map<number, { depth: number; line: EngineLine }>();
    const blackToMove = fen.split(" ")[1] === "b";
    const done = this.waitFor((line) => {
      const m = INFO_RE.exec(line);
      if (m) {
        const [, d, idx, kind, raw, pv] = m;
        const score = Number(raw) * (blackToMove ? -1 : 1);
        const prev = best.get(Number(idx));
        if (!prev || Number(d) >= prev.depth) {
          best.set(Number(idx), {
            depth: Number(d),
            line: {
              cp: kind === "cp" ? score : null,
              mate: kind === "mate" ? score : null,
              pv: pv.trim().split(/\s+/),
            },
          });
        }
      }
      return line.startsWith("bestmove");
    });
    this.send(`position fen ${fen}`);
    this.send(`go depth ${depth}`);
    await done;

    const lines = [...best.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v.line);
    return { fen, lines };
  }

  stop(): void {
    this.dead = true;
    this.proc?.kill();
  }
}
