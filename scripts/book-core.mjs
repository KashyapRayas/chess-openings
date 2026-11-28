// Shared helpers for the data build scripts.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

export const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, '..');

// Must match src/lib/book.ts
export function cyrb53(str, seed = 0) {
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
export const posKey = (fen) => cyrb53(fen.split(' ').slice(0, 4).join(' '));

/** Read the named lines from the lichess chess-openings TSVs. */
export function readLines() {
  const lines = [];
  for (const f of ['a', 'b', 'c', 'd', 'e']) {
    const rows = readFileSync(join(here, 'data', `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
    for (const row of rows) {
      const [eco, name, pgn] = row.split('\t');
      const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/).filter(Boolean);
      lines.push({ eco, name, sans });
    }
  }
  return lines;
}

/** Build the move trie of all named lines. Node 0 is the start position. */
export function buildTrie(lines) {
  const nodes = [{ parent: -1, san: '', uci: '', fen: new Chess().fen(), children: new Map() }];
  const lineEnds = [];
  for (const line of lines) {
    const chess = new Chess();
    let cur = 0;
    for (const san of line.sans) {
      const mv = chess.move(san);
      const existing = nodes[cur].children.get(mv.san);
      if (existing !== undefined) { cur = existing; continue; }
      const id = nodes.length;
      nodes.push({ parent: cur, san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), fen: chess.fen(), children: new Map() });
      nodes[cur].children.set(mv.san, id);
      cur = id;
    }
    lineEnds.push(cur);
  }
  return { nodes, lineEnds };
}

export function pathSans(nodes, id) {
  const out = [];
  for (let c = id; c > 0; c = nodes[c].parent) out.push(nodes[c].san);
  return out.reverse();
}

export const MAX_PLY = 40; // theory is followed up to move 20, the start of the middlegame

/**
 * Append the masters' main continuation below each leaf of the trie.
 * Mutates `nodes`; returns the alternatives, stop points and deepest node per leaf.
 */
export function extendWithMasters(nodes, masters) {
  const bookCount = nodes.length;
  const alts = {}; // node id -> other master moves played in that position
  const stops = {}; // end node id -> [reason, games, moves played there]
  const extEnd = new Map(); // leaf -> deepest extension node
  let plies = 0;
  if (!masters) return { alts, stops, extEnd, plies };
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
      plies++;
    }
    stops[cur] = capped || depth >= MAX_PLY ? ['cap', nodes[cur].g ?? 0, []] : e.stop;
    if (cur !== leaf) extEnd.set(leaf, cur);
  }
  return { alts, stops, extEnd, plies };
}

/** Leaves (after master theory) where the masters ran out of games before move 20. */
export function engineStarts(nodes, bookCount, stops, extEnd) {
  const out = [];
  for (let leaf = 1; leaf < bookCount; leaf++) {
    if (nodes[leaf].children.size) continue;
    const end = extEnd.get(leaf) ?? leaf;
    const s = stops[end];
    if (s && s[0] !== 'thin') continue; // players' choice or already at move 20
    const depth = pathSans(nodes, end).length;
    if (depth >= MAX_PLY) continue;
    out.push({ leaf, end, depth });
  }
  return out;
}
