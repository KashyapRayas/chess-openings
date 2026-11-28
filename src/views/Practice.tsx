import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useApp } from '../App';
import { Board, ARROW, type Arrow, type Color, type Mark } from '../components/Board';
import { MoveList, PlayerStrip, MiniBoard, EcoTag } from '../components/Parts';
import { IconHint, IconEye, IconReset, IconNext, IconExplore, IconRobot, IconTrophy, IconSearch, IconStar, IconFire, IconCheck, IconClose, IconFlip } from '../components/Icons';
import { useGame } from '../lib/game';
import { href, go } from '../lib/router';
import { useFavorites, useProgress, isMastered, type Progress } from '../lib/storage';
import { play } from '../lib/sound';
import { POPULAR } from '../lib/descriptions';
import { familyProgress } from './Library';
import { splitName } from './Explorer';
import type { Book, Family } from '../lib/book';

interface DrillSet { title: string; lines: number[]; color: Color; back: string }

const isDefence = (name: string) => /defen[cs]e|counter-?gambit|counterattack/i.test(name);

function resolveSet(book: Book, q: URLSearchParams, favs: number[]): DrillSet | null {
  const fam = q.get('family'), node = q.get('node'), line = q.get('line'), fav = q.get('fav');
  if (fam) {
    const f = book.familyBySlug.get(fam);
    if (!f) return null;
    return { title: f.name, lines: f.lines.map((l) => l.id), color: isDefence(f.name) ? 'b' : 'w', back: href('library/' + f.slug) };
  }
  if (line !== null && book.lines[Number(line)]) {
    const l = book.lines[Number(line)];
    return { title: l.name, lines: [l.id], color: isDefence(l.family) ? 'b' : 'w', back: href('library/' + book.families.find((f) => f.name === l.group)?.slug) };
  }
  if (node !== null && Number(node) < book.san.length) {
    const n = Number(node);
    const ids = book.linesUnder(n);
    if (!ids.length) return null;
    const named = book.nameAbove(n) ?? book.nearestBelow(n);
    return { title: named ? (n === 0 ? 'All openings' : named.name) : 'Opening lines', lines: ids, color: named && isDefence(named.family) ? 'b' : 'w', back: href('explore', { node: n }) };
  }
  if (fav && favs.length) return { title: 'Favourites', lines: favs, color: 'w', back: href('library') };
  return null;
}

export function Practice({ query }: { query: URLSearchParams }) {
  const { book } = useApp();
  const [favs] = useFavorites();
  const set = useMemo(() => resolveSet(book, query, favs), [book, query]); // eslint-disable-line
  if (!set) return <PracticeHome />;
  const color = (query.get('color') as Color) || set.color;
  const mode = query.get('mode') === 'test' ? 'test' : 'learn';
  return <Drill set={set} color={color === 'b' ? 'b' : 'w'} mode={mode} query={query} />;
}

/* =================== Drill session =================== */
type Status = 'playing' | 'wrong' | 'complete' | 'learned';

function Drill({ set, color, mode, query }: { set: DrillSet; color: Color; mode: 'learn' | 'test'; query: URLSearchParams }) {
  const { book, settings } = useApp();
  const [progress, setProgress] = useProgress();
  const game = useGame();
  const userMinPly = color === 'w' ? 1 : 2;
  const pool = useMemo(() => set.lines.filter((id) => book.lines[id].ply >= userMinPly), [set, book, userMinPly]);
  const poolNodes = useMemo(() => new Set(pool.map((id) => book.lines[id].node)), [pool, book]);
  const doneRef = useRef<Set<number>>(new Set());
  const progressRef = useRef<Progress>(progress);
  progressRef.current = progress;

  const pick = useCallback((exclude?: number): number => {
    const p = progressRef.current;
    const notDone = pool.filter((id) => !doneRef.current.has(id) && id !== exclude);
    const fresh = notDone.filter((id) => !isMastered(p[id]));
    const from = fresh.length ? fresh : notDone.length ? notDone : pool.filter((id) => id !== exclude);
    const list = from.length ? from : pool;
    return list[Math.floor(Math.random() * list.length)];
  }, [pool]);

  const [lineId, setLineId] = useState<number>(() => pick());
  const [phase, setPhase] = useState<'learn' | 'test'>(mode);
  const [status, setStatus] = useState<Status>('playing');
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [hintLevel, setHintLevel] = useState(0);
  const [moveMistakes, setMoveMistakes] = useState(0);
  const [mark, setMark] = useState<Mark | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'neutral' | 'good' | 'bad' | 'switch'; text: string } | null>(null);
  const [userResults, setUserResults] = useState<('ok' | 'bad')[]>([]);
  const [stats, setStats] = useState({ lines: 0, perfect: 0, streak: 0 });
  const [orientation, setOrientation] = useState<Color>(color);

  const line = book.lines[lineId];
  const sans = useMemo(() => (line ? book.sans(line.node) : []), [line, book]);
  const ply = game.cursor;
  const turn: Color = ply % 2 === 0 ? 'w' : 'b';
  const userTurn = turn === color && status === 'playing' && ply < sans.length;
  const expected = sans[ply];
  const userMoves = useMemo(() => sans.filter((_, i) => (i % 2 === 0 ? 'w' : 'b') === color).length, [sans, color]);

  const curNode = useMemo(() => {
    let n = 0;
    for (const p of game.plies.slice(0, ply)) {
      const c = book.children[n].find((k) => book.san[k] === p.san);
      if (c === undefined) return -1;
      n = c;
    }
    return n;
  }, [game.plies, ply, book]);
  const reached = useMemo(() => book.classify(game.keys).line, [book, game.keys]);

  const startLine = useCallback((id: number, ph: 'learn' | 'test') => {
    setLineId(id);
    setPhase(ph);
    setStatus('playing');
    setMistakes(0);
    setHints(0);
    setHintLevel(0);
    setMoveMistakes(0);
    setMark(null);
    setUserResults([]);
    setFeedback(null);
    game.load([], 0);
  }, [game.load]); // eslint-disable-line

  // opponent replies from the book
  useEffect(() => {
    if (status !== 'playing' || !line) return;
    if (ply >= sans.length) {
      // line finished
      if (phase === 'learn') {
        setStatus('learned');
        play('notify');
      } else {
        setStatus('complete');
        play('complete');
        const perfect = mistakes === 0 && hints === 0;
        doneRef.current.add(lineId);
        setStats((s) => ({ lines: s.lines + 1, perfect: s.perfect + (perfect ? 1 : 0), streak: perfect ? s.streak + 1 : 0 }));
        setProgress((p) => {
          const prev = p[lineId] ?? { seen: 0, correct: 0, streak: 0, last: 0 };
          return { ...p, [lineId]: { seen: prev.seen + 1, correct: prev.correct + (perfect ? 1 : 0), streak: perfect ? prev.streak + 1 : 0, last: Date.now() } };
        });
      }
      return;
    }
    if (turn === color) return;
    const t = setTimeout(() => {
      game.move(sans[ply]);
      setMark(null);
      setFeedback((f) => (f?.kind === 'switch' ? f : null));
    }, ply === 0 ? 650 : 480);
    return () => clearTimeout(t);
  }, [ply, status, lineId, phase, sans.length]); // eslint-disable-line

  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    if (!userTurn) return false;
    const c = new Chess(game.fen);
    let mv;
    try { mv = c.move({ from, to, promotion }); } catch { return false; }
    if (mv.san === expected) {
      game.move({ from, to, promotion });
      setMark({ square: to, kind: phase === 'learn' || hintLevel > 0 || moveMistakes > 0 ? 'book' : 'correct' });
      setUserResults((r) => [...r, moveMistakes > 0 || hintLevel > 0 ? 'bad' : 'ok']);
      setFeedback({ kind: 'good', text: `${moveLabel(ply, mv.san)} is correct` });
      setHintLevel(0);
      setMoveMistakes(0);
      return true;
    }
    // another book move that stays inside the drill set?
    if (curNode >= 0) {
      const child = book.children[curNode].find((k) => book.san[k] === mv!.san);
      if (child !== undefined) {
        const alts = book.linesUnder(child).filter((id) => poolNodes.has(book.lines[id].node) && book.lines[id].ply > ply);
        if (alts.length) {
          const p = progressRef.current;
          const fresh = alts.filter((id) => !isMastered(p[id]));
          const next = (fresh.length ? fresh : alts)[Math.floor(Math.random() * (fresh.length ? fresh : alts).length)];
          game.move({ from, to, promotion });
          setLineId(next);
          setMark({ square: to, kind: 'book' });
          setUserResults((r) => [...r, 'ok']);
          setFeedback({ kind: 'switch', text: `${moveLabel(ply, mv.san)} is also book — switching to ${book.lines[next].name}` });
          setHintLevel(0);
          setMoveMistakes(0);
          return true;
        }
      }
    }
    // wrong: show it briefly, then take it back
    game.move({ from, to, promotion }, false);
    play('wrong');
    setStatus('wrong');
    setMark({ square: to, kind: 'wrong' });
    setMistakes((m) => m + 1);
    setMoveMistakes((m) => m + 1);
    setFeedback({ kind: 'bad', text: `${moveLabel(ply, mv.san)} isn't the book move here. Try again.` });
    setTimeout(() => {
      game.set({ plies: game.stateRef.current.plies.slice(0, ply), cursor: ply });
      setMark(null);
      setStatus('playing');
      if (moveMistakes + 1 >= 2) setHintLevel((h) => Math.max(h, 1));
    }, 700);
    return true;
  }, [userTurn, game, expected, phase, hintLevel, moveMistakes, ply, curNode, book, poolNodes]);

  const hint = () => {
    if (!userTurn) return;
    setHints((h) => h + (hintLevel === 0 ? 1 : 0));
    setHintLevel((h) => Math.min(2, h + 1));
  };
  const reveal = () => {
    if (!userTurn) return;
    setMistakes((m) => m + 1);
    setUserResults((r) => [...r, 'bad']);
    const p = game.move(expected);
    if (p) setMark({ square: p.to, kind: 'book' });
    setFeedback({ kind: 'neutral', text: `The book move was ${moveLabel(ply, expected)}` });
    setHintLevel(0);
    setMoveMistakes(0);
  };

  // hint arrow / squares
  const arrows: Arrow[] = [];
  const hintSquares: string[] = [];
  let expUci: string | null = null;
  if (userTurn && expected) {
    try { const m = new Chess(game.fen).move(expected); expUci = m.from + m.to; } catch { /* */ }
  }
  if (expUci && (phase === 'learn' || hintLevel >= 2)) arrows.push({ from: expUci.slice(0, 2), to: expUci.slice(2, 4), color: ARROW.green });
  else if (expUci && hintLevel === 1) hintSquares.push(expUci.slice(0, 2));

  const setParam = (k: string, v: string) => {
    const o: Record<string, string> = {};
    query.forEach((val, key) => { o[key] = val; });
    o[k] = v;
    go('practice', o, true);
  };

  const mastered = pool.filter((id) => isMastered(progress[id])).length;
  const { family, variation } = splitName(reached?.name ?? set.title);
  const colorName = color === 'w' ? 'White' : 'Black';
  const marks = mark ? [mark] : [];
  const topColor: Color = orientation === 'w' ? 'b' : 'w';

  if (!pool.length) {
    return (
      <div className="page">
        <a className="back" href={set.back}>← Back</a>
        <h1>Nothing to practise as {colorName}</h1>
        <p className="muted">These lines end before {colorName} has a move. Try the other colour.</p>
        <button className="btn btn-green" onClick={() => setParam('color', color === 'w' ? 'b' : 'w')}>Practise as {color === 'w' ? 'Black' : 'White'}</button>
      </div>
    );
  }

  return (
    <div className="practice layout-board">
      <section className="board-col">
        <PlayerStrip color={topColor} name={topColor === color ? 'You' : 'Opponent'} fen={game.fen} settings={settings} toMove={turn === topColor && status === 'playing'} />
        <div className="board-row">
          <div className="board-wrap">
            <Board fen={game.fen} orientation={orientation} settings={settings} lastMove={game.lastMove} onMove={onMove} movable={userTurn ? color : 'none'} arrows={arrows} marks={marks} hint={hintSquares} />
          </div>
        </div>
        <PlayerStrip color={orientation} name={orientation === color ? 'You' : 'Opponent'} fen={game.fen} settings={settings} toMove={turn === orientation && status === 'playing'} />
      </section>

      <aside className="panel">
        <header className="panel-head">
          <div className="opening-title">
            <div className="opening-eco">
              <span className="chip">{phase === 'learn' ? 'Learn' : 'Test'}</span>
              <span className="chip">as {colorName}</span>
              <span className="muted small">{mastered}/{pool.length} mastered</span>
            </div>
            <h1 className="opening-family" title={set.title}>{family}</h1>
            {variation && <div className="opening-variation">{variation}</div>}
          </div>
          <div className="head-actions">
            <button className="icon-btn" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} title="Flip board" aria-label="Flip board"><IconFlip /></button>
          </div>
        </header>

        <div className="drill-settings">
          <div className="seg" role="radiogroup" aria-label="Colour">
            <button className={color === 'w' ? 'active' : ''} onClick={() => setParam('color', 'w')}>White</button>
            <button className={color === 'b' ? 'active' : ''} onClick={() => setParam('color', 'b')}>Black</button>
          </div>
          <div className="seg" role="radiogroup" aria-label="Mode">
            <button className={mode === 'learn' ? 'active' : ''} onClick={() => setParam('mode', 'learn')} title="See each move first, then play it from memory">Learn</button>
            <button className={mode === 'test' ? 'active' : ''} onClick={() => setParam('mode', 'test')} title="Play from memory">Test</button>
          </div>
        </div>

        <div className="tab-body drill-body">
          {status === 'complete' || status === 'learned' ? (
            <CompleteCard
              learned={status === 'learned'} name={line.name} eco={line.eco} pgn={book.pgn(line.node)} mistakes={mistakes} hints={hints}
              streak={progress[lineId]?.streak ?? 0}
              onNext={() => startLine(pick(lineId), mode)}
              onRetry={() => startLine(lineId, status === 'learned' ? 'test' : phase)}
              onExplore={() => go('explore', { line: lineId, color })}
              onSpar={() => go('explore', { moves: sans.join('.'), spar: color })}
              single={pool.length === 1}
            />
          ) : (
            <>
              <div className={'feedback fb-' + (status === 'wrong' ? 'bad' : feedback?.kind ?? 'neutral')}>
                <div className="fb-icon">
                  {status === 'wrong' || feedback?.kind === 'bad' ? <IconClose size={22} /> : feedback?.kind === 'good' || feedback?.kind === 'switch' ? <IconCheck size={22} /> : <div className={'turn-dot ' + turn} />}
                </div>
                <div>
                  <div className="fb-title">
                    {status === 'wrong' ? 'Incorrect' : userTurn ? (phase === 'learn' ? 'Play the arrow move' : 'Your move') : 'Opponent is playing…'}
                  </div>
                  <div className="fb-text">
                    {feedback?.text ?? (userTurn ? (phase === 'learn' ? `Learn ${colorName}'s move: ${moveLabel(ply, expected)}` : `Find the book move for ${colorName}`) : 'Watch the reply')}
                  </div>
                </div>
              </div>

              <div className="dots" aria-label="Line progress">
                {Array.from({ length: userMoves }, (_, i) => (
                  <span key={i} className={'dot-step ' + (userResults[i] ?? (i === userResults.length && userTurn ? 'now' : ''))} />
                ))}
              </div>

              <div className="drill-actions">
                <button className="btn btn-dark" onClick={hint} disabled={!userTurn || phase === 'learn' || hintLevel >= 2}><IconHint size={18} /> Hint</button>
                <button className="btn btn-dark" onClick={reveal} disabled={!userTurn}><IconEye size={18} /> Show move</button>
                <button className="btn btn-dark" onClick={() => startLine(lineId, phase)}><IconReset size={18} /> Restart</button>
                <button className="btn btn-dark" onClick={() => startLine(pick(lineId), mode)} disabled={pool.length < 2}><IconNext size={18} /> Skip</button>
              </div>
            </>
          )}

          <div className="session-stats">
            <div><span className="stat-num">{stats.lines}</span><span className="muted small">lines done</span></div>
            <div><span className="stat-num good">{stats.perfect}</span><span className="muted small">perfect</span></div>
            <div><span className="stat-num"><IconFire size={16} /> {stats.streak}</span><span className="muted small">streak</span></div>
          </div>
        </div>

        <div className="moves-block">
          <div className="moves-head"><span>Moves</span></div>
          <MoveList plies={game.plies.map((p) => ({ san: p.san }))} cursor={game.cursor} onGoto={() => {}} future={false} empty="The moves of the line appear here." />
        </div>
      </aside>
    </div>
  );
}

function moveLabel(ply: number, san?: string) {
  if (!san) return '';
  return (ply % 2 === 0 ? `${ply / 2 + 1}.` : `${Math.floor(ply / 2) + 1}...`) + san;
}

function CompleteCard({ learned, name, eco, pgn, mistakes, hints, streak, onNext, onRetry, onExplore, onSpar, single }: {
  learned: boolean; name: string; eco: string; pgn: string; mistakes: number; hints: number; streak: number;
  onNext: () => void; onRetry: () => void; onExplore: () => void; onSpar: () => void; single: boolean;
}) {
  const perfect = mistakes === 0 && hints === 0;
  return (
    <div className={'complete-card' + (learned ? '' : perfect ? ' perfect' : '')}>
      <div className="complete-icon">{learned ? <IconEye size={30} /> : <IconTrophy size={30} />}</div>
      <h2>{learned ? 'Line learned' : perfect ? 'Perfect!' : 'Line complete'}</h2>
      <div className="complete-name"><EcoTag eco={eco} /> {name}</div>
      <div className="complete-pgn">{pgn}</div>
      {!learned && (
        <div className="complete-stats">
          <span>{mistakes} {mistakes === 1 ? 'mistake' : 'mistakes'}</span>·<span>{hints} {hints === 1 ? 'hint' : 'hints'}</span>·
          <span className={streak >= 2 ? 'good' : ''}>{streak >= 2 ? 'Mastered' : `${Math.max(0, 2 - streak)} more perfect ${2 - streak === 1 ? 'run' : 'runs'} to master`}</span>
        </div>
      )}
      <div className="complete-actions">
        {learned ? (
          <button className="btn btn-green btn-lg" onClick={onRetry} autoFocus>Now play it from memory</button>
        ) : (
          <button className="btn btn-green btn-lg" onClick={single ? onRetry : onNext} autoFocus>{single ? 'Practise again' : 'Next line'}</button>
        )}
        <div className="row-gap center">
          {!learned && !single && <button className="btn btn-dark btn-sm" onClick={onRetry}><IconReset size={16} /> Retry</button>}
          <button className="btn btn-dark btn-sm" onClick={onExplore}><IconExplore size={16} /> Explore</button>
          <button className="btn btn-dark btn-sm" onClick={onSpar}><IconRobot size={16} /> Play on vs engine</button>
        </div>
      </div>
    </div>
  );
}

/* =================== Practice home =================== */
function PracticeHome() {
  const { book, settings } = useApp();
  const [favs] = useFavorites();
  const [progress] = useProgress();
  const [q, setQ] = useState('');
  const started = book.families.filter((f) => familyProgress(f, progress) > 0 || f.lines.some((l) => progress[l.id])).slice(0, 8);
  const popular = POPULAR.map((n) => book.families.find((f) => f.name === n)).filter(Boolean) as Family[];
  const list = q ? book.families.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())).slice(0, 40) : [];
  const totalSeen = Object.keys(progress).length;
  const totalMastered = Object.values(progress).filter(isMastered).length;

  return (
    <div className="page practice-home">
      <header className="page-head">
        <div>
          <h1>Practice</h1>
          <p className="muted">The trainer plays the other side straight from the book. Find each book move — learn a line with arrows first, then play it from memory. Two perfect runs master a line.</p>
        </div>
        <div className="stat-cards">
          <div className="stat-card"><span className="stat-num">{totalSeen}</span><span className="muted small">lines practised</span></div>
          <div className="stat-card"><span className="stat-num good">{totalMastered}</span><span className="muted small">mastered</span></div>
        </div>
      </header>

      <div className="search">
        <IconSearch size={20} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an opening to drill…" aria-label="Find an opening" />
      </div>
      {q && (
        <div className="line-list">
          {list.map((f) => <PracticeRow key={f.slug} f={f} progress={progress} />)}
          {!list.length && <p className="muted pad">No openings match “{q}”.</p>}
        </div>
      )}

      {!q && (
        <>
          {favs.length > 0 && (
            <a className="card fav-card" href={href('practice', { fav: 1 })}>
              <IconStar filled size={26} />
              <div>
                <div className="card-title">Drill your favourites</div>
                <div className="muted small">{favs.length} starred {favs.length === 1 ? 'variation' : 'variations'}</div>
              </div>
            </a>
          )}
          {started.length > 0 && (
            <section>
              <h2 className="section-title">Continue</h2>
              <div className="line-list">{started.map((f) => <PracticeRow key={f.slug} f={f} progress={progress} />)}</div>
            </section>
          )}
          <section>
            <h2 className="section-title">Popular openings</h2>
            <div className="card-grid">
              {popular.map((f) => {
                const black = isDefence(f.name);
                const m = familyProgress(f, progress);
                return (
                  <a key={f.slug} className="card family-card" href={href('practice', { family: f.slug })}>
                    <div className="card-board"><MiniBoard fen={book.fen(f.root)} settings={settings} flip={black} lastMove={book.uci[f.root]} /></div>
                    <div className="card-body">
                      <div className="card-title">{f.name}</div>
                      <div className="card-meta"><span className="muted small">{f.lines.length} lines · as {black ? 'Black' : 'White'}</span></div>
                      <div className="progress"><i style={{ width: `${(m / f.lines.length) * 100}%` }} /></div>
                    </div>
                  </a>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function PracticeRow({ f, progress }: { f: Family; progress: Progress }) {
  const m = familyProgress(f, progress);
  return (
    <div className="line-row">
      <a className="line-main" href={href('practice', { family: f.slug })}>
        <div className="line-name"><span>{f.name}</span></div>
        <div className="progress-row"><div className="progress"><i style={{ width: `${(m / f.lines.length) * 100}%` }} /></div><span className="muted small">{m}/{f.lines.length}</span></div>
      </a>
      <div className="line-actions">
        <a className="btn btn-dark btn-sm" href={href('practice', { family: f.slug, color: 'w' })}>White</a>
        <a className="btn btn-dark btn-sm" href={href('practice', { family: f.slug, color: 'b' })}>Black</a>
      </div>
    </div>
  );
}

