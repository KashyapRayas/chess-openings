import { createContext, useContext, useEffect, useState } from 'react';
import { loadBook, type Book } from './lib/book';
import { useRoute, href } from './lib/router';
import { useSettings, type Settings } from './lib/storage';
import { setSoundEnabled } from './lib/sound';
import { IconExplore, IconGithub, IconLibrary, IconPractice, IconSettings, Logo } from './components/Icons';

/** The public source: anyone can read it, fork it and make their own tweaks. */
const REPO_URL = 'https://github.com/KashyapRayas/chess-openings';
import { Spinner } from './components/Parts';
import { SettingsModal } from './views/SettingsModal';
import { Explorer } from './views/Explorer';
import { Library } from './views/Library';
import { FamilyView } from './views/FamilyView';
import { Practice } from './views/Practice';

interface Ctx { book: Book; settings: Settings; setSettings: (s: Settings | ((p: Settings) => Settings)) => void; openSettings: () => void }
const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

const NAV = [
  { id: 'explore', label: 'Explore', icon: IconExplore },
  { id: 'library', label: 'Library', icon: IconLibrary },
  { id: 'practice', label: 'Practice', icon: IconPractice },
];

export default function App() {
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState('');
  const [settings, setSettings] = useSettings();
  const [showSettings, setShowSettings] = useState(false);
  const route = useRoute();
  const view = route.path[0] || 'explore';

  useEffect(() => { loadBook().then(setBook, (e) => setError(String(e))); }, []);
  useEffect(() => setSoundEnabled(settings.sound), [settings.sound]);
  useEffect(() => { window.scrollTo(0, 0); }, [view, route.path[1]]);

  let content: JSX.Element;
  if (!book) content = <div className="center-fill">{error ? <p>Could not load the opening book: {error}</p> : <Spinner />}</div>;
  else if (view === 'library' && route.path[1]) content = <FamilyView slug={route.path[1]} key={route.path[1]} />;
  else if (view === 'library') content = <Library />;
  else if (view === 'practice') content = <Practice key={route.query.toString()} query={route.query} />;
  else content = <Explorer query={route.query} />;

  const ctx: Ctx | null = book ? { book, settings, setSettings, openSettings: () => setShowSettings(true) } : null;
  return (
    <div className={'app view-' + view}>
      <nav className="sidebar" aria-label="Main">
        <a className="brand" href={href('explore')}>
          <Logo size={34} />
          <span className="brand-text">Openings</span>
        </a>
        {NAV.map((n) => (
          <a key={n.id} href={href(n.id)} className={'nav-item' + (view === n.id ? ' active' : '')}>
            <n.icon size={22} />
            <span>{n.label}</span>
          </a>
        ))}
        <div className="grow" />
        <a className="nav-item nav-github" href={REPO_URL} target="_blank" rel="noopener noreferrer" title="View the source on GitHub, fork it and make it your own">
          <IconGithub size={22} />
          <span>GitHub</span>
        </a>
        <button className="nav-item" onClick={() => setShowSettings(true)}>
          <IconSettings size={22} />
          <span>Settings</span>
        </button>
      </nav>
      <main className="main">
        {ctx ? <AppCtx.Provider value={ctx}>{content}</AppCtx.Provider> : content}
      </main>
      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <a key={n.id} href={href(n.id)} className={'tab' + (view === n.id ? ' active' : '')}>
            <n.icon size={22} />
            <span>{n.label}</span>
          </a>
        ))}
        <a className="tab" href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="Source on GitHub">
          <IconGithub size={22} />
          <span>GitHub</span>
        </a>
        <button className="tab" onClick={() => setShowSettings(true)}>
          <IconSettings size={22} />
          <span>Settings</span>
        </button>
      </nav>
      {showSettings && <SettingsModal settings={settings} setSettings={setSettings} onClose={() => setShowSettings(false)} />}
    </div>
  );
}
