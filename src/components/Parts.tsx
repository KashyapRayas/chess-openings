import { memo, useEffect, useRef } from 'react';
import { THEMES, pieceUrl } from './Board';
import type { PvLine } from '../lib/engine';
import { formatEval } from '../lib/engine';
import type { Settings } from '../lib/storage';
import type { MoveIdea } from '../lib/commentary';
import { IconBook, IconHint } from './Icons';

/* ---------- static thumbnail board ---------- */
export const MiniBoard = memo(function MiniBoard({ fen, settings, flip = false, lastMove }: { fen: string; settings: Settings; flip?: boolean; lastMove?: string }) {
  const theme = THEMES[settings.theme] ?? THEMES.green;
  const rows = fen.split(' ')[0].split('/');
  const cells: JSX.Element[] = [];
  const pieces: JSX.Element[] = [];
  const lm = lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const f = flip ? 7 - x : x, r = flip ? y : 7 - y;
      const name = 'abcdefgh'[f] + (r + 1);
      cells.push(<rect key={'s' + x + y} x={x} y={y} width="1" height="1" fill={(f + r) % 2 ? theme.light : theme.dark} />);
      if (lm.includes(name)) cells.push(<rect key={'h' + x + y} x={x} y={y} width="1" height="1" fill="rgba(255,255,51,0.5)" />);
    }
  }
  rows.forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const r = 7 - i;
      const x = flip ? 7 - f : f, y = flip ? r : 7 - r;
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      pieces.push(<image key={'p' + f + r} href={pieceUrl(settings.pieces, color, ch)} x={x} y={y} width="1" height="1" />);
      f++;
    }
  });
  return (
    <svg className="mini-board" viewBox="0 0 8 8" shapeRendering="crispEdges">
      {cells}
      <g shapeRendering="auto">{pieces}</g>
    </svg>
  );
});

/* ---------- evaluation bar ---------- */
export function EvalBar({ line, flip }: { line?: PvLine; flip: boolean }) {
  let pct = 50;
  if (line) {
    if (line.mate !== undefined) pct = line.mate > 0 ? 100 : 0;
    else pct = 50 + 50 * (2 / (1 + Math.exp(-0.0042 * (line.cp ?? 0))) - 1);
  }
  pct = Math.max(3, Math.min(97, pct));
  const whiteBetter = pct >= 50;
  const label = line ? formatEval(line).replace('+', '') : '0.0';
  return (
    <div className={'eval-bar' + (flip ? ' flipped' : '')} aria-label={'Evaluation ' + label}>
      <div className="eval-white" style={{ height: pct + '%' }} />
      <span className={'eval-label ' + (whiteBetter !== flip ? 'bottom ' : 'top ') + (whiteBetter ? 'dark' : 'light')}>{label.replace(/^-/, '')}</span>
    </div>
  );
}

/* ---------- player strips with captured material ---------- */
const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
export function material(fen: string) {
  const counts: Record<string, number> = {};
  for (const ch of fen.split(' ')[0]) if (/[a-zA-Z]/.test(ch)) counts[ch] = (counts[ch] ?? 0) + 1;
  const missing = (color: 'w' | 'b') => {
    const out: string[] = [];
    for (const t of ['p', 'n', 'b', 'r', 'q']) {
      const ch = color === 'w' ? t.toUpperCase() : t;
      const n = Math.max(0, START[t] - (counts[ch] ?? 0));
      for (let i = 0; i < n; i++) out.push(t);
    }
    return out;
  };
  let w = 0, b = 0;
  for (const [ch, n] of Object.entries(counts)) {
    if (ch === ch.toUpperCase()) w += VALUES[ch.toLowerCase()] * n; else b += VALUES[ch] * n;
  }
  return { capturedByWhite: missing('b'), capturedByBlack: missing('w'), diff: w - b };
}

export function PlayerStrip({ color, name, fen, settings, toMove, extra }: { color: 'w' | 'b'; name: string; fen: string; settings: Settings; toMove: boolean; extra?: React.ReactNode }) {
  const m = material(fen);
  const caps = color === 'w' ? m.capturedByWhite : m.capturedByBlack;
  const adv = color === 'w' ? m.diff : -m.diff;
  const capColor = color === 'w' ? 'b' : 'w';
  return (
    <div className="player-strip">
      <div className={'avatar ' + (color === 'w' ? 'avatar-w' : 'avatar-b')}>
        <img src={pieceUrl(settings.pieces, color, 'p')} alt="" draggable={false} />
      </div>
      <div className="player-info">
        <div className="player-name">{name}{toMove && <span className="to-move" title="To move" />}</div>
        <div className="captured">
          {caps.map((t, i) => (
            <img key={i} src={pieceUrl(settings.pieces, capColor, t)} alt="" className={i > 0 && caps[i - 1] !== t ? 'gap' : ''} draggable={false} />
          ))}
          {adv > 0 && <span className="adv">+{adv}</span>}
        </div>
      </div>
      {extra}
    </div>
  );
}

/* ---------- move list (chess.com-style rows) ---------- */
export interface PlyView { san: string; book?: boolean; theory?: boolean; engine?: boolean }
export function MoveList({ plies, cursor, onGoto, startPly = 0, future = true, empty = 'Make a move on the board or pick a book move.' }: { plies: PlyView[]; cursor: number; onGoto: (i: number) => void; startPly?: number; future?: boolean; empty?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const el = box.querySelector('.mv.current') as HTMLElement | null;
    const horizontal = getComputedStyle(box).display === 'flex';
    if (!el) { box.scrollTo({ top: 0, left: 0 }); return; }
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (horizontal) {
      if (r.left < b.left + 20 || r.right > b.right - 20) box.scrollTo({ left: box.scrollLeft + (r.left - b.left) - b.width / 2 + r.width / 2, behavior: 'smooth' });
    } else if (r.top < b.top || r.bottom > b.bottom - 8) {
      box.scrollTo({ top: box.scrollTop + (r.top - b.top) - b.height / 2, behavior: 'smooth' });
    }
  }, [cursor]);
  const rows: JSX.Element[] = [];
  const offset = startPly % 2;
  const total = plies.length + offset;
  for (let i = 0; i < total; i += 2) {
    const n = Math.floor((startPly - offset + i) / 2) + 1;
    const cell = (j: number) => {
      const idx = j - offset;
      if (idx < 0) return <span className="mv empty">…</span>;
      const p = plies[idx];
      if (!p) return <span className="mv empty" />;
      const cls = ['mv'];
      if (idx + 1 === cursor) cls.push('current');
      if (idx + 1 > cursor) { if (!future) return <span className="mv empty" />; cls.push('future'); }
      return (
        <button className={cls.join(' ')} onClick={() => onGoto(idx + 1)}>
          <Figurine san={p.san} />
          {p.book && (p.engine
            ? <span className="book-dot engine" title="Engine line (too few master games)" />
            : p.theory
            ? <span className="book-dot theory" title="Master theory (beyond the named line)" />
            : <span className="book-dot" title="Named book move"><IconBook size={11} /></span>)}
        </button>
      );
    };
    rows.push(
      <div className="mv-row" key={i}>
        <span className="mv-num">{n}.</span>
        {cell(i)}
        {cell(i + 1)}
      </div>,
    );
  }
  return (
    <div className="move-list" ref={ref}>
      {rows.length ? rows : <div className="muted small pad">{empty}</div>}
    </div>
  );
}

export function Figurine({ san }: { san: string }) {
  const c = san[0];
  if ('KQRBN'.includes(c)) return <span className="san"><img className="fig" src={pieceUrl('cburnett', 'w', c)} alt={c} draggable={false} />{san.slice(1)}</span>;
  return <span className="san">{san}</span>;
}

/* ---------- move ideas ---------- */
export interface IdeaItem {
  ply: number;
  san: string;
  idea: MoveIdea;
  kind?: 'book' | 'theory' | 'engine';
}

const ideaMoveNum = (ply: number) => (ply % 2 === 0 ? `${ply / 2 + 1}.` : `${Math.floor(ply / 2) + 1}…`);

/** One move, explained in plain language. */
export function MoveIdeaCard({ item, heading = 'Move idea' }: { item: IdeaItem; heading?: string }) {
  return (
    <div className="move-idea-card">
      <div className="mi-head"><IconHint size={15} /><span>{heading}</span></div>
      <div className="mi-move">
        <span className="mi-num">{ideaMoveNum(item.ply)}</span>
        <Figurine san={item.san} />
        <span className="mi-title">{item.idea.title}</span>
      </div>
      <p className="mi-text">{item.idea.text}</p>
      {item.idea.tags.length > 0 && (
        <div className="mi-tags">{item.idea.tags.map((t) => <span key={t} className="mi-tag">{t}</span>)}</div>
      )}
    </div>
  );
}

/** A compact, scrollable list of every move's idea in a line. */
export function MoveIdeaList({ items, current, empty }: { items: IdeaItem[]; current?: number; empty?: string }) {
  if (!items.length) return empty ? <div className="muted small pad">{empty}</div> : null;
  return (
    <ol className="idea-list">
      {items.map((item, i) => (
        <li key={i} className={item.ply === current ? 'current' : ''}>
          <span className="il-move"><span className="il-num">{ideaMoveNum(item.ply)}</span><Figurine san={item.san} /></span>
          <span className="il-body">
            <span className="il-title">
              {item.idea.title}
              {item.kind && <span className={'il-kind ' + item.kind}>{item.kind === 'book' ? 'book' : item.kind === 'theory' ? 'masters' : 'engine'}</span>}
            </span>
            <span className="il-text">{item.idea.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- small UI bits ---------- */
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button className={'toggle' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span className="knob" />
    </button>
  );
}

export function Spinner() {
  return <div className="spinner" aria-label="Loading" />;
}

export function EcoTag({ eco }: { eco: string }) {
  return <span className="eco">{eco}</span>;
}

/* ---------- white / draw / black score bar ---------- */
export function ScoreBar({ white, draw, games, compact }: { white: number; draw: number; games?: number; compact?: boolean }) {
  const black = Math.max(0, 100 - white - draw);
  return (
    <div className={'score-bar' + (compact ? ' compact' : '')} title={`White ${white}% · Draw ${draw}% · Black ${black}%${games ? ` · ${games.toLocaleString()} games` : ''}`}>
      <i className="sb-w" style={{ width: white + '%' }}>{!compact && white >= 14 ? white + '%' : ''}</i>
      <i className="sb-d" style={{ width: draw + '%' }}>{!compact && draw >= 14 ? draw + '%' : ''}</i>
      <i className="sb-b" style={{ width: black + '%' }}>{!compact && black >= 14 ? black + '%' : ''}</i>
    </div>
  );
}

export function SectionHead({ title, meta, action }: { title: string; meta?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="section-head">
      <div className="sh-text">
        <span className="sh-title">{title}</span>
        {meta && <span className="sh-meta">{meta}</span>}
      </div>
      {action}
    </div>
  );
}

export const fmtGames = (n: number) => (n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
