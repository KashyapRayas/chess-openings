import { useCallback, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { posKey } from './book';
import { play, soundForMove } from './sound';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface Ply { san: string; from: string; to: string; flags: string; fen: string; key: string; uci: string }

export function buildPlies(sans: string[], startFen = START_FEN): Ply[] {
  const c = new Chess(startFen);
  const out: Ply[] = [];
  for (const s of sans) {
    let m;
    try { m = c.move(s); } catch { break; }
    out.push({ san: m.san, from: m.from, to: m.to, flags: m.flags, fen: c.fen(), key: posKey(c.fen()), uci: m.from + m.to + (m.promotion ?? '') });
  }
  return out;
}

export interface GameState { plies: Ply[]; cursor: number }

/** a linear move history with a cursor (future moves are kept until you deviate) */
export function useGame(initial: GameState = { plies: [], cursor: 0 }) {
  const [state, setState] = useState<GameState>(initial);
  const stateRef = useRef(state);
  stateRef.current = state;
  const { plies, cursor } = state;
  const fen = cursor === 0 ? START_FEN : plies[cursor - 1].fen;
  const startKey = useMemo(() => posKey(START_FEN), []);
  const keys = useMemo(() => [startKey, ...plies.slice(0, cursor).map((p) => p.key)], [plies, cursor, startKey]);
  const lastMove = cursor > 0 ? ([plies[cursor - 1].from, plies[cursor - 1].to] as [string, string]) : null;

  const set = useCallback((s: GameState) => { stateRef.current = s; setState(s); }, []);

  /** play a move from the current cursor; returns the ply or null when illegal */
  const move = useCallback((m: string | { from: string; to: string; promotion?: string }, sound = true): Ply | null => {
    const { plies, cursor } = stateRef.current;
    const c = new Chess(cursor === 0 ? START_FEN : plies[cursor - 1].fen);
    let mv;
    try { mv = c.move(m); } catch { return null; }
    const ply: Ply = { san: mv.san, from: mv.from, to: mv.to, flags: mv.flags, fen: c.fen(), key: posKey(c.fen()), uci: mv.from + mv.to + (mv.promotion ?? '') };
    if (sound) play(soundForMove(mv));
    if (plies[cursor]?.san === ply.san) set({ plies, cursor: cursor + 1 });
    else set({ plies: [...plies.slice(0, cursor), ply], cursor: cursor + 1 });
    return ply;
  }, [set]);

  const goto = useCallback((i: number, sound = true) => {
    const { plies, cursor } = stateRef.current;
    const n = Math.max(0, Math.min(plies.length, i));
    if (n === cursor) return;
    if (sound) {
      const p = n > cursor ? plies[n - 1] : plies[cursor - 1];
      if (p) play(soundForMove(p));
    }
    set({ plies, cursor: n });
  }, [set]);

  const load = useCallback((sans: string[], cursorAt?: number) => {
    const p = buildPlies(sans);
    set({ plies: p, cursor: cursorAt === undefined ? p.length : Math.min(cursorAt, p.length) });
  }, [set]);

  const truncate = useCallback(() => {
    const { plies, cursor } = stateRef.current;
    set({ plies: plies.slice(0, cursor), cursor });
  }, [set]);

  return { plies, cursor, fen, keys, lastMove, move, goto, load, set, truncate, stateRef };
}
