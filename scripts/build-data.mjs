// Builds src/data/openings.json:
//  - the move tree of every named line in the lichess chess-openings TSVs (CC0)
//  - per-position game statistics from strong over-the-board games
//    (scripts/data/theory.json, made by build-theory.mjs)
//  - each line extended with the masters' main continuation until play
//    scatters into players' own choices (scripts/data/masters.json, made by
//    fetch-masters.mjs), then with Stockfish's line where the masters ran out
//    of games (scripts/data/engine.json, made by engine-lines.mjs).
//    Node order: book nodes, then master theory, then engine lines.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { here, root, posKey, readLines, buildTrie, pathSans, extendWithMasters, engineStarts } from './book-core.mjs';

const readJson = (f) => (existsSync(join(here, 'data', f)) ? JSON.parse(readFileSync(join(here, 'data', f), 'utf8')) : null);
const theory = readJson('theory.json');
const masters = readJson('masters.json');
const engine = readJson('engine.json');

const lines = readLines();
const { nodes, lineEnds } = buildTrie(lines);
const bookCount = nodes.length;
for (const n of nodes) { n.g = 0; n.w = 0; n.d = 0; }

// recent-games statistics for book positions
if (theory) {
  for (let i = 0; i < bookCount; i++) {
    const s = theory.book[pathSans(nodes, i).join(' ')];
    if (s) [nodes[i].g, nodes[i].w, nodes[i].d] = s;
  }
}

// theory extensions below each leaf: masters first, then the engine where
// the masters ran out of games
const { alts, stops, extEnd, plies: extPlies } = extendWithMasters(nodes, masters);
const engStart = nodes.length;
const ev = []; // engine eval (centipawns, White's view) of each engine node
let engPlies = 0, engLines = 0;
if (engine) {
  for (const s of engineStarts(nodes, bookCount, stops, extEnd)) {
    const e = engine.ext[pathSans(nodes, s.leaf).join(' ')];
    if (!e || !e.m.length) continue;
    const chess = new Chess(nodes[s.end].fen);
    let cur = s.end;
    for (const [san, cp] of e.m) {
      let mv;
      try { mv = chess.move(san); } catch { break; }
      const id = nodes.length;
      nodes.push({ parent: cur, san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), fen: chess.fen(), children: new Map(), g: 0, w: 0, d: 0 });
      nodes[cur].children.set(mv.san, id);
      ev.push(cp);
      cur = id;
      engPlies++;
    }
    if (cur === s.end) continue;
    // the masters' stop now sits mid-line; the masters' sidelines stay as alts
    if (stops[s.end]) { if (stops[s.end][2].length) alts[s.end] = stops[s.end][2]; delete stops[s.end]; }
    stops[cur] = e.stop;
    extEnd.set(s.leaf, cur);
    engLines++;
  }
}

const out = {
  v: 2,
  ext: bookCount, // node ids >= ext are theory extensions
  eng: engStart, // node ids >= eng are engine lines
  ev,
  lines: lines.map((l, i) => {
    const node = lineEnds[i];
    const end = extEnd.get(node);
    return end ? [l.eco, l.name, node, end] : [l.eco, l.name, node];
  }),
  parent: nodes.map((n) => n.parent),
  san: nodes.map((n) => n.san),
  uci: nodes.map((n) => n.uci),
  key: nodes.map((n) => posKey(n.fen)),
  g: nodes.map((n) => n.g),
  w: nodes.map((n) => n.w),
  d: nodes.map((n) => n.d),
  alts,
  stops,
  sources: { recent: theory ? theory.games : 0, masters: !!masters, engine: engine ? engine.params : null },
};
mkdirSync(join(root, 'src', 'data'), { recursive: true });
writeFileSync(join(root, 'src', 'data', 'openings.json'), JSON.stringify(out));
console.log(`openings: ${lines.length} lines, ${bookCount} book positions, +${nodes.length - bookCount} theory positions (${extPlies} master plies, ${engPlies} engine plies over ${engLines} lines; ${extEnd.size} leaves extended); ${theory ? theory.games + ' games of stats' : 'no game stats'}`);
