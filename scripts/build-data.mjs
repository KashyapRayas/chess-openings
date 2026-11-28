// Builds src/data/openings.json from the lichess chess-openings TSVs (CC0).
// Output is a flat move tree (trie) of every named line, plus a position hash
// per node so transpositions resolve to the same book position.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

// Must match src/lib/hash.ts
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const posKey = (fen) => cyrb53(fen.split(' ').slice(0, 4).join(' '));

const lines = [];
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(here, 'data', `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/).filter(Boolean);
    lines.push({ eco, name, sans });
  }
}

// node 0 = start position
const nodes = [{ parent: -1, san: '', uci: '', key: posKey(new Chess().fen()), children: new Map() }];
const outLines = [];
let maxPly = 0;
for (const line of lines) {
  const chess = new Chess();
  let cur = 0;
  for (const san of line.sans) {
    const mv = chess.move(san);
    const existing = nodes[cur].children.get(mv.san);
    if (existing !== undefined) { cur = existing; continue; }
    const id = nodes.length;
    nodes.push({
      parent: cur, san: mv.san,
      uci: mv.from + mv.to + (mv.promotion || ''),
      key: posKey(chess.fen()), children: new Map(),
    });
    nodes[cur].children.set(mv.san, id);
    cur = id;
  }
  maxPly = Math.max(maxPly, line.sans.length);
  outLines.push([line.eco, line.name, cur]);
}

const out = {
  v: 1,
  lines: outLines,
  // parallel arrays keep the payload compact
  parent: nodes.map((n) => n.parent),
  san: nodes.map((n) => n.san),
  uci: nodes.map((n) => n.uci),
  key: nodes.map((n) => n.key),
};
mkdirSync(join(root, 'src', 'data'), { recursive: true });
writeFileSync(join(root, 'src', 'data', 'openings.json'), JSON.stringify(out));
console.log(`openings: ${outLines.length} lines, ${nodes.length} positions, deepest ${maxPly} plies`);
