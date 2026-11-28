import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  hint?: string;
  checked?: boolean;
  danger?: boolean;
  group?: string;
}

/** Popover menu on desktop, bottom sheet on touch screens. */
export function Menu({ trigger, items, title, align = 'right' }: { trigger: (open: () => void, isOpen: boolean) => ReactNode; items: MenuItem[]; title?: string; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  const groups: [string, MenuItem[]][] = [];
  for (const it of items) {
    const g = it.group ?? '';
    const last = groups[groups.length - 1];
    if (last && last[0] === g) last[1].push(it); else groups.push([g, [it]]);
  }
  return (
    <div className="menu-anchor" ref={ref}>
      {trigger(() => setOpen((o) => !o), open)}
      {open && (
        <>
          <div className="menu-scrim" onPointerDown={() => setOpen(false)} />
          <div className={'menu menu-' + align} role="menu">
            {title && <div className="menu-title">{title}</div>}
            {groups.map(([g, its], gi) => (
              <div className="menu-group" key={gi}>
                {g && <div className="menu-group-label">{g}</div>}
                {its.map((it) => (
                  <button key={it.label} role="menuitem" className={'menu-item' + (it.danger ? ' danger' : '')} onClick={() => { setOpen(false); it.onSelect(); }}>
                    <span className="mi-icon">{it.icon}</span>
                    <span className="mi-label">{it.label}</span>
                    {it.checked !== undefined && <span className={'mi-check' + (it.checked ? ' on' : '')} />}
                    {it.hint && <kbd className="mi-hint">{it.hint}</kbd>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
