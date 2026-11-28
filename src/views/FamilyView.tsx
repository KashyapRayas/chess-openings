import { useMemo, useState } from 'react';
import { useApp } from '../App';
import { MiniBoard, EcoTag } from '../components/Parts';
import { IconBack, IconExplore, IconPlay, IconPractice, IconSearch } from '../components/Icons';
import { href } from '../lib/router';
import { useFavorites, useProgress } from '../lib/storage';
import { infoFor } from '../lib/descriptions';
import { LineList, familyProgress } from './Library';
import type { Line } from '../lib/book';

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
      const key = l.family;
      const arr = m.get(key);
      if (arr) arr.push(l); else m.set(key, [l]);
    }
    return [...m.entries()];
  }, [f, q, book]);

  if (!f) return <div className="page"><a className="back" href={href('library')}><IconBack size={18} /> Library</a><p>Opening not found.</p></div>;
  const info = infoFor(f.name);
  const black = /defen[cs]e|counter/i.test(f.name);
  const mastered = familyProgress(f, progress);
  const main = f.lines[0];
  const toggleFav = (id: number) => setFavs((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  return (
    <div className="page family">
      <a className="back" href={href('library')}><IconBack size={18} /> Library</a>
      <section className="family-hero">
        <div className="hero-board"><MiniBoard fen={book.fen(f.root)} settings={settings} flip={black} lastMove={book.uci[f.root]} /></div>
        <div className="hero-body">
          <div className="card-meta">
            <EcoTag eco={f.ecoMin === f.ecoMax ? f.ecoMin : `${f.ecoMin}–${f.ecoMax}`} />
            {info && <span className="style-tag">{info.style}</span>}
            <span className="muted small">{f.lines.length} variations</span>
          </div>
          <h1>{f.name}</h1>
          <div className="hero-pgn">{book.pgn(f.root)}</div>
          {info && <p className="hero-summary">{info.summary}</p>}
          {info && (
            <ul className="ideas">
              {info.ideas.map((i) => <li key={i}>{i}</li>)}
            </ul>
          )}
          <div className="progress-row">
            <div className="progress big"><i style={{ width: `${(mastered / f.lines.length) * 100}%` }} /></div>
            <span className="muted small">{mastered}/{f.lines.length} mastered</span>
          </div>
          <div className="row-gap">
            <a className="btn btn-green" href={href('practice', { family: f.slug })}><IconPractice size={18} /> Practice all lines</a>
            <a className="btn btn-dark" href={href('explore', { node: f.root, color: black ? 'b' : 'w' })}><IconExplore size={18} /> Explore</a>
            <a className="btn btn-dark" href={href('explore', { line: main.id, auto: 1, color: black ? 'b' : 'w' })}><IconPlay size={18} /> Play main line</a>
          </div>
        </div>
      </section>

      <div className="search small-search">
        <IconSearch size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${f.lines.length} variations…`} aria-label="Filter variations" />
      </div>

      {groups.map(([name, lines]) => (
        <section key={name}>
          {groups.length > 1 || name !== f.name ? <h2 className="section-title">{name} <span className="muted">({lines.length})</span></h2> : null}
          <LineList lines={lines} book={book} favs={favs} toggleFav={toggleFav} progress={progress} familyName={name} />
        </section>
      ))}
      {!groups.length && <p className="muted pad">No variations match “{q}”.</p>}
    </div>
  );
}
