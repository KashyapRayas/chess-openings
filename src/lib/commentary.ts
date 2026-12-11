// Plain-language explanations for individual opening moves. The aim is to say
// what a move does on the board (develop, take the centre, keep the tension,
// castle, attack a defender) rather than just naming the move.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export interface MoveIdea {
  title: string;
  text: string;
  tags: string[];
}

export interface MoveContext {
  ply?: number;
  /** destination square of the previous move, used to spot recaptures */
  prevTo?: string;
}

const NAME: Record<PieceSymbol, string> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CENTER = ['d4', 'e4', 'd5', 'e5'];
const WIDE_CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'd4', 'e4', 'f4', 'c5', 'd5', 'e5', 'f5', 'c6', 'd6', 'e6', 'f6']);
const DIAG: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTH: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black');
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const fileOf = (sq: string) => sq.charCodeAt(0) - 97;
const rankOf = (sq: string) => Number(sq[1]);
const squareAt = (f: number, r: number) => String.fromCharCode(97 + f) + r;
const isHome = (sq: string, c: Color) => rankOf(sq) === (c === 'w' ? 1 : 8);
const isCentral = (sq: string) => CENTER.includes(sq);

function list(xs: string[]) {
  if (xs.length <= 1) return xs[0] ?? '';
  if (xs.length === 2) return `${xs[0]} and ${xs[1]}`;
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

function pieceAt(c: Chess, sq: string) {
  return c.get(sq as Square);
}

function attackedPieces(c: Chess, by: Color, from: string) {
  const out: { square: string; type: PieceSymbol; defended: boolean }[] = [];
  for (const row of c.board()) {
    for (const p of row) {
      if (!p || p.color === by || p.type === 'k') continue;
      if (c.attackers(p.square, by).includes(from as Square)) {
        out.push({ square: p.square, type: p.type, defended: c.attackers(p.square, p.color).length > 0 });
      }
    }
  }
  return out;
}

/** which side's castling right a home-square move keeps available */
function clearedCastleSide(fen: string, c: Color, from: string): 'kingside' | 'queenside' | null {
  const rights = fen.split(' ')[2] ?? '-';
  if (c === 'w') {
    if ((from === 'b1' || from === 'c1') && rights.includes('Q')) return 'queenside';
    if ((from === 'g1' || from === 'f1') && rights.includes('K')) return 'kingside';
  } else {
    if ((from === 'b8' || from === 'c8') && rights.includes('q')) return 'queenside';
    if ((from === 'g8' || from === 'f8') && rights.includes('k')) return 'kingside';
  }
  return null;
}

/** pins and skewers created by the moved sliding piece */
function findPins(c: Chess, from: string, color: Color): string[] {
  const piece = pieceAt(c, from);
  if (!piece) return [];
  const dirs = piece.type === 'b' ? DIAG : piece.type === 'r' ? ORTH : piece.type === 'q' ? [...ORTH, ...DIAG] : [];
  const out: string[] = [];
  for (const [df, dr] of dirs) {
    let f = fileOf(from) + df;
    let r = rankOf(from) + dr;
    let first: { square: string; type: PieceSymbol } | null = null;
    while (f >= 0 && f < 8 && r >= 1 && r <= 8) {
      const sq = squareAt(f, r);
      const p = pieceAt(c, sq);
      if (p) {
        if (!first) {
          if (p.color === color) break;
          first = { square: sq, type: p.type };
        } else {
          if (p.color !== color) {
            if (p.type === 'k') out.push(`pins the ${NAME[first.type]} on ${first.square} to the king`);
            else if ((p.type === 'q' || p.type === 'r') && VALUE[first.type] >= 3) out.push(`pins the ${NAME[first.type]} on ${first.square} to the ${NAME[p.type]}`);
          }
          break;
        }
      }
      f += df;
      r += dr;
    }
  }
  return out;
}

function fileStatus(c: Chess, to: string, color: Color) {
  const f = fileOf(to);
  let own = 0;
  let enemy = 0;
  for (let r = 1; r <= 8; r++) {
    const p = pieceAt(c, squareAt(f, r));
    if (p?.type === 'p') {
      if (p.color === color) own++;
      else enemy++;
    }
  }
  return { own, enemy };
}

function isOutpost(c: Chess, to: string, color: Color) {
  const advanced = color === 'w' ? rankOf(to) >= 5 : rankOf(to) <= 4;
  if (!advanced) return false;
  const pawnSupport = c.attackers(to as Square, color).some((s) => pieceAt(c, s)?.type === 'p');
  const enemyPawnAttack = c.attackers(to as Square, other(color)).some((s) => pieceAt(c, s)?.type === 'p');
  return pawnSupport && !enemyPawnAttack;
}

/** A capture that was available but not played: the classic “why delay it?” note. */
function captureDelay(fenBefore: string, mv: Move): string | null {
  if (mv.isCapture()) return null;
  let caps: Move[];
  try {
    caps = new Chess(fenBefore).moves({ verbose: true }).filter((m) => m.isCapture() && m.piece !== 'k');
  } catch {
    return null;
  }
  if (!caps.length) return null;
  const viable = caps.filter((m) => {
    const captured = VALUE[m.captured ?? 'p'];
    const mover = VALUE[m.piece];
    const after = new Chess(fenBefore);
    try { after.move(m.san); } catch { return false; }
    const recaptures = after.moves({ verbose: true }).filter((r) => r.isCapture() && r.to === m.to);
    const cheapest = recaptures.length ? Math.min(...recaptures.map((r) => VALUE[r.piece])) : Infinity;
    // Ignore obviously losing grabs: a big piece taking a small defended pawn.
    if (captured < mover && cheapest < mover) return false;
    return recaptures.length === 0 || captured >= 3 || cheapest >= mover;
  });
  if (!viable.length) return null;
  viable.sort((a, b) => (VALUE[b.captured ?? 'p'] - VALUE[b.piece]) - (VALUE[a.captured ?? 'p'] - VALUE[a.piece]));
  const best = viable[0];
  return `A capture on ${best.to} (the ${NAME[best.captured ?? 'p']}) was available; this move keeps the tension instead of taking now.`;
}

function fallback(): MoveIdea {
  return {
    title: 'Improves the position',
    text: 'A quiet move that improves the pieces before the next decision.',
    tags: [],
  };
}

export function explainMove(fenBefore: string, san: string, ctx: MoveContext = {}): MoveIdea {
  let pre: Chess;
  let before: Chess;
  let mv: Move;
  try {
    before = new Chess(fenBefore);
    pre = new Chess(fenBefore);
    mv = pre.move(san);
  } catch {
    return fallback();
  }

  const post = new Chess(mv.after);
  const color = mv.color;
  const enemy = other(color);
  const from = mv.from;
  const to = mv.to;
  const piece = mv.piece;
  const inCheckBefore = before.isCheck();
  const attackerSquare = before.attackers(from as Square, enemy).find((sq) => before.get(sq)?.type !== 'k');
  const attacker = attackerSquare ? before.get(attackerSquare) : null;
  const retreats = (piece === 'n' || piece === 'b' || piece === 'r' || piece === 'q')
    && (color === 'w' ? rankOf(to) < rankOf(from) : rankOf(to) > rankOf(from));

  const isCastle = mv.isKingsideCastle() || mv.isQueensideCastle();
  const isCapture = mv.isCapture();
  const isPromotion = mv.isPromotion();
  const isCheck = post.isCheck();
  const isRecapture = isCapture && ctx.prevTo === to;
  const developed = (piece === 'n' || piece === 'b') && isHome(from, color) && !isHome(to, color);
  const fianchetto = piece === 'b' && ['g2', 'b2', 'g7', 'b7'].includes(to);
  const bishopHome = color === 'w'
    ? (to === 'g3' ? 'f1' : to === 'b3' ? 'c1' : null)
    : (to === 'g6' ? 'f8' : to === 'b6' ? 'c8' : null);
  const prepFianchetto = piece === 'p' && bishopHome !== null
    && pieceAt(post, bishopHome)?.type === 'b'
    && pieceAt(post, bishopHome)?.color === color;
  const outpost = piece === 'n' && isOutpost(post, to, color);
  const attacks = attackedPieces(post, color, to);
  const controls = CENTER.filter((sq) => post.attackers(sq as Square, color).includes(to as Square));
  const pins = findPins(post, to, color);
  const file = (piece === 'r' || piece === 'q') ? fileStatus(post, to, color) : null;
  const castleSide = !isCastle ? clearedCastleSide(fenBefore, color, from) : null;
  const primaryAttack = attacks.find((a) => VALUE[a.type] >= 3);
  let usedAttack: typeof primaryAttack;
  const tags = new Set<string>();
  const clauses: string[] = [];

  let title = 'Improves the position';
  let primary = '';

  if (isCastle) {
    const side = mv.isKingsideCastle() ? 'kingside' : 'queenside';
    title = `Castles ${side}`;
    primary = `Castles ${side}, putting the king behind the pawns and bringing the rook toward the centre.`;
    tags.add('King safety');
  } else if (isPromotion) {
    const promo = NAME[mv.promotion ?? 'q'];
    title = `Promotes to a ${promo}`;
    primary = `Promotes the pawn on ${to} to a ${promo}.`;
    tags.add('Promotion');
  } else if (isCapture) {
    const what = NAME[mv.captured ?? 'p'];
    title = isRecapture ? `Recaptures on ${to}` : `Takes the ${what} on ${to}`;
    primary = isRecapture ? `Recaptures the ${what} on ${to}, restoring the material balance.` : `Takes the ${what} on ${to}.`;
    tags.add('Trade');
    if (!isRecapture) {
      if (post.attackers(to as Square, enemy).length > 0) primary += ' The opponent can recapture, so the position simplifies.';
      else primary += ' The piece is undefended, so the capture wins material.';
    }
  } else if (isCheck) {
    title = 'Gives check';
    primary = `Gives check on ${to}, forcing ${sideName(enemy)} to spend a move responding.`;
    tags.add('Tempo');
  } else if (fianchetto) {
    const wing = to[0] === 'g' ? 'queenside' : 'kingside';
    title = 'Fianchettoes the bishop';
    primary = `Fianchettoes the bishop on ${to}, aiming it down the long diagonal at the centre and the ${wing}.`;
    tags.add('Fianchetto');
  } else if (prepFianchetto) {
    const bishopTo = to[0] === 'g' ? (color === 'w' ? 'g2' : 'g7') : (color === 'w' ? 'b2' : 'b7');
    const wing = to[0] === 'g' ? 'queenside' : 'kingside';
    title = 'Prepares the fianchetto';
    primary = `Prepares the fianchetto: the bishop will develop to ${bishopTo}, where it controls the long diagonal and the ${wing}.`;
    tags.add('Fianchetto');
  } else if (outpost) {
    title = 'Plants a knight on an outpost';
    primary = `Plants the knight on ${to}, a protected outpost that ${sideName(enemy)}'s pawns cannot easily challenge.`;
    tags.add('Outpost');
  } else if (developed) {
    title = `Develops the ${NAME[piece]}`;
    primary = `Develops the ${NAME[piece]} from ${from} to ${to}.`;
    tags.add('Development');
  } else if (piece === 'p' && isCentral(to)) {
    title = 'Takes the centre';
    primary = `Claims space in the centre with the pawn on ${to}.`;
    tags.add('Centre');
  } else if (piece === 'p' && primaryAttack) {
    title = `Attacks the ${NAME[primaryAttack.type]}`;
    primary = `The pawn on ${to} attacks the ${NAME[primaryAttack.type]} on ${primaryAttack.square}, asking it to move.`;
    tags.add('Tempo');
    usedAttack = primaryAttack;
  } else if (piece === 'p' && controls.some((s) => isCentral(s))) {
    title = 'Strikes at the centre';
    primary = `The pawn on ${to} strikes at the centre.`;
    tags.add('Centre');
  } else if (piece === 'n' && WIDE_CENTER.has(to)) {
    title = 'Centralises the knight';
    primary = `Brings the knight to ${to}, a strong central square.`;
    tags.add('Centre');
  } else if (primaryAttack && (piece === 'n' || piece === 'b' || piece === 'r' || piece === 'q')) {
    title = `Attacks the ${NAME[primaryAttack.type]}`;
    primary = `The ${NAME[piece]} on ${to} attacks the ${NAME[primaryAttack.type]} on ${primaryAttack.square}.`;
    tags.add('Pressure');
    usedAttack = primaryAttack;
  } else if (retreats) {
    title = `Retreats the ${NAME[piece]}`;
    primary = attackerSquare && attacker
      ? `Retreats the ${NAME[piece]} to ${to}, away from the ${NAME[attacker.type]} on ${attackerSquare}.`
      : `Retreats the ${NAME[piece]} to ${to}, keeping it safe and flexible.`;
    tags.add('Development');
  } else if (piece === 'q') {
    title = 'Brings the queen out';
    primary = `Brings the queen to ${to}.`;
    tags.add('Development');
  } else if (piece === 'r') {
    title = 'Activates the rook';
    primary = `Activates the rook on ${to}.`;
    tags.add('Development');
  } else if (piece === 'k') {
    title = inCheckBefore ? 'Answers the check' : 'Moves the king';
    primary = inCheckBefore ? `Moves the king out of check to ${to}.` : `Moves the king to ${to}.`;
    tags.add('King safety');
  } else {
    primary = `Improves the ${NAME[piece]} on ${to}.`;
  }
  clauses.push(primary);

  if (isCheck && !(title === 'Gives check')) {
    clauses.push(`It also gives check on ${to}.`);
    tags.add('Tempo');
  }

  if (controls.length) {
    clauses.push(`It controls ${list(controls)}.`);
  }

  if (piece === 'p' && isCentral(to)) {
    clauses.push('It opens lines for the bishop and queen behind it.');
  }

  const supportedCentral = CENTER.filter((sq) => {
    const p = pieceAt(post, sq);
    return p?.type === 'p' && p.color === color && post.attackers(sq as Square, color).includes(to as Square);
  });
  if (piece === 'p' && supportedCentral.length && !isCentral(to)) {
    clauses.push(`It supports the pawn on ${list(supportedCentral)}.`);
  }

  if (castleSide) {
    clauses.push(`It also clears ${from}, keeping ${castleSide} castling available.`);
    tags.add('King safety');
  }

  const notable = attacks.filter((a) => VALUE[a.type] >= 3 && a !== usedAttack);
  for (const a of notable.slice(0, 2)) {
    const defends = CENTER.filter((sq) => post.attackers(sq as Square, enemy).includes(a.square as Square));
    if (defends.length) clauses.push(`It attacks the ${NAME[a.type]} on ${a.square}, which defends ${list(defends)}.`);
    else if (!a.defended) clauses.push(`It attacks the undefended ${NAME[a.type]} on ${a.square}.`);
    else clauses.push(`It puts pressure on the ${NAME[a.type]} on ${a.square}.`);
    tags.add('Pressure');
  }

  if (pins.length) {
    clauses.push(`It ${pins[0]}.`);
    tags.add('Pin');
  }

  if (!isCastle && (piece === 'b' || piece === 'q')) {
    const weak = color === 'w' ? 'f7' : 'f2';
    if (post.attackers(weak as Square, color).includes(to as Square)) {
      clauses.push(`It eyes ${weak}, the weakest point in ${sideName(enemy)}'s camp.`);
      tags.add('Pressure');
    }
  }

  if (file) {
    const fileLetter = String.fromCharCode(97 + fileOf(to));
    if (file.own === 0 && file.enemy === 0) clauses.push(`It puts the ${NAME[piece]} on the open ${fileLetter} file.`);
    else if (file.own === 0) clauses.push(`It puts the ${NAME[piece]} on the half-open ${fileLetter} file.`);
  }

  if (piece === 'q' && (ctx.ply ?? 99) < 12 && isCentral(to)) {
    clauses.push(`The queen is active but exposed in the centre; ${sideName(enemy)} can gain time by attacking it.`);
    tags.add('Tempo');
  }

  const showCaptureDelay = developed || (piece === 'p' && isCentral(to)) || piece === 'q' || piece === 'r';
  if (showCaptureDelay && !isCapture && !isCastle && !inCheckBefore && !isCheck) {
    const delayed = captureDelay(fenBefore, mv);
    if (delayed) {
      clauses.push(delayed);
      tags.add('Tension');
    }
  }

  return {
    title,
    text: [...new Set(clauses)].join(' '),
    tags: [...tags].slice(0, 3),
  };
}
