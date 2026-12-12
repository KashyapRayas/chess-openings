import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { useApp } from '../App';
import { Board, ARROW, type Arrow, type Color, type Mark } from '../components/Board';
import { MoveList, PlayerStrip, MiniBoard, EcoTag, MoveIdeaCard, MoveIdeaList, type IdeaItem } from '../components/Parts';
import { IconHint, IconEye, IconReset, IconNext, IconExplore, IconRobot, IconTrophy, IconSearch, IconStar, IconFire, IconCheck, IconClose, IconFlip, IconInfo, IconChevron, IconPlay } from '../components/Icons';
import { useGame, START_FEN } from '../lib/game';
import { href, go } from '../lib/router';
import { useFavorites, useProgress, isMastered, type Progress } from '../lib/storage';
import { play, haptic } from '../lib/sound';
import { POPULAR, infoFor, type FamilyInfo } from '../lib/descriptions';
import { explainMove } from '../lib/commentary';
import { familyProgress } from './Library';
import { splitName } from './Explorer';
import { CATEGORIES, formatCp, type Book, type Category, type Family, type Line } from '../lib/book';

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
  const drill = query.get('drill');
  const initialLine = drill !== null && Number.isFinite(Number(drill)) ? Number(drill) : null;
  return <Drill set={set} color={color === 'b' ? 'b' : 'w'} mode={mode} query={query} initialLine={initialLine} />;
}

/* =================== Drill session =================== */
type Status = 'playing' | 'wrong' | 'complete' | 'learned';

function Drill({ set, color, mode, query, initialLine }: { set: DrillSet; color: Color; mode: 'learn' | 'test'; query: URLSearchParams; initialLine: number | null }) {
  const { book, settings } = useApp();
  const [progress, setProgress] = useProgress();
  const game = useGame();
  const userMinPly = color === 'w' ? 1 : 2;
  // One drill per distinct sequence: a line that ends inside the tree drills
  // through its main line, so it collapses into the deeper line that ends
  // there (and transpositions into one another). Playing that drill covers
  // every named line along the way.
  const { pool, members } = useMemo(() => {
    const byEnd = new Map<string, number[]>();
    for (const id of set.lines) {
      const l = book.lines[id];
      if (book.depth[l.drill] < userMinPly) continue;
      const k = book.key[l.drill];
      const g = byEnd.get(k);
      if (g) g.push(id); else byEnd.set(k, [id]);
    }
    const pool: number[] = [];
    const members = new Map<number, number[]>();
    for (const ids of byEnd.values()) {
      const rep = ids.reduce((a, b) => (book.lines[b].ply > book.lines[a].ply ? b : a));
      pool.push(rep);
      members.set(rep, ids);
    }
    return { pool, members };
  }, [set, book, userMinPly]);
  const doneRef = useRef<Set<number>>(new Set());
  const progressRef = useRef<Progress>(progress);
  progressRef.current = progress;

  // next drill: not done this session, not yet mastered, and branching off as
  // early as possible from the one just played so consecutive drills differ
  const pick = useCallback((exclude?: number): number => {
    const p = progressRef.current;
    const notDone = pool.filter((id) => !doneRef.current.has(id) && id !== exclude);
    const fresh = notDone.filter((id) => !isMastered(p[id]));
    const from = fresh.length ? fresh : notDone.length ? notDone : pool.filter((id) => id !== exclude);
    let list = from.length ? from : pool;
    if (exclude !== undefined && list.length > 1) {
      const onPrev = new Set<number>();
      for (let c = book.lines[exclude].drill; c >= 0; c = book.parent[c]) onPrev.add(c);
      const shared = list.map((id) => { let c = book.lines[id].drill; while (!onPrev.has(c)) c = book.parent[c]; return book.depth[c]; });
      const min = Math.min(...shared);
      list = list.filter((_, i) => shared[i] <= min + 2);
    }
    return list[Math.floor(Math.random() * list.length)];
  }, [pool, book]);

  const [lineId, setLineId] = useState<number>(() => (initialLine !== null && pool.includes(initialLine) ? initialLine : pick()));
  const [phase, setPhase] = useState<'learn' | 'test'>(mode);
  const [status, setStatus] = useState<Status>('playing');
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [hintLevel, setHintLevel] = useState(0);
  const [moveMistakes, setMoveMistakes] = useState(0);
  const [mark, setMark] = useState<Mark | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'neutral' | 'good' | 'bad' | 'alt'; text: string } | null>(null);
  const [userResults, setUserResults] = useState<('ok' | 'bad')[]>([]);
  const [stats, setStats] = useState({ lines: 0, perfect: 0, streak: 0 });
  const [orientation, setOrientation] = useState<Color>(color);

  const line = book.lines[lineId];
  const drillPath = useMemo(() => (line ? book.path(line.drill) : []), [line, book]); // named line + theory
  const sans = useMemo(() => drillPath.map((n) => book.san[n]), [drillPath, book]);
  const plyKind = (p: number): 'book' | 'theory' | 'engine' => { const n = drillPath[p]; return n === undefined || !book.isExt(n) ? 'book' : book.isEngine(n) ? 'engine' : 'theory'; };
  const ply = game.cursor;
  const turn: Color = ply % 2 === 0 ? 'w' : 'b';
  const userTurn = turn === color && status === 'playing' && ply < sans.length;
  const expected = sans[ply];
  const userPlies = useMemo(() => sans.map((_, i) => i).filter((i) => (i % 2 === 0 ? 'w' : 'b') === color), [sans, color]);
  const userMoves = userPlies.length;

  // In Learn mode show the idea of the move the user is about to play. At all
  // other times explain the last move on the board, so the opponent's replies
  // get the same treatment as the user's own moves.
  const displayIdea = useMemo<IdeaItem | null>(() => {
    if (status !== 'playing') return null;
    if (userTurn && phase === 'learn' && expected) {
      return { ply, san: expected, idea: explainMove(game.fen, expected, { ply, prevTo: game.plies[ply - 1]?.to }) };
    }
    if (ply > 0) {
      const last = game.plies[ply - 1];
      const fenBefore = ply >= 2 ? game.plies[ply - 2].fen : START_FEN;
      return { ply: ply - 1, san: last.san, idea: explainMove(fenBefore, last.san, { ply: ply - 1, prevTo: game.plies[ply - 2]?.to }) };
    }
    return null;
  }, [status, userTurn, phase, expected, game.fen, game.plies, ply]);

  const familyInfo = useMemo<FamilyInfo | undefined>(() => infoFor(line.group) ?? infoFor(line.family), [line]);
  const lineIdeas = useMemo<IdeaItem[]>(() => drillPath.map((n, i) => {
    const prevTo = i > 0 ? book.uci[drillPath[i - 1]].slice(2, 4) : undefined;
    return { ply: i, san: book.san[n], idea: explainMove(book.fen(book.parent[n]), book.san[n], { ply: i, prevTo }), kind: plyKind(i) };
  }), [drillPath, book]); // eslint-disable-line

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
    // Keep the address bar in step without firing hashchange (which would
    // remount the session and pick a different line).
    const o: Record<string, string> = {};
    query.forEach((v, k) => { o[k] = v; });
    o.drill = String(id);
    o.mode = ph;
    o.color = color;
    try { history.replaceState(null, '', href('practice', o)); } catch { /* address bar only */ }
  }, [game.load, query, color]); // eslint-disable-line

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
        // the drill played every named line it collapsed, so credit them all
        const ids = members.get(lineId) ?? [lineId];
        setProgress((p) => {
          const out = { ...p };
          for (const id of ids) {
            const prev = p[id] ?? { seen: 0, correct: 0, streak: 0, last: 0 };
            out[id] = { seen: prev.seen + 1, correct: prev.correct + (perfect ? 1 : 0), streak: perfect ? prev.streak + 1 : 0, last: Date.now() };
          }
          return out;
        });
      }
      return;
    }
    if (turn === color) return;
    const t = setTimeout(() => {
      game.move(sans[ply]);
      setMark(null);
      setFeedback(null);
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
      haptic('good');
      setUserResults((r) => [...r, moveMistakes > 0 || hintLevel > 0 ? 'bad' : 'ok']);
      const nd = curNode >= 0 ? book.children[curNode].find((k) => book.san[k] === mv!.san) : undefined;
      const g = nd !== undefined ? book.games[nd] : 0;
      const kind = plyKind(ply);
      const ev = nd !== undefined ? book.evalOf(nd) : null;
      setFeedback({ kind: 'good', text: kind === 'engine' ? `${moveLabel(ply, mv.san)} — Stockfish's choice${ev !== null ? ` (${formatCp(ev)})` : ''}` : kind === 'theory' ? `${moveLabel(ply, mv.san)} — the masters' main move${g ? ` (${g.toLocaleString()} games)` : ''}` : `${moveLabel(ply, mv.san)} is the book move` });
      setHintLevel(0);
      setMoveMistakes(0);
      return true;
    }

    // A different book move belongs to a different variation. Say where it
    // leads, then take it back rather than silently switching the drill.
    const curKey = game.keys[game.keys.length - 1];
    const alt = book.continuations(curKey).find((x) => x.san === mv!.san);
    game.move({ from, to, promotion }, false);
    play('wrong');
    haptic('bad');
    setStatus('wrong');
    setMark({ square: to, kind: 'wrong' });
    setMistakes((m) => m + 1);
    setMoveMistakes((m) => m + 1);
    const altLine = alt
      ? (alt.nodes.map((n) => book.nearestBelow(n)).find((x): x is Line => !!x) ?? null)
      : null;
    setFeedback({
      kind: alt ? 'alt' : 'bad',
      text: alt
        ? `${moveLabel(ply, mv.san)} is a book move, but it leads to ${altLine ? altLine.name : 'a different variation'}. This drill is ${line.name}. Play the move from this line.`
        : `${moveLabel(ply, mv.san)} isn't the move in this line. Try again.`,
    });
    setTimeout(() => {
      game.set({ plies: game.stateRef.current.plies.slice(0, ply), cursor: ply });
      setMark(null);
      setStatus('playing');
      if (moveMistakes + 1 >= 2) setHintLevel((h) => Math.max(h, 1));
    }, alt ? 1100 : 700);
    return true;
  }, [userTurn, game, expected, phase, hintLevel, moveMistakes, ply, curNode, book, drillPath, line.name]); // eslint-disable-line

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
    setFeedback({ kind: 'neutral', text: `The move was ${moveLabel(ply, expected)}` });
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
    o.drill = String(lineId);
    o.mode = phase;
    o.color = color;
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
        {/* identity */}
        <header className="panel-head">
          <div className="opening-title">
            <div className="opening-meta">
              <span className="meta-text">Drill</span>
              <span className="meta-text strong">{set.title.length > 38 ? set.title.slice(0, 36) + '…' : set.title}</span>
            </div>
            <h1 className="opening-family" title={reached?.name ?? set.title}>{family}</h1>
            {variation && <div className="opening-variation">{variation}</div>}
          </div>
          <div className="head-actions">
            <button className="icon-btn" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} title="Flip board" aria-label="Flip board"><IconFlip /></button>
          </div>
        </header>

        {/* session setup */}
        <div className="drill-settings">
          <label className="setting-inline">
            <span className="si-label">Side</span>
            <span className="seg" role="radiogroup" aria-label="Side">
              <button className={color === 'w' ? 'active' : ''} onClick={() => setParam('color', 'w')}>White</button>
              <button className={color === 'b' ? 'active' : ''} onClick={() => setParam('color', 'b')}>Black</button>
            </span>
          </label>
          <label className="setting-inline">
            <span className="si-label">Mode</span>
            <span className="seg" role="radiogroup" aria-label="Mode">
              <button className={phase === 'learn' ? 'active' : ''} onClick={() => setParam('mode', 'learn')} title="See each move first, then play it from memory">Learn</button>
              <button className={phase === 'test' ? 'active' : ''} onClick={() => setParam('mode', 'test')} title="Play from memory">Test</button>
            </span>
          </label>
        </div>

        <div className="tab-body drill-body">
          <DrillAbout
            line={line}
            info={familyInfo}
            pgn={book.pgn(line.drill)}
            ideas={lineIdeas}
            current={displayIdea?.ply}
            defaultOpen={false}
            spoiler={phase === 'test' && status === 'playing'}
          />

          {status === 'complete' || status === 'learned' ? (
            <CompleteCard
              learned={status === 'learned'} name={line.name} eco={line.eco} pgn={book.pgn(line.drill)}
              masterPly={drillPath.filter((n) => book.isExt(n) && !book.isEngine(n)).length} enginePly={drillPath.filter((n) => book.isEngine(n)).length} mistakes={mistakes} hints={hints}
              streak={progress[lineId]?.streak ?? 0}
              onNext={() => startLine(pick(lineId), phase)}
              onRetry={() => startLine(lineId, status === 'learned' ? 'test' : phase)}
              onReplay={() => startLine(lineId, 'learn')}
              onExplore={() => go('explore', { line: lineId, color })}
              onSpar={() => go('explore', { moves: sans.join('.'), spar: color })}
              single={pool.length === 1}
            />
          ) : (
            <>
              {/* status */}
              <div className={'feedback fb-' + (feedback?.kind === 'alt' ? 'alt' : status === 'wrong' ? 'bad' : feedback?.kind ?? 'neutral')} aria-live="polite">
                <div className="fb-icon">
                  {feedback?.kind === 'alt' ? <IconInfo size={22} /> : status === 'wrong' || feedback?.kind === 'bad' ? <IconClose size={22} /> : feedback?.kind === 'good' ? <IconCheck size={22} /> : <div className={'turn-dot ' + turn} />}
                </div>
                <div className="fb-body">
                  <div className="fb-title">
                    {status === 'wrong' ? (feedback?.kind === 'alt' ? 'Different variation' : 'Not this one') : userTurn ? (phase === 'learn' ? 'Play the arrow move' : 'Your move') : 'Opponent is playing…'}
                  </div>
                  <div className="fb-text">
                    {feedback?.text ?? (userTurn
                      ? (phase === 'learn'
                        ? `${colorName} plays ${moveLabel(ply, expected)}${plyKind(ply) === 'engine' ? ' (engine line)' : plyKind(ply) === 'theory' ? ' (master theory)' : ''}`
                        : `Find ${colorName}'s ${plyKind(ply) === 'engine' ? 'engine move' : plyKind(ply) === 'theory' ? 'main master move' : 'book move'}`)
                      : 'Watch the reply')}
                  </div>
                </div>
              </div>

              {displayIdea && (
                <MoveIdeaCard
                  item={displayIdea}
                  heading={userTurn && phase === 'learn' ? 'The idea behind this move' : 'Move idea'}
                />
              )}

              {/* progress */}
              <div className="drill-progress">
                <div className="dp-head">
                  <span className="dp-title">Move {Math.min(userResults.length + 1, userMoves)} of {userMoves}</span>
                  <span className="dp-meta">{phase === 'learn' ? 'Learning' : 'From memory'} · {mastered}/{pool.length} mastered</span>
                </div>
                <div className="dots" aria-label="Line progress">
                  {userPlies.map((p, i) => (
                    <span key={i} title={{ book: 'Named line', theory: 'Master theory', engine: 'Engine line' }[plyKind(p)]} className={'dot-step ' + ({ book: '', theory: 'th ', engine: 'eng ' }[plyKind(p)]) + (userResults[i] ?? (i === userResults.length && userTurn ? 'now' : ''))} />
                  ))}
                </div>
              </div>

              {/* actions */}
              <div className="drill-actions">
                <button className="act" onClick={hint} disabled={!userTurn || phase === 'learn' || hintLevel >= 2}><IconHint size={20} /><span>Hint</span></button>
                <button className="act" onClick={reveal} disabled={!userTurn}><IconEye size={20} /><span>Show</span></button>
                <button className="act" onClick={() => startLine(lineId, phase)}><IconReset size={20} /><span>Restart</span></button>
                <button className="act" onClick={() => startLine(pick(lineId), phase)} disabled={pool.length < 2}><IconNext size={20} /><span>Skip</span></button>
              </div>
            </>
          )}

          {/* session */}
          <div className="session-stats" aria-label="This session">
            <div><span className="stat-num">{stats.lines}</span><span className="stat-label">lines done</span></div>
            <div><span className="stat-num good">{stats.perfect}</span><span className="stat-label">perfect</span></div>
            <div><span className="stat-num"><IconFire size={16} /> {stats.streak}</span><span className="stat-label">streak</span></div>
          </div>
        </div>

        <div className="moves-block">
          <div className="moves-head"><span className="mh-title">Moves</span><span className="mh-legend"><i className="lg-book" />book <i className="lg-theory" />masters <i className="lg-engine" />engine</span></div>
          <MoveList plies={game.plies.map((p, i) => ({ san: p.san, book: true, theory: plyKind(i) !== 'book', engine: plyKind(i) === 'engine' }))} cursor={game.cursor} onGoto={() => {}} future={false} empty="The moves of the line appear here." />
        </div>
      </aside>
    </div>
  );
}

function moveLabel(ply: number, san?: string) {
  if (!san) return '';
  return (ply % 2 === 0 ? `${ply / 2 + 1}.` : `${Math.floor(ply / 2) + 1}...`) + san;
}

function CompleteCard({ learned, name, eco, pgn, masterPly, enginePly, mistakes, hints, streak, onNext, onRetry, onReplay, onExplore, onSpar, single }: {
  learned: boolean; name: string; eco: string; pgn: string; masterPly: number; enginePly: number; mistakes: number; hints: number; streak: number;
  onNext: () => void; onRetry: () => void; onReplay: () => void; onExplore: () => void; onSpar: () => void; single: boolean;
}) {
  const perfect = mistakes === 0 && hints === 0;
  return (
    <div className={'complete-card' + (learned ? '' : perfect ? ' perfect' : '')}>
      <div className="complete-icon">{learned ? <IconEye size={30} /> : <IconTrophy size={30} />}</div>
      <h2>{learned ? 'Line learned' : perfect ? 'Perfect!' : 'Line complete'}</h2>
      <div className="complete-name"><EcoTag eco={eco} /> {name}</div>
      <div className="complete-pgn" title={pgn}>{pgn}</div>
      {masterPly > 0 && <div className="complete-theory">Includes {masterPly} plies of master theory past the named line</div>}
      {enginePly > 0 && <div className="complete-engine">{masterPly > 0 ? 'Then' : 'Includes'} {enginePly} plies of Stockfish's line, where master games run out</div>}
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
          {learned && <button className="btn btn-dark btn-sm" onClick={onReplay}><IconPlay size={16} /> Replay lesson</button>}
          {!learned && !single && <button className="btn btn-dark btn-sm" onClick={onRetry}><IconReset size={16} /> Retry</button>}
          <button className="btn btn-dark btn-sm" onClick={onExplore}><IconExplore size={16} /> Explore</button>
          <button className="btn btn-dark btn-sm" onClick={onSpar}><IconRobot size={16} /> Play on vs engine</button>
        </div>
      </div>
    </div>
  );
}

/* =================== Opening info in the drill =================== */
function DrillAbout({ line, info, pgn, ideas, current, defaultOpen, spoiler }: {
  line: Line; info?: FamilyInfo; pgn: string; ideas: IdeaItem[]; current?: number; defaultOpen: boolean; spoiler: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="drill-about">
      <button className="da-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <IconInfo size={16} />
        <span className="da-title">About this opening</span>
        <span className="da-sub">{line.group}</span>
        <IconChevron size={14} className={'da-chev' + (open ? ' open' : '')} />
      </button>
      <p className="da-summary">
        {info?.summary ?? 'A named opening line. Expand this panel to read the plan and the idea behind every move.'}
      </p>
      {open && (
        <div className="da-body">
          {info && <ul className="ideas compact">{info.ideas.map((i) => <li key={i}>{i}</li>)}</ul>}
          <div className="da-line">
            <span className="da-line-label">This drill</span>
            <span className="da-line-name">{line.name}</span>
            {!spoiler && <span className="da-line-pgn">{pgn}</span>}
          </div>
          {spoiler ? (
            <p className="da-locked">The moves and move-by-move ideas are hidden while you play from memory. Switch to Learn to read them again.</p>
          ) : (
            <details className="da-ideas">
              <summary>Move-by-move ideas <span>{ideas.length}</span></summary>
              <MoveIdeaList items={ideas} current={current} />
            </details>
          )}
        </div>
      )}
    </section>
  );
}

/* =================== Practice home =================== */
function PracticeHome() {
  const { book, settings } = useApp();
  const [favs] = useFavorites();
  const [progress] = useProgress();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category>('open');
  const started = book.families
    .filter((f) => f.lines.some((l) => progress[l.id]))
    .sort((a, b) => Math.max(...b.lines.map((l) => progress[l.id]?.last ?? 0)) - Math.max(...a.lines.map((l) => progress[l.id]?.last ?? 0)))
    .slice(0, 6);
  const popular = POPULAR.map((n) => book.families.find((f) => f.name === n)).filter(Boolean).slice(0, 8) as Family[];
  const list = q ? book.families.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())).slice(0, 40) : [];
  const catFamilies = book.families.filter((f) => f.category === cat);
  const totalSeen = Object.keys(progress).length;
  const totalMastered = Object.values(progress).filter(isMastered).length;

  return (
    <div className="page practice-home">
      <header className="page-head">
        <div>
          <div className="eyebrow">Trainer</div>
          <h1>Practice</h1>
          <p className="page-lead">The trainer plays the other side from the book and the masters' main line. Learn a line with arrows, then play it from memory — two perfect runs master it.</p>
        </div>
        <div className="stat-cards">
          <div className="stat-card"><span className="stat-num">{totalSeen}</span><span className="stat-label">lines practised</span></div>
          <div className="stat-card"><span className="stat-num good">{totalMastered}</span><span className="stat-label">mastered</span></div>
        </div>
      </header>

      <div className="search">
        <IconSearch size={20} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an opening to drill…" aria-label="Find an opening" />
      </div>
      {q ? (
        <section>
          <div className="section-title-row"><h2 className="section-title">Results<span className="st-count">{list.length}</span></h2></div>
          <div className="line-list">
            {list.map((f) => <PracticeRow key={f.slug} f={f} progress={progress} />)}
            {!list.length && <p className="muted pad">No openings match “{q}”.</p>}
          </div>
        </section>
      ) : (
        <>
          {(started.length > 0 || favs.length > 0) && (
            <section>
              <div className="section-title-row"><h2 className="section-title">Continue</h2></div>
              <div className="line-list">
                {favs.length > 0 && (
                  <a className="line-row fav-row" href={href('practice', { fav: 1 })}>
                    <span className="lr-icon"><IconStar filled size={20} /></span>
                    <span className="line-main"><span className="line-name"><span className="ln-primary">Your favourites</span></span><span className="line-family">{favs.length} starred {favs.length === 1 ? 'variation' : 'variations'}</span></span>
                    <span className="btn btn-green btn-sm">Drill</span>
                  </a>
                )}
                {started.map((f) => <PracticeRow key={f.slug} f={f} progress={progress} />)}
              </div>
            </section>
          )}

          <section>
            <div className="section-title-row"><h2 className="section-title">Popular openings</h2><span className="st-moves">tap to start a drill</span></div>
            <div className="card-grid">
              {popular.map((f) => {
                const black = isDefence(f.name);
                const m = familyProgress(f, progress);
                return (
                  <a key={f.slug} className="card family-card" href={href('practice', { family: f.slug })}>
                    <div className="card-board"><MiniBoard fen={book.fen(f.root)} settings={settings} flip={black} lastMove={book.uci[f.root]} /></div>
                    <div className="card-body">
                      <div className="card-title">{f.name}</div>
                      <div className="card-foot"><span className="card-count">{f.lines.length} lines</span><span className="style-tag">as {black ? 'Black' : 'White'}</span></div>
                      <div className="progress"><i style={{ width: `${(m / f.lines.length) * 100}%` }} /></div>
                    </div>
                  </a>
                );
              })}
            </div>
          </section>

          <section>
            <div className="section-title-row"><h2 className="section-title">By category</h2></div>
            <div className="chips" role="tablist" aria-label="Category">
              {CATEGORIES.map((c) => (
                <button key={c.id} role="tab" aria-selected={cat === c.id} className={'chip-btn' + (cat === c.id ? ' active' : '')} onClick={() => setCat(c.id)}>{c.name}</button>
              ))}
            </div>
            <p className="section-blurb">{CATEGORIES.find((c) => c.id === cat)?.blurb}</p>
            <div className="line-list">{catFamilies.map((f) => <PracticeRow key={f.slug} f={f} progress={progress} />)}</div>
          </section>
        </>
      )}
    </div>
  );
}

function PracticeRow({ f, progress }: { f: Family; progress: Progress }) {
  const m = familyProgress(f, progress);
  return (
    <div className="line-row practice-row">
      <a className="line-main" href={href('practice', { family: f.slug })}>
        <div className="line-name"><span className="ln-primary">{f.name}</span></div>
        <div className="progress-row"><div className="progress"><i style={{ width: `${(m / f.lines.length) * 100}%` }} /></div><span className="pr-count">{m}/{f.lines.length}</span></div>
      </a>
      <div className="line-actions side-pick">
        <a className="btn btn-dark btn-sm" href={href('practice', { family: f.slug, color: 'w' })} aria-label={`Drill ${f.name} as White`}><span className="side-dot w" />White</a>
        <a className="btn btn-dark btn-sm" href={href('practice', { family: f.slug, color: 'b' })} aria-label={`Drill ${f.name} as Black`}><span className="side-dot b" />Black</a>
      </div>
    </div>
  );
}
