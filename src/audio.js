// Every sound is synthesised, so there are no audio files to load.
import { makeMusic } from './music.js';
let ctx, out, hiss, master, music, volume = 0.6, tunes = 0.6;
export function setVolume(v) { volume = v; if (master) master.gain.value = v; }
export function setMusic(v) { tunes = v; music?.volume(v); }
// Called every frame with what is going on, so the music can follow.
export function score(state) { if (ctx?.state === 'running') music.update(state); }
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = volume;
    out.connect(master).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    hiss.getChannelData(0).forEach((_, i, a) => (a[i] = Math.random() * 2 - 1));
    music = makeMusic(ctx, ctx.destination); // past the effects' compressor, so gunshots do not make it pump
    music.volume(tunes);
  }
  ctx.resume();
}
// `pan` is where a sound comes from, as { side: -1 to 1, near: 0 to 1 }, or nothing for your own.
function play(source, { t = 0.1, g = 0.2, pan, delay = 0, band, q = 1 }) {
  g *= pan?.near ?? 1;
  if (g < 0.004) return;
  const at = ctx.currentTime + delay, gain = ctx.createGain(), side = ctx.createStereoPanner();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(g, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + t);
  side.pan.value = pan?.side ?? 0;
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
  const s = ctx.createOscillator(), at = ctx.currentTime + (o.delay ?? 0), vary = o.exact ? 1 : 0.95 + Math.random() * 0.1;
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

let boomed = 0;
export const sfx = {
  shoot(gun) {
    if (gun === 'hush') { noise({ t: 0.09, g: 0.3, band: [700, 240] }); tone([260, 120], { t: 0.07, g: 0.16, type: 'sine' }); return; }
    if (gun === 'scatter') { tone([240, 50], { t: 0.24, g: 0.6 }); noise({ t: 0.26, g: 0.65, band: [1700, 240] }); noise({ t: 0.1, g: 0.3, band: [3000, 1500], q: 4, delay: 0.32 }); return; }
    if (gun === 'layer') { tone([900, 60], { t: 0.3, g: 0.6 }); noise({ t: 0.5, g: 0.55, band: [3200, 160] }); noise({ t: 0.9, g: 0.14, band: [900, 200], delay: 0.12 }); return; }
    tone([620, 130], { t: 0.1, g: 0.42 }); noise({ t: 0.07, g: 0.4, band: [2600, 600] });
  },
  beep(pan) { tone([1760, 1760], { t: 0.07, g: 0.5, type: 'square', band: [1800, 1700], pan }); },
  engine(pan) { tone([74, 71], { type: 'sawtooth', t: 0.42, g: 0.5, pan, band: [240, 200] }); tone([111, 107], { type: 'square', t: 0.4, g: 0.16, pan, band: [420, 380] }); },
  clank(pan) { tone([1240, 1180], { t: 0.16, g: 0.22, type: 'square', pan }); tone([2090, 2050], { t: 0.1, g: 0.12, pan }); },
  thud(pan) { tone([120, 40], { t: 0.3, g: 0.6, pan }); noise({ t: 0.25, g: 0.4, band: [700, 160], pan }); },
  cheep(pan, high, g) { for (let i = 0; i < 2; i++) tone([2300 * high, 3300 * high, 2700 * high], { type: 'sine', t: 0.09, g, delay: i * 0.14, pan }); },
  burst(pan) { noise({ t: 0.5, g: 0.6, band: [420, 90], pan }); tone([190, 60], { t: 0.35, g: 0.5, pan }); noise({ t: 1.6, g: 0.22, band: [2600, 900], delay: 0.1, pan }); },
  caw(pan) { for (let i = 0; i < 3; i++) tone([760, 940, 520], { ...voice, t: 0.2, g: 0.42, delay: i * 0.24, pan }); },
  stomp(pan) { tone([90, 45], { t: 0.12, g: 0.4, pan }); },
  toss() { noise({ t: 0.18, g: 0.25, band: [600, 1900] }); },
  tap(pan) { tone([700, 420], { t: 0.05, g: 0.16, pan }); noise({ t: 0.05, g: 0.2, band: [1600, 700], pan }); },
  clang() { tone([1450, 1320], { t: 0.22, g: 0.14, type: 'square', band: [1500, 1300], q: 6 }); },
  buy() { noise({ t: 0.16, g: 0.3, band: [3800, 5200], q: 2 }); [880, 1320].forEach((f, i) => tone([f, f], { t: 0.16, g: 0.16, delay: 0.05 + i * 0.08 })); },
  swap() { noise({ t: 0.07, g: 0.22, band: [1400, 2600], q: 3 }); tone([300, 460], { t: 0.08, g: 0.1, delay: 0.09 }); },
  empty() { tone([1500, 900], { t: 0.04, g: 0.12, type: 'square' }); },
  reload(t) { noise({ t: 0.09, g: 0.3, band: [1800, 700], q: 3 }); tone([240, 420], { t: 0.12, g: 0.12, delay: t * 0.45 }); noise({ t: 0.08, g: 0.45, band: [3200, 1200], q: 4, delay: t * 0.88 }); },
  splat(pan) { noise({ t: 0.13, g: 0.35, band: [900, 260], pan }); },
  hit(head) { tone(head ? [1900, 2500] : [1100, 900], { t: 0.05, g: head ? 0.32 : 0.24, type: 'square' }); },
  kill() { tone([700, 180], { t: 0.09, g: 0.3, delay: 0.03 }); },
  woozy(pan) { tone([900, 1300, 700, 1000], { type: 'sine', t: 0.5, g: 0.16, pan }); },
  pluck(pan) { noise({ t: 0.12, g: 0.4, band: [2600, 700], pan }); tone([420, 240], { ...voice, t: 0.12, g: 0.16, pan }); },
  beat() { for (const d of [0, 0.16]) tone([62, 50], { type: 'sine', t: 0.13, g: 0.5, delay: d }); },
  boom(...args) { if (ctx && ctx.currentTime - boomed > 0.04) { boomed = ctx.currentTime; sfx.blast(...args); } }, // a chain of blasts would drown everything
  blast(pan) { tone([170, 38], { t: 0.4, g: 0.55, pan }); noise({ t: 0.32, g: 0.5, band: [900, 110], pan }); },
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
  coin(n) { const f = 660 * 2 ** (n / 12); tone([f, f], { t: 0.09, g: 0.12, exact: true }); tone([f * 1.5, f * 1.5], { t: 0.16, g: 0.1, delay: 0.05, exact: true }); }, // every coin in a row sounds a little higher
  // A chord for every ribbon, longer for a better one.
  find(ribbon) { [[523, 784], [523, 659, 784], [523, 659, 784, 1047], [523, 659, 784, 1047, 1319, 1568]][ribbon].forEach((f, i) => tone([f, f], { t: 0.35 + ribbon * 0.25, g: 0.2, delay: i * 0.09, exact: true })); },
  level() { [523, 784, 1047, 1319].forEach((f, i) => tone([f, f], { t: 0.34, g: 0.2, delay: i * 0.09 })); },
  pick() { [523, 659, 784, 1047].forEach((f, i) => tone([f, f], { t: 0.24, g: 0.2, delay: i * 0.07 })); },
  clear() { [392, 523, 659].forEach((f, i) => tone([f, f], { t: 0.4, g: 0.22, delay: i * 0.12 })); },
  dead() { tone([700, 900, 300, 90], { ...voice, t: 1.1, g: 0.6 }); },
};
