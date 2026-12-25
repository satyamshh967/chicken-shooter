// "High Coop": a hoedown that thinks it is a stand-off. One song in layers; the scene decides who plays, and how hard.
// Nothing loops, not even the wind. It is all notes on the audio clock, so when update() stops, the sound dies away too.

// ---------- the song ----------
const NOTES = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 };
const KEYS = { day: { F: 1 }, night: { B: -1 } }; // D mixolydian and D minor differ in two letters, so one tune serves both
// Eight bars each, a chord a bar. Tunes: letter (small is an octave up), length in 16ths, ^ sharp, = natural, z rest.
// `by` says who may carry the tune when the band is calm, easy, chasing, and at high noon.
const SONG = {
  A: { // the strut: buk buk buk BAWK
    by: ['guitar', 'whistle', 'banjo whistle', 'whistle'], day: 'D D C G D D A D', night: 'Dm Dm C Gm Dm F A Dm',
    tune: 'D2 D2 D2 c6 A4 | G2 A2 F4 D8 | C2 C2 C2 A6 G4 | E2 F2 D4 G8 | D2 D2 D2 d6 c4 | A2 c2 A2 G2 F4 D4 | E2 G2 E2 ^C2 E8 | D2 z2 D2 z10',
  },
  B: { // the long road home
    by: ['whistle', 'twang whistle', 'twang whistle', 'whistle'], day: 'G D D G C G A A', night: 'Gm F Dm Gm C Eb A A',
    tune: 'B6 G2 d8 | c2 B2 A12 | A6 F2 c8 | B2 A2 G12 | G6 E2 c8 | B2 A2 B4 G8 | E2 F2 G2 A2 B2 ^c2 d2 e2 | ^c4 A4 E4 z4',
  },
  C: { // the stand-off, where somebody clears their throat
    by: ['twang', 'twang', 'twang', 'whistle'], day: 'D D F F G G A A', night: 'Dm Dm F F Eb Eb A A',
    tune: 'D4 A12 | z8 D1 z2 D1 z4 | =F4 c12 | z8 D1 z2 D1 z4 | G4 d12 | z4 B4 A4 G4 | ^G4 A12 | z8 ^C1 z2 ^C1 z4',
  },
  D: { // the barn dance
    by: ['', 'banjo', 'banjo', 'banjo'], day: 'D G D A D G A D', night: 'Dm Gm Dm A Dm Gm A Dm',
    tune: `d1 A1 F1 A1 B2 A2 F1 G1 A1 F1 E2 D2 | G1 A1 B1 d1 B2 G2 A1 B1 A1 G1 E2 D2 | F1 G1 A1 F1 d2 A2 c1 A1 G1 F1 G2 A2 | E1 F1 G1 E1 ^C2 E2 A4 z4
      | f1 d1 A1 d1 e2 d2 c1 A1 G1 F1 E2 D2 | G1 B1 d1 B1 c2 B2 A1 B1 A1 G1 E2 D2 | E1 F1 G1 A1 B1 ^c1 d1 e1 ^c2 A2 G2 E2 | D2 z2 A2 z2 D4 z4`,
  },
  E: { // nobody about, except one chicken
    by: ['guitar', 'guitar', 'banjo', ''], day: 'D C G D Bm G A A', night: 'Dm C Bb A Dm C Bb A',
    tune: 'z16 | z8 d1 z2 d1 z4 | z16 | z8 d1 z1 d1 z1 a4 | z16 | z8 d1 z2 d1 z4 | z4 d1 z1 d1 z1 a4 g4 | ^c4 z12',
  },
  F: { // chores
    by: ['guitar', 'whistle banjo', 'banjo twang', 'whistle banjo'], day: 'Em G D D Em G A A', night: 'Bb C Dm Dm Bb C A A',
    tune: 'z2 B2 B2 d2 B4 G4 | z2 G2 G2 A2 G4 E4 | z2 F2 F2 A2 F4 D4 | A4 d12 | z2 B2 B2 d2 e4 d4 | z2 B2 d2 B2 A4 G4 | A2 G2 F2 E2 F2 G2 A2 B2 | ^c4 e4 A4 z4',
  },
  won: {
    by: ['whistle'], day: 'G A D D G D C D', tune: 'G2 G2 G2 g6 d4 | e2 d2 ^c2 B2 A2 B2 ^c2 e2 | d4 z4 D2 z2 d4',
    parts: [
      { bass: '1...3...5...3...', guitar: '..x...x...x...x.', banjo: '2152152132152152', stomp: '7...6...7...6...', clap: '....6.......6...' },
      { bass: '1...3...5...<...', guitar: '..x...x...x...x.', banjo: '3215123132151231', stomp: '7...6...7.7.7.7.', clap: '....6...6.6.6.6.' },
      { bass: '1.......1...1...', guitar: 'x.......x...x...', stomp: '9.......8...9...', clap: '........7...9...' }, { harp: '....8...........' },
    ],
  },
  lost: { // the BAWK that did not come off
    by: ['whistle'], night: 'Dm A Dm Dm Bb F A Dm', tune: 'D2 D2 D2 ^G10 | G4 F4 E4 ^C4 | D12 z4',
    parts: [{ bass: '1...............', twang: '1...............' }, { bass: '1.......5.......' }, { bass: '1...............', twang: '........1.......', bell: '........6.......' }, { harp: '....7.......5...' }],
  },
};
const FORM = 'ABEDCAFEDB';

// ---------- the band ----------
// A character per 16th. Bass and twang play degrees of the chord (t the tritone, < leads into the next root), guitar and banjo
// name a string (1 is the highest, 5 the banjo's drone, x a strum), the rest give a loudness. Bars pick from each list.
const BAND = [
  { // calm: room to hear a chicken coming
    bass: ['1...............', '1.......5.......', '1.........5.....', '1...........<...'],
    guitar: ['4.....2...1.....', '....3...2.1.....', '4...3..2........', '........2.1.2...', '..4...3.....2...', ''], brush: ['', '', '....3.......2...'],
  },
  { // easy: a porch and a rocking chair
    bass: ['1.......5.......', '1.......5...3...', '1.....1.5.......', '1...3...5...<...'],
    guitar: ['4...x...3...x...', '4...x.2.3...x...', '4.2.x...3...x.1.', '4...x..23.1.x...'], banjo: ['..5.2.1...5.2.1.', '3.2.5.1.3.2.5.1.', '..2.1.5...1.2.5.', ''],
    stomp: ['5.......4.......', '5.......4.4.....'], brush: ['..2.5.2...2.5.2.', '..2.5..2..3.5.2.'], clop: ['6.3.5.3.6.3.5.33', '', ''], wash: ['..4..44...4..44.', '', ''], harp: ['', '', '..5...........4.'],
  },
  { // the chase
    bass: ['1...5...1...5...', '1...5...1.3.5.<.', '1.1.5...1.1.5.<.', '1..1..5.1...5.<.'],
    guitar: ['..x...x...x...x.', '..x...x...x.x.x.', '..x..xx...x...xx'], banjo: ['3251425132514251', '2152152132152152', '3215123132151231', '1251251242512515'],
    stomp: ['7...5...7...5...', '7...5...7.5.5...'], brush: ['3252325232523254', '3252326232523262'],
    clap: ['....6.......6...', '....6.......6..4'], wash: ['..5...5...5...55', '..5.5.5...5.5.5.', ''], harp: ['7..5..5.7..5..5.', ''],
  },
  { // high noon: the twang doubles the bass
    bass: ['1.113.114.11t.5.', '8.117.115.114.3.', '1.113.118.117.5.', '1.115.11t.114.<.'], guitar: ['..x...x...x...x.', '..x...x...x.xxx.'],
    banjo: ['1511151115112511', '2152152152152151', '1251251212512515'], bell: ['8...............', '', ''],
    stomp: ['9...7...9...7...', '9..69...9..69.7.', '9...7.7.9.7.7.77'], brush: ['4262426242624264'], clap: ['....8.......8...', '....8.......8.66'], wash: ['..6...6...6.6.66', ''], harp: ['', '8.....6.....6...'],
  },
];
// The last bar of a section. What a fill does not name plays on; '' stops.
const FILLS = [
  [{}, { banjo: '........5.2.1...' }, { harp: '........5.......', guitar: '4...............' }],
  [{ bass: '1...3...5...<...', wash: '....4.4.4.445444' }, { banjo: '5.2.1.5.2.1.5.2.', brush: '..2.5..2........' },
    { guitar: '4...............', bass: '1...............', banjo: '', brush: '', stomp: '5...............', clop: '', harp: '......7.........' }],
  [{ stomp: '7...5...7.7.7.7.', clap: '....6...6.6.6.66' }, { brush: '', guitar: '', harp: '', stomp: '7...............', bass: '1...........<...' },
    { wash: '5.5.555.5.555555', clap: '....6.......6.6.' }, { bass: '1.5.3.1.5.3.1.<.' }],
  [{ stomp: '9.9.9.9.99999999', clap: '....8...8.8.8.8.' }, { stomp: '9..9..9..9..9.9.', bass: '1..1..1..1..t.5.', guitar: '' },
    { stomp: '9...............', bass: '1...............', clap: '', brush: '', wash: '', banjo: '', guitar: '', harp: '........9.......' }],
];
// Four bars at a time somebody sits out, so a long chase keeps changing shape.
const SIT = [[[], ['guitar'], ['bass', 'brush']], [[], ['banjo'], ['guitar'], ['brush', 'stomp']], [[], ['clap', 'wash'], ['harp', 'guitar'], ['brush', 'wash']], [[], ['wash', 'harp'], ['clap', 'banjo'], ['banjo', 'guitar', 'brush', 'wash']]];

// ---------- the mixing desk ----------
const STRIPS = { // gain, pan, how much reaches the canyon, low cut in hz
  bass: [0.095, 0, 0.02, 30], guitar: [0.085, -0.35, 0.2, 80], banjo: [0.1, 0.35, 0.12, 170], twang: [0.18, -0.12, 0.5, 70], whistle: [0.029, 0.15, 0.7, 300], harp: [0.14, -0.5, 0.15, 200],
  stomp: [0.18, 0, 0.06, 30], brush: [0.19, 0.12, 0.1, 300], clap: [0.2, 0.2, 0.2, 300], wash: [0.19, 0.5, 0.1, 300], clop: [0.17, -0.4, 0.15, 200], bell: [0.08, 0.3, 0.8, 100], air: [0.05, 0, 0.1, 100],
};
const SCENES = { // which band, beats a minute, then a level out of ten for every strip
  //      band bpm  bas gui ban twa whi har sto bru cla was clo bel air
  home:   [1, 104,   8,  7,  6,  7,  7,  6,  5,  5,  0,  4,  5,  0,  8],
  calm:   [0, 104,   6,  6,  4,  4,  4,  3,  0,  3,  0,  0,  0,  0, 10],
  shop:   [1, 108,   7,  6,  7,  5,  0,  7,  5,  5,  0,  6,  7,  0,  6],
  hunted: [2, 116,   5,  5,  6,  5,  5,  5,  5,  5,  5,  4,  0,  0,  4],
  boss:   [3, 120,   5,  4,  4,  4,  5,  5,  5,  4,  5,  4,  0,  5,  3],
  won:    [0, 112,   6,  5,  5,  4,  5,  5,  6,  3,  6,  0,  0,  0,  8],
  lost:   [0,  88,   7,  5,  3,  7,  6,  6,  0,  3,  0,  0,  0,  8,  8],
};

// ---------- the instruments ----------
const TAU = Math.PI * 2, rand = (a, b) => a + Math.random() * (b - a), any = (list) => list[Math.floor(Math.random() * list.length)];
const hz = (p) => 440 * 2 ** ((p - 69) / 12), near = (p, target) => target + ((((p - target) % 12) + 18) % 12) - 6;

// Karplus-Strong: a pluck runs round a loop one wavelength long and loses some of its highs on every lap, as on a real string.
const STRINGS = { // highs lost per lap, seconds of ring, where the finger plucks, how fast the overtones fall away, scratch of the nail, tremolo
  bass: [0.68, 1.7, 0.23, 0.85, 0.04, 0], guitar: [0.19, 2.2, 0.19, 0.95, 0.12, 0], banjo: [0.09, 1, 0.12, 0.7, 0.3, 0], twang: [0.145, 2.6, 0.15, 0.9, 0.08, 0.45],
};
function string(sr, lap, [damp, ring, pick, fall, nail, shake]) {
  const a = new Float32Array(Math.round(sr * ring)), keep = 0.001 ** (lap / sr / ring);
  for (let k = 1; k < Math.min(50, lap / 2); k++) { // the string as it is let go, its overtones scattered as a wooden body scatters them
    const g = Math.sin(Math.PI * k * pick) / k ** fall, from = rand(0, TAU);
    for (let i = 0; i < lap; i++) a[i] += g * Math.sin((TAU * k * i) / lap + from);
  }
  for (let i = 0; i < lap; i++) a[i] += rand(-nail, nail);
  for (let i = lap, lost = 0; i < a.length; i++) { lost += (a[i - lap] - lost) * (1 - damp); a[i] = lost * keep; }
  if (shake) for (let i = 0; i < a.length; i++) a[i] *= 1 - shake * Math.sin((17 * i) / sr) ** 2;
  return finish(a);
}

// Chirps: how many, seconds between, seconds each, from hz, to hz.
const call = (count, gap, each, from, to) => [count * gap, (t) => { const x = t % gap; return x < each ? Math.sin(TAU * x * (from + ((to - from) * x) / each / 2)) * Math.sin((Math.PI * x) / each) ** 2 : 0; }];
const KIT = { // seconds, then a sample from the time, some noise, and a band-pass f(x, hz, q)
  stomp: [0.3, (t, n, f) => Math.sin(TAU * (52 * t + 2.4 * (1 - Math.exp(-t * 38)))) * Math.exp(-t * 14) + f(n, 300, 1) * Math.exp(-t * 55) * 0.8],
  clap: [0.2, (t, n, f) => f(n, 1250, 1.2) * Math.exp(t < 0.022 ? (t % 0.011) * -250 : (0.022 - t) * 30)],
  brush: [0.18, (t, n, f) => f(n, 2600, 0.7) * Math.min(1, t * 250) * Math.exp(-t * 26)],
  wash: [0.09, (t, n, f) => f(n, 3300, 1.5) * Math.sin(t * 35) * Math.max(0.1, Math.sin(TAU * 70 * t))],
  clop: [0.09, (t, n, f) => (Math.sin(TAU * (720 * t + 3 * (1 - Math.exp(-t * 90)))) * 0.8 + f(n, 1400, 2)) * Math.exp(-t * 55)],
  harp: [1, (t, n, f) => f(((73.4 * t) % 1) * 2 - 1, 620 + 600 * Math.exp(-t * 2.5) * (1 - Math.cos(TAU * 4.6 * t)), 6) * Math.exp(-t * 4)],
  bell: [2.2, (t, n, f) => [147, 294, 349, 440, 588].reduce((s, ring, i) => s + f(t < 0.0008 ? 1 : 0, ring, ring / (0.7 + i * 0.3), i), 0) * Math.min(1, 2.2 - t)], // overtones of a D minor chord
  breath: [0.8, (t, n, f) => f(n, 1000, 18)], gust: [1.5, (t, n, f) => f(n, 1400, 0.6) * Math.sin((Math.PI * t) / 1.5) ** 2],
  cricket: call(3, 0.028, 0.017, 4300, 4300), finch: call(2, 0.26, 0.2, 3900, 3300), wren: call(7, 0.075, 0.05, 4600, 3600), thrush: call(3, 0.16, 0.1, 2600, 3700), tit: call(5, 0.11, 0.07, 3200, 4300),
};
function hit(sr, [seconds, sample]) {
  const a = new Float32Array(Math.round(sr * seconds));
  const low = [0, 0, 0, 0, 0], band = [...low];
  const f = (x, at, q, i = 0) => { const k = (TAU * at) / sr; low[i] += k * band[i]; band[i] += k * (x - low[i] - band[i] / q); return band[i] / q; };
  for (let i = 0; i < a.length; i++) a[i] = sample(i / sr, rand(-1, 1), f);
  return finish(a);
}
// Full scale, both ends faded: nothing may start or stop with a click.
function finish(a) {
  let top = 0;
  for (const v of a) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < a.length; i++) a[i] *= Math.min(1, i / 40, (a.length - i) / 400) / top;
  return a;
}
const smear = (rate) => { let dark = 0; return new Float32Array(rate * 0.4).map((_, i, a) => (dark += (rand(-1, 1) - dark) * (0.6 - (0.5 * i) / a.length)) * (1 - i / a.length) ** 3 * Math.min(1, i / 300)); };

// ---------- the performance ----------
const OPEN = { guitar: [65.6, 61, 57, 50], banjo: [62.5, 58.5, 54, 49.6, 68.4] }; // where the open strings lie; a finger finds the nearest note of the chord
const chordOf = (name) => { const root = NOTES[name[0]] - (name[1] === 'b'); return [root, root + (name.endsWith('m') ? 3 : 4), root + 7]; };
const read = (bar, key) => {
  let on = 0;
  return [...(bar ?? '').matchAll(/([_^=]?)(\w)(\d+)/g)].map(([, mark, name, len]) => {
    const letter = name.toUpperCase(), shift = { '': key[letter] ?? 0, '=': 0, '^': 1, _: -1 }[mark];
    return { on: (on += +len) - len, len: +len, p: NOTES[letter] + shift + (name === letter ? 0 : 12) };
  }).filter((n) => n.p);
};

export function makeMusic(ctx, out) {
  const sr = ctx.sampleRate / 2, made = {}, desk = {}, faders = {}; // wood, wire and skin have nothing to say above 10 khz
  const plug = (to, kind, set = {}) => { // a node with its settings, already connected to the next one
    const n = ctx['create' + kind]();
    for (const k in set) if (n[k] instanceof AudioParam) n[k].value = set[k]; else n[k] = set[k];
    n.connect(to);
    return n;
  };
  const buffer = (rate, ...sides) => { const b = ctx.createBuffer(sides.length, sides[0].length, rate); sides.forEach((a, i) => b.copyToChannel(a, i)); return b; };
  const sample = (key, build) => (made[key] ??= buffer(sr, build())); // on first use, not all at once
  const kit = (name) => sample(name, () => hit(sr, KIT[name]));

  // The canyon: a short smear, then a far wall that answers a few times, darker each time.
  const vol = plug(out, 'Gain'), bus = plug(vol, 'Gain'), room = plug(bus, 'Convolver', { buffer: buffer(ctx.sampleRate, smear(ctx.sampleRate), smear(ctx.sampleRate)) });
  const wall = plug(bus, 'BiquadFilter', { type: 'lowpass', frequency: 1500 }), echo = plug(wall, 'Delay', { delayTime: 0.29 });
  room.connect(echo); wall.connect(plug(echo, 'Gain', { gain: 0.45 }));
  for (const [name, [, pan, wet, frequency]] of Object.entries(STRIPS)) {
    const side = plug(bus, 'StereoPanner', { pan });
    side.connect(plug(room, 'Gain', { gain: wet }));
    desk[name] = plug(plug(side, 'BiquadFilter', { type: 'highpass', frequency }), 'Gain', { gain: 0 });
  }

  let at, step = 0, bpm, heat, scene, night = 0, planned = -1, chord, next, root, part, first, sit, lead, tune, faded = 1;

  const play = (to, buffer, t, g, rate = 1, hold = 0) => {
    const v = plug(to, 'Gain', { gain: g }), s = plug(v, 'BufferSource', { buffer, playbackRate: rate });
    s.start(t);
    if (hold) { v.gain.setTargetAtTime(0, t + hold, 0.03); s.stop(t + hold + 0.25); }
  };
  const drum = (name, t, g) => play(desk[name], kit(name), t, g, rand(0.97, 1.03));
  const spot = (name, pan, t, g, rate) => play(plug(desk.air, 'StereoPanner', { pan }), kit(name), t, g, rate);
  const pluck = (name, p, t, g, hold) => { // neighbouring samples take turns, so a repeated note is never a copy of itself
    const spec = STRINGS[name], lag = spec[0] / (1 - spec[0]), lap = Math.round(sr / hz(Math.round(p / 4 + rand(-0.4, 0.4)) * 4) - lag);
    play(desk[name], sample(name + lap, () => string(sr, lap, spec)), t, g, (hz(p) * (lap + lag)) / sr, hold);
  };
  const whistle = (p, t, len, g = 1) => { // scoops up to the note, then starts to shake; low when calm, where the clucks need the air; a loser's note sags
    const f = hz(p + (heat || SONG[scene] ? 12 : 0)), on = len < 0.4 ? len * 0.6 : len * 0.94, n = Math.ceil(on * 300) + 2, sag = scene === 'lost' ? 3 : 0;
    const draw = (param, fn) => param.setValueCurveAtTime(Float32Array.from({ length: n }, (_, i) => fn((i / (n - 1)) * on)), t, on);
    const v = plug(desk.whistle, 'Gain', { gain: 0 }), o = plug(v, 'Oscillator'), breath = plug(plug(v, 'Gain', { gain: 0.12 }), 'BufferSource', { buffer: kit('breath'), playbackRate: f / 1000, loop: true });
    draw(o.frequency, (x) => f * 2 ** ((0.2 * Math.min(1, x * 2.5) * Math.sin(x * 34) - 1.4 * Math.exp(-x * 28) - sag * (x / on) ** 4) / 12));
    draw(v.gain, (x) => g * Math.min(1, x * 25, (on - x) * 18) * (0.8 + 0.2 * Math.sin((x / on) * 3)));
    for (const s of [o, breath]) { s.start(t); s.stop(t + on); }
  };

  const fret = (name, c) => { const open = OPEN[name][c - 1], off = (p) => Math.abs(p - open); return chord.map((p) => near(p, open)).sort((a, b) => off(a) - off(b))[0]; };
  const degree = (c, register) => (c === '<' ? near(next[0], register) - 1 : near(root, register) + { 1: 0, 3: chord[1] - chord[0], 4: 5, t: 6, 5: 7, 7: 10, 8: 12 }[c]);
  const PART = {
    bass(c, t, s, hold) { const p = degree(c, 36); pluck('bass', c === '5' && heat < 3 && p > 42 ? p - 12 : p, t, s ? 0.8 : 1, hold); },
    twang: (c, t, s, hold) => pluck('twang', degree(c, 45), t, 0.8, hold),
    guitar(c, t, s) {
      if (c === 'x') for (const n of [1, 2, 3]) pluck('guitar', fret('guitar', n), t + n * 0.011, 0.5, heat > 1 ? 0.09 : 0.5);
      else if (Math.random() > night * 0.35) pluck('guitar', fret('guitar', c), t, rand(0.6, 0.85), ((16 - s) * 15) / bpm);
    },
    banjo: (c, t, s) => (heat > 1 || Math.random() > night * 0.4) && pluck('banjo', fret('banjo', c), t, s % 4 ? rand(0.45, 0.6) : 0.75),
  };
  const LEAD = {
    whistle, guitar: (p, t, len) => pluck('guitar', p, t, 0.8, len * 1.3), banjo: (p, t) => pluck('banjo', p, t, 1), twang: (p, t, len) => pluck('twang', p - 12, t, 0.9, len * 1.1),
  };

  function plan(turn) { // the coming bar; `turn` when the band has just changed
    const bar = step >> 4, i = bar % 8, ending = SONG[scene], n = (bar >> 3) - (ending ? 1 : 0), song = n < 0 ? ending : SONG[FORM[n % FORM.length]], band = BAND[heat];
    const mode = { boss: 'night', lost: 'night', won: 'day' }[scene] ?? (night > 0.5 ? 'night' : 'day'), chords = song[mode].split(' ').map(chordOf);
    planned = bar; chord = chords[i]; next = chords[(i + 1) % 8];
    root = heat === 2 && i < 4 && n % 2 ? NOTES.D : chord[0]; // half the chase sits on one bass note and will not let go
    if (i === 0 || turn) lead = any(song.by[heat].split(' ').filter((k) => faders[k]));
    if (i % 4 === 0 || turn) { sit = turn ? [] : any(SIT[heat]); first = null; }
    part = i % 4 === 2 && first ? first : Object.fromEntries(Object.keys(band).filter((k) => !sit.includes(k)).map((k) => [k, any(band[k])]));
    first ??= part; // so each line goes A B A C
    part = { ...part, ...(i === 7 && any(FILLS[heat])), ...(n < 0 && song.parts[i]) };
    if (heat > 2) part.twang = part.bass;
    tune = heat || n < 0 || i % 4 < 2 ? read(song.tune.split('|')[i], KEYS[mode]) : []; // calm only hums the start of each line
  }

  function conduct(want) {
    const to = SCENES[want] ? want : scene ?? 'calm', [goal, tempo, ...levels] = SCENES[to], soon = Math.max(0, at - 0.08);
    if (to !== scene) {
      if (!scene || SONG[to] || SONG[scene] || to === 'home') { step = 0; planned = -1; bpm = tempo; heat = goal; } // from the top
      scene = to;
    }
    const fresh = step >> 4 !== planned, was = heat;
    bpm += (tempo - bpm) * (tempo > bpm ? 0.5 : 0.1);
    if (goal > heat) heat = goal; else if (goal < heat && fresh && step % 32 === 0) heat--; // alarm at once, relief by degrees
    Object.keys(STRIPS).forEach((k, i) => {
      const v = (levels[i] / 10) * STRIPS[k][0], old = faders[k] ?? 0;
      if (v !== old) desk[k].gain.setTargetAtTime((faders[k] = v), soon, v > old ? 0.02 : 1.2);
    });
    if (fresh || heat !== was) plan(heat !== was);
    if (heat > was) { drum('stomp', at, 1); pluck('twang', 38, at, 1, 2); drum(heat > 2 ? 'bell' : 'harp', at, 1); }
    if (faded !== (faded = want === 'quiet' ? 0.07 : 1)) bus.gain.setTargetAtTime(faded, soon, 0.25);
    // The weather keeps its own time, not the band's.
    if (fresh && step) spot('gust', rand(-0.6, 0.6), at, rand(0.15, 0.4) * (1 - night * 0.4), rand(0.2, 0.35));
    if (Math.random() < 0.2 - night * 0.4) spot(any(['finch', 'wren', 'thrush', 'tit']), rand(-0.9, 0.9), at + rand(0, 60 / bpm), rand(0.1, 0.4), rand(0.9, 1.1));
    if (night > 0.3) for (const [every, pan, rate] of [[0.41, -0.7, 1], [0.53, 0.6, 0.94], [0.71, 0.1, 1.07]]) if (Math.sin(at / 5 + pan * 9) > -0.5) for (let t = Math.ceil(at / every) * every; t < at + 60 / bpm; t += every) spot('cricket', pan, t, 0.25 * night * rand(0.6, 1), rate);
  }

  return {
    update(state, ahead = 0.3) {
      const now = ctx.currentTime;
      night = state.night ?? 0;
      at ??= now + 0.06;
      for (; at < now; step++) at += 15 / bpm; // the tab was asleep: count the missed steps, play none of them
      for (; at < now + ahead; step++) {
        if (step % 4 === 0 || step >> 4 !== planned) conduct(state.scene);
        const s = step % 16, tick = 15 / bpm, t = at + (s % 2) * tick * 0.12, note = lead && tune.find((n) => n.on === s);
        if (note) LEAD[lead](note.p, t, note.len * tick);
        if (note && lead === 'whistle' && heat && planned % 8 > 3) whistle(Math.max(...chord.map((c) => near(c, note.p - 8))), t, note.len * tick, 0.5); // a friend joins in for the second line
        for (const k in part) {
          const c = part[k][s], gap = part[k].slice(s + 1).search(/[^.]/);
          if (!(c > '.') || (note && k === lead)) continue;
          if (PART[k]) PART[k](c, t + rand(0, 0.005), s, (gap < 0 ? 16 - s : gap + 1) * tick * 0.95);
          else drum(k, t + rand(0, 0.002), (c / 9) ** 1.5);
        }
        at += tick;
      }
      const cold = Object.keys(KIT).find((k) => !made[k]);
      if (cold) kit(cold); // one a frame, so the first bell of a boss fight does not cost a hitch
    },
    volume(v) { vol.gain.setTargetAtTime(Math.min(1, Math.max(0, v)), ctx.currentTime, 0.05); },
  };
}
