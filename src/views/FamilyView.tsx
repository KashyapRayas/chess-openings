import { useMemo, useState } from 'react';
import { useApp } from '../App';
import { MiniBoard, EcoTag, ScoreBar } from '../components/Parts';
import { IconBack, IconExplore, IconPlay, IconPractice, IconSearch, IconChevron } from '../components/Icons';
import { href } from '../lib/router';
import { useFavorites, useProgress } from '../lib/storage';
import { infoFor } from '../lib/descriptions';
import { LineList, familyProgress, playsBlack } from './Library';
import { CATEGORIES, type Line } from '../lib/book';

export function FamilyView({ slug }: { slug: string }) {
  const { book, settings } = useApp();
  const f = book.familyBySlug.get(slug);
  const [favs, setFavs] = useFavorites();
  const [progress] = useProgress();
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    if (!f) return [];
    const needle = q.toLowerCase();
    const m = new Map<string, Line[]>();
    for (const l of f.lines) {
      if (needle && !(l.name + ' ' + l.eco + ' ' + book.sans(l.node).join(' ')).toLowerCase().includes(needle)) continue;
      const arr = m.get(l.family);
      if (arr) arr.push(l); else m.set(l.family, [l]);
    }
    return [...m.entries()];
  }, [f, q, book]);

  if (!f) return <div className="page"><a className="back" href={href('library')}><IconBack size={18} /> Library</a><p>Opening not found.</p></div>;
  const info = infoFor(f.name);
  const black = playsBlack(f.name);
  const mastered = familyProgress(f, progress);
  const cat = CATEGORIES.find((c) => c.id === f.category);
  const extended = f.lines.filter((l) => l.extPly > 0).length;
  const deepest = Math.max(...f.lines.map((l) => book.depth[l.end]));
  const g = book.games[f.root];
  const toggleFav = (id: number) => setFavs((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  return (
    <div className="page family">
      <nav className="crumbs" aria-label="Breadcrumb">
        <a href={href('library')}><IconBack size={16} /> Library</a>
        <IconChevron size={13} />
        <span>{cat?.name}</span>
      </nav>

      <section className="family-hero">
        <div className="hero-board"><MiniBoard fen={book.fen(f.root)} settings={settings} flip={black} lastMove={book.uci[f.root]} /></div>
        <div className="hero-body">
          <div className="hero-meta">
            <EcoTag eco={f.ecoMin === f.ecoMax ? f.ecoMin : `${f.ecoMin}–${f.ecoMax}`} />
            {info && <span className="style-tag">{info.style}</span>}
          </div>
          <h1>{f.name}</h1>
          <div className="hero-pgn">{book.pgn(f.root)}</div>
          {info && <p className="hero-summary">{info.summary}</p>}
          {info && (
            <ul className="ideas">
              {info.ideas.map((i) => <li key={i}>{i}</li>)}
            </ul>
          )}

          <div className="hero-stats">
            <div className="hs"><span className="hs-num">{f.lines.length}</span><span className="hs-label">variations</span></div>
            <div className="hs"><span className="hs-num">{extended}</span><span className="hs-label">with master theory</span></div>
            <div className="hs"><span className="hs-num">{Math.ceil(deepest / 2)}</span><span className="hs-label">moves deepest</span></div>
            <div className="hs"><span className="hs-num">{mastered}</span><span className="hs-label">mastered</span></div>
          </div>
          {g > 0 && (
            <div className="hero-score">
              <span className="hs-label">Results in {g.toLocaleString()} recent strong games</span>
              <ScoreBar white={book.whitePct[f.root]} draw={book.drawPct[f.root]} games={g} />
            </div>
          )}

          <div className="hero-actions">
            <a className="btn btn-green" href={href('practice', { family: f.slug })}><IconPractice size={18} /> Practice all lines</a>
            <a className="btn btn-dark" href={href('explore', { node: f.root, color: black ? 'b' : 'w' })}><IconExplore size={18} /> Explore</a>
            <a className="btn btn-dark" href={href('explore', { main: f.root, auto: 1, color: black ? 'b' : 'w' })}><IconPlay size={18} /> Play main line</a>
          </div>
        </div>
      </section>

      <div className="family-list-head">
        <h2 className="section-title">Variations<span className="st-count">{f.lines.length}</span></h2>
        <div className="search small-search">
          <IconSearch size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${f.lines.length} variations…`} aria-label="Filter variations" />
        </div>
      </div>

      {groups.map(([name, lines]) => (
        <section key={name} className="variation-group">
          {groups.length > 1 && <h3 className="group-head">{name}<span className="st-count">{lines.length}</span></h3>}
          <LineList lines={lines} book={book} favs={favs} toggleFav={toggleFav} progress={progress} familyName={name} />
        </section>
      ))}
      {!groups.length && <p className="muted pad">No variations match “{q}”.</p>}
    </div>
  );
}
