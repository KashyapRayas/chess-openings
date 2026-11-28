// Builds src/data/openings.json:
//  - the move tree of every named line in the lichess chess-openings TSVs (CC0)
//  - per-position game statistics from strong over-the-board games
//    (scripts/data/theory.json, made by build-theory.mjs)
//  - each line extended with the masters' main continuation until play
//    scatters into players' own choices (scripts/data/masters.json, made by
//    fetch-masters.mjs). Extension nodes are appended after the book nodes.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { here, root, posKey, readLines, buildTrie, pathSans } from './book-core.mjs';

const MAX_PLY = 40; // theory is followed up to move 20, the start of the middlegame
const readJson = (f) => (existsSync(join(here, 'data', f)) ? JSON.parse(readFileSync(join(here, 'data', f), 'utf8')) : null);
const theory = readJson('theory.json');
const masters = readJson('masters.json');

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

// theory extensions below each leaf
const alts = {}; // node id -> other master moves played in that position
const stops = {}; // end node id -> [reason, games, moves played there]
const extEnd = new Map(); // leaf -> deepest extension node
let extPlies = 0;
if (masters) {
  for (let leaf = 1; leaf < bookCount; leaf++) {
    if (nodes[leaf].children.size) continue;
    const e = masters.ext[pathSans(nodes, leaf).join(' ')];
    if (!e) continue;
    const chess = new Chess(nodes[leaf].fen);
    let cur = leaf;
    let depth = pathSans(nodes, leaf).length;
    let capped = false;
    for (const [san, g, w, d, a] of e.m) {
      if (depth >= MAX_PLY) { capped = true; break; }
      depth++;
      let mv;
      try { mv = chess.move(san); } catch { break; }
      if (a.length) alts[cur] = a;
      const id = nodes.length;
      nodes.push({ parent: cur, san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), fen: chess.fen(), children: new Map(), g, w, d });
      nodes[cur].children.set(mv.san, id);
      cur = id;
      extPlies++;
    }
    stops[cur] = capped ? ['cap', nodes[cur].g, []] : e.stop;
    if (cur !== leaf) extEnd.set(leaf, cur);
  }
}

const out = {
  v: 2,
  ext: bookCount, // node ids >= ext are theory extensions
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
  sources: { recent: theory ? theory.games : 0, masters: !!masters },
};
mkdirSync(join(root, 'src', 'data'), { recursive: true });
writeFileSync(join(root, 'src', 'data', 'openings.json'), JSON.stringify(out));
console.log(`openings: ${lines.length} lines, ${bookCount} book positions, +${nodes.length - bookCount} theory positions (${extEnd.size} lines extended, ${extPlies} plies); ${theory ? theory.games + ' games of stats' : 'no game stats'}`);
