import { UciWorker, WorkerDied } from "./uci-worker";
import type { AnalyzeOptions, AnalyzePositions, EngineResult } from "./types";

interface Job {
  fen: string;
  depth: number;
  multiPv: number;
  attempts: number;
  resolve: (r: EngineResult) => void;
  reject: (e: Error) => void;
}

const MAX_ATTEMPTS = 3;

export interface EnginePool {
  analyzePositions: AnalyzePositions;
  close(): void;
}

/**
 * A pool of single-threaded Stockfish processes pulling positions from one shared queue.
 * A worker that dies mid-job is restarted and its position goes back on the queue.
 */
export async function createEnginePool(
  path: string,
  size: number,
  defaultDepth: number,
): Promise<EnginePool> {
  const queue: Job[] = [];
  const idle: UciWorker[] = [];
  const all: UciWorker[] = [];
  const cache = new Map<string, EngineResult>();

  const spawnWorker = async (): Promise<UciWorker> => {
    const w = new UciWorker(path);
    await w.start();
    all.push(w);
    return w;
  };

  for (let i = 0; i < size; i++) idle.push(await spawnWorker());

  const pump = (): void => {
    while (queue.length && idle.length) {
      const job = queue.shift()!;
      const worker = idle.pop()!;
      void run(worker, job);
    }
  };

  const run = async (worker: UciWorker, job: Job): Promise<void> => {
    try {
      job.resolve(await worker.analyze(job.fen, job.depth, job.multiPv));
      idle.push(worker);
    } catch (err) {
      worker.stop();
      all.splice(all.indexOf(worker), 1);
      if (!(err instanceof WorkerDied) || ++job.attempts >= MAX_ATTEMPTS) {
        job.reject(err as Error);
      } else {
        queue.unshift(job);
      }
      try {
        idle.push(await spawnWorker());
      } catch (spawnErr) {
        console.error("Could not restart Stockfish worker:", spawnErr);
      }
    }
    pump();
  };

  const analyzePositions: AnalyzePositions = (fens, opts: AnalyzeOptions = {}) => {
    const depth = opts.depth ?? defaultDepth;
    const multiPv = opts.multiPv ?? 1;
    let finished = 0;
    const tick = () => opts.onProgress?.(++finished, fens.length);

    const results = fens.map((fen) => {
      const key = `${fen}|${depth}|${multiPv}`;
      const hit = cache.get(key);
      if (hit) {
        tick();
        return Promise.resolve(hit);
      }
      return new Promise<EngineResult>((resolve, reject) => {
        queue.push({
          fen,
          depth,
          multiPv,
          attempts: 0,
          resolve: (r) => {
            cache.set(key, r);
            tick();
            resolve(r);
          },
          reject,
        });
      });
    });
    pump();
    return Promise.all(results);
  };

  return {
    analyzePositions,
    close: () => all.forEach((w) => w.stop()),
  };
}
