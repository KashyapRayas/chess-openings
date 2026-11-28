// Synthesised board sounds (Web Audio) – a short wooden "tock" for moves,
// a brighter double knock for captures, and small chimes for feedback.
let ctx: AudioContext | null = null;
let enabled = true;
let noiseBuf: AudioBuffer | null = null;

export function setSoundEnabled(v: boolean) { enabled = v; }

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const len = Math.floor(ctx.sampleRate * 0.08);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function knock(t: number, { freq = 1900, q = 2.2, gain = 0.55, body = 180, bodyGain = 0.35, decay = 0.05 } = {}) {
  if (!ctx || !noiseBuf) return;
  const out = ctx.createGain();
  out.gain.value = 1;
  out.connect(ctx.destination);
  // click transient
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  src.connect(bp).connect(g).connect(out);
  src.start(t);
  src.stop(t + 0.09);
  // woody body
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(body * 1.6, t);
  o.frequency.exponentialRampToValueAtTime(body, t + 0.03);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(bodyGain, t + 0.004);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.1);
}

function tone(t: number, f: number, dur: number, type: OscillatorType = 'sine', gain = 0.18) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'correct' | 'wrong' | 'complete' | 'illegal' | 'notify';

export function play(kind: SoundKind) {
  if (!enabled) return;
  unlockAudio();
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  switch (kind) {
    case 'move': knock(t); break;
    case 'capture':
      knock(t, { freq: 2600, gain: 0.7, body: 150, bodyGain: 0.45, decay: 0.06 });
      knock(t + 0.035, { freq: 1500, gain: 0.35, body: 130, bodyGain: 0.2 });
      break;
    case 'castle': knock(t); knock(t + 0.11, { freq: 1700 }); break;
    case 'check': knock(t, { freq: 2300, gain: 0.6 }); tone(t + 0.02, 1046, 0.18, 'triangle', 0.08); break;
    case 'promote': knock(t); tone(t + 0.02, 784, 0.12, 'triangle', 0.08); tone(t + 0.1, 1175, 0.16, 'triangle', 0.08); break;
    case 'correct': tone(t, 880, 0.12, 'triangle', 0.12); tone(t + 0.08, 1318, 0.2, 'triangle', 0.12); break;
    case 'wrong': tone(t, 196, 0.22, 'sawtooth', 0.05); tone(t, 185, 0.22, 'square', 0.03); break;
    case 'illegal': tone(t, 140, 0.12, 'square', 0.04); break;
    case 'complete': [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.09, f, 0.3, 'triangle', 0.11)); break;
    case 'notify': tone(t, 1046, 0.14, 'sine', 0.1); tone(t + 0.1, 1568, 0.2, 'sine', 0.08); break;
  }
}

/** choose a sound for a chess.js move */
export function soundForMove(m: { flags: string; san: string }): SoundKind {
  if (m.san.includes('#') || m.san.includes('+')) return 'check';
  if (m.flags.includes('p')) return 'promote';
  if (m.flags.includes('k') || m.flags.includes('q')) return 'castle';
  if (m.flags.includes('c') || m.flags.includes('e')) return 'capture';
  return 'move';
}

/** short vibration on phones that support it (Android); silently ignored elsewhere */
export function haptic(kind: 'tap' | 'good' | 'bad') {
  if (!enabled || typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  if (!matchMedia('(pointer: coarse)').matches) return;
  try { navigator.vibrate(kind === 'bad' ? [28, 50, 28] : kind === 'good' ? 14 : 8); } catch { /* ignore */ }
}
