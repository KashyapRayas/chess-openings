// Thin wrapper around the single-threaded Stockfish 19 lite WASM worker.
import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';

export interface PvLine {
  multipv: number;
  depth: number;
  cp?: number; // from White's point of view
  mate?: number; // from White's point of view
  uci: string[];
  san: string[];
}

interface Job {
  fen: string;
  go: string;
  multipv: number;
  onInfo?: (lines: PvLine[]) => void;
  onBest?: (uci: string) => void;
}

class Engine {
  private worker: Worker | null = null;
  private ready = false;
  private searching = false;
  private stopping = false;
  private current: Job | null = null;
  private pending: Job | null = null;
  private lines: PvLine[] = [];
  private multipv = 0;
  failed = false;

  private boot() {
    if (this.worker || this.failed) return;
    try {
      this.worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`);
    } catch {
      this.failed = true;
      return;
    }
    this.worker.onmessage = (e) => this.onLine(String(e.data));
    this.worker.onerror = () => { this.failed = true; };
    this.worker.postMessage('uci');
  }

  private onLine(line: string) {
    if (line === 'uciok') {
      this.worker!.postMessage('setoption name Hash value 32');
      this.worker!.postMessage('isready');
      return;
    }
    if (line === 'readyok') {
      this.ready = true;
      this.next();
      return;
    }
    if (line.startsWith('bestmove')) {
      const job = this.current;
      const wasStopping = this.stopping;
      this.searching = false;
      this.stopping = false;
      this.current = null;
      if (job && !wasStopping) job.onBest?.(line.split(' ')[1]);
      this.next();
      return;
    }
    if (line.startsWith('info') && this.current && !this.stopping && line.includes(' pv ')) {
      this.parseInfo(line, this.current);
    }
  }

  private parseInfo(line: string, job: Job) {
    const t = line.split(' ');
    const get = (k: string) => { const i = t.indexOf(k); return i === -1 ? undefined : t[i + 1]; };
    const depth = Number(get('depth'));
    const mpv = Number(get('multipv') ?? 1);
    const pvIdx = t.indexOf('pv');
    const uci = t.slice(pvIdx + 1);
    const si = t.indexOf('score');
    const kind = t[si + 1];
    let v = Number(t[si + 2]);
    const whiteToMove = job.fen.split(' ')[1] === 'w';
    if (!whiteToMove) v = -v;
    const san: string[] = [];
    try {
      const c = new Chess(job.fen);
      for (const u of uci.slice(0, 12)) {
        const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
        san.push(m.san);
      }
    } catch { /* ignore */ }
    const pl: PvLine = { multipv: mpv, depth, uci, san, ...(kind === 'mate' ? { mate: v } : { cp: v }) };
    this.lines[mpv - 1] = pl;
    if (mpv === this.multipv || this.multipv === 1) job.onInfo?.(this.lines.filter(Boolean).slice(0, this.multipv));
  }

  private next() {
    if (!this.ready || this.searching || !this.pending) return;
    const job = this.pending;
    this.pending = null;
    this.current = job;
    this.searching = true;
    this.lines = [];
    this.multipv = job.multipv;
    const w = this.worker!;
    w.postMessage(`setoption name MultiPV value ${job.multipv}`);
    w.postMessage(`position fen ${job.fen}`);
    w.postMessage(`go ${job.go}`);
  }

  run(job: Job) {
    this.boot();
    this.pending = job;
    if (this.searching && !this.stopping) {
      this.stopping = true;
      this.worker?.postMessage('stop');
    }
    this.next();
  }

  stop() {
    this.pending = null;
    if (this.searching && !this.stopping) {
      this.stopping = true;
      this.worker?.postMessage('stop');
    }
  }

  bestMove(fen: string, movetime = 700): Promise<string> {
    return new Promise((resolve) => this.run({ fen, go: `movetime ${movetime}`, multipv: 1, onBest: resolve }));
  }
}

export const engine = new Engine();

/** live analysis of a position while enabled */
export function useAnalysis(fen: string, enabled: boolean, multipv = 3, depth = 20) {
  const [lines, setLines] = useState<PvLine[]>([]);
  const raf = useRef(0);
  useEffect(() => {
    if (!enabled) { engine.stop(); setLines([]); return; }
    const c = new Chess(fen);
    if (c.isGameOver()) { engine.stop(); setLines([]); return; }
    setLines([]);
    let latest: PvLine[] = [];
    engine.run({
      fen, go: `depth ${depth}`, multipv,
      onInfo: (l) => {
        latest = l.map((x) => ({ ...x }));
        cancelAnimationFrame(raf.current);
        raf.current = requestAnimationFrame(() => setLines(latest));
      },
    });
    return () => cancelAnimationFrame(raf.current);
  }, [fen, enabled, multipv, depth]);
  return lines;
}

export function formatEval(l?: PvLine): string {
  if (!l) return '0.0';
  if (l.mate !== undefined) return (l.mate > 0 ? '' : '-') + 'M' + Math.abs(l.mate);
  const v = (l.cp ?? 0) / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}
