// Opening book: a move tree built from every named line in the lichess
// chess-openings dataset (CC0), with transposition lookup by position.
import { Chess } from 'chess.js';

// Must match scripts/build-data.mjs
export function cyrb53(str: string, seed = 0): string {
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
export const posKey = (fen: string) => cyrb53(fen.split(' ').slice(0, 4).join(' '));

export interface Line {
  id: number;
  eco: string;
  name: string;
  family: string; // text before ':'
  group: string; // family with Accepted/Declined/"with X" folded
  variation: string; // text after ':' (or '' for the family main line)
  node: number;
  ply: number;
  end: number; // node where the line's theory ends (node itself if not extended)
  extPly: number; // theory plies (masters + engine) added beyond the named line
  engPly: number; // of those, plies from the engine
  drill: number; // node a drill of this line runs to: its theory end, or the main line below it
  category: Category;
}

export type Category = 'open' | 'semi-open' | 'closed' | 'indian' | 'queens-pawn' | 'flank' | 'irregular';
export const CATEGORIES: { id: Category; name: string; moves: string; blurb: string }[] = [
  { id: 'open', name: 'Open Games', moves: '1.e4 e5', blurb: 'Symmetrical king\'s pawn openings: the Ruy Lopez, Italian, Scotch, gambits and more.' },
  { id: 'semi-open', name: 'Semi-Open Games', moves: '1.e4 …', blurb: 'Black answers 1.e4 with anything but 1...e5: Sicilian, French, Caro-Kann and friends.' },
  { id: 'closed', name: 'Closed Games', moves: '1.d4 d5', blurb: 'Queen\'s pawn games with 1...d5: the Queen\'s Gambit, Slav and their systems.' },
  { id: 'indian', name: 'Indian Defences', moves: '1.d4 Nf6', blurb: 'Hypermodern replies to 1.d4: King\'s Indian, Nimzo-Indian, Grünfeld and more.' },
  { id: 'queens-pawn', name: 'Other 1.d4 Defences', moves: '1.d4 …', blurb: 'Dutch, Modern, Englund and other answers to 1.d4.' },
  { id: 'flank', name: 'Flank Openings', moves: '1.c4 · 1.Nf3 · 1.g3 · 1.b3 · 1.f4', blurb: 'White controls the centre from the side: English, Réti, Bird, Larsen.' },
  { id: 'irregular', name: 'Irregular Openings', moves: '1.g4 · 1.a3 · 1.Nc3 …', blurb: 'Uncommon first moves, often with surprise value.' },
];
export function categoryOf(sans: string[]): Category {
  const [a, b] = sans;
  if (a === 'e4') return b === 'e5' ? 'open' : 'semi-open';
  if (a === 'd4') return b === 'd5' ? 'closed' : b === 'Nf6' ? 'indian' : 'queens-pawn';
  if (['c4', 'Nf3', 'g3', 'b3', 'f4', 'b4'].includes(a)) return 'flank';
  return 'irregular';
}

export interface Continuation {
  san: string;
  uci: string;
  nodes: number[];
  count: number; // named lines below
  games: number; // games that reached the position after the move
  white: number; // % white wins
  draw: number; // % draws
  theory: boolean; // master-theory or engine extension rather than a named line
  engine: boolean; // engine line (no master games)
  eval: number | null; // engine eval after the move, centipawns from White's view
}

export interface Family {
  slug: string;
  name: string; // group name
  lines: Line[];
  ecoMin: string;
  ecoMax: string;
  root: number; // node of the shortest line
  firstMove: string;
  category: Category;
}

interface RawData {
  ext: number;
  eng?: number;
  ev?: number[];
  lines: ([string, string, number] | [string, string, number, number])[];
  parent: number[];
  san: string[];
  uci: string[];
  key: string[];
  g: number[];
  w: number[];
  d: number[];
  alts: Record<string, [string, number][]>;
  stops: Record<string, [string, number, [string, number][]]>;
  sources: { recent: number; masters: boolean; engine?: { nodes: number } | null };
}

export function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function groupOf(family: string) {
  return family
    .replace(/,\s*with .*$/i, '')
    .replace(/\s+(Accepted|Declined|Refused)$/i, '')
    .trim();
}

export class Book {
  parent: number[];
  san: string[];
  uci: string[];
  key: string[];
  depth: number[];
  children: number[][];
  linesAt: number[][]; // line ids ending at node
  below: number[]; // number of lines in subtree (incl. node)
  lines: Line[];
  families: Family[];
  familyBySlug = new Map<string, Family>();
  byKey = new Map<string, number[]>();
  extStart: number;
  engStart: number;
  private ev: number[];
  games: number[];
  whitePct: number[];
  drawPct: number[];
  alts: Record<string, [string, number][]>;
  stops: Record<string, [string, number, [string, number][]]>;
  sources: RawData['sources'];
  private fenCache = new Map<number, string>();

  constructor(raw: RawData) {
    const n = raw.parent.length;
    this.parent = raw.parent;
    this.san = raw.san;
    this.uci = raw.uci;
    this.key = raw.key;
    this.extStart = raw.ext ?? n;
    this.engStart = raw.eng ?? n;
    this.ev = raw.ev ?? [];
    this.games = raw.g ?? new Array(n).fill(0);
    this.whitePct = raw.w ?? new Array(n).fill(0);
    this.drawPct = raw.d ?? new Array(n).fill(0);
    this.alts = raw.alts ?? {};
    this.stops = raw.stops ?? {};
    this.sources = raw.sources ?? { recent: 0, masters: false };
    this.children = Array.from({ length: n }, () => []);
    this.linesAt = Array.from({ length: n }, () => []);
    this.depth = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
      this.children[raw.parent[i]].push(i);
      this.depth[i] = this.depth[raw.parent[i]] + 1;
    }
    for (let i = 0; i < n; i++) {
      const arr = this.byKey.get(raw.key[i]);
      if (arr) arr.push(i);
      else this.byKey.set(raw.key[i], [i]);
    }
    this.lines = raw.lines.map(([eco, name, node, end], id) => {
      const idx = name.indexOf(':');
      const family = idx === -1 ? name : name.slice(0, idx);
      const variation = idx === -1 ? '' : name.slice(idx + 1).trim();
      this.linesAt[node].push(id);
      const e = end ?? node;
      const p = this.path(node);
      const category = categoryOf(p.slice(0, 2).map((i) => this.san[i]));
      let eng = 0;
      for (let c = e; c >= this.engStart; c = raw.parent[c]) eng++;
      return { id, eco, name, family, group: groupOf(family), variation, node, ply: this.depth[node], end: e, extPly: this.depth[e] - this.depth[node], engPly: eng, drill: e, category };
    });
    this.below = this.linesAt.map((l) => l.length);
    for (let i = n - 1; i > 0; i--) this.below[raw.parent[i]] += this.below[i];
    // sort children by popularity (size of subtree)
    for (const c of this.children) c.sort((a, b) => this.below[b] - this.below[a] || this.games[b] - this.games[a]);
    // a line that ends inside the tree drills on through its main line
    for (const l of this.lines) if (l.end === l.node && this.children[l.node].length) l.drill = this.mainPath(l.node);

    const groups = new Map<string, Line[]>();
    for (const l of this.lines) {
      const g = groups.get(l.group);
      if (g) g.push(l);
      else groups.set(l.group, [l]);
    }
    this.families = [...groups.entries()].map(([name, lines]) => {
      lines.sort((a, b) => a.ply - b.ply || a.name.localeCompare(b.name));
      const ecos = lines.map((l) => l.eco).sort();
      const root = lines[0].node;
      const path = this.path(root);
      const votes = new Map<Category, number>();
      for (const l of lines) votes.set(l.category, (votes.get(l.category) ?? 0) + 1);
      const category = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const fam: Family = {
        slug: slugify(name), name, lines, ecoMin: ecos[0], ecoMax: ecos[ecos.length - 1], root,
        firstMove: path.length ? this.san[path[0]] : '', category,
      };
      return fam;
    });
    this.families.sort((a, b) => b.lines.length - a.lines.length || a.name.localeCompare(b.name));
    for (const f of this.families) this.familyBySlug.set(f.slug, f);
  }

  isExt(n: number) { return n >= this.extStart; }
  isEngine(n: number) { return n >= this.engStart; }
  /** engine eval after the move into node n (centipawns, White's view) */
  evalOf(n: number): number | null { return n >= this.engStart ? this.ev[n - this.engStart] ?? null : null; }
  /** follow the most popular branch down to the end of its theory */
  mainPath(node: number): number {
    let c = node;
    while (this.children[c].length) c = this.children[c][0];
    return c;
  }
  /** where the extended theory below a node stops, if anywhere */
  stopAt(n: number) { const s = this.stops[n]; return s ? { reason: s[0], games: s[1], moves: s[2] } : null; }
  /** node ids from first move to node (excluding root 0) */
  path(node: number): number[] {
    const out: number[] = [];
    for (let c = node; c > 0; c = this.parent[c]) out.push(c);
    return out.reverse();
  }
  sans(node: number) {
    return this.path(node).map((i) => this.san[i]);
  }
  fen(node: number): string {
    const hit = this.fenCache.get(node);
    if (hit) return hit;
    const c = new Chess();
    for (const s of this.sans(node)) c.move(s);
    const f = c.fen();
    this.fenCache.set(node, f);
    return f;
  }
  pgn(node: number) {
    return formatSans(this.sans(node));
  }
  isDescendant(node: number, ancestor: number) {
    for (let c = node; c >= 0; c = this.parent[c]) if (c === ancestor) return true;
    return false;
  }
  /** all line ids in subtree */
  linesUnder(node: number): number[] {
    const out: number[] = [];
    const stack = [node];
    while (stack.length) {
      const c = stack.pop()!;
      out.push(...this.linesAt[c]);
      stack.push(...this.children[c]);
    }
    return out;
  }
  /** nearest named line at or below a node (shortest first) */
  nearestBelow(node: number): Line | null {
    const q = [node];
    while (q.length) {
      const c = q.shift()!;
      if (this.linesAt[c].length) return this.lines[this.linesAt[c][0]];
      q.push(...this.children[c]);
    }
    return null;
  }
  /** deepest named line at or above node */
  nameAbove(node: number): Line | null {
    for (let c = node; c > 0; c = this.parent[c]) if (this.linesAt[c].length) return this.lines[this.linesAt[c][0]];
    return null;
  }
  /** named line for an exact position key (transposition aware) */
  lineForKey(k: string): Line | null {
    const nodes = this.byKey.get(k);
    if (!nodes) return null;
    for (const nd of nodes) if (this.linesAt[nd].length) return this.lines[this.linesAt[nd][0]];
    return null;
  }
  /** opening name for a game: walk back through positions to the last named one */
  classify(keys: string[]): { line: Line | null; ply: number } {
    for (let i = keys.length - 1; i >= 1; i--) {
      const l = this.lineForKey(keys[i]);
      if (l) return { line: l, ply: i };
    }
    return { line: null, ply: 0 };
  }
  /** book continuations from a position key, merged across transpositions */
  continuations(k: string): Continuation[] {
    const nodes = this.byKey.get(k);
    if (!nodes) return [];
    const map = new Map<string, Continuation>();
    for (const nd of nodes) {
      for (const ch of this.children[nd]) {
        const s = this.san[ch];
        const e = map.get(s);
        if (e) {
          e.nodes.push(ch);
          if (!this.isEngine(ch)) { e.engine = false; e.theory = e.theory && this.isExt(ch); }
          e.count += this.below[ch];
          if (this.games[ch] > e.games) { e.games = this.games[ch]; e.white = this.whitePct[ch]; e.draw = this.drawPct[ch]; }
        } else {
          map.set(s, { san: s, uci: this.uci[ch], nodes: [ch], count: this.below[ch], games: this.games[ch], white: this.whitePct[ch], draw: this.drawPct[ch], theory: this.isExt(ch), engine: this.isEngine(ch), eval: this.evalOf(ch) });
        }
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || b.games - a.games);
  }
  /** best node for a key (the one with most lines below) */
  nodeForKey(k: string): number | null {
    const nodes = this.byKey.get(k);
    if (!nodes) return null;
    return nodes.reduce((a, b) => (this.below[b] > this.below[a] ? b : a));
  }
}

export function formatSans(sans: string[], startPly = 0) {
  let out = '';
  sans.forEach((s, i) => {
    const ply = startPly + i;
    if (ply % 2 === 0) out += `${ply / 2 + 1}. ${s} `;
    else out += i === 0 ? `${Math.floor(ply / 2) + 1}... ${s} ` : `${s} `;
  });
  return out.trim();
}

let bookPromise: Promise<Book> | null = null;
export function loadBook(): Promise<Book> {
  if (!bookPromise) bookPromise = import('../data/openings.json').then((m) => new Book(m.default as unknown as RawData));
  return bookPromise;
}

/** centipawns (White's view) as "+0.4", "−1.2", "#3" */
export function formatCp(cp: number): string {
  if (Math.abs(cp) >= 9000) { const m = 10000 - Math.abs(cp); return (cp > 0 ? '#' : '#−') + Math.max(1, m); }
  const r = Math.round(cp / 10) / 10;
  return r > 0 ? '+' + r.toFixed(1) : r < 0 ? '−' + (-r).toFixed(1) : '0.0';
}
