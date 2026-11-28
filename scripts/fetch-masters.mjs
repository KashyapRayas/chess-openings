// Extends every named line that ends without book children by following the
// most-played continuation in the lichess masters database, until play
// scatters (a real choice for the players) or the games run out.
//
//   node scripts/fetch-masters.mjs [cacheFile]
// Output: scripts/data/masters.json (vendored; read by build-data.mjs).
// Requests are sequential and back off on HTTP 429, as the API asks.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { here, readLines, buildTrie, pathSans } from './book-core.mjs';

const MIN_GAMES = 20; // fewer master games than this = theory has run out
const MIN_SHARE = 0.4; // the main move needs this share of the games
const MAX_EXT = 30;
const cacheFile = process.argv[2] || join(here, '.masters-cache.json');
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
let fetched = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function lookup(fen) {
  const key = fen.split(' ').slice(0, 4).join(' ');
  if (cache[key]) return cache[key];
  const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=6&topGames=0`;
  for (let attempt = 0; attempt < 8; attempt++) {
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': 'chess-variations-data-build' } }); } catch { await sleep(5000); continue; }
    if (res.status === 429) { await sleep(61000); continue; }
    if (!res.ok) { await sleep(3000); continue; }
    const j = await res.json();
    const compact = { t: [j.white, j.draws, j.black], m: j.moves.map((m) => [m.uci, m.san, m.white, m.draws, m.black]) };
    cache[key] = compact;
    if (++fetched % 50 === 0) writeFileSync(cacheFile, JSON.stringify(cache));
    await sleep(120);
    return compact;
  }
  throw new Error('lookup failed: ' + fen);
}

const { nodes } = buildTrie(readLines());
const leaves = nodes.map((n, i) => (i > 0 && n.children.size === 0 ? i : -1)).filter((i) => i > 0);
const pct = (x, n) => Math.round((100 * x) / n);
const out = { v: 1, source: 'lichess masters database', minGames: MIN_GAMES, minShare: MIN_SHARE, ext: {} };
let done = 0, extended = 0, plies = 0;
for (const leaf of leaves) {
  const chess = new Chess(nodes[leaf].fen);
  const m = [];
  let reason = 'thin', stopTotal = 0, stopAlts = [];
  while (true) {
    const d = await lookup(chess.fen());
    const total = d.t[0] + d.t[1] + d.t[2];
    const moves = d.m.map(([uci, san, w, dr, b]) => ({ uci, san, n: w + dr + b, w, dr }));
    stopTotal = total;
    stopAlts = moves.slice(0, 4).filter((x) => x.n >= 3).map((x) => [x.san, x.n]);
    if (m.length >= MAX_EXT) { reason = 'cap'; break; }
    if (total < MIN_GAMES || !moves.length) { reason = 'thin'; break; }
    const top = moves[0];
    if (top.n / total < MIN_SHARE) { reason = 'choice'; break; }
    let mv; try { mv = chess.move(top.san); } catch { reason = 'thin'; break; }
    const alts = moves.slice(1, 4).filter((x) => x.n >= 3).map((x) => [x.san, x.n]);
    m.push([mv.san, top.n, pct(top.w, top.n), pct(top.dr, top.n), alts]);
  }
  out.ext[pathSans(nodes, leaf).join(' ')] = { m, stop: [reason, stopTotal, stopAlts] };
  if (m.length) { extended++; plies += m.length; }
  if (++done % 100 === 0) {
    console.log(`${done}/${leaves.length} leaves, ${fetched} requests, ${extended} extended (+${plies} plies)`);
    writeFileSync(join(here, 'data', 'masters.json'), JSON.stringify(out));
  }
}
writeFileSync(cacheFile, JSON.stringify(cache));
writeFileSync(join(here, 'data', 'masters.json'), JSON.stringify(out));
console.log(`DONE ${leaves.length} leaves, ${fetched} requests, ${extended} extended, +${plies} plies (avg ${(plies / Math.max(1, extended)).toFixed(1)})`);
