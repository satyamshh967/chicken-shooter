// Every sound is synthesised, so there are no audio files to load.
let ctx, out, hiss, master, volume = 0.6;
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = volume;
    out.connect(master).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    hiss.getChannelData(0).forEach((_, i, a) => (a[i] = Math.random() * 2 - 1));
  }
  ctx.resume();
}
function play(source, { t = 0.1, g = 0.2, pan = 0, delay = 0, band, q = 1 }) {
  const at = ctx.currentTime + delay, gain = ctx.createGain(), side = ctx.createStereoPanner();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(g, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + t);
  side.pan.value = pan;
  let node = source;
  if (band) {
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(band[0], at);
    f.frequency.exponentialRampToValueAtTime(band[1], at + t);
    node = source.connect(f);
  }
  node.connect(gain).connect(side).connect(out);
  source.start(at);
  source.stop(at + t + 0.02);
}
// `f` is a list of pitches the note slides through.
function tone(f, o = {}) {
  if (!ctx) return;
  const s = ctx.createOscillator(), at = ctx.currentTime + (o.delay ?? 0), vary = 0.95 + Math.random() * 0.1;
  s.type = o.type ?? 'triangle';
  f.forEach((v, i) => (i ? s.frequency.exponentialRampToValueAtTime(v * vary, at + ((o.t ?? 0.1) * i) / (f.length - 1)) : s.frequency.setValueAtTime(v * vary, at)));
  play(s, o);
}
function noise(o) {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = hiss; s.loop = true;
  s.playbackRate.value = 0.9 + Math.random() * 0.2;
  play(s, o);
}
const voice = { type: 'sawtooth', band: [1300, 900], q: 2.2 };

export const sfx = {
  shoot() { tone([620, 130], { t: 0.1, g: 0.42 }); noise({ t: 0.07, g: 0.4, band: [2600, 600] }); },
  empty() { tone([1500, 900], { t: 0.04, g: 0.12, type: 'square' }); },
  reload(t) { noise({ t: 0.09, g: 0.3, band: [1800, 700], q: 3 }); tone([240, 420], { t: 0.12, g: 0.12, delay: t * 0.45 }); noise({ t: 0.08, g: 0.45, band: [3200, 1200], q: 4, delay: t * 0.88 }); },
  splat(pan) { noise({ t: 0.13, g: 0.35, band: [900, 260], pan }); },
  hit(head) { tone(head ? [1900, 2500] : [1100, 900], { t: 0.05, g: head ? 0.2 : 0.1, type: 'square' }); },
  boom(pan) { tone([170, 38], { t: 0.4, g: 0.55, pan }); noise({ t: 0.32, g: 0.5, band: [900, 110], pan }); },
  cluck(pan, size) { for (let i = 0; i < 3; i++) tone([330 / size, 520 / size, 280 / size], { ...voice, t: i === 2 ? 0.2 : 0.08, g: 0.3, delay: i * 0.13, pan }); },
  squawk(pan, size) { tone([480 / size, 980 / size, 700 / size, 210 / size], { ...voice, t: 0.38, g: 0.5, pan }); noise({ t: 0.22, g: 0.25, band: [1500, 400], pan }); },
  spit(pan) { tone([240, 620], { ...voice, t: 0.16, g: 0.4, pan }); },
  hurt() { tone([300, 110], { t: 0.2, g: 0.5, type: 'square', band: [700, 300] }); noise({ t: 0.12, g: 0.45, band: [600, 200] }); },
  jump() { noise({ t: 0.16, g: 0.2, band: [500, 1300] }); },
  crow(size = 1) { [[420, 560], [560, 620], [620, 880], [880, 940, 860, 430]].forEach((f, i) => tone(f.map((v) => v / size), { ...voice, t: [0.16, 0.13, 0.2, 0.8][i], g: 0.42, delay: [0, 0.18, 0.33, 0.56][i] })); },
  alarm(pan, size) { for (let i = 0; i < 2; i++) tone([520 / size, 1150 / size, 900 / size], { ...voice, t: 0.17, g: 0.45, delay: i * 0.16, pan }); },
  hoot() { for (let i = 0; i < 2; i++) tone([340, 390, 330], { type: 'sine', t: i ? 0.55 : 0.22, g: 0.3, delay: i * 0.34 }); },
  dash() { noise({ t: 0.2, g: 0.5, band: [700, 2600] }); tone([260, 520], { t: 0.12, g: 0.15 }); },
  slide() { noise({ t: 0.5, g: 0.35, band: [1100, 260] }); },
  level() { [523, 784, 1047, 1319].forEach((f, i) => tone([f, f], { t: 0.34, g: 0.2, delay: i * 0.09 })); },
  pick() { [523, 659, 784, 1047].forEach((f, i) => tone([f, f], { t: 0.24, g: 0.2, delay: i * 0.07 })); },
  clear() { [392, 523, 659].forEach((f, i) => tone([f, f], { t: 0.4, g: 0.22, delay: i * 0.12 })); },
  dead() { tone([700, 900, 300, 90], { ...voice, t: 1.1, g: 0.6 }); },
};
