// Extends every line the masters could not (too few master games) with
// Stockfish's main line up to move 20, or until one side is clearly winning.
// (The engine sees near-equal options in almost every opening position, so a
// "choice" cutoff like the masters' one would stop nearly every line at once.)
//
//   node scripts/engine-lines.mjs [--sample N] [--workers N] [--nodes N]
//
// Writes scripts/data/engine.json:
//   { params, ext: { "<path sans of start>": { m: [[san, cp]...], stop: [reason, cp, [[san, cp]...]] } } }
// cp is from White's point of view, measured in the position after the move.
// Results are cached per position in scripts/.engine-cache.json so a rerun resumes.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { here, root, readLines, buildTrie, pathSans, extendWithMasters, engineStarts, MAX_PLY } from './book-core.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i === -1 ? def : Number(process.argv[i + 1]);
};
const NODES = arg('nodes', 400000); // per position, MultiPV 2
const WORKERS = arg('workers', Math.max(1, cpus().length - 1));
const SAMPLE = arg('sample', 0);
const MIN_PLIES = 6; // show at least three moves of the refutation before calling it decided
const DECIDED_CP = 500; // stop once one side is clearly winning
const MATE = 10000;

// ---- book + master theory (same as build-data) ----
const masters = JSON.parse(readFileSync(join(here, 'data', 'masters.json'), 'utf8'));
const { nodes } = buildTrie(readLines());
const bookCount = nodes.length;
const { stops, extEnd } = extendWithMasters(nodes, masters);
let starts = engineStarts(nodes, bookCount, stops, extEnd);
if (SAMPLE) starts = starts.filter((_, i) => i % Math.ceil(starts.length / SAMPLE) === 0).slice(0, SAMPLE);
console.log(`${starts.length} lines to extend with ${WORKERS} engines at ${NODES} nodes/position`);

// ---- cache ----
const cacheFile = join(here, '.engine-cache.json');
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
const cacheId = `${NODES}`;
if (cache.id !== cacheId) { for (const k of Object.keys(cache)) delete cache[k]; cache.id = cacheId; cache.pos = {}; }
let dirty = 0;
const saveCache = () => { writeFileSync(cacheFile, JSON.stringify(cache)); dirty = 0; };

// ---- engines ----
const dir = join(tmpdir(), 'cv-stockfish');
mkdirSync(dir, { recursive: true });
const src = join(root, 'public', 'engine', 'stockfish-19-lite-single');
copyFileSync(src + '.js', join(dir, 'stockfish-19-lite-single.cjs'));
copyFileSync(src + '.wasm', join(dir, 'stockfish-19-lite-single.wasm'));

class Engine {
  constructor() {
    this.p = spawn(process.execPath, [join(dir, 'stockfish-19-lite-single.cjs')], { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'] });
    this.buf = '';
    this.wait = null;
    this.p.stdout.on('data', (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) !== -1) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (this.wait) this.wait(line);
      }
    });
  }
  send(s) { this.p.stdin.write(s + '\n'); }
  until(test, onLine) {
    return new Promise((res) => { this.wait = (l) => { onLine?.(l); if (test(l)) { this.wait = null; res(); } }; });
  }
  async init() {
    const ok = this.until((l) => l === 'uciok');
    this.send('uci');
    await ok;
    this.send('setoption name Hash value 64');
    this.send('setoption name MultiPV value 2');
    const ready = this.until((l) => l === 'readyok');
    this.send('isready');
    await ready;
  }
  /** top two moves: [{uci, cp}] with cp from the side to move */
  async analyse(fen) {
    const pv = [];
    const done = this.until((l) => l.startsWith('bestmove'), (l) => {
      if (!l.startsWith('info') || !l.includes(' pv ')) return;
      const m = / multipv (\d+)/.exec(l);
      const k = m ? Number(m[1]) - 1 : 0;
      const sc = / score (cp|mate) (-?\d+)/.exec(l);
      if (!sc) return;
      const v = Number(sc[2]);
      const cp = sc[1] === 'mate' ? (v > 0 ? MATE - v : -MATE - v) : v;
      pv[k] = { uci: / pv (\S+)/.exec(l)[1], cp };
    });
    this.send('position fen ' + fen);
    this.send('go nodes ' + NODES);
    await done;
    return pv.filter(Boolean);
  }
  quit() { this.send('quit'); this.p.stdin.end(); }
}

const fenKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
async function analyse(engine, fen) {
  const k = fenKey(fen);
  const hit = cache.pos[k];
  if (hit) return hit;
  const r = await engine.analyse(fen);
  cache.pos[k] = r;
  if (++dirty >= 200) saveCache();
  return r;
}

const toSan = (chess, uci) => {
  const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  chess.undo();
  return mv.san;
};

async function extendLine(engine, start) {
  const chess = new Chess(nodes[start.end].fen);
  const m = [];
  let depth = start.depth;
  let stop = ['cap', 0, []];
  while (true) {
    if (chess.isGameOver()) { stop = ['end', 0, []]; break; }
    const white = chess.turn() === 'w';
    const sign = white ? 1 : -1;
    const pv = await analyse(engine, chess.fen());
    if (!pv.length) { stop = ['end', 0, []]; break; }
    const [a] = pv;
    const alts = pv.map((x) => [toSan(chess, x.uci), x.cp * sign]);
    if (m.length >= MIN_PLIES && Math.abs(a.cp) >= DECIDED_CP) { stop = ['decided', a.cp * sign, alts]; break; }
    if (depth >= MAX_PLY) { stop = ['cap', a.cp * sign, alts]; break; }
    const mv = chess.move({ from: a.uci.slice(0, 2), to: a.uci.slice(2, 4), promotion: a.uci[4] });
    m.push([mv.san, a.cp * sign]);
    depth++;
  }
  return { m, stop };
}

const engines = await Promise.all(Array.from({ length: WORKERS }, async () => { const e = new Engine(); await e.init(); return e; }));
const out = {};
let next = 0, finished = 0;
const t0 = Date.now();
await Promise.all(engines.map(async (engine) => {
  while (next < starts.length) {
    const s = starts[next++];
    out[pathSans(nodes, s.leaf).join(' ')] = await extendLine(engine, s);
    finished++;
    if (finished % 25 === 0 || finished === starts.length) {
      const el = (Date.now() - t0) / 1000;
      process.stdout.write(`\r${finished}/${starts.length} lines, ${Object.keys(cache.pos).length} positions, ${el.toFixed(0)}s, eta ${((el / finished) * (starts.length - finished)).toFixed(0)}s   `);
    }
  }
}));
engines.forEach((e) => e.quit());
saveCache();
console.log();

const stopsBy = {};
let plies = 0;
for (const v of Object.values(out)) { stopsBy[v.stop[0]] = (stopsBy[v.stop[0]] ?? 0) + 1; plies += v.m.length; }
console.log('stops', stopsBy, 'avg plies', (plies / starts.length).toFixed(1));
if (SAMPLE) {
  for (const [k, v] of Object.entries(out).slice(0, 12)) console.log(k, '|', v.m.map((x) => x[0]).join(' '), '|', v.stop[0], v.stop[2].map((x) => x.join(' ')).join(', '));
} else {
  writeFileSync(join(here, 'data', 'engine.json'), JSON.stringify({ params: { nodes: NODES, minPlies: MIN_PLIES, decidedCp: DECIDED_CP }, ext: out }));
  console.log('wrote scripts/data/engine.json');
}
