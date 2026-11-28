// Extends every named opening line with the established continuation from
// strong over-the-board games, up to the point where play scatters and the
// players' own choices take over.
//
// Input: PGN on stdin, e.g. the lichess broadcast database (CC0):
//   zstd -dc lichess_db_broadcast_*.pgn.zst | node scripts/build-theory.mjs
// Output: scripts/data/theory.json (vendored; read by build-data.mjs)
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { here, readLines, buildTrie, pathSans } from './book-core.mjs';

const MIN_ELO = 2000; // both players
const WINDOW = 40; // plies recorded past the end of a named line
const MIN_GAMES = 6; // a continuation needs at least this many games…
const MIN_SHARE = 0.4; // …and this share of them to count as "the" main move
const MAX_EXT = 30; // safety cap on added plies

const { nodes } = buildTrie(readLines());
const leaves = new Set(nodes.map((n, i) => (n.children.size === 0 ? i : -1)).filter((i) => i > 0));
// per book node: games, white wins, draws, black wins
const stats = nodes.map(() => [0, 0, 0, 0]);
// per leaf: continuation trie { n, w, d, b, c: Map<san, child> }
const ext = new Map();
const newT = () => ({ n: 0, w: 0, d: 0, b: 0, c: new Map() });

let total = 0, used = 0;
let hdr = {};
let moves = [];
let inMoves = false;

function resultIdx(r) { return r === '1-0' ? 1 : r === '1/2-1/2' ? 2 : r === '0-1' ? 3 : 0; }

function finishGame() {
  total++;
  const we = Number(hdr.WhiteElo), be = Number(hdr.BlackElo);
  const ok = we >= MIN_ELO && be >= MIN_ELO && (!hdr.Variant || hdr.Variant === 'Standard') && !hdr.FEN;
  if (ok) {
    let text = moves.join(' ');
    text = text.replace(/\{[^}]*\}/g, ' ');
    let prev;
    do { prev = text; text = text.replace(/\([^()]*\)/g, ' '); } while (text !== prev);
    const toks = text
      .replace(/\$\d+/g, ' ')
      .replace(/\d+\.(\.\.)?/g, ' ')
      .split(/\s+/)
      .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
      .map((t) => t.replace(/[!?]+$/, ''));
    const r = resultIdx(hdr.Result);
    if (toks.length >= 6 && r) {
      used++;
      let node = 0;
      let i = 0;
      const add = (s) => { s[0]++; s[r]++; };
      add(stats[0]);
      while (i < toks.length) {
        const ch = nodes[node].children.get(toks[i]);
        if (ch === undefined) break;
        node = ch;
        add(stats[node]);
        i++;
      }
      if (leaves.has(node)) {
        let t = ext.get(node);
        if (!t) ext.set(node, (t = newT()));
        const key = r === 1 ? 'w' : r === 2 ? 'd' : 'b';
        t.n++; t[key]++;
        for (let j = i; j < Math.min(toks.length, i + WINDOW); j++) {
          let c = t.c.get(toks[j]);
          if (!c) t.c.set(toks[j], (c = newT()));
          c.n++; c[key]++;
          t = c;
        }
      }
    }
  }
  hdr = {};
  moves = [];
  inMoves = false;
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (line.startsWith('[')) {
    if (inMoves) finishGame();
    const m = /^\[(\w+) "(.*)"\]/.exec(line);
    if (m) hdr[m[1]] = m[2];
  } else if (line.trim() === '') {
    if (inMoves) finishGame();
  } else {
    inMoves = true;
    moves.push(line);
  }
  if (total && total % 100000 === 0 && !inMoves && moves.length === 0) { /* progress */ }
}
if (inMoves) finishGame();

// ---- choose the main continuation for every leaf
const pct = (x, n) => Math.round((100 * x) / n);
const out = { v: 1, source: 'lichess broadcast database (CC0)', minElo: MIN_ELO, games: used, book: {}, ext: {} };
for (let i = 0; i < nodes.length; i++) {
  const [n, w, d] = stats[i];
  if (n) out.book[pathSans(nodes, i).join(' ')] = [n, pct(w, n), pct(d, n)];
}
let extended = 0, plies = 0;
for (const leaf of leaves) {
  const t0 = ext.get(leaf);
  if (!t0) continue;
  const chess = new Chess(nodes[leaf].fen);
  const m = [];
  let t = t0;
  let reason = 'thin';
  while (m.length < MAX_EXT) {
    const kids = [...t.c.entries()].sort((a, b) => b[1].n - a[1].n);
    if (!kids.length || t.n < MIN_GAMES) { reason = 'thin'; break; }
    const [san, c] = kids[0];
    if (c.n / t.n < MIN_SHARE) { reason = 'choice'; break; }
    try { chess.move(san); } catch { reason = 'thin'; break; }
    const alts = kids.slice(1, 4).filter(([, k]) => k.n >= 2).map(([s, k]) => [s, k.n]);
    m.push([san, c.n, pct(c.w, c.n), pct(c.d, c.n), alts]);
    t = c;
  }
  if (m.length && m.length === MAX_EXT) reason = 'cap';
  const stopAlts = [...t.c.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 4).filter(([, k]) => k.n >= 2).map(([s, k]) => [s, k.n]);
  out.ext[pathSans(nodes, leaf).join(' ')] = { m, stop: [reason, t.n, stopAlts] };
  if (m.length) { extended++; plies += m.length; }
}
writeFileSync(join(here, 'data', 'theory.json'), JSON.stringify(out));
console.log(`games read ${total}, used ${used} (both ≥${MIN_ELO}); leaves ${leaves.size}, with game data ${ext.size}, extended ${extended}, +${plies} plies (avg ${(plies / Math.max(1, extended)).toFixed(1)})`);
