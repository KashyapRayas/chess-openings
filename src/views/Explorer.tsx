import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useApp } from '../App';
import { Board, ARROW, type Arrow, type Color, type Mark } from '../components/Board';
import { EvalBar, MoveList, PlayerStrip, Toggle, EcoTag, Figurine, ScoreBar, SectionHead, fmtGames, MoveIdeaCard, MoveIdeaList, type IdeaItem } from '../components/Parts';
import { Menu } from '../components/Menu';
import {
  IconFlip, IconFirst, IconPrev, IconNext, IconLast, IconPlay, IconPause, IconStar, IconShuffle,
  IconPractice, IconEngine, IconBook, IconTree, IconRobot, IconShare, IconChevron, IconReset,
  IconMore, IconInfo, IconCopy, IconFlag, IconMoves, IconLibrary,
} from '../components/Icons';
import { useGame, START_FEN, type Ply } from '../lib/game';
import { engine, useAnalysis, formatEval, type PvLine } from '../lib/engine';
import { href } from '../lib/router';
import { useFavorites } from '../lib/storage';
import { play } from '../lib/sound';
import { explainMove } from '../lib/commentary';
import { CATEGORIES, formatSans, formatCp, type Book, type Continuation, type Line } from '../lib/book';
import { infoFor } from '../lib/descriptions';

type Tab = 'moves' | 'tree' | 'engine' | 'about';
const SPEEDS = [{ ms: 450, label: 'Fast' }, { ms: 900, label: 'Normal' }, { ms: 1600, label: 'Slow' }];

export function stripFamily(name: string, family?: string) {
  if (family && name.startsWith(family + ':')) return name.slice(family.length + 1).trim();
  return name;
}
export function splitName(name: string) {
  const i = name.indexOf(':');
  return i === -1 ? { family: name, variation: '' } : { family: name.slice(0, i), variation: name.slice(i + 1).trim() };
}
const moveNum = (ply: number) => (ply % 2 === 0 ? `${ply / 2 + 1}.` : `${Math.floor(ply / 2) + 1}…`);
const STOP_TEXT: Record<string, string> = {
  choice: 'Master play branches here — no single move dominates. From this point it comes down to the players’ own choices.',
  thin: 'Too few master games reach this position to call a main line. You are on your own from here.',
  cap: 'Master theory runs even deeper, but this is move 20 — the middlegame. The line stops here; spar or analyse to go further.',
};
const ENGINE_STOP_TEXT: Record<string, string> = {
  cap: 'Move 20 — the middlegame. Too few masters played this line, so these moves are Stockfish’s best play. The engine’s top options from here:',
  decided: 'Stockfish’s line has reached a clearly winning position for one side, so it stops here.',
  end: 'Stockfish’s line repeats moves here, so the game would be drawn by repetition.',
};

export function Explorer({ query }: { query: URLSearchParams }) {
  const { book, settings, setSettings } = useApp();
  const game = useGame();
  const [orientation, setOrientation] = useState<Color>('w');
  const [tab, setTab] = useState<Tab>('moves');
  const [autoplay, setAutoplay] = useState(false);
  const [speed, setSpeed] = useState(900);
  const [hoverUci, setHoverUci] = useState<string | null>(null);
  const [spar, setSpar] = useState<Color | null>(null); // user's colour when sparring
  const [toast, setToast] = useState('');
  const [favs, setFavs] = useFavorites();
  const written = useRef('');
  const toastTimer = useRef(0);

  // ---- route -> state
  const q = (k: string) => query.get(k);
  const [qMoves, qLine, qNode, qMain, qPly, qAuto, qColor, qSpar] = ['moves', 'line', 'node', 'main', 'ply', 'auto', 'color', 'spar'].map(q);
  useEffect(() => {
    let sans: string[] | null = null;
    let cur: number | undefined;
    if (qLine !== null && book.lines[Number(qLine)]) {
      const l = book.lines[Number(qLine)];
      sans = book.sans(l.drill); // the named line plus its theory (or main line) continuation
      cur = qAuto ? 0 : l.ply;
    } else if (qMain !== null && Number(qMain) < book.san.length) {
      sans = book.sans(book.mainPath(Number(qMain)));
      cur = qAuto ? 0 : book.depth[Number(qMain)];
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
  }, [qMoves, qLine, qNode, qMain, qPly, qAuto, qColor, qSpar]); // eslint-disable-line

  // ---- state -> route (replace, so the back button leaves the explorer)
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
  const inTheory = node !== null && book.isExt(node);
  const inEngine = node !== null && book.isEngine(node);
  const theoryDepth = useMemo(() => {
    if (node === null || !inTheory) return 0;
    let d = 0;
    for (let c = node; book.isExt(c); c = book.parent[c]) d++;
    return d;
  }, [book, node, inTheory]);
  const bookPlies = useMemo(() => game.plies.map((p) => {
    const nodes = book.byKey.get(p.key);
    return { san: p.san, book: !!nodes, theory: !!nodes && nodes.every((n) => book.isExt(n)), engine: !!nodes && nodes.every((n) => book.isEngine(n)) };
  }), [book, game.plies]);
  const lastBookPly = useMemo(() => {
    for (let i = game.cursor; i >= 0; i--) if (i === 0 || bookPlies[i - 1]?.book) return i;
    return 0;
  }, [bookPlies, game.cursor]);
  const chess = useMemo(() => new Chess(game.fen), [game.fen]);
  const turn = chess.turn();
  const lines = useAnalysis(game.fen, settings.engine, 3, 18);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);

  // ---- autoplay (sequencer)
  useEffect(() => {
    if (!autoplay) return;
    if (game.cursor >= game.plies.length) { setAutoplay(false); return; }
    const t = setTimeout(() => game.goto(game.cursor + 1), game.cursor === 0 ? 350 : speed);
    return () => clearTimeout(t);
  }, [autoplay, game.cursor, game.plies.length, speed]); // eslint-disable-line

  // ---- sparring: opponent plays book/theory moves, then Stockfish
  useEffect(() => {
    if (!spar || turn === spar || chess.isGameOver() || game.cursor !== game.plies.length) return;
    let cancelled = false;
    const fenAt = game.fen;
    const t = setTimeout(async () => {
      let mv: string | { from: string; to: string; promotion?: string } | null = null;
      if (conts.length) {
        const weight = (c: Continuation) => (c.games || 0) + c.count * 5 + 1;
        const total = conts.reduce((a, c) => a + weight(c), 0);
        let r = Math.random() * total;
        for (const c of conts) { r -= weight(c); if (r <= 0) { mv = c.san; break; } }
        mv = mv ?? conts[0].san;
      } else {
        const u = await engine.bestMove(fenAt, 600);
        if (u && u !== '(none)') mv = { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] };
      }
      if (!cancelled && mv) game.move(mv);
    }, conts.length ? 380 : 120);
    return () => { cancelled = true; clearTimeout(t); };
  }, [spar, turn, game.fen, game.cursor, game.plies.length]); // eslint-disable-line

  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    setAutoplay(false);
    return !!game.move({ from, to, promotion });
  }, [game.move]); // eslint-disable-line

  const playSan = (san: string) => { setAutoplay(false); setHoverUci(null); game.move(san); };
  const nav = (i: number) => { setAutoplay(false); game.goto(i); };
  const flip = () => setOrientation((o) => (o === 'w' ? 'b' : 'w'));
  const togglePlay = () => {
    if (autoplay) { setAutoplay(false); return; }
    if (game.cursor >= game.plies.length) {
      if (!game.plies.length) return;
      game.goto(0, false);
    }
    setAutoplay(true);
  };

  // ---- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.modal-back')) return;
      if (t instanceof Element && t.closest('input,textarea,select,[contenteditable]')) return;
      const c = game.stateRef.current;
      if (e.key === 'ArrowLeft') { e.preventDefault(); nav(c.cursor - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); nav(c.cursor + 1); }
      else if (e.key === 'ArrowUp' || e.key === 'Home') { e.preventDefault(); nav(0); }
      else if (e.key === 'ArrowDown' || e.key === 'End') { e.preventDefault(); nav(c.plies.length); }
      else if (e.key === 'f') flip();
      else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line

  const randomLine = () => {
    const start = node ?? 0;
    const ids = book.linesUnder(start).filter((id) => book.lines[id].end !== start);
    if (!ids.length) { flash('No deeper lines from here'); return; }
    const l = book.lines[ids[Math.floor(Math.random() * ids.length)]];
    const sans = [...game.plies.slice(0, game.cursor).map((p) => p.san), ...book.sans(l.end).slice(book.depth[start])];
    game.load(sans, game.cursor);
    setAutoplay(true);
    flash(l.name);
  };

  const copy = async (text: string, msg: string) => {
    try { await navigator.clipboard.writeText(text); flash(msg); } catch { flash('Copying is blocked in this browser'); }
  };
  const pgn = formatSans(game.plies.slice(0, game.cursor).map((p) => p.san));

  const toggleSpar = () => {
    if (spar) { setSpar(null); flash('Sparring off'); return; }
    setSpar(turn);
    setOrientation(turn);
    play('notify');
    flash(`You play ${turn === 'w' ? 'White' : 'Black'}: book and theory first, then Stockfish`);
  };
  const setEngine = (v: boolean) => setSettings((s) => ({ ...s, engine: v }));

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
  const { family, variation } = opening ? splitName(opening.name) : { family: game.cursor ? 'Unnamed position' : 'Starting position', variation: game.cursor ? '' : 'Pick a first move to begin' };
  const practiceNode = node ?? (opening ? opening.node : 0);
  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const category = opening ? CATEGORIES.find((c) => c.id === opening.category) : undefined;
  const famSlug = opening ? book.families.find((f) => f.name === opening.group)?.slug : undefined;

  const menu = (
    <Menu
      title="Board & line"
      trigger={(open, isOpen) => <button className={'icon-btn' + (isOpen ? ' active' : '')} onClick={open} aria-label="More actions" title="More actions"><IconMore /></button>}
      items={[
        { group: 'Board', label: 'Flip board', icon: <IconFlip size={18} />, hint: 'F', onSelect: flip },
        { group: 'Board', label: 'Engine analysis', icon: <IconEngine size={18} />, checked: settings.engine, onSelect: () => setEngine(!settings.engine) },
        { group: 'Board', label: spar ? 'Stop sparring' : 'Spar from here', icon: <IconRobot size={18} />, checked: !!spar, onSelect: toggleSpar },
        { group: 'Line', label: 'Copy link', icon: <IconShare size={18} />, onSelect: () => copy(location.href, 'Link copied') },
        { group: 'Line', label: 'Copy moves (PGN)', icon: <IconCopy size={18} />, onSelect: () => copy(pgn || '*', 'Moves copied') },
        ...(famSlug ? [{ group: 'Line', label: 'Open in Library', icon: <IconLibrary size={18} />, onSelect: () => { location.hash = href('library/' + famSlug).slice(1); } }] : []),
        { group: 'Line', label: 'Reset board', icon: <IconReset size={18} />, danger: true, onSelect: () => { setAutoplay(false); setSpar(null); game.load([]); } },
      ]}
    />
  );

  return (
    <div className="explorer layout-board">
      <section className="board-col">
        <PlayerStrip color={topColor} name={topColor === 'w' ? 'White' : 'Black'} fen={game.fen} settings={settings} toMove={turn === topColor} extra={spar && spar !== topColor ? <span className="chip chip-bot"><IconRobot size={13} /> Computer</span> : undefined} />
        <div className="board-row">
          {settings.engine && <EvalBar line={lines[0]} flip={orientation === 'b'} />}
          <div className="board-wrap">
            <Board fen={game.fen} orientation={orientation} settings={settings} lastMove={game.lastMove} onMove={onMove} movable={spar ?? 'both'} arrows={arrows} marks={marks} />
            {toast && <div className="toast" key={toast}>{toast}</div>}
          </div>
        </div>
        <PlayerStrip color={orientation} name={orientation === 'w' ? 'White' : 'Black'} fen={game.fen} settings={settings} toMove={turn === orientation} extra={spar === orientation ? <span className="chip">You</span> : undefined} />
      </section>

      <aside className="panel">
        {/* 1 · what is this position */}
        <header className="panel-head">
          <div className="opening-title">
            <div className="opening-meta">
              {opening ? <EcoTag eco={opening.eco} /> : <span className="eco muted-eco">ECO</span>}
              {category && <span className="meta-text">{category.name}</span>}
              {inTheory && (inEngine
                ? <span className="chip chip-engine" title="Beyond the named line: too few master games, so this follows Stockfish's best line">Engine +{theoryDepth}{node !== null && book.evalOf(node) !== null && <> · {formatCp(book.evalOf(node)!)}</>}</span>
                : <span className="chip chip-theory" title="Beyond the named line, following the masters' main continuation">Theory +{theoryDepth}</span>)}
              {!inBook && game.cursor > 0 && <span className="chip chip-warn">Out of book</span>}
            </div>
            <h1 className="opening-family" title={opening?.name}>{family}</h1>
            {variation && <div className="opening-variation">{variation}</div>}
          </div>
          <div className="head-actions">
            <button className={'icon-btn' + (isFav ? ' fav' : '')} onClick={toggleFav} disabled={!opening} title={isFav ? 'Remove favourite' : 'Add to favourites'} aria-label="Favourite"><IconStar filled={isFav} /></button>
            {menu}
            <a className="btn btn-green btn-sm head-cta" href={href('practice', { node: practiceNode, color: orientation })} title="Practise the lines from this position"><IconPractice size={16} /><span>Practice</span></a>
          </div>
        </header>

        {/* 2 · what can happen next */}
        <div className="tabs" role="tablist">
          {([
            ['moves', 'Moves', IconMoves],
            ['tree', 'Tree', IconTree],
            ['engine', 'Engine', IconEngine],
            ['about', 'About', IconInfo],
          ] as const).map(([id, label, Icon]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              <Icon size={16} /><span>{label}</span>
              {id === 'engine' && settings.engine && lines[0] && <span className="tab-eval">{formatEval(lines[0])}</span>}
            </button>
          ))}
        </div>

        <div className="tab-body">
          {tab === 'moves' && (
            <MovesPanel
              book={book} conts={conts} node={node} ply={game.cursor} family={opening?.family} inBook={inBook}
              nextSan={game.plies[game.cursor]?.san}
              onPlay={playSan} onHover={setHoverUci} onRandom={randomLine}
              onBackToBook={() => nav(lastBookPly)} lastBookPly={lastBookPly}
              onEngine={() => { setEngine(true); setTab('engine'); }}
              onSpar={toggleSpar} spar={!!spar} engineOn={settings.engine}
            />
          )}
          {tab === 'tree' && <VariationTree book={book} node={node} currentPlies={game.plies.slice(0, game.cursor)} onPick={(n) => { setAutoplay(false); game.load(book.sans(n)); }} onSequence={(n) => { game.load(book.sans(n), 0); setAutoplay(true); }} />}
          {tab === 'engine' && (
            <EnginePanel
              on={settings.engine} setOn={setEngine}
              lines={lines} fen={game.fen} ply={game.cursor} gameOver={chess.isGameOver()}
              onPlayPv={(uci) => { setAutoplay(false); for (const u of uci) game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }, false); play('move'); }}
            />
          )}
          {tab === 'about' && <AboutPanel book={book} opening={opening} node={node} pgn={pgn} famSlug={famSlug} plies={game.plies} cursor={game.cursor} bookPlies={bookPlies} onCopy={() => copy(pgn || '*', 'Moves copied')} />}
        </div>

        {/* 3 · what has happened */}
        <div className="moves-block">
          <div className="moves-head">
            <span className="mh-title">Moves</span>
            {game.plies.length > 0 && <span className="mh-count">{game.cursor} / {game.plies.length}</span>}
            <span className="mh-legend"><i className="lg-book" />book <i className="lg-theory" />masters <i className="lg-engine" />engine</span>
          </div>
          <MoveList plies={bookPlies} cursor={game.cursor} onGoto={nav} />
        </div>

        {/* 4 · playback (sequencer) */}
        <div className="playback">
          <div className="timeline">
            <input
              type="range" min={0} max={Math.max(1, game.plies.length)} value={game.cursor} disabled={!game.plies.length}
              onChange={(e) => nav(Number(e.target.value))}
              style={{ ['--pct' as string]: `${game.plies.length ? (game.cursor / game.plies.length) * 100 : 0}%` }}
              aria-label="Move timeline"
            />
          </div>
          <div className="controls">
            <div className="ctl-group ctl-tools">
              <button className="ctl" onClick={flip} title="Flip board (F)" aria-label="Flip board"><IconFlip /></button>
              <button className={'ctl' + (spar ? ' ctl-on' : '')} onClick={toggleSpar} title="Spar: the computer answers with book and theory moves, then Stockfish" aria-label="Spar against the computer"><IconRobot /></button>
            </div>
            <div className="ctl-group ctl-nav">
              <button className="ctl" onClick={() => nav(0)} disabled={game.cursor === 0} aria-label="First move"><IconFirst /></button>
              <button className="ctl" onClick={() => nav(game.cursor - 1)} disabled={game.cursor === 0} aria-label="Previous move"><IconPrev /></button>
              <button className={'ctl ctl-play' + (autoplay ? ' ctl-on' : '')} onClick={togglePlay} disabled={!game.plies.length} aria-label={autoplay ? 'Pause' : 'Play through'}>{autoplay ? <IconPause /> : <IconPlay />}</button>
              <button className="ctl" onClick={() => nav(game.cursor + 1)} disabled={game.cursor >= game.plies.length} aria-label="Next move"><IconNext /></button>
              <button className="ctl" onClick={() => nav(game.plies.length)} disabled={game.cursor >= game.plies.length} aria-label="Last move"><IconLast /></button>
            </div>
            <button className="ctl ctl-speed" onClick={() => setSpeed((s) => SPEEDS[(SPEEDS.findIndex((x) => x.ms === s) + 1) % SPEEDS.length].ms)} title="Autoplay speed">
              {SPEEDS.find((s) => s.ms === speed)?.label}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

/* ---------------- Moves: book continuations, theory and where it ends ---------------- */
function MovesPanel({ book, conts, node, ply, family, inBook, nextSan, onPlay, onHover, onRandom, onBackToBook, lastBookPly, onEngine, onSpar, spar, engineOn }: {
  book: Book; conts: Continuation[]; node: number | null; ply: number; family?: string; inBook: boolean; nextSan?: string;
  onPlay: (san: string) => void; onHover: (u: string | null) => void; onRandom: () => void;
  onBackToBook: () => void; lastBookPly: number; onEngine: () => void; onSpar: () => void; spar: boolean; engineOn: boolean;
}) {
  const num = moveNum(ply);
  const named = conts.filter((c) => !c.theory);
  const theory = conts.filter((c) => c.theory && !c.engine);
  const engineConts = conts.filter((c) => c.engine);
  const engineNode = node !== null && (book.isEngine(node) || engineConts.length > 0);
  const alts = node !== null ? book.alts[node] ?? [] : [];
  const stop = node !== null ? book.stopAt(node) : null;
  const totalGames = conts.reduce((a, c) => a + c.games, 0);
  const totalLines = named.reduce((a, c) => a + c.count, 0);

  if (!inBook) {
    return (
      <div className="empty-state">
        <div className="empty-icon"><IconBook size={26} /></div>
        <h3>Out of book</h3>
        <p className="muted">This position isn't in the catalog or its master theory.</p>
        <div className="row-gap">
          <button className="btn btn-dark btn-sm" onClick={onBackToBook}><IconPrev size={16} /> Back to book{lastBookPly ? ` (${moveNum(lastBookPly - 1)})` : ''}</button>
          {!engineOn && <button className="btn btn-dark btn-sm" onClick={onEngine}><IconEngine size={16} /> Analyse</button>}
          <button className="btn btn-dark btn-sm" onClick={onSpar}><IconRobot size={16} /> {spar ? 'Stop sparring' : 'Spar from here'}</button>
        </div>
      </div>
    );
  }

  const row = (c: Continuation, kind: 'named' | 'theory' | 'engine') => {
    const n = c.nodes[0];
    const namedHere = book.linesAt[n].length ? book.lines[book.linesAt[n][0]] : null;
    const near = kind === 'named' ? namedHere ?? book.nearestBelow(n) : null;
    const share = totalGames ? Math.round((c.games / totalGames) * 100) : Math.round((c.count / Math.max(1, totalLines)) * 100);
    return (
      <button key={c.san} className={'book-row' + (c.san === nextSan ? ' next' : '') + (kind !== 'named' ? ' ' + kind : '')}
        onMouseEnter={() => onHover(c.uci)} onFocus={() => onHover(c.uci)} onBlur={() => onHover(null)} onClick={() => onPlay(c.san)}>
        <span className="br-move"><span className="br-num">{num}</span><Figurine san={c.san} /></span>
        <span className="br-body">
          <span className={'br-name' + (namedHere || kind !== 'named' ? '' : ' leads')}>
            {kind === 'theory' ? 'Main line' : kind === 'engine' ? 'Engine line' : namedHere ? stripFamily(namedHere.name, family) : near ? stripFamily(near.name, family) : '—'}
          </span>
          <span className="br-sub">
            {c.san === nextSan && <span className="next-tag">Next in line</span>}
            {kind === 'theory' ? (c.san === nextSan ? null : <span>Masters' main move</span>)
              : kind === 'engine' ? (c.san === nextSan ? null : <span>Stockfish's best move</span>)
              : <span>{c.count} {c.count === 1 ? 'line' : 'lines'}{!namedHere && near ? ' below' : ''}</span>}
            {kind === 'named' && c.games > 0 && <span>{fmtGames(c.games)} games</span>}
          </span>
        </span>
        <span className="br-stats">
          {c.games > 0 ? <ScoreBar white={c.white} draw={c.draw} games={c.games} compact /> : <span className="sb-empty" />}
          <span className={'br-pct' + (kind === 'engine' ? ' br-eval' : '')}>{kind === 'engine' ? (c.eval !== null ? formatCp(c.eval) : '—') : kind === 'theory' ? (c.games ? fmtGames(c.games) : '—') : share + '%'}</span>
        </span>
      </button>
    );
  };

  return (
    <div className="book-moves" onMouseLeave={() => onHover(null)}>
      {named.length > 0 && (
        <section className="panel-section">
          <SectionHead title="Named variations" meta={`${named.length} ${named.length === 1 ? 'move' : 'moves'} · ${totalLines} lines`}
            action={<button className="link-btn" onClick={onRandom} title="Play a random line from here"><IconShuffle size={14} /> Random</button>} />
          {named.map((c) => row(c, 'named'))}
        </section>
      )}
      {theory.length > 0 && (
        <section className="panel-section">
          <SectionHead title="Theory continuation" meta="most-played by masters" />
          {theory.map((c) => row(c, 'theory'))}
        </section>
      )}
      {engineConts.length > 0 && (
        <section className="panel-section">
          <SectionHead title="Engine continuation" meta="too few master games · Stockfish" />
          {engineConts.map((c) => row(c, 'engine'))}
        </section>
      )}
      {alts.length > 0 && (
        <section className="panel-section">
          <SectionHead title="Also played" meta="leaves the main line" />
          {alts.filter(([san]) => !conts.some((c) => c.san === san)).map(([san, g]) => (
            <button key={san} className="book-row alt" onClick={() => onPlay(san)}>
              <span className="br-move"><span className="br-num">{num}</span><Figurine san={san} /></span>
              <span className="br-body"><span className="br-name leads">Sideline</span><span className="br-sub"><span>{g.toLocaleString()} master games</span></span></span>
              <span className="br-stats" />
            </button>
          ))}
        </section>
      )}
      {stop && (
        <div className={'theory-end' + (engineNode ? ' engine' : '')}>
          <div className="te-head"><IconFlag size={18} /> <span>{engineNode ? 'End of the engine line' : 'End of theory'}</span>
            {engineNode ? <span className="te-games">eval {formatCp(stop.games)}</span> : stop.games > 0 && <span className="te-games">{fmtGames(stop.games)} master games</span>}</div>
          <p>{engineNode ? ENGINE_STOP_TEXT[stop.reason] ?? ENGINE_STOP_TEXT.cap : STOP_TEXT[stop.reason] ?? STOP_TEXT.thin}</p>
          {stop.moves.length > 0 && stop.reason !== 'decided' && (
            <div className="te-choices">
              {stop.moves.map(([san, g]) => (
                <button key={san} className="choice-chip" onClick={() => onPlay(san)} title={engineNode ? `Stockfish: ${formatCp(g)}` : `${g} games`}>
                  <Figurine san={san} /><span>{engineNode ? formatCp(g) : (stop.games ? Math.round((g / stop.games) * 100) : 0) + '%'}</span>
                </button>
              ))}
            </div>
          )}
          <div className="row-gap">
            {!engineOn && <button className="btn btn-dark btn-sm" onClick={onEngine}><IconEngine size={16} /> Analyse</button>}
            <button className="btn btn-dark btn-sm" onClick={onSpar}><IconRobot size={16} /> {spar ? 'Stop sparring' : 'Spar from here'}</button>
          </div>
        </div>
      )}
      {!named.length && !theory.length && !engineConts.length && !stop && (
        <div className="empty-state">
          <div className="empty-icon"><IconFlag size={24} /></div>
          <h3>End of the named line</h3>
          <p className="muted">No master continuation is recorded here. Carry on with the engine or spar against it.</p>
          <div className="row-gap">
            {!engineOn && <button className="btn btn-dark btn-sm" onClick={onEngine}><IconEngine size={16} /> Analyse</button>}
            <button className="btn btn-dark btn-sm" onClick={onSpar}><IconRobot size={16} /> {spar ? 'Stop sparring' : 'Spar from here'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- About: the opening and this position ---------------- */
function AboutPanel({ book, opening, node, pgn, famSlug, plies, cursor, bookPlies, onCopy }: {
  book: Book; opening: Line | null; node: number | null; pgn: string; famSlug?: string;
  plies: Ply[]; cursor: number; bookPlies: { san: string; book: boolean; theory: boolean; engine: boolean }[];
  onCopy: () => void;
}) {
  const ideas = useMemo<IdeaItem[]>(() => {
    const out: IdeaItem[] = [];
    for (let i = 0; i < Math.min(cursor, plies.length); i++) {
      const p = plies[i];
      const fenBefore = i === 0 ? START_FEN : plies[i - 1].fen;
      const prevTo = i > 0 ? plies[i - 1].to : undefined;
      const bp = bookPlies[i];
      const kind = bp?.engine ? 'engine' : bp?.theory ? 'theory' : 'book';
      out.push({ ply: i, san: p.san, idea: explainMove(fenBefore, p.san, { ply: i, prevTo }), kind });
    }
    return out;
  }, [plies, cursor, bookPlies]);
  const last = ideas.length ? ideas[ideas.length - 1] : null;

  if (!opening) {
    return (
      <div className="about">
        <p className="muted">Make a move to see which opening you're in. Everything here comes from {book.lines.length.toLocaleString()} named lines, extended with the masters' main continuations.</p>
        {last && <section className="about-block"><div className="about-label">Move idea</div><MoveIdeaCard item={last} heading="Last move" /></section>}
      </div>
    );
  }
  const info = infoFor(opening.group);
  const cat = CATEGORIES.find((c) => c.id === opening.category);
  const g = node !== null ? book.games[node] : 0;
  return (
    <div className="about">
      <section className="about-block">
        <div className="about-label">Opening</div>
        <h3 className="about-title">{opening.group}</h3>
        <div className="about-meta">{cat?.name}{info && <span className="style-tag">{info.style}</span>}</div>
        {info ? <p>{info.summary}</p> : <p className="muted">{cat?.blurb}</p>}
        {info && <ul className="ideas">{info.ideas.map((i) => <li key={i}>{i}</li>)}</ul>}
      </section>
      <section className="about-block">
        <div className="about-label">This position</div>
        <dl className="facts">
          <dt>Name</dt><dd>{opening.name}</dd>
          <dt>ECO</dt><dd><EcoTag eco={opening.eco} /></dd>
          <dt>Named line</dt><dd>{opening.ply} plies{opening.extPly > opening.engPly && <> · master theory {opening.extPly - opening.engPly} more</>}{opening.engPly > 0 && <> · engine line {opening.engPly} more</>}</dd>
          {g > 0 && <><dt>Games</dt><dd>{g.toLocaleString()} {node !== null && book.isExt(node) ? 'master' : 'recent strong'} games</dd></>}
        </dl>
        {g > 0 && node !== null && <ScoreBar white={book.whitePct[node]} draw={book.drawPct[node]} games={g} />}
      </section>
      {last && (
        <section className="about-block">
          <div className="about-label">Move idea</div>
          <MoveIdeaCard item={last} heading="Last move" />
        </section>
      )}
      {ideas.length > 0 && (
        <section className="about-block">
          <div className="about-label">Move-by-move ideas</div>
          <MoveIdeaList items={ideas} current={last?.ply} />
        </section>
      )}
      <section className="about-block">
        <div className="about-label">Moves</div>
        <p className="about-pgn">{pgn || '—'}</p>
        <div className="row-gap">
          <button className="btn btn-dark btn-sm" onClick={onCopy}><IconCopy size={16} /> Copy moves</button>
          {famSlug && <a className="btn btn-dark btn-sm" href={href('library/' + famSlug)}><IconLibrary size={16} /> All {opening.group} lines</a>}
        </div>
      </section>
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
    setOpen((o) => {
      const n = new Set(o);
      for (let c = node; c !== anchor && c > 0; c = book.parent[c]) n.add(book.parent[c]);
      return n;
    });
  }, [node]); // eslint-disable-line
  if (node === null && currentPlies.length > 0) {
    return <div className="empty-state"><p className="muted">This position is not in the book, so there is no variation tree to show.</p></div>;
  }
  const toggle = (n: number) => setOpen((o) => { const s = new Set(o); if (s.has(n)) s.delete(n); else s.add(n); return s; });
  const anchorLine = book.nameAbove(anchor);
  return (
    <div className="tree">
      <SectionHead title={anchor === 0 ? 'All openings' : anchorLine?.name ?? book.pgn(anchor)} meta={`${book.below[anchor]} lines`}
        action={anchor !== 0 ? <button className="link-btn" onClick={() => setAnchor(0)}>Show all</button> : undefined} />
      <TreeChildren book={book} parent={anchor} depth={0} open={open} toggle={toggle} current={node} onPick={onPick} onSequence={onSequence} family={anchorLine?.family} />
    </div>
  );
}

function chainFrom(book: Book, n: number) {
  const nodes = [n];
  let c = n;
  while (book.children[c].length === 1 && !book.linesAt[c].length && book.isExt(book.children[c][0]) === book.isExt(c) && book.isEngine(book.children[c][0]) === book.isEngine(c)) { c = book.children[c][0]; nodes.push(c); }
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
        const theory = book.isExt(k);
        const hasKids = book.children[end].length > 0;
        const isOpen = open.has(end);
        const startPly = book.depth[k] - 1;
        const onPath = current !== null && book.isDescendant(current, end);
        const isCur = current === end;
        return (
          <li key={k}>
            <div className={'tree-item' + (isCur ? ' current' : onPath ? ' on-path' : '') + (theory ? (book.isEngine(k) ? ' engine' : ' theory') : '')}>
              <button className={'tree-caret' + (isOpen ? ' open' : '')} onClick={() => hasKids && toggle(end)} disabled={!hasKids} aria-label={isOpen ? 'Collapse' : 'Expand'}>
                {hasKids && <IconChevron size={14} />}
              </button>
              <button className="tree-main" onClick={() => onPick(end)}>
                <span className="tree-moves">{chain.map((c, i) => {
                  const ply = startPly + i;
                  const num = ply % 2 === 0 ? `${ply / 2 + 1}.` : i === 0 ? `${Math.floor(ply / 2) + 1}…` : '';
                  return <span key={c}>{num && <span className="muted">{num}</span>}<Figurine san={book.san[c]} /> </span>;
                })}</span>
                {line && <span className="tree-name">{stripFamily(line.name, family)}</span>}
                {theory && <span className={'tree-name theory-label' + (book.isEngine(k) ? ' engine' : '')}>{book.isEngine(k) ? 'Engine line' : 'Main-line theory'}{book.stopAt(end) ? ' · ends here' : ''}</span>}
              </button>
              {!theory && <span className="tree-count" title="Lines below">{book.below[end]}</span>}
              <button className="tree-play" onClick={() => onSequence(book.mainPath(end))} title="Play this line from the start" aria-label="Play this line"><IconPlay size={13} /></button>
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
          <div className="muted small">{on ? (lines[0] ? `Depth ${lines[0].depth} · top ${lines.length} lines` : engine.failed ? 'Engine failed to load' : gameOver ? 'Game over' : 'Thinking…') : 'Runs in your browser'}</div>
        </div>
        <Toggle on={on} onChange={setOn} label="Engine" />
      </div>
      {!on && <p className="muted small pad">Turn the engine on for an evaluation bar, a best-move arrow and the top three continuations. Click any move in a line to play up to it.</p>}
      {on && lines.map((l) => (
        <div className="pv" key={l.multipv + fen}>
          <span className={'pv-eval ' + ((l.mate ?? l.cp ?? 0) >= 0 ? 'pos' : 'neg')}>{formatEval(l)}</span>
          <span className="pv-moves">
            {l.san.slice(0, 10).map((s, i) => {
              const p = ply + i;
              const num = p % 2 === 0 ? `${p / 2 + 1}.` : i === 0 ? `${Math.floor(p / 2) + 1}…` : '';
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
