import { useDeferredValue, useMemo, useState } from 'react';
import { useApp } from '../App';
import { MiniBoard, EcoTag } from '../components/Parts';
import { IconSearch, IconStar, IconPlay, IconPractice, IconClose, IconCheck, IconChevron } from '../components/Icons';
import { href } from '../lib/router';
import { useFavorites, useProgress, isMastered } from '../lib/storage';
import { POPULAR, infoFor } from '../lib/descriptions';
import { CATEGORIES, type Book, type Category, type Family, type Line } from '../lib/book';

type Filter = 'all' | Category | 'gambit' | 'fav';
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const CARD_MIN = 4; // families with fewer lines go in the compact list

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
export const isGambitFamily = (f: Family) => /gambit/i.test(f.name) || f.lines.some((l) => /gambit/i.test(l.name) && l.ply <= 6);
export const playsBlack = (name: string) => /defen[cs]e|counter/i.test(name);

export function Library() {
  const { book } = useApp();
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [filter, setFilter] = useState<Filter>('all');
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
      if (e.moves === clean) score = 0;
      else if (e.moves.startsWith(clean + ' ')) score = 1;
      else if (e.name.startsWith(clean)) score = 2;
      else if (terms.every((t) => e.text.includes(t))) score = 3;
      if (score >= 0) hits.push({ l: book.lines[i], score });
    }
    hits.sort((a, b) => a.score - b.score || a.l.ply - b.l.ply || a.l.name.localeCompare(b.l.name));
    return hits.slice(0, 150).map((h) => h.l);
  }, [dq, book]);

  const popular = POPULAR.map((n) => book.families.find((f) => f.name === n)).filter(Boolean) as Family[];
  const toggleFav = (id: number) => setFavs((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  const totalMastered = Object.values(progress).filter(isMastered).length;
  const extended = useMemo(() => book.lines.filter((l) => l.extPly > l.engPly).length, [book]);
  const engined = useMemo(() => book.lines.filter((l) => l.engPly > 0).length, [book]);
  const byCat = useMemo(() => {
    const m = new Map<Category, Family[]>();
    for (const c of CATEGORIES) m.set(c.id, []);
    for (const f of book.families) m.get(f.category)!.push(f);
    return m;
  }, [book]);
  const count = (f: Filter) => f === 'all' ? book.families.length : f === 'fav' ? favs.length : f === 'gambit' ? book.families.filter(isGambitFamily).length : byCat.get(f)!.length;

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    ...CATEGORIES.map((c) => ({ id: c.id as Filter, label: c.name.replace(' Defences', '').replace(' Openings', '').replace(' Games', '') })),
    { id: 'gambit', label: 'Gambits' },
    { id: 'fav', label: 'Favourites' },
  ];

  return (
    <div className="page library">
      <header className="page-head">
        <div>
          <div className="eyebrow">Catalog</div>
          <h1>Opening Library</h1>
          <p className="page-sub">
            <span><b>{book.lines.length.toLocaleString()}</b> variations</span>
            <span><b>{book.families.length}</b> openings</span>
            <span><b>{extended.toLocaleString()}</b> with master theory</span>
            {engined > 0 && <span><b>{engined.toLocaleString()}</b> with engine lines</span>}
            {totalMastered > 0 && <span className="good"><b>{totalMastered}</b> mastered</span>}
          </p>
        </div>
      </header>

      <div className="library-tools">
        <div className="search">
          <IconSearch size={20} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search openings, ECO codes or moves" aria-label="Search openings" />
          {q && <button className="icon-btn" onClick={() => setQ('')} aria-label="Clear search"><IconClose size={18} /></button>}
        </div>
        {!results && (
          <div className="chips" role="tablist" aria-label="Category">
            {chips.map((c) => (
              <button key={c.id} role="tab" aria-selected={filter === c.id} className={'chip-btn' + (filter === c.id ? ' active' : '')} onClick={() => setFilter(c.id)}>
                {c.label}<span className="chip-count">{count(c.id)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {results ? (
        <section>
          <SectionTitle title="Search results" meta={results.length === 150 ? '150+' : String(results.length)} />
          {results.length ? <LineList lines={results} book={book} favs={favs} toggleFav={toggleFav} progress={progress} showFamily /> : <p className="muted pad">No variations match “{q}”.</p>}
        </section>
      ) : filter === 'fav' ? (
        <section>
          <SectionTitle title="Favourite variations" meta={String(favs.length)} />
          {favs.length ? <LineList lines={favs.map((id) => book.lines[id]).filter(Boolean)} book={book} favs={favs} toggleFav={toggleFav} progress={progress} showFamily />
            : <p className="muted pad">Star a variation in the Explorer or the Library to keep it here.</p>}
        </section>
      ) : filter === 'gambit' ? (
        <FamilyGroup title="Gambits" blurb="Openings where one side offers material for time, space or attack." families={book.families.filter(isGambitFamily)} progress={progress} />
      ) : filter === 'all' ? (
        <>
          <FamilyGroup title="Popular openings" blurb="The systems you will meet most often." families={popular} progress={progress} noCompact />
          {CATEGORIES.map((c) => (
            <FamilyGroup key={c.id} title={c.name} moves={c.moves} blurb={c.blurb} families={byCat.get(c.id)!} progress={progress} onMore={() => { setFilter(c.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} limit={8} />
          ))}
        </>
      ) : (
        (() => { const c = CATEGORIES.find((x) => x.id === filter)!; return <FamilyGroup title={c.name} moves={c.moves} blurb={c.blurb} families={byCat.get(c.id)!} progress={progress} />; })()
      )}
    </div>
  );
}

function SectionTitle({ title, meta, moves, action }: { title: string; meta?: string; moves?: string; action?: React.ReactNode }) {
  return (
    <div className="section-title-row">
      <h2 className="section-title">{title}{meta && <span className="st-count">{meta}</span>}</h2>
      {moves && <span className="st-moves">{moves}</span>}
      <span className="grow" />
      {action}
    </div>
  );
}

function FamilyGroup({ title, moves, blurb, families, progress, limit, onMore, noCompact }: {
  title: string; moves?: string; blurb?: string; families: Family[]; progress: Record<string, { streak: number }>; limit?: number; onMore?: () => void; noCompact?: boolean;
}) {
  const { book, settings } = useApp();
  const big = noCompact ? families : families.filter((f) => f.lines.length >= CARD_MIN);
  const small = noCompact ? [] : families.filter((f) => f.lines.length < CARD_MIN);
  const shown = limit ? big.slice(0, limit) : big;
  const hidden = families.length - shown.length - (limit ? 0 : small.length);
  if (!families.length) return null;
  return (
    <section className="family-group">
      <SectionTitle title={title} meta={String(families.length)} moves={moves}
        action={limit && hidden > 0 && onMore ? <button className="link-btn" onClick={onMore}>See all <IconChevron size={14} /></button> : undefined} />
      {blurb && <p className="section-blurb">{blurb}</p>}
      <div className="card-grid">
        {shown.map((f) => <FamilyCard key={f.slug} f={f} book={book} settings={settings} mastered={familyProgress(f, progress)} />)}
      </div>
      {!limit && small.length > 0 && (
        <div className="compact-list">
          <div className="cl-title">More {title.toLowerCase()}</div>
          <div className="cl-grid">
            {small.map((f) => (
              <a key={f.slug} className="cl-item" href={href('library/' + f.slug)}>
                <span className="cl-name">{f.name}</span>
                <span className="cl-meta"><EcoTag eco={f.ecoMin} /> {f.lines.length}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function FamilyCard({ f, book, settings, mastered }: { f: Family; book: Book; settings: ReturnType<typeof useApp>['settings']; mastered: number }) {
  const info = infoFor(f.name);
  return (
    <a className="card family-card" href={href('library/' + f.slug)}>
      <div className="card-board"><MiniBoard fen={book.fen(f.root)} settings={settings} flip={playsBlack(f.name)} lastMove={book.uci[f.root]} /></div>
      <div className="card-body">
        <div className="card-title">{f.name}</div>
        <div className="card-moves">{book.pgn(f.root)}</div>
        <div className="card-foot">
          <EcoTag eco={f.ecoMin === f.ecoMax ? f.ecoMin : `${f.ecoMin}–${f.ecoMax}`} />
          <span className="card-count">{f.lines.length} {f.lines.length === 1 ? 'line' : 'lines'}</span>
          {info && <span className="style-tag">{info.style}</span>}
        </div>
        <div className="progress" title={`${mastered} of ${f.lines.length} mastered`}><i style={{ width: `${(mastered / f.lines.length) * 100}%` }} /></div>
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
        let primary: string, secondary = '';
        if (showFamily) { primary = l.variation || l.family; secondary = l.variation ? l.family : ''; }
        else if (familyName && l.family !== familyName) { primary = l.name.replace(familyName, '').replace(/^[\s:,]+/, '') || l.name; }
        else if (l.variation) primary = l.variation;
        else {
          const root = book.familyBySlug.get(book.families.find((f) => f.name === l.group)?.slug ?? '')?.root;
          const last = l.ply % 2 === 1 ? `${(l.ply + 1) / 2}.${book.san[l.node]}` : `${l.ply / 2}…${book.san[l.node]}`;
          primary = l.node === root ? 'Main line' : `Main line · ${last}`;
        }
        const mastered = isMastered(progress[l.id] as never);
        return (
          <div className="line-row" key={l.id}>
            <span className="lr-eco"><EcoTag eco={l.eco} /></span>
            <a className="line-main" href={href('explore', { line: l.id })}>
              <div className="line-name">
                <span className="ln-primary">{primary}</span>
                {mastered && <span className="mastered" title="Mastered"><IconCheck size={12} /></span>}
              </div>
              {secondary && <div className="line-family">{secondary}</div>}
              <div className="line-pgn">
                <span>{book.pgn(l.node)}</span>
                {l.extPly > l.engPly && <span className="theory-badge" title={`Master theory continues ${l.extPly - l.engPly} plies`}>+{l.extPly - l.engPly} theory</span>}
                {l.engPly > 0 && <span className="engine-badge" title={`Stockfish's line continues ${l.engPly} plies where master games run out`}>+{l.engPly} engine</span>}
              </div>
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
