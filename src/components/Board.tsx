import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type Square } from 'chess.js';
import type { Settings } from '../lib/storage';
import { unlockAudio } from '../lib/sound';

export type Color = 'w' | 'b';
export interface Arrow { from: string; to: string; color?: string; opacity?: number }
export interface Mark { square: string; kind: 'correct' | 'wrong' | 'book' | 'best' | 'hint' }

export const ARROW = {
  user: 'rgba(255,170,0,0.82)',
  green: 'rgba(150,200,60,0.85)',
  red: 'rgba(248,85,63,0.82)',
  blue: 'rgba(72,165,220,0.85)',
  book: 'rgba(150,200,60,0.75)',
};

export const THEMES: Record<string, { name: string; light: string; dark: string }> = {
  green: { name: 'Green', light: '#ebecd0', dark: '#739552' },
  mint: { name: 'Mint', light: '#e4f4ef', dark: '#5eab94' },
  brown: { name: 'Brown', light: '#f0d9b5', dark: '#b58863' },
  ice: { name: 'Ice Sea', light: '#dfe7ea', dark: '#7d9eb2' },
  purple: { name: 'Purple', light: '#efeef5', dark: '#8a78b5' },
  walnut: { name: 'Walnut', light: '#e6c9a0', dark: '#8b5e3c' },
};
export const PIECE_SETS: Record<string, string> = { cburnett: 'Classic', merida: 'Merida', chessnut: 'Chessnut' };

const ANIM_MS = { fast: 90, normal: 170, slow: 280, none: 0 } as const;

export const pieceUrl = (set: string, color: string, type: string) =>
  `${import.meta.env.BASE_URL}pieces/${set}/${color}${type.toUpperCase()}.svg`;

const FILES = 'abcdefgh';
const sqName = (f: number, r: number) => FILES[f] + (r + 1);
const sqFR = (s: string) => [FILES.indexOf(s[0]), Number(s[1]) - 1] as const;

interface Placed { id: number; sq: string; p: string } // p = 'wP'
let nextId = 1;

function parseFen(fen: string): Map<string, string> {
  const m = new Map<string, string>();
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        m.set(sqName(f, 7 - i), color + ch.toUpperCase());
        f++;
      }
    }
  });
  return m;
}

/** keep stable ids for pieces between positions so moves can animate */
function assignIds(prev: Placed[], fen: string): Placed[] {
  const next = parseFen(fen);
  const out: Placed[] = [];
  const used = new Set<number>();
  const pending: [string, string][] = [];
  for (const [sq, p] of next) {
    const same = prev.find((x) => x.sq === sq && x.p === p);
    if (same) { out.push({ ...same }); used.add(same.id); } else pending.push([sq, p]);
  }
  for (const [sq, p] of pending) {
    const [f, r] = sqFR(sq);
    let best: Placed | null = null, bd = 1e9;
    for (const x of prev) {
      if (used.has(x.id) || x.p !== p) continue;
      if (next.get(x.sq) === p) continue; // still occupied by same piece type
      const [f2, r2] = sqFR(x.sq);
      const d = Math.hypot(f - f2, r - r2);
      if (d < bd) { bd = d; best = x; }
    }
    if (best && bd < 8) { used.add(best.id); out.push({ id: best.id, sq, p }); }
    else out.push({ id: nextId++, sq, p });
  }
  return out;
}

interface Props {
  fen: string;
  orientation: Color;
  settings: Settings;
  lastMove?: [string, string] | null;
  movable?: Color | 'both' | 'none';
  onMove?: (from: string, to: string, promotion?: string) => boolean | void;
  arrows?: Arrow[];
  marks?: Mark[];
  hint?: string[]; // squares to pulse
  className?: string;
}

interface Drag { from: string; pointerId: number; wasSelected: boolean; x: number; y: number; moved: boolean; mouse: boolean }

function BoardImpl({ fen, orientation, settings, lastMove, movable = 'both', onMove, arrows = [], marks = [], hint = [], className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  const [selected, setSelectedState] = useState<string | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  // refs mirror state so pointer handlers never see a stale closure
  const selRef = useRef<string | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setSelected = useCallback((v: string | null) => { selRef.current = v; setSelectedState(v); }, []);
  const setDrag = useCallback((v: Drag | null) => { dragRef.current = v; setDragState(v); }, []);
  const [hover, setHover] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string; color: Color } | null>(null);
  const [userArrows, setUserArrows] = useState<Arrow[]>([]);
  const [userCircles, setUserCircles] = useState<string[]>([]);
  const [drawing, setDrawing] = useState<{ from: string; to: string; color: string } | null>(null);
  const dropTo = useRef<string | null>(null);
  const lastPos = useRef<[number, number]>([0, 0]);
  const placedRef = useRef<Placed[]>([]);
  const mounted = useRef(false);
  const theme = THEMES[settings.theme] ?? THEMES.green;
  const animMs = ANIM_MS[settings.animation] ?? 170;
  const flip = orientation === 'b';

  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize(el.clientWidth));
    ro.observe(el);
    setSize(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // preload piece images for the current set
  useEffect(() => {
    for (const c of 'wb') for (const t of 'KQRBNP') { const i = new Image(); i.src = pieceUrl(settings.pieces, c, t); }
  }, [settings.pieces]);

  const { pieces, noAnim, fresh } = useMemo(() => {
    const prevIds = new Set(placedRef.current.map((p) => p.id));
    const placed = assignIds(placedRef.current, fen);
    placedRef.current = placed;
    let noAnim = -1;
    if (dropTo.current) {
      const hit = placed.find((p) => p.sq === dropTo.current);
      if (hit) noAnim = hit.id;
      dropTo.current = null;
    }
    const fresh = mounted.current ? new Set(placed.filter((p) => !prevIds.has(p.id)).map((p) => p.id)) : new Set<number>();
    return { pieces: placed, noAnim, fresh };
  }, [fen]);
  useEffect(() => { mounted.current = true; }, []);

  const chess = useMemo(() => { try { return new Chess(fen); } catch { return new Chess(); } }, [fen]);
  const turn = chess.turn();
  const legal = useMemo(() => {
    const m = new Map<string, Move[]>();
    for (const mv of chess.moves({ verbose: true })) {
      const a = m.get(mv.from);
      if (a) a.push(mv); else m.set(mv.from, [mv]);
    }
    return m;
  }, [chess]);
  const canMove = (sq: string) => {
    const p = chess.get(sq as Square);
    if (!p || p.color !== turn || !onMove) return false;
    return movable === 'both' || movable === turn;
  };
  useEffect(() => {
    if (!promo) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setPromo(null); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [promo]);
  // drop selection when position changes
  useEffect(() => { setSelected(null); setPromo(null); }, [fen]);

  const checkSq = useMemo(() => {
    if (!chess.inCheck()) return null;
    for (const [sq, p] of parseFen(fen)) if (p === turn + 'K') return sq;
    return null;
  }, [chess, fen, turn]);

  const toXY = (sq: string) => {
    const [f, r] = sqFR(sq);
    return flip ? [7 - f, r] : [f, 7 - r];
  };
  const squareAt = useCallback((clientX: number, clientY: number): string | null => {
    const rect = ref.current!.getBoundingClientRect();
    const x = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const y = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return flip ? sqName(7 - x, y) : sqName(x, 7 - y);
  }, [flip]);

  const targets = useMemo(() => {
    const from = drag?.from ?? selected;
    if (!from) return new Map<string, Move>();
    return new Map((legal.get(from) ?? []).map((m) => [m.to, m]));
  }, [drag, selected, legal]);

  const attempt = (from: string, to: string, viaDrag: boolean) => {
    const mv = (legal.get(from) ?? []).find((m) => m.to === to);
    if (!mv) return false;
    if (mv.promotion) {
      setPromo({ from, to, color: mv.color });
      if (viaDrag) dropTo.current = null;
      return true;
    }
    if (viaDrag) dropTo.current = to;
    const ok = onMove?.(from, to);
    if (ok === false) dropTo.current = null;
    setSelected(null);
    return true;
  };

  const moveGhost = (clientX: number, clientY: number) => {
    const g = ghostRef.current;
    if (!g || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const s = rect.width / 8;
    g.style.transform = `translate3d(${clientX - rect.left - s / 2}px, ${clientY - rect.top - s / 2}px, 0)`;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    unlockAudio();
    if (promo) return;
    const sq = squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (e.button === 2) {
      const color = e.shiftKey ? ARROW.green : e.ctrlKey || e.metaKey ? ARROW.red : e.altKey ? ARROW.blue : ARROW.user;
      setDrawing({ from: sq, to: sq, color });
      return;
    }
    if (e.button !== 0) return;
    if (userArrows.length || userCircles.length) { setUserArrows([]); setUserCircles([]); }
    const sel = selRef.current;
    if (sel && sel !== sq && (legal.get(sel) ?? []).some((m) => m.to === sq)) {
      attempt(sel, sq, false);
      return;
    }
    if (canMove(sq)) {
      lastPos.current = [e.clientX, e.clientY];
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      setDrag({ from: sq, pointerId: e.pointerId, wasSelected: sel === sq, x: e.clientX, y: e.clientY, moved: false, mouse: e.pointerType === 'mouse' });
      setSelected(sq);
      setHover(sq);
    } else {
      setSelected(null);
    }
  };

  const lifted = !!drag && (drag.mouse || drag.moved);
  useLayoutEffect(() => {
    if (drag) moveGhost(lastPos.current[0], lastPos.current[1]);
  }, [drag?.pointerId, drag?.from, lifted]); // eslint-disable-line

  const onPointerMove = (e: React.PointerEvent) => {
    if (drawing) {
      const sq = squareAt(e.clientX, e.clientY);
      if (sq && sq !== drawing.to) setDrawing({ ...drawing, to: sq });
      return;
    }
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    lastPos.current = [e.clientX, e.clientY];
    moveGhost(e.clientX, e.clientY);
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) setDrag({ ...drag, moved: true });
    const sq = squareAt(e.clientX, e.clientY);
    if (sq !== hover) setHover(sq);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (drawing) {
      const d = drawing;
      setDrawing(null);
      if (d.from === d.to) {
        setUserCircles((c) => (c.includes(d.from) ? c.filter((x) => x !== d.from) : [...c, d.from]));
      } else {
        setUserArrows((a) => {
          const exists = a.find((x) => x.from === d.from && x.to === d.to);
          return exists ? a.filter((x) => x !== exists) : [...a, { from: d.from, to: d.to, color: d.color }];
        });
      }
      return;
    }
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    setDrag(null);
    setHover(null);
    const sq = squareAt(e.clientX, e.clientY);
    if (sq && sq !== d.from) {
      if (!attempt(d.from, sq, true)) setSelected(null);
    } else if (sq === d.from && d.wasSelected && !d.moved) {
      setSelected(null);
    }
  };

  const onPointerCancel = () => { setDrag(null); setHover(null); setDrawing(null); };

  const choosePromo = (piece: string) => {
    if (!promo) return;
    onMove?.(promo.from, promo.to, piece);
    setPromo(null);
    setSelected(null);
  };

  const sq = size / 8;
  const allArrows = [...arrows, ...userArrows, ...(drawing && drawing.from !== drawing.to ? [drawing] : [])];
  const hl = new Set<string>();
  if (lastMove) { hl.add(lastMove[0]); hl.add(lastMove[1]); }
  if (selected) hl.add(selected);

  const squares = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const f = flip ? 7 - x : x;
      const r = flip ? y : 7 - y;
      const name = sqName(f, r);
      const light = (f + r) % 2 === 1;
      const target = targets.get(name);
      const occupied = !!chess.get(name as Square);
      const cls = ['sq'];
      if (hl.has(name)) cls.push('hl');
      if (userCircles.includes(name)) cls.push('marked');
      if (hint.includes(name)) cls.push('hint');
      if (drag && hover === name && lifted) cls.push('hover');
      squares.push(
        <div key={name} className={cls.join(' ')} style={{ background: light ? theme.light : theme.dark }}>
          {checkSq === name && <div className="check" />}
          {settings.legal && target && <div className={occupied || target.flags.includes('e') ? 'cap' : 'dot'} />}
          {settings.coords && x === 0 && <span className="coord rank" style={{ color: light ? theme.dark : theme.light }}>{r + 1}</span>}
          {settings.coords && y === 7 && <span className="coord file" style={{ color: light ? theme.dark : theme.light }}>{FILES[f]}</span>}
        </div>,
      );
    }
  }

  return (
    <div
      ref={ref}
      className={'board' + (className ? ' ' + className : '') + (drag ? ' dragging' : '')}
      style={{ ['--sq' as string]: `${sq}px`, ['--anim' as string]: `${animMs}ms` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onContextMenu={(e) => e.preventDefault()}
      role="application"
      aria-label="Chess board"
    >
      <div className="squares">{squares}</div>
      <div className="pieces">
        {pieces.map((p) => {
          const [x, y] = toXY(p.sq);
          const isDragged = lifted && drag?.from === p.sq;
          return (
            <div
              key={p.id}
              className={'piece' + (fresh.has(p.id) ? ' appear' : '') + (isDragged ? ' lifted' : '')}
              style={{
                transform: `translate(${x * 100}%, ${y * 100}%)`,
                backgroundImage: `url(${pieceUrl(settings.pieces, p.p[0], p.p[1])})`,
                transition: p.id === noAnim || animMs === 0 ? 'none' : undefined,
              }}
            />
          );
        })}
      </div>
      {marks.map((m) => {
        const [x, y] = toXY(m.square);
        return (
          <div key={m.square + m.kind} className={'mark mark-' + m.kind} style={{ left: `${(x + 1) * 12.5}%`, top: `${y * 12.5}%` }}>
            <MarkIcon kind={m.kind} />
          </div>
        );
      })}
      {allArrows.length > 0 && <Arrows arrows={allArrows} flip={flip} />}
      {drag && lifted && (
        <div ref={ghostRef} className="ghost" style={{ backgroundImage: `url(${pieceUrl(settings.pieces, chess.get(drag.from as Square)!.color, chess.get(drag.from as Square)!.type)})` }} />
      )}
      {promo && (
        <Promotion promo={promo} flip={flip} set={settings.pieces} onPick={choosePromo} onCancel={() => setPromo(null)} />
      )}
    </div>
  );
}

function MarkIcon({ kind }: { kind: Mark['kind'] }) {
  switch (kind) {
    case 'correct':
      return <svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case 'wrong':
      return <svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" /></svg>;
    case 'book':
      return <svg viewBox="0 0 24 24"><path d="M5 5.5C7.5 4.5 10 4.8 12 6.5c2-1.7 4.5-2 7-1v12.5c-2.5-1-5-.7-7 1-2-1.7-4.5-2-7-1z" fill="#fff" /><path d="M12 6.5v12" stroke="#a88865" strokeWidth="1.4" /></svg>;
    case 'best':
      return <svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.8l6-.7z" fill="#fff" /></svg>;
    default:
      return <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="#fff" /></svg>;
  }
}

function Arrows({ arrows, flip }: { arrows: Arrow[]; flip: boolean }) {
  const c = (s: string) => {
    const [f, r] = sqFR(s);
    const x = flip ? 7 - f : f;
    const y = flip ? r : 7 - r;
    return [x * 12.5 + 6.25, y * 12.5 + 6.25];
  };
  return (
    <svg className="arrows" viewBox="0 0 100 100">
      {arrows.map((a, i) => {
        const [x1, y1] = c(a.from);
        const [x2, y2] = c(a.to);
        const color = a.color ?? ARROW.user;
        const [f1, r1] = sqFR(a.from);
        const [f2, r2] = sqFR(a.to);
        const df = Math.abs(f2 - f1), dr = Math.abs(r2 - r1);
        const knight = (df === 1 && dr === 2) || (df === 2 && dr === 1);
        const head = 4.4, w = 2.3;
        const pts: [number, number][] = [[x1, y1]];
        if (knight) {
          // long leg first, then the short one (like on a real board)
          if (dr === 2) pts.push([x1, y2]); else pts.push([x2, y1]);
        }
        pts.push([x2, y2]);
        // shorten the shaft so the head sits nicely
        const [px, py] = pts[pts.length - 2];
        const len = Math.hypot(x2 - px, y2 - py);
        const ux = (x2 - px) / len, uy = (y2 - py) / len;
        const tipX = x2 - ux * 1.2, tipY = y2 - uy * 1.2;
        const baseX = tipX - ux * head, baseY = tipY - uy * head;
        const startShift = knight ? 0 : 3.2;
        const sx = pts[0][0] + (pts[1][0] - pts[0][0]) / (Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) || 1) * startShift;
        const sy = pts[0][1] + (pts[1][1] - pts[0][1]) / (Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) || 1) * startShift;
        const shaft = [[sx, sy], ...pts.slice(1, -1), [baseX + ux * 0.3, baseY + uy * 0.3]];
        const nx = -uy, ny = ux;
        return (
          <g key={i} opacity={a.opacity ?? 1}>
            <polyline points={shaft.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={w} strokeLinejoin="miter" strokeLinecap={knight ? 'square' : 'butt'} />
            <polygon points={`${tipX},${tipY} ${baseX + nx * head * 0.62},${baseY + ny * head * 0.62} ${baseX - nx * head * 0.62},${baseY - ny * head * 0.62}`} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

function Promotion({ promo, flip, set, onPick, onCancel }: { promo: { to: string; color: Color }; flip: boolean; set: string; onPick: (p: string) => void; onCancel: () => void }) {
  const [f, r] = sqFR(promo.to);
  const x = flip ? 7 - f : f;
  const top = (flip ? r : 7 - r) === 0;
  const opts = ['q', 'n', 'r', 'b'];
  return (
    <div className="promo-wrap" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onCancel(); }}>
      <div className={'promo ' + (top ? 'from-top' : 'from-bottom')} style={{ left: `${x * 12.5}%` }}>
        {(top ? opts : [...opts].reverse()).map((p) => (
          <button key={p} className="promo-opt" onPointerDown={(e) => { e.stopPropagation(); onPick(p); }} style={{ backgroundImage: `url(${pieceUrl(set, promo.color, p)})` }} aria-label={'Promote to ' + p} />
        ))}
        <button className="promo-x" onPointerDown={(e) => { e.stopPropagation(); onCancel(); }} aria-label="Cancel">×</button>
      </div>
    </div>
  );
}

export const Board = memo(BoardImpl);
