// All game audio is synthesised here with Web Audio - no sample files, no
// licences, nothing to download, so the build keeps working offline.

let ctx = null;
let master = null;

export function initAudio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function resumeAudio() {
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function noise(ac, seconds) {
  const n = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function env(ac, node, peak, attack, decay) {
  const g = ac.createGain();
  const t = ac.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  node.connect(g);
  return g;
}

// arrow: a fast airy zip that falls in pitch
export function arrowSound(ac, out) {
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noise(ac, 0.22);
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.6;
  bp.frequency.setValueAtTime(2600, t);
  bp.frequency.exponentialRampToValueAtTime(700, t + 0.2);
  src.connect(bp);
  const g = env(ac, bp, 0.55, 0.012, 0.2);
  g.connect(out);
  src.start(t);
  src.stop(t + 0.24);
  const tone = ac.createOscillator();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(1500, t);
  tone.frequency.exponentialRampToValueAtTime(420, t + 0.18);
  const tg = env(ac, tone, 0.12, 0.008, 0.17);
  tg.connect(out);
  tone.start(t);
  tone.stop(t + 0.2);
}

// explosion: low thump plus a wide noise body
export function explodeSound(ac, out) {
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noise(ac, 0.6);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1400, t);
  lp.frequency.exponentialRampToValueAtTime(140, t + 0.55);
  src.connect(lp);
  const g = env(ac, lp, 0.8, 0.015, 0.55);
  g.connect(out);
  src.start(t);
  src.stop(t + 0.62);
  const sub = ac.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(110, t);
  sub.frequency.exponentialRampToValueAtTime(38, t + 0.4);
  const sg = env(ac, sub, 0.85, 0.01, 0.42);
  sg.connect(out);
  sub.start(t);
  sub.stop(t + 0.5);
}

// hit: one short wooden thwack
export function hitSound(ac, out) {
  const t = ac.currentTime;
  const body = ac.createOscillator();
  body.type = 'square';
  body.frequency.setValueAtTime(220, t);
  body.frequency.exponentialRampToValueAtTime(90, t + 0.07);
  const bg = env(ac, body, 0.35, 0.004, 0.08);
  bg.connect(out);
  body.start(t);
  body.stop(t + 0.1);
  const src = ac.createBufferSource();
  src.buffer = noise(ac, 0.08);
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  src.connect(hp);
  const ng = env(ac, hp, 0.3, 0.003, 0.06);
  ng.connect(out);
  src.start(t);
  src.stop(t + 0.09);
}

const SOUNDS = { arrow: arrowSound, explode: explodeSound, hit: hitSound };

export function sfx(kind, gain = 1) {
  if (!ctx || !master) return;
  const fn = SOUNDS[kind];
  if (!fn) return;
  const g = ctx.createGain();
  g.gain.value = gain;
  g.connect(master);
  fn(ctx, g);
}
