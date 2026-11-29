import { useEffect } from 'react';
import { THEMES, PIECE_SETS, pieceUrl } from '../components/Board';
import { Toggle } from '../components/Parts';
import { IconClose } from '../components/Icons';
import type { Settings } from '../lib/storage';
import { play } from '../lib/sound';

export function SettingsModal({ settings, setSettings, onClose }: { settings: Settings; setSettings: (f: (s: Settings) => Settings) => void; onClose: () => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Settings">
        <header className="modal-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><IconClose /></button>
        </header>
        <div className="modal-body">
          <h3>Board</h3>
          <div className="theme-grid">
            {Object.entries(THEMES).map(([id, t]) => (
              <button key={id} className={'theme-opt' + (settings.theme === id ? ' active' : '')} onClick={() => set('theme', id)}>
                <span className="theme-swatch">
                  <i style={{ background: t.light }} /><i style={{ background: t.dark }} /><i style={{ background: t.dark }} /><i style={{ background: t.light }} />
                </span>
                <span>{t.name}</span>
              </button>
            ))}
          </div>
          <h3>Pieces</h3>
          <div className="theme-grid">
            {Object.entries(PIECE_SETS).map(([id, name]) => (
              <button key={id} className={'theme-opt' + (settings.pieces === id ? ' active' : '')} onClick={() => set('pieces', id)}>
                <span className="piece-swatch" style={{ background: THEMES[settings.theme]?.dark }}>
                  <img src={pieceUrl(id, 'w', 'n')} alt="" /><img src={pieceUrl(id, 'b', 'q')} alt="" />
                </span>
                <span>{name}</span>
              </button>
            ))}
          </div>
          <h3>Piece animation</h3>
          <div className="seg wide">
            {(['none', 'fast', 'normal', 'slow'] as const).map((a) => (
              <button key={a} className={settings.animation === a ? 'active' : ''} onClick={() => set('animation', a)}>{a[0].toUpperCase() + a.slice(1)}</button>
            ))}
          </div>
          <h3>Gameplay</h3>
          <div className="setting-row"><span>Sounds</span><Toggle on={settings.sound} onChange={(v) => { set('sound', v); if (v) setTimeout(() => play('move'), 30); }} label="Sounds" /></div>
          <div className="setting-row"><span>Show legal moves</span><Toggle on={settings.legal} onChange={(v) => set('legal', v)} label="Show legal moves" /></div>
          <div className="setting-row"><span>Board coordinates</span><Toggle on={settings.coords} onChange={(v) => set('coords', v)} label="Board coordinates" /></div>
          <div className="setting-row"><span>Engine best-move arrow</span><Toggle on={settings.arrows} onChange={(v) => set('arrows', v)} label="Engine arrow" /></div>
          <p className="muted small credits">
            Opening names: lichess chess-openings (CC0). Theory continuations: lichess masters database. Game statistics: lichess broadcast database (CC0), players rated 2000+. Pieces: Colin M.L. Burnett (GPLv2+), Armando H. Marroquin (GPLv2+), Alexis Luengas (Apache 2.0). Engine: Stockfish 19 / stockfish.js (GPLv3).
            Tip: right-click and drag on the board to draw arrows; right-click a square to mark it. Use ← → to step through moves, F to flip.
          </p>
        </div>
      </div>
    </div>
  );
}
