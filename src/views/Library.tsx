import { useDeferredValue, useMemo, useState } from 'react';
import { useApp } from '../App';
import { MiniBoard, EcoTag } from '../components/Parts';
import { IconSearch, IconStar, IconPlay, IconPractice, IconClose, IconCheck } from '../components/Icons';
import { href } from '../lib/router';
import { useFavorites, useProgress, isMastered } from '../lib/storage';
import { POPULAR, infoFor } from '../lib/descriptions';
import type { Book, Family, Line } from '../lib/book';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'e4', label: '1.e4' },
  { id: 'd4', label: '1.d4' },
  { id: 'c4', label: '1.c4' },
  { id: 'Nf3', label: '1.Nf3' },
  { id: 'other', label: 'Other' },
  { id: 'gambit', label: 'Gambits' },
  { id: 'fav', label: 'Favourites' },
];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

let searchIndex: { text: string; moves: string; name: string }[] | null = null;
function getIndex(book: Book) {
  if (!searchIndex) {
    searchIndex = book.lines.map((l) => {
      const moves = norm(book.sans(l.node).join(' '));
      return { text: norm(`${l.name} ${l.eco} ${moves}`), moves, name: norm(l.name) };
    });
  }
  return searchIndex;
}

export function familyProgress(f: Family, progress: Record<string, { streak: number }>) {
  let m = 0;
  for (const l of f.lines) if (isMastered(progress[l.id] as never)) m++;
  return m;
}

export function Library() {
  const { book, settings } = useApp();
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [filter, setFilter] = useState('all');
  const [favs, setFavs] = useFavorites();
  const [progress] = useProgress();

  const results = useMemo(() => {
    const clean = norm(dq).replace(/\d+\.+/g, ' ').replace(/[+#!?]/g, '').trim().replace(/\s+/g, ' ');
    const terms = clean.split(' ').filter(Boolean);
    if (!terms.length) return null;
    const idx = getIndex(book);
    const hits: { l: Line; score: number }[] = [];
    for (let i = 0; i < idx.length; i++) {
      const e = idx[i];
      let score = -1;
      if (e.moves === clean) score = 0; // exact move sequence
      else if (e.moves.startsWith(clean + ' ')) score = 1; // continues the sequence
      else if (e.name.startsWith(clean)) score = 2;
      else if (terms.every((t) => e.text.includes(t))) score = 3;
      if (score >= 0) hits.push({ l: book.lines[i], score });
    }
    hits.sort((a, b) => a.score - b.score || a.l.ply - b.l.ply || a.l.name.localeCompare(b.l.name));
    return hits.slice(0, 150).map((h) => h.l);
  }, [dq, book]);

  const families = useMemo(() => {
    return book.families.filter((f) => {
      if (filter === 'all' || filter === 'fav') return true;
      if (filter === 'gambit') return /gambit/i.test(f.name) || f.lines.some((l) => /gambit/i.test(l.name) && l.ply <= 6);
      if (filter === 'other') return !['e4', 'd4', 'c4', 'Nf3'].includes(f.firstMove);
      return f.firstMove === filter;
    });
  }, [book, filter]);

  const popular = POPULAR.map((n) => book.families.find((f) => f.name === n)).filter(Boolean) as Family[];
  const toggleFav = (id: number) => setFavs((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  const totalMastered = Object.values(progress).filter(isMastered).length;

  return (
    <div className="page library">
      <header className="page-head">
        <div>
          <h1>Opening Library</h1>
          <p className="muted">{book.lines.length.toLocaleString()} variations · {book.families.length} openings · {book.san.length.toLocaleString()} positions{totalMastered > 0 && <> · <span className="good">{totalMastered} mastered</span></>}</p>
        </div>
      </header>

      <div className="search">
        <IconSearch size={20} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ECO or moves (e.g. Najdorf, B90, e4 c5)" aria-label="Search openings" />
        {q && <button className="icon-btn" onClick={() => setQ('')} aria-label="Clear search"><IconClose size={18} /></button>}
      </div>

      {results ? (
        <section>
          <h2 className="section-title">{results.length === 150 ? '150+' : results.length} results</h2>
          <LineList lines={results} book={book} favs={favs} toggleFav={toggleFav} progress={progress} showFamily />
          {!results.length && <p className="muted pad">No variations match “{q}”.</p>}
        </section>
      ) : (
        <>
          <div className="chips" role="tablist">
            {FILTERS.map((f) => (
              <button key={f.id} className={'chip-btn' + (filter === f.id ? ' active' : '')} onClick={() => setFilter(f.id)}>{f.label}{f.id === 'fav' && favs.length > 0 && <span className="chip-count">{favs.length}</span>}</button>
            ))}
          </div>
          {filter === 'fav' ? (
            <section>
              <h2 className="section-title">Favourite variations</h2>
              {favs.length ? <LineList lines={favs.map((id) => book.lines[id]).filter(Boolean)} book={book} favs={favs} toggleFav={toggleFav} progress={progress} showFamily />
                : <p className="muted pad">Star a variation in the Explorer or the Library to keep it here.</p>}
            </section>
          ) : (
            <>
              {filter === 'all' && (
                <section>
                  <h2 className="section-title">Popular openings</h2>
                  <div className="card-grid">
                    {popular.map((f) => <FamilyCard key={f.slug} f={f} book={book} settings={settings} mastered={familyProgress(f, progress)} />)}
                  </div>
                </section>
              )}
              <section>
                <h2 className="section-title">{filter === 'all' ? 'All openings' : FILTERS.find((x) => x.id === filter)?.label + ' openings'} <span className="muted">({families.length})</span></h2>
                <div className="card-grid">
                  {families.map((f) => <FamilyCard key={f.slug} f={f} book={book} settings={settings} mastered={familyProgress(f, progress)} />)}
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

function FamilyCard({ f, book, settings, mastered }: { f: Family; book: Book; settings: ReturnType<typeof useApp>['settings']; mastered: number }) {
  const info = infoFor(f.name);
  const black = /defen[cs]e|counter/i.test(f.name);
  return (
    <a className="card family-card" href={href('library/' + f.slug)}>
      <div className="card-board"><MiniBoard fen={book.fen(f.root)} settings={settings} flip={black} lastMove={book.uci[f.root]} /></div>
      <div className="card-body">
        <div className="card-title">{f.name}</div>
        <div className="card-meta">
          <EcoTag eco={f.ecoMin === f.ecoMax ? f.ecoMin : `${f.ecoMin}–${f.ecoMax}`} />
          <span className="muted small">{f.lines.length} {f.lines.length === 1 ? 'line' : 'lines'}</span>
          {info && <span className="style-tag">{info.style}</span>}
        </div>
        {mastered > 0 && (
          <div className="progress" title={`${mastered} of ${f.lines.length} mastered`}><i style={{ width: `${(mastered / f.lines.length) * 100}%` }} /></div>
        )}
      </div>
    </a>
  );
}

export function LineList({ lines, book, favs, toggleFav, progress, showFamily, familyName }: {
  lines: Line[]; book: Book; favs: number[]; toggleFav: (id: number) => void; progress: Record<string, { streak: number }>; showFamily?: boolean; familyName?: string;
}) {
  return (
    <div className="line-list">
      {lines.map((l) => {
        const label = showFamily ? l.name : (familyName && l.family !== familyName ? l.name.replace(familyName, '').replace(/^[\s:,]+/, '') || l.name : l.variation || 'Main line');
        const mastered = isMastered(progress[l.id] as never);
        return (
          <div className="line-row" key={l.id}>
            <a className="line-main" href={href('explore', { line: l.id })}>
              <div className="line-name">
                <EcoTag eco={l.eco} />
                <span>{label}</span>
                {mastered && <span className="mastered" title="Mastered"><IconCheck size={12} /></span>}
              </div>
              <div className="line-pgn">{book.pgn(l.node)}</div>
            </a>
            <div className="line-actions">
              <a className="icon-btn" href={href('explore', { line: l.id, auto: 1 })} title="Play through" aria-label="Play through"><IconPlay size={16} /></a>
              <a className="icon-btn" href={href('practice', { line: l.id })} title="Practice" aria-label="Practice"><IconPractice size={16} /></a>
              <button className={'icon-btn' + (favs.includes(l.id) ? ' fav' : '')} onClick={() => toggleFav(l.id)} title="Favourite" aria-label="Favourite"><IconStar size={16} filled={favs.includes(l.id)} /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
