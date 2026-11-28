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
}

export interface Family {
  slug: string;
  name: string; // group name
  lines: Line[];
  ecoMin: string;
  ecoMax: string;
  root: number; // node of the shortest line
  firstMove: string;
}

interface RawData {
  lines: [string, string, number][];
  parent: number[];
  san: string[];
  uci: string[];
  key: string[];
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
  private fenCache = new Map<number, string>();

  constructor(raw: RawData) {
    const n = raw.parent.length;
    this.parent = raw.parent;
    this.san = raw.san;
    this.uci = raw.uci;
    this.key = raw.key;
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
    this.lines = raw.lines.map(([eco, name, node], id) => {
      const idx = name.indexOf(':');
      const family = idx === -1 ? name : name.slice(0, idx);
      const variation = idx === -1 ? '' : name.slice(idx + 1).trim();
      this.linesAt[node].push(id);
      return { id, eco, name, family, group: groupOf(family), variation, node, ply: this.depth[node] };
    });
    this.below = this.linesAt.map((l) => l.length);
    for (let i = n - 1; i > 0; i--) this.below[raw.parent[i]] += this.below[i];
    // sort children by popularity (size of subtree)
    for (const c of this.children) c.sort((a, b) => this.below[b] - this.below[a]);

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
      const fam: Family = {
        slug: slugify(name), name, lines, ecoMin: ecos[0], ecoMax: ecos[ecos.length - 1], root,
        firstMove: path.length ? this.san[path[0]] : '',
      };
      return fam;
    });
    this.families.sort((a, b) => b.lines.length - a.lines.length || a.name.localeCompare(b.name));
    for (const f of this.families) this.familyBySlug.set(f.slug, f);
  }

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
  continuations(k: string): { san: string; uci: string; nodes: number[]; count: number }[] {
    const nodes = this.byKey.get(k);
    if (!nodes) return [];
    const map = new Map<string, { san: string; uci: string; nodes: number[]; count: number }>();
    for (const nd of nodes) {
      for (const ch of this.children[nd]) {
        const s = this.san[ch];
        const e = map.get(s);
        if (e) { e.nodes.push(ch); e.count += this.below[ch]; }
        else map.set(s, { san: s, uci: this.uci[ch], nodes: [ch], count: this.below[ch] });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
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
