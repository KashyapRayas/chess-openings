import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useApp } from '../App';
import { Board, ARROW, type Arrow, type Color, type Mark } from '../components/Board';
import { EvalBar, MoveList, PlayerStrip, Toggle, EcoTag, Figurine } from '../components/Parts';
import {
  IconFlip, IconFirst, IconPrev, IconNext, IconLast, IconPlay, IconPause, IconStar, IconShuffle,
  IconPractice, IconEngine, IconBook, IconTree, IconRobot, IconShare, IconChevron, IconReset,
} from '../components/Icons';
import { useGame, type Ply } from '../lib/game';
import { engine, useAnalysis, formatEval, type PvLine } from '../lib/engine';
import { href } from '../lib/router';
import { useFavorites } from '../lib/storage';
import { play } from '../lib/sound';
import type { Book, Line } from '../lib/book';

type Tab = 'book' | 'tree' | 'engine';
const SPEEDS = [{ ms: 450, label: 'Fast' }, { ms: 900, label: 'Normal' }, { ms: 1600, label: 'Slow' }];

export function stripFamily(name: string, family?: string) {
  if (family && name.startsWith(family + ':')) return name.slice(family.length + 1).trim();
  return name;
}
export function splitName(name: string) {
  const i = name.indexOf(':');
  return i === -1 ? { family: name, variation: '' } : { family: name.slice(0, i), variation: name.slice(i + 1).trim() };
}

export function Explorer({ query }: { query: URLSearchParams }) {
  const { book, settings, setSettings } = useApp();
  const game = useGame();
  const [orientation, setOrientation] = useState<Color>('w');
  const [tab, setTab] = useState<Tab>('book');
  const [autoplay, setAutoplay] = useState(false);
  const [speed, setSpeed] = useState(900);
  const [hoverUci, setHoverUci] = useState<string | null>(null);
  const [spar, setSpar] = useState<Color | null>(null); // user's colour when sparring
  const [toast, setToast] = useState('');
  const [favs, setFavs] = useFavorites();
  const written = useRef('');

  // ---- route -> state
  const qMoves = query.get('moves');
  const qLine = query.get('line');
  const qNode = query.get('node');
  const qPly = query.get('ply');
  const qAuto = query.get('auto');
  const qColor = query.get('color');
  const qSpar = query.get('spar');
  useEffect(() => {
    let sans: string[] | null = null;
    let cur: number | undefined;
    if (qLine !== null && book.lines[Number(qLine)]) {
      sans = book.sans(book.lines[Number(qLine)].node);
      cur = qAuto ? 0 : sans.length;
    } else if (qNode !== null && Number(qNode) < book.san.length) {
      sans = book.sans(Number(qNode));
      cur = qAuto ? 0 : sans.length;
    } else if (qMoves !== null) {
      sans = qMoves ? qMoves.split('.') : [];
      cur = qPly !== null ? Number(qPly) : undefined;
    }
    if (sans) {
      const enc = sans.join('.') + '|' + (cur ?? sans.length);
      if (enc !== written.current) {
        game.load(sans, cur);
        written.current = enc;
      }
    }
    if (qColor === 'w' || qColor === 'b') setOrientation(qColor);
    setAutoplay(!!qAuto);
    if (qSpar === 'w' || qSpar === 'b') { setSpar(qSpar); setOrientation(qSpar); } else setSpar(null);
  }, [qMoves, qLine, qNode, qPly, qAuto, qColor, qSpar]); // eslint-disable-line

  // ---- state -> route (replace, so back button leaves the explorer)
  useEffect(() => {
    const moves = game.plies.map((p) => p.san).join('.');
    written.current = moves + '|' + game.cursor;
    const h = href('explore', { moves, ply: game.cursor === game.plies.length ? undefined : game.cursor });
    if (location.hash !== h) history.replaceState(null, '', h);
  }, [game.plies, game.cursor]);

  const curKey = game.keys[game.keys.length - 1];
  const opening = useMemo(() => book.classify(game.keys).line, [book, game.keys]);
  const conts = useMemo(() => book.continuations(curKey), [book, curKey]);
  const inBook = book.byKey.has(curKey);
  const node = useMemo(() => book.nodeForKey(curKey), [book, curKey]);
  const bookPlies = useMemo(() => game.plies.map((p) => ({ san: p.san, book: book.byKey.has(p.key) })), [book, game.plies]);
  const lastBookPly = useMemo(() => {
    for (let i = game.cursor; i >= 0; i--) if (i === 0 || bookPlies[i - 1]?.book) return i;
    return 0;
  }, [bookPlies, game.cursor]);
  const chess = useMemo(() => new Chess(game.fen), [game.fen]);
  const turn = chess.turn();
  const lines = useAnalysis(game.fen, settings.engine, 3, 18);

  // ---- autoplay (sequencer)
  useEffect(() => {
    if (!autoplay) return;
    if (game.cursor >= game.plies.length) { setAutoplay(false); return; }
    const t = setTimeout(() => game.goto(game.cursor + 1), game.cursor === 0 ? 350 : speed);
    return () => clearTimeout(t);
  }, [autoplay, game.cursor, game.plies.length, speed]); // eslint-disable-line

  // ---- sparring: opponent plays book moves, then Stockfish
  useEffect(() => {
    if (!spar || turn === spar || chess.isGameOver() || game.cursor !== game.plies.length) return;
    let cancelled = false;
    const fenAt = game.fen;
    const t = setTimeout(async () => {
      let mv: string | { from: string; to: string; promotion?: string } | null = null;
      if (conts.length) {
        const total = conts.reduce((a, c) => a + c.count, 0);
        let r = Math.random() * total;
        for (const c of conts) { r -= c.count; if (r <= 0) { mv = c.san; break; } }
        mv = mv ?? conts[0].san;
      } else {
        const u = await engine.bestMove(fenAt, 600);
        if (u && u !== '(none)') mv = { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] };
      }
      if (!cancelled && mv && game.stateRef.current && game.fen === fenAt) game.move(mv);
    }, conts.length ? 380 : 120);
    return () => { cancelled = true; clearTimeout(t); };
  }, [spar, turn, game.fen, game.cursor, game.plies.length]); // eslint-disable-line

  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    setAutoplay(false);
    const p = game.move({ from, to, promotion });
    return !!p;
  }, [game.move]); // eslint-disable-line

  const playSan = (san: string) => { setAutoplay(false); setHoverUci(null); game.move(san); };

  // ---- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.modal-back')) return;
      if (t instanceof Element && t.closest('input,textarea,select,[contenteditable]')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); setAutoplay(false); game.goto(game.stateRef.current.cursor - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setAutoplay(false); game.goto(game.stateRef.current.cursor + 1); }
      else if (e.key === 'ArrowUp' || e.key === 'Home') { e.preventDefault(); setAutoplay(false); game.goto(0); }
      else if (e.key === 'ArrowDown' || e.key === 'End') { e.preventDefault(); setAutoplay(false); game.goto(game.stateRef.current.plies.length); }
      else if (e.key === 'f') setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line

  const togglePlay = () => {
    if (autoplay) { setAutoplay(false); return; }
    if (game.cursor >= game.plies.length) {
      if (!game.plies.length) return;
      game.goto(0, false);
    }
    setAutoplay(true);
  };

  const randomLine = () => {
    const start = node ?? 0;
    const ids = book.linesUnder(start).filter((id) => book.lines[id].node !== start);
    if (!ids.length) { flash('No deeper book lines from here'); return; }
    const l = book.lines[ids[Math.floor(Math.random() * ids.length)]];
    const sans = [...game.plies.slice(0, game.cursor).map((p) => p.san), ...book.sans(l.node).slice(book.depth[start])];
    game.load(sans, game.cursor);
    setAutoplay(true);
    flash(l.name);
  };

  const flash = (msg: string) => {
    setToast(msg);
    window.clearTimeout((flash as unknown as { t: number }).t);
    (flash as unknown as { t: number }).t = window.setTimeout(() => setToast(''), 2400);
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      flash('Link copied');
    } catch { flash('Copy the address bar to share'); }
  };

  const startSpar = () => {
    if (spar) { setSpar(null); return; }
    setSpar(turn);
    setOrientation(turn);
    play('notify');
    flash(`Sparring as ${turn === 'w' ? 'White' : 'Black'}: book moves first, then Stockfish`);
  };

  // ---- arrows / marks
  const arrows: Arrow[] = [];
  if (hoverUci) arrows.push({ from: hoverUci.slice(0, 2), to: hoverUci.slice(2, 4), color: ARROW.book });
  if (settings.engine && settings.arrows && lines[0]?.uci[0] && !hoverUci) arrows.push({ from: lines[0].uci[0].slice(0, 2), to: lines[0].uci[0].slice(2, 4), color: ARROW.blue, opacity: 0.85 });
  const marks: Mark[] = [];
  const last: Ply | undefined = game.plies[game.cursor - 1];
  if (last && bookPlies[game.cursor - 1]?.book) marks.push({ square: last.to, kind: 'book' });

  const isFav = opening ? favs.includes(opening.id) : false;
  const toggleFav = () => {
    if (!opening) return;
    setFavs((f) => (f.includes(opening.id) ? f.filter((x) => x !== opening.id) : [...f, opening.id]));
    flash(isFav ? 'Removed from favourites' : 'Added to favourites');
  };
  const { family, variation } = opening ? splitName(opening.name) : { family: game.cursor ? 'Unnamed position' : 'Starting position', variation: '' };
  const practiceNode = node ?? (opening ? opening.node : 0);
  const topColor: Color = orientation === 'w' ? 'b' : 'w';

  return (
    <div className="explorer layout-board">
      <section className="board-col">
        <PlayerStrip color={topColor} name={topColor === 'w' ? 'White' : 'Black'} fen={game.fen} settings={settings} toMove={turn === topColor} extra={spar && spar !== topColor ? <span className="chip chip-bot"><IconRobot size={14} /> Sparring</span> : undefined} />
        <div className="board-row">
          {settings.engine && <EvalBar line={lines[0]} flip={orientation === 'b'} />}
          <div className="board-wrap">
            <Board
              fen={game.fen}
              orientation={orientation}
              settings={settings}
              lastMove={game.lastMove}
              onMove={onMove}
              movable={spar ?? 'both'}
              arrows={arrows}
              marks={marks}
            />
            {toast && <div className="toast" key={toast}>{toast}</div>}
          </div>
        </div>
        <PlayerStrip color={orientation} name={orientation === 'w' ? 'White' : 'Black'} fen={game.fen} settings={settings} toMove={turn === orientation} extra={spar === orientation ? <span className="chip">You</span> : undefined} />
      </section>

      <aside className="panel">
        <header className="panel-head">
          <div className="opening-title">
            <div className="opening-eco">{opening ? <EcoTag eco={opening.eco} /> : <span className="eco muted-eco">—</span>}{!inBook && game.cursor > 0 && <span className="chip chip-warn">Out of book</span>}</div>
            <h1 className="opening-family" title={opening?.name}>{family}</h1>
            {variation && <div className="opening-variation">{variation}</div>}
          </div>
          <div className="head-actions">
            <button className={'icon-btn' + (isFav ? ' fav' : '')} onClick={toggleFav} disabled={!opening} title="Favourite" aria-label="Favourite"><IconStar filled={isFav} /></button>
            <button className="icon-btn" onClick={share} title="Copy link" aria-label="Copy link"><IconShare /></button>
            <a className="btn btn-green btn-sm" href={href('practice', { node: practiceNode, color: orientation })}><IconPractice size={16} /> Practice</a>
          </div>
        </header>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'book'} className={tab === 'book' ? 'active' : ''} onClick={() => setTab('book')}><IconBook size={16} /> Book</button>
          <button role="tab" aria-selected={tab === 'tree'} className={tab === 'tree' ? 'active' : ''} onClick={() => setTab('tree')}><IconTree size={16} /> Variations</button>
          <button role="tab" aria-selected={tab === 'engine'} className={tab === 'engine' ? 'active' : ''} onClick={() => setTab('engine')}><IconEngine size={16} /> Engine{settings.engine && lines[0] && <span className="tab-eval">{formatEval(lines[0])}</span>}</button>
        </div>

        <div className="tab-body">
          {tab === 'book' && (
            <BookMoves
              book={book} conts={conts} ply={game.cursor} family={opening?.family} inBook={inBook} nextSan={game.plies[game.cursor]?.san}
              onPlay={playSan} onHover={setHoverUci} onRandom={randomLine}
              onBackToBook={() => game.goto(lastBookPly)} lastBookPly={lastBookPly}
              onEngine={() => { setSettings((s) => ({ ...s, engine: true })); setTab('engine'); }}
              onSpar={startSpar} spar={!!spar} engineOn={settings.engine}
            />
          )}
          {tab === 'tree' && <VariationTree book={book} node={node} currentPlies={game.plies.slice(0, game.cursor)} onPick={(n) => { setAutoplay(false); game.load(book.sans(n)); }} onSequence={(n) => { game.load(book.sans(n), 0); setAutoplay(true); }} />}
          {tab === 'engine' && (
            <EnginePanel
              on={settings.engine} setOn={(v) => setSettings((s) => ({ ...s, engine: v }))}
              lines={lines} fen={game.fen} ply={game.cursor} gameOver={chess.isGameOver()}
              onPlayPv={(uci) => { setAutoplay(false); for (const u of uci) game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }, false); play('move'); }}
            />
          )}
        </div>

        <div className="moves-block">
          <div className="moves-head">
            <span>Moves</span>
            {game.plies.length > 0 && <span className="muted small">{game.cursor}/{game.plies.length}</span>}
            <div className="grow" />
            {game.plies.length > 0 && (
              <button className="link-btn" onClick={() => { setAutoplay(false); setSpar(null); game.load([]); }} title="Reset board"><IconReset size={14} /> Reset</button>
            )}
          </div>
          <MoveList plies={bookPlies} cursor={game.cursor} onGoto={(i) => { setAutoplay(false); game.goto(i); }} />
        </div>

        <div className="timeline">
          <input
            type="range" min={0} max={Math.max(1, game.plies.length)} value={game.cursor} disabled={!game.plies.length}
            onChange={(e) => { setAutoplay(false); game.goto(Number(e.target.value)); }}
            style={{ ['--pct' as string]: `${game.plies.length ? (game.cursor / game.plies.length) * 100 : 0}%` }}
            aria-label="Move timeline"
          />
        </div>

        <div className="controls">
          <button className="ctl" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} title="Flip board (F)" aria-label="Flip board"><IconFlip /></button>
          <button className={'ctl' + (spar ? ' ctl-on' : '')} onClick={startSpar} title="Spar: opponent replies with book moves, then Stockfish" aria-label="Spar"><IconRobot /></button>
          <div className="ctl-group">
            <button className="ctl" onClick={() => { setAutoplay(false); game.goto(0); }} disabled={game.cursor === 0} aria-label="First move"><IconFirst /></button>
            <button className="ctl" onClick={() => { setAutoplay(false); game.goto(game.cursor - 1); }} disabled={game.cursor === 0} aria-label="Previous move"><IconPrev /></button>
            <button className={'ctl ctl-play' + (autoplay ? ' ctl-on' : '')} onClick={togglePlay} disabled={!game.plies.length} aria-label={autoplay ? 'Pause' : 'Play through'}>{autoplay ? <IconPause /> : <IconPlay />}</button>
            <button className="ctl" onClick={() => { setAutoplay(false); game.goto(game.cursor + 1); }} disabled={game.cursor >= game.plies.length} aria-label="Next move"><IconNext /></button>
            <button className="ctl" onClick={() => { setAutoplay(false); game.goto(game.plies.length); }} disabled={game.cursor >= game.plies.length} aria-label="Last move"><IconLast /></button>
          </div>
          <button className="ctl ctl-speed" onClick={() => setSpeed((s) => SPEEDS[(SPEEDS.findIndex((x) => x.ms === s) + 1) % SPEEDS.length].ms)} title="Autoplay speed">
            {SPEEDS.find((s) => s.ms === speed)?.label}
          </button>
        </div>
      </aside>
    </div>
  );
}

/* ---------------- Book moves ---------------- */
function BookMoves({ book, conts, ply, family, inBook, nextSan, onPlay, onHover, onRandom, onBackToBook, lastBookPly, onEngine, onSpar, spar, engineOn }: {
  book: Book; conts: ReturnType<Book['continuations']>; ply: number; family?: string; inBook: boolean; nextSan?: string;
  onPlay: (san: string) => void; onHover: (u: string | null) => void; onRandom: () => void;
  onBackToBook: () => void; lastBookPly: number; onEngine: () => void; onSpar: () => void; spar: boolean; engineOn: boolean;
}) {
  const total = conts.reduce((a, c) => a + c.count, 0);
  const num = ply % 2 === 0 ? `${ply / 2 + 1}.` : `${Math.floor(ply / 2) + 1}...`;
  if (!conts.length) {
    return (
      <div className="empty-state">
        <div className="empty-icon"><IconBook size={28} /></div>
        <h3>{inBook ? 'End of the named theory' : 'Out of book'}</h3>
        <p className="muted">{inBook ? 'This is the deepest named line here. Keep going into the middlegame with the engine or spar against it.' : 'This position is not in the opening catalog.'}</p>
        <div className="row-gap">
          {!inBook && <button className="btn btn-dark" onClick={onBackToBook}><IconPrev size={16} /> Back to book (move {Math.ceil(lastBookPly / 2) || 0})</button>}
          {!engineOn && <button className="btn btn-dark" onClick={onEngine}><IconEngine size={16} /> Analyse with engine</button>}
          <button className="btn btn-dark" onClick={onSpar}><IconRobot size={16} /> {spar ? 'Stop sparring' : 'Spar from here'}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="book-moves" onMouseLeave={() => onHover(null)}>
      <div className="book-head">
        <span className="muted small">{conts.length} book {conts.length === 1 ? 'move' : 'moves'} · {total} {total === 1 ? 'line' : 'lines'}</span>
        <button className="link-btn" onClick={onRandom} title="Play a random line from here"><IconShuffle size={14} /> Random line</button>
      </div>
      {conts.map((c) => {
        const n = c.nodes[0];
        const named = book.linesAt[n].length ? book.lines[book.linesAt[n][0]] : null;
        const near = named ?? book.nearestBelow(n);
        const label = near ? stripFamily(near.name, family) : '';
        return (
          <button key={c.san} className={'book-row' + (c.san === nextSan ? ' next' : '')} onMouseEnter={() => onHover(c.uci)} onFocus={() => onHover(c.uci)} onBlur={() => onHover(null)} onClick={() => onPlay(c.san)}>
            <span className="book-move"><span className="muted">{num}</span><Figurine san={c.san} />{c.san === nextSan && <span className="next-tag" title="Next move in the loaded line">next</span>}</span>
            <span className={'book-name' + (named ? '' : ' leads')} title={near?.name}>{named ? label : label ? '→ ' + label : ''}</span>
            <span className="book-count">
              <span className="book-bar"><i style={{ width: `${Math.max(4, (c.count / total) * 100)}%` }} /></span>
              <span className="count-num">{c.count}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Variation tree ---------------- */
function VariationTree({ book, node, currentPlies, onPick, onSequence }: { book: Book; node: number | null; currentPlies: Ply[]; onPick: (n: number) => void; onSequence: (n: number) => void }) {
  const [anchor, setAnchor] = useState<number>(node ?? 0);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  useEffect(() => {
    if (node === null) return;
    if (!book.isDescendant(node, anchor)) setAnchor(node);
    // open the path from the anchor down to the current node
    setOpen((o) => {
      const n = new Set(o);
      for (let c = node; c !== anchor && c > 0; c = book.parent[c]) n.add(book.parent[c]);
      return n;
    });
  }, [node]); // eslint-disable-line
  if (node === null && anchor === 0 && currentPlies.length > 0) {
    return <div className="empty-state"><p className="muted">This position is not in the book, so there is no variation tree to show.</p></div>;
  }
  const toggle = (n: number) => setOpen((o) => { const s = new Set(o); if (s.has(n)) s.delete(n); else s.add(n); return s; });
  const anchorLine = book.nameAbove(anchor);
  return (
    <div className="tree">
      <div className="book-head">
        <span className="muted small">{book.below[anchor]} lines from {anchor === 0 ? 'the start' : anchorLine?.name ?? book.pgn(anchor)}</span>
        {anchor !== 0 && <button className="link-btn" onClick={() => setAnchor(0)}>Show all</button>}
      </div>
      <TreeChildren book={book} parent={anchor} depth={0} open={open} toggle={toggle} current={node} onPick={onPick} onSequence={onSequence} family={anchorLine?.family} />
    </div>
  );
}

function chainFrom(book: Book, n: number) {
  const nodes = [n];
  let c = n;
  while (book.children[c].length === 1 && !book.linesAt[c].length) { c = book.children[c][0]; nodes.push(c); }
  return nodes;
}

function TreeChildren({ book, parent, depth, open, toggle, current, onPick, onSequence, family }: {
  book: Book; parent: number; depth: number; open: Set<number>; toggle: (n: number) => void; current: number | null;
  onPick: (n: number) => void; onSequence: (n: number) => void; family?: string;
}) {
  const kids = book.children[parent];
  const [limit, setLimit] = useState(30);
  return (
    <ul className="tree-list" style={{ ['--depth' as string]: depth }}>
      {kids.slice(0, limit).map((k) => {
        const chain = chainFrom(book, k);
        const end = chain[chain.length - 1];
        const line: Line | null = book.linesAt[end].length ? book.lines[book.linesAt[end][0]] : null;
        const hasKids = book.children[end].length > 0;
        const isOpen = open.has(end);
        const startPly = book.depth[k] - 1;
        const onPath = current !== null && book.isDescendant(current, end);
        const isCur = current === end;
        return (
          <li key={k}>
            <div className={'tree-item' + (isCur ? ' current' : onPath ? ' on-path' : '')}>
              <button className={'tree-caret' + (isOpen ? ' open' : '')} onClick={() => hasKids && toggle(end)} disabled={!hasKids} aria-label={isOpen ? 'Collapse' : 'Expand'}>
                {hasKids && <IconChevron size={14} />}
              </button>
              <button className="tree-main" onClick={() => onPick(end)}>
                <span className="tree-moves">{chain.map((c, i) => {
                  const ply = startPly + i;
                  const num = ply % 2 === 0 ? `${ply / 2 + 1}.` : i === 0 ? `${Math.floor(ply / 2) + 1}...` : '';
                  return <span key={c}>{num && <span className="muted">{num}</span>}<Figurine san={book.san[c]} /> </span>;
                })}</span>
                {line && <span className="tree-name">{stripFamily(line.name, family)}</span>}
              </button>
              <span className="tree-count" title="Lines below">{book.below[end]}</span>
              <button className="tree-play" onClick={() => onSequence(end)} title="Play this line from the start" aria-label="Play this line"><IconPlay size={13} /></button>
            </div>
            {isOpen && hasKids && <TreeChildren book={book} parent={end} depth={depth + 1} open={open} toggle={toggle} current={current} onPick={onPick} onSequence={onSequence} family={line?.family ?? family} />}
          </li>
        );
      })}
      {kids.length > limit && <li><button className="link-btn tree-more" onClick={() => setLimit((l) => l + 50)}>Show {Math.min(50, kids.length - limit)} more…</button></li>}
    </ul>
  );
}

/* ---------------- Engine ---------------- */
function EnginePanel({ on, setOn, lines, fen, ply, gameOver, onPlayPv }: { on: boolean; setOn: (v: boolean) => void; lines: PvLine[]; fen: string; ply: number; gameOver: boolean; onPlayPv: (uci: string[]) => void }) {
  return (
    <div className="engine-panel">
      <div className="engine-head">
        <div>
          <div className="engine-name">Stockfish 19 <span className="muted">lite</span></div>
          <div className="muted small">{on ? (lines[0] ? `Depth ${lines[0].depth}` : engine.failed ? 'Engine failed to load' : gameOver ? 'Game over' : 'Thinking…') : 'Off'}</div>
        </div>
        <Toggle on={on} onChange={setOn} label="Engine" />
      </div>
      {!on && <p className="muted small pad">Turn on the engine to see the evaluation and best continuations. It runs locally in your browser and lets you take any line past the book into the middlegame.</p>}
      {on && lines.map((l) => (
        <div className="pv" key={l.multipv + fen}>
          <span className={'pv-eval ' + ((l.mate ?? l.cp ?? 0) >= 0 ? 'pos' : 'neg')}>{formatEval(l)}</span>
          <span className="pv-moves">
            {l.san.slice(0, 10).map((s, i) => {
              const p = ply + i;
              const num = p % 2 === 0 ? `${p / 2 + 1}.` : i === 0 ? `${Math.floor(p / 2) + 1}...` : '';
              return (
                <button key={i} className="pv-move" onClick={() => onPlayPv(l.uci.slice(0, i + 1))}>
                  {num && <span className="muted">{num}</span>}<Figurine san={s} />
                </button>
              );
            })}
          </span>
        </div>
      ))}
    </div>
  );
}
