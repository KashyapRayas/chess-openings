import { useCallback, useEffect, useState } from 'react';

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem('cv:' + key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch { return fallback; }
}
export function loadRaw<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem('cv:' + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
export function save(key: string, v: unknown) {
  try { localStorage.setItem('cv:' + key, JSON.stringify(v)); } catch { /* quota */ }
}

const listeners = new Map<string, Set<() => void>>();
function emit(key: string) { listeners.get(key)?.forEach((f) => f()); }

/** a tiny shared store backed by localStorage */
export function useStored<T>(key: string, fallback: T, merge = false): [T, (v: T | ((p: T) => T)) => void] {
  const read = useCallback(() => (merge ? load(key, fallback) : loadRaw(key, fallback)), [key]); // eslint-disable-line
  const [val, setVal] = useState<T>(read);
  useEffect(() => {
    const f = () => setVal(read());
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(f);
    return () => { set!.delete(f); };
  }, [key, read]);
  const update = useCallback((v: T | ((p: T) => T)) => {
    const cur = read();
    const next = typeof v === 'function' ? (v as (p: T) => T)(cur) : v;
    save(key, next);
    emit(key);
  }, [key, read]);
  return [val, update];
}

export interface Settings {
  theme: string;
  pieces: string;
  sound: boolean;
  animation: 'fast' | 'normal' | 'slow' | 'none';
  legal: boolean;
  coords: boolean;
  engine: boolean;
  arrows: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  theme: 'mint', pieces: 'cburnett', sound: true, animation: 'normal', legal: true, coords: true, engine: false, arrows: true,
};
/** Settings saved before the Studio look: the old default board (Green) becomes Mint, once. */
export function migrateSettings() {
  const raw = loadRaw<(Partial<Settings> & { rev?: number }) | null>('settings', null);
  if (!raw || raw.rev) return;
  save('settings', { ...raw, theme: !raw.theme || raw.theme === 'green' ? 'mint' : raw.theme, rev: 2 });
}
export const useSettings = () => useStored<Settings>('settings', DEFAULT_SETTINGS, true);

export interface LineProgress { seen: number; correct: number; streak: number; last: number }
export type Progress = Record<string, LineProgress>;
export const useProgress = () => useStored<Progress>('progress', {});
export const useFavorites = () => useStored<number[]>('favorites', []);
export const isMastered = (p?: LineProgress) => !!p && p.streak >= 2;
