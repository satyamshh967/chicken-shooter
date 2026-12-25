// Pure game rules: no three.js and no DOM, so `npm test` can run them in node.
export const ARENA = 50; // half-size of the square yard, in metres
export const GRAVITY = 22;
const N = ARENA * 2; // flow-field cells per side, 1 m each
const STEP = 0.4;

export const baseStats = () => ({
  damage: 22, fireRate: 7, eggs: 1, pierce: 0, blast: 0, crit: 0.05,
  mag: 24, reload: 1.5, maxHp: 100, lifesteal: 0, speed: 7, jumps: 1, dashEvery: 2,
  coins: 1, magnet: 2.5, tricks: {}, // only gear changes these
});

export const POWERUPS = [
  { id: 'sauce', icon: '🌶️', name: 'Hot Sauce', text: '+25% egg damage', apply: (s) => (s.damage *= 1.25) },
  { id: 'corn', icon: '🌽', name: 'Popping Corn', text: '+20% fire rate', max: 8, apply: (s) => (s.fireRate *= 1.2) },
  { id: 'yolker', icon: '🥚', name: 'Double Yolker', text: '+1 egg per shot. Extra eggs are small and hit softer', max: 6, apply: (s) => (s.eggs += 1) },
  { id: 'shell', icon: '🔩', name: 'Iron Shell', text: 'Eggs pierce 1 more chicken', max: 5, apply: (s) => (s.pierce += 1) },
  { id: 'boom', icon: '💥', name: 'Unstable Yolk', text: 'Eggs explode. Each stack widens the blast', max: 5, apply: (s) => (s.blast += s.blast ? 0.6 : 1.8) },
  { id: 'eye', icon: '🎯', name: 'Hawk Eye', text: '+10% chance to deal double damage', max: 9, apply: (s) => (s.crit += 0.1) },
  { id: 'nest', icon: '🪺', name: 'Bigger Nest', text: '+10 eggs per magazine', apply: (s) => (s.mag += 10) },
  { id: 'lay', icon: '⏱️', name: 'Speed Laying', text: '20% faster reload', max: 6, apply: (s) => (s.reload *= 0.8) },
  { id: 'fluff', icon: '🛡️', name: 'Thick Feathers', text: '+25 max health, and heals you by 25', apply: (s) => (s.maxHp += 25) },
  { id: 'beak', icon: '🩸', name: 'Vampire Beak', text: 'Heal 2 health per kill', apply: (s) => (s.lifesteal += 2) },
  { id: 'legs', icon: '🍗', name: 'Fresh Legs', text: '+12% move speed', max: 6, apply: (s) => (s.speed *= 1.12) },
  { id: 'flap', icon: '🪽', name: 'Extra Flap', text: '+1 jump in mid-air', max: 2, apply: (s) => (s.jumps += 1) },
];

export function offer(stacks, rand = Math.random) {
  const pool = POWERUPS.filter((p) => (stacks[p.id] ?? 0) < (p.max ?? Infinity));
  return Array.from({ length: 3 }, () => pool.splice(Math.floor(rand() * pool.length), 1)[0]);
}

// Permanent upgrades. Every level earns one golden egg, and each egg fills one slot in a nest box.
export const NEST_SLOTS = 5;
export const NESTS = [
  { id: 'shells', name: 'Hard Shells', apply: (s) => (s.damage *= 1.06) },
  { id: 'talons', name: 'Quick Talons', apply: (s) => (s.fireRate *= 1.05) },
  { id: 'breakfast', name: 'Big Breakfast', apply: (s) => (s.maxHp += 10) },
  { id: 'pockets', name: 'Deep Pockets', apply: (s) => (s.mag += 4) },
  { id: 'spurs', name: 'Racing Spurs', apply: (s) => (s.speed *= 1.03) },
  { id: 'bones', name: 'Light Bones', apply: (s) => (s.dashEvery *= 0.88) },
];

export function levelOf(xp) {
  let level = 1, need = 100;
  while (xp >= need) { xp -= need; level++; need += 60; }
  return { level, into: xp, need };
}
export const eggsLeft = (save) => levelOf(save.xp).level - 1 - Object.values(save.ranks).reduce((a, b) => a + b, 0);

// ---------- Guns and coins ----------
// A gun multiplies the run's stats, so every powerup works with every gun. `noise` is how far chickens hear it, `sneak`
// its damage to one that has not spotted you, `move` how fast you run with it.
const plain = { damage: 1, rate: 1, eggs: 1, mag: 1, reload: 1, pierce: 0, spread: 1, noise: 26, sneak: 2, speed: 75, kick: 1, size: 1, move: 1 };
// `cost` buys a gun for this run, `home` buys it for good, to start with.
export const GUNS = [
  { ...plain, id: 'blaster', name: 'Egg Blaster', cost: 0, text: 'Quick and steady' },
  { ...plain, id: 'hush', name: 'Hush', cost: 500, home: 3000, text: 'Nobody hears it. Four times the damage to a chicken that has not spotted you', damage: 1.5, rate: 0.45, mag: 0.5, reload: 0.8, spread: 0.4, noise: 4, sneak: 4, kick: 0.7, move: 1.05 },
  { ...plain, id: 'scatter', name: 'Scattershell', cost: 900, home: 6000, text: 'Nine eggs at once. Get close', damage: 0.8, rate: 0.17, eggs: 9, mag: 0.3, reload: 1.2, spread: 11, noise: 34, kick: 3, size: 0.8 },
  { ...plain, id: 'layer', name: 'Long Layer', cost: 1500, home: 10000, text: 'One big egg through five in a row. Right click to aim', damage: 7, rate: 0.12, mag: 0.2, reload: 1.4, pierce: 4, spread: 0.2, noise: 50, speed: 170, kick: 3.4, size: 1.5, move: 0.92, zoom: 3 },
];
export const armed = (s, g) => ({
  ...s, damage: s.damage * g.damage, fireRate: s.fireRate * g.rate, eggs: s.eggs * g.eggs,
  mag: Math.max(1, Math.round(s.mag * g.mag)), reload: s.reload * g.reload, pierce: s.pierce + g.pierce, speed: s.speed * g.move,
});
export const GOODS = [
  { id: 'bomb', name: 'Egg bomb', cost: 150, max: 3, text: 'Throw it with G. Clears a crowd' },
  { id: 'corn', name: 'Corn cob', cost: 80, max: 3, text: 'Throw it with F. They come to eat, and look at nothing else' },
  { id: 'flare', name: 'Flare', cost: 600, max: 1, text: 'A plane drops a crate in the next wave. There is gear in it' },
  { id: 'feed', name: 'Good feed', cost: 200, text: 'Heals 50 health' },
  { id: 'vest', name: 'Tin vest', cost: 350, text: 'Takes half of every hit until it falls apart' },
];
export const VEST = 60;
export const EXTRA_EGG = 0.4; // damage of every egg a powerup adds, next to the gun's own
// Supplies get dearer as the run goes on, so coins never run out of use. Guns do not.
export const priceOf = (item, wave) => (item.damage ? item.cost : Math.round((item.cost * (1 + 0.12 * (wave - 1))) / 10) * 10);
export const doubled = (p) => ({ ...p, apply: (s) => { p.apply(s); p.apply(s); } }); // what a golden sack does
// Why the store will not sell something, or nothing when it will. `run` is {coins, wave, guns, bag, hp, maxHp, vest}.
export function refusal(item, run) {
  if (run.guns.includes(item.id)) return 'Yours';
  if (run.bag[item.id] >= item.max) return 'Bag is full';
  if (item.id === 'flare' && taskOf(run.wave + 1) === 'crate') return 'One comes anyway';
  if (item.id === 'feed' && run.hp >= run.maxHp) return 'You are not hurt';
  if (item.id === 'vest' && run.vest >= VEST) return 'Good as new';
  const short = priceOf(item, run.wave) - run.coins;
  return short > 0 ? `${short} coins short` : '';
}
// Style: whatever is true about a kill multiplies its coins, up to five times.
const STYLE = { sneak: [1.5, 'unseen'], head: [1.25, 'in the head'], air: [1.25, 'in the air'], slide: [1.25, 'on the move'], far: [1.25, 'from afar'], last: [1.25, 'with the last egg'], triple: [1.25, 'three at once'] };
export function pay(type, how = {}) {
  const true_ = Object.keys(STYLE).filter((k) => how[k]), times = Math.min(5, true_.reduce((a, k) => a * STYLE[k][0], 1));
  return { coins: Math.round((ENEMIES[type].coins * times) / 5) * 5, times, words: true_.map((k) => STYLE[k][1]) };
}
// A boost after a kill gets likelier the longer the last one is ago. They come out of a shuffled bag, so none repeats early.
export const boostChance = (seconds) => 0.2 * Math.min(1, seconds / 40);
export const BOOSTS = {
  feed: { icon: '🌾', color: '#8fd14a', name: 'Feed', text: '+20 health' },
  scrap: { icon: '🥫', color: '#c9d6de', name: 'Scrap tin', text: '+20 armour' },
  magnet: { icon: '🧲', color: '#ff5a4a', name: 'Magnet', text: 'every coin in the yard' },
  storm: { icon: '🥚', color: '#fff1c4', name: 'Egg storm', text: 'double fire rate, no reloading', time: 8 },
  payday: { icon: '💰', color: '#ffb21a', name: 'Payday', text: 'coins count double', time: 15 },
};

const LABELS = {
  damage: ['Damage'], fireRate: ['Shots per second'], eggs: ['Eggs per shot'], pierce: ['Chickens pierced'], blast: ['Blast radius', ' m'],
  crit: ['Double damage chance', '%', 100], mag: ['Magazine'], reload: ['Reload', ' s'], maxHp: ['Max health'], lifesteal: ['Health per kill'],
  speed: ['Speed', ' m/s'], jumps: ['Jumps'], dashEvery: ['Dash recharge', ' s'],
};
// What one more of an upgrade does to these stats, as {label, from, to}.
export function preview(stats, upgrade) {
  const next = { ...stats };
  upgrade.apply(next);
  const key = Object.keys(next).find((k) => next[k] !== stats[k]), [label, unit = '', times = 1] = LABELS[key];
  const show = (v) => +(v * times).toFixed(1) + unit;
  return { label, from: show(stats[key]), to: show(next[key]) };
}

export const ENEMIES = {
  rotter: { name: 'Rotter', xp: 10, coins: 40, hp: 60, speed: 4.4, damage: 9, scale: 1, reach: 1.7, cooldown: 1 },
  runner: { name: 'Runner', xp: 9, coins: 40, hp: 30, speed: 7.6, damage: 6, scale: 0.78, reach: 1.5, cooldown: 0.8 },
  spitter: { name: 'Spitter', xp: 14, coins: 60, hp: 55, speed: 3.4, damage: 9, scale: 1.1, reach: 1.7, cooldown: 2.4, range: 17, volley: 1, shot: 11 },
  tank: { name: 'Tank', xp: 35, coins: 140, hp: 280, speed: 3, damage: 24, scale: 1.6, reach: 2.5, cooldown: 1.5 },
  stinker: { name: 'Stinker', xp: 16, coins: 60, hp: 70, speed: 4.8, damage: 18, scale: 1.15, reach: 2.4, cooldown: 9 },
  crow: { name: 'Crow', xp: 15, coins: 60, hp: 25, speed: 8, damage: 0, scale: 1, reach: 0, cooldown: 6, flies: 7.5 },
  bucket: { name: 'Bucket', xp: 18, coins: 80, hp: 90, speed: 4, damage: 10, scale: 1.05, reach: 1.7, cooldown: 1, hard: true }, // its head is safe in there
  digger: { name: 'Digger', xp: 22, coins: 100, hp: 80, speed: 5, damage: 13, scale: 1, reach: 1.7, cooldown: 1.1, digs: true },
  broody: { name: 'Broody', xp: 20, coins: 80, hp: 120, speed: 3.2, damage: 9, scale: 1.25, reach: 1.9, cooldown: 1.3, brood: 3 },
  peeper: { name: 'Peeper', xp: 3, coins: 10, hp: 12, speed: 8.5, damage: 4, scale: 0.42, reach: 1.2, cooldown: 0.7 },
  thief: { name: 'Thief', xp: 40, coins: 200, hp: 110, speed: 8.2, damage: 0, scale: 0.95, reach: 0, cooldown: 9, steals: 25 }, // seconds until it is gone
  boss: { name: 'Rooster King', xp: 250, coins: 800, hp: 1500, speed: 3, damage: 30, scale: 3, reach: 4.4, cooldown: 1.9, range: 28, volley: 5, shot: 11, king: true },
  twin: { name: 'Royal Twin', xp: 180, coins: 500, hp: 750, speed: 3.3, damage: 22, scale: 2.3, reach: 3.6, cooldown: 2.2, range: 26, volley: 3, shot: 10, king: true },
  rotgut: { name: 'Rotgut', xp: 900, coins: 2500, hp: 2600, speed: 3.4, damage: 34, scale: 4, reach: 5.4, cooldown: 1.8, range: 30, volley: 7, shot: 11, king: true },
};
// They get quicker as well as tougher. After the last wave they get tougher much faster, so a run ends some day.
export const hpScale = (wave) => 1.12 ** (Math.min(wave, LAST_WAVE) - 1) * 1.2 ** Math.max(0, wave - LAST_WAVE);
export const speedScale = (wave) => Math.min(1.5, 1 + 0.035 * (wave - 1));
export const damageScale = (wave) => 1 + 0.07 * (wave - 1);

export const kingOf = (wave) => (wave % 5 ? null : ['rotgut', 'boss', 'twin'][(wave / 5) % 3]);
export function waveEnemies(wave) {
  const total = Math.min(60, 4 + wave * 3);
  const out = [];
  const add = (type, n) => { while (n-- > 0) out.push(type); };
  // One new kind a wave to begin with, so each can be learned on its own.
  const king = kingOf(wave);
  if (king) add(king, king === 'twin' ? 2 : 1);
  if (wave >= 6) add('tank', Math.min(8, Math.floor(wave / 3)));
  if (wave >= 6) add('crow', Math.min(3, Math.floor(wave / 5)));
  if (wave >= 9) add('broody', Math.min(4, Math.floor(total * 0.07)));
  if (wave >= 8) add('digger', Math.floor(total * 0.1));
  if (wave >= 7) add('bucket', Math.floor(total * 0.12));
  if (wave >= 4) add('stinker', Math.floor(total * 0.12));
  if (wave >= 3) add('spitter', Math.floor(total * 0.18));
  if (wave >= 2) add('runner', Math.floor(total * (wave < 7 ? 0.3 : 0.22)));
  add('rotter', total - out.length);
  return out;
}

// Bodies are {x,y,z,vx,vy,vz,r}; boxes are {x,z,hx,hz,top} and always stand on the ground.
export function moveBody(b, boxes, dt) {
  b.vy -= GRAVITY * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  let floor = 0;
  for (const q of boxes) {
    const dx = b.x - q.x, dz = b.z - q.z;
    const px = q.hx + b.r - Math.abs(dx), pz = q.hz + b.r - Math.abs(dz);
    if (px <= 0 || pz <= 0) continue;
    if (b.y >= q.top - STEP) floor = Math.max(floor, q.top);
    else if (px < pz) b.x += dx < 0 ? -px : px;
    else b.z += dz < 0 ? -pz : pz;
  }
  const edge = ARENA - b.r;
  b.x = Math.max(-edge, Math.min(edge, b.x));
  b.z = Math.max(-edge, Math.min(edge, b.z));
  b.grounded = b.y <= floor;
  if (b.grounded) { b.y = floor; b.vy = 0; }
}

export const DASH = { speed: 26, time: 0.15, charges: 2 };
// Quake-style running: friction on the ground, and acceleration capped only along the wished direction,
// so speed from a dash or slide carries through jumps. `wish` is a unit vector, or zero.
export function drive(b, wish, speed, dt) {
  const v = Math.hypot(b.vx, b.vz), sliding = b.slide > 0;
  if (b.grounded && v) {
    const keep = Math.max(0, v - Math.max(v, 2) * (sliding ? 1 : 9) * dt) / v;
    b.vx *= keep;
    b.vz *= keep;
  }
  const add = speed - b.vx * wish.x - b.vz * wish.z;
  if (add > 0 && !sliding) {
    const a = Math.min(add, speed * (b.grounded ? 12 : 3) * dt);
    b.vx += wish.x * a;
    b.vz += wish.z * a;
  }
  const over = Math.hypot(b.vx, b.vz) / (speed * 1.7);
  if (over > 1) { b.vx /= over; b.vz /= over; }
}

// First thing a segment hits: the ground or a box. `d` is a unit vector. Returns {t, axis, sign} or null.
export function hitWorld(o, d, len, boxes) {
  let best = null;
  if (d.y < 0 && -o.y / d.y <= len) best = { t: -o.y / d.y, axis: 'y', sign: 1 };
  for (const q of boxes) {
    if (Math.abs(o.x - q.x) > len + q.hx || Math.abs(o.z - q.z) > len + q.hz) continue; // too far away to matter
    let near = 0, far = best ? best.t : len, axis = null;
    for (const a of ['x', 'y', 'z']) {
      const h = a === 'x' ? q.hx : a === 'z' ? q.hz : q.top / 2;
      const p = o[a] - (a === 'y' ? h : q[a]);
      if (Math.abs(d[a]) < 1e-9) { if (Math.abs(p) > h) far = -1; continue; }
      const s = Math.sign(d[a]);
      const enter = (-s * h - p) / d[a];
      if (enter > near) { near = enter; axis = a; }
      far = Math.min(far, (s * h - p) / d[a]);
    }
    if (axis && near <= far) best = { t: near, axis, sign: -Math.sign(d[axis]) };
  }
  return best;
}

// A thrown thing falls, and bounces off whatever it hits until it runs out of speed. `b.r` keeps it out of the surface.
export function bounce(b, boxes, dt) {
  b.vy -= 16 * dt;
  let left = dt;
  for (let i = 0; i < 3 && left > 1e-5; i++) {
    const v = Math.hypot(b.vx, b.vy, b.vz);
    if (v < 1e-3) return;
    const d = { x: b.vx / v, y: b.vy / v, z: b.vz / v }, wall = hitWorld(b, d, v * left + b.r, boxes), go = wall ? Math.max(0, wall.t - b.r) : v * left;
    b.x += d.x * go; b.y += d.y * go; b.z += d.z * go;
    if (!wall) return;
    left -= go / v;
    for (const a of ['vx', 'vy', 'vz']) b[a] *= a === 'v' + wall.axis ? -0.42 : 0.72;
    if (wall.axis === 'y' && Math.abs(b.vy) < 1) b.vy = 0;
  }
}

const cell = (v) => Math.max(0, Math.min(N - 1, Math.floor(v + ARENA)));

export function blockedCells(boxes, r = 0.8) {
  const grid = new Uint8Array(N * N);
  for (const q of boxes)
    for (let z = cell(q.z - q.hz - r + 0.5); z <= cell(q.z + q.hz + r - 0.5); z++)
      for (let x = cell(q.x - q.hx - r + 0.5); x <= cell(q.x + q.hx + r - 0.5); x++) grid[z * N + x] = 1;
  return grid;
}

// Breadth-first distance to the player from every cell, so no chicken can get stuck behind cover.
export function flowField(grid, px, pz) {
  const dist = new Uint16Array(N * N).fill(65535);
  const queue = [cell(pz) * N + cell(px)];
  dist[queue[0]] = 0;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], x = c % N;
    for (const n of [x > 0 ? c - 1 : -1, x < N - 1 ? c + 1 : -1, c - N, c + N]) {
      // A blocked cell only leads outwards: that is the player standing on top of cover.
      if (n < 0 || n >= N * N || dist[n] !== 65535 || (grid[n] && !grid[c])) continue;
      dist[n] = dist[c] + 1;
      queue.push(n);
    }
  }
  return dist;
}
export const cellAt = (x, z) => cell(z) * N + cell(x);
export const distanceAt = (dist, x, z) => dist[cellAt(x, z)];

// Direction to the neighbouring cell closest to the player, or null when no neighbour is reachable.
export function steer(dist, x, z) {
  const cx = cell(x), cz = cell(z);
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 65535 : dist[j * N + i]);
  let best = 65535, bx = 0, bz = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      if (i && j && (at(cx + i, cz) === 65535 || at(cx, cz + j) === 65535)) continue; // no cutting corners
      const d = at(cx + i, cz + j);
      if (d < best) { best = d; bx = i; bz = j; }
    }
  if (best === 65535) return null;
  const dx = cx + bx + 0.5 - ARENA - x, dz = cz + bz + 0.5 - ARENA - z, l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}
// Can a body as wide as `b` walk straight there? A line past boxes grown by its width, so not even a thin post slips through.
export function clearWalk(b, dx, dz, boxes) {
  const r = b.r * 0.95, x = dx || 1e-9, z = dz || 1e-9;
  return !boxes.some((q) => {
    if (q.top <= b.y + STEP) return false;
    const tx = (q.x - b.x) / x, tz = (q.z - b.z) / z, wx = (q.hx + r) / Math.abs(x), wz = (q.hz + r) / Math.abs(z);
    return Math.max(0, tx - wx, tz - wz) < Math.min(1, tx + wx, tz + wz); // beside it both ways at once
  });
}

// ---------- Kings and crows ----------
// A king lowers his head, then runs in a straight line and cannot turn. If a wall stops him he is dizzy, and easy to hurt.
export const CHARGE = { rest: 7, aim: 1, speed: 17, far: 26, dizzy: 3.5 };
export const newCharge = () => ({ state: 'rest', left: 2.5, x: 0, z: 1 });
// `ready` means he can see you from a good distance, `stopped` that he hardly moved since the last step.
export function tickCharge(c, e, p, ready, stopped, dt) {
  const go = (state, left) => { c.state = state; c.left = left; };
  c.left -= dt;
  if (c.state === 'rest') { if (c.left <= 0 && ready) go('aim', CHARGE.aim); return; }
  if (c.state === 'aim' && c.left > 0.25) { const d = Math.hypot(p.x - e.x, p.z - e.z) || 1; c.x = (p.x - e.x) / d; c.z = (p.z - e.z) / d; } // the last moment is yours: step aside
  if (c.state === 'run' && stopped && c.left < CHARGE.far / CHARGE.speed - 0.1) go('dizzy', CHARGE.dizzy);
  else if (c.left <= 0) go(...(c.state === 'aim' ? ['run', CHARGE.far / CHARGE.speed] : ['rest', CHARGE.rest]));
}
// A crow looks straight down, over every wall. Only crouching in corn hides you.
export const crowRange = (night) => 14 - 5 * night;
export function crowSees(c, p, { night, corn }) {
  if (p.crouched && corn.some((q) => Math.abs(p.x - q.x) < q.hx && Math.abs(p.z - q.z) < q.hz)) return false;
  return Math.hypot(p.x - c.x, p.z - c.z) < crowRange(night) * (p.crouched ? 0.6 : 1);
}

// ---------- What a wave asks for ----------
// Five waves make one day: they come at sunrise, and their king at midnight. Three days win the run.
export const LAST_WAVE = 15;
export const taskOf = (wave) => ['yard', 'crate', 'chicks', 'stink', 'king'][(wave - 1) % 5];
// The part of the day a wave may use, as [from, to]. The clock waits at the end of it.
export const hoursOf = (wave) => [[0.05, 0.2], [0.2, 0.34], [0.34, 0.5], [0.52, 0.68], [0.68, 0.9]][(wave - 1) % 5];

export const STINK = { plant: 3, fuse: 45, defuse: 5, grab: 1.5, blast: 13 };
// A stink bomb is carried, planted, then ticks. Hold the key next to it to make it safe, on the ground or while it ticks.
// `site` is one of the map's sites, called `id`.
export const newStink = (id, site) => ({ id, site, state: 'carried', x: 0, z: 0, left: STINK.fuse, planted: 0, work: 0 });
// `carrier` is the chicken that has it, or null once that one is dead. `working` means you are next to it with the key held.
export function tickStink(b, carrier, working, dt) {
  if (b.state === 'carried' || b.state === 'planting') {
    if (!carrier) { b.state = 'dropped'; b.planted = 0; return; }
    b.x = carrier.x; b.z = carrier.z;
    if (Math.hypot(b.x - b.site.x, b.z - b.site.z) < 1.6) b.state = 'planting';
    if (b.state === 'planting' && (b.planted += dt) >= STINK.plant) b.state = 'ticking';
  } else if (b.state === 'dropped' || b.state === 'ticking') {
    b.work = working ? b.work + dt : 0;
    if (b.work >= (b.state === 'ticking' ? STINK.defuse : STINK.grab)) b.state = 'safe';
    else if (b.state === 'ticking' && (b.left -= dt) <= 0) b.state = 'blown';
  }
}

export function newChicks(n, hideouts, rand = Math.random) {
  const spots = [...hideouts];
  return Array.from({ length: n }, () => ({ ...spots.splice(Math.floor(rand() * spots.length), 1)[0], y: 0, state: 'lost', goal: null }));
}
// Chicks walk in your footsteps. `trail` is where you have been, newest first, a point every 0.3 m.
// `step(chick, dt)` moves one that ran off, and says when it got there. Once you are at the hen house they run in by themselves.
export function tickChicks(chicks, p, trail, enemies, step, reach, coop, dt) {
  const arrived = Math.hypot(p.x - coop.x, p.z - coop.z) < 5;
  let place = 0;
  for (const c of chicks) {
    if (c.state === 'scared' && step(c, dt)) c.state = 'lost';
    else if (c.state === 'lost' && Math.hypot(p.x - c.x, p.z - c.z) < 1.8 && Math.abs(p.y - c.y) < 1.5) c.state = 'follow';
    if (c.state !== 'follow') continue;
    const to = arrived ? { ...coop, y: 0 } : trail[Math.min(trail.length - 1, (place += 4))] ?? p, dx = to.x - c.x, dy = to.y - c.y, dz = to.z - c.z, d = Math.hypot(dx, dy, dz), k = d ? Math.min(1, (11 * dt) / d) : 0;
    c.x += dx * k; c.y += dy * k; c.z += dz * k;
    if (Math.hypot(c.x - coop.x, c.z - coop.z) < 1) c.state = 'home';
    else if (enemies.some((e) => !e.dead && e.rise <= 0 && Math.hypot(e.x - c.x, e.z - c.z) < 0.7 + e.r)) { c.state = 'scared'; c.y = 0; c.goal = nearby(c, 14, reach); }
  }
}

// ---------- Day and night ----------
export const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
// `t` runs 0 to 1: sunrise, noon at 0.25, sunset at 0.5, midnight at 0.75. Nights pass faster than days.
export const nightAt = (t) => smooth(0.1, -0.15, Math.sin(t * Math.PI * 2));
export const passTime = (t, dt) => (t + (dt / 300) * (1 + 0.7 * nightAt(t))) % 1;

// ---------- Senses ----------
export const SIGHT = { day: 32, night: 15, cone: 0.34 }; // metres, metres, cosine of the half angle (70 degrees)
export const sightRange = (night) => SIGHT.day + (SIGHT.night - SIGHT.day) * night;

// Metres of standing corn that a straight line on the ground passes through.
export function cornBetween(a, b, corn) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  let through = 0;
  for (const c of corn) {
    let near = 0, far = 1;
    for (const [o, d, h] of [[a.x - c.x, dx, c.hx], [a.z - c.z, dz, c.hz]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) far = -1; continue; }
      const p = (-h - o) / d, q = (h - o) / d;
      near = Math.max(near, Math.min(p, q));
      far = Math.min(far, Math.max(p, q));
    }
    if (far > near) through += (far - near) * len;
  }
  return through;
}

// How well chicken `e` sees player `p`: 0 when hidden, up to 1 when close and in the open.
export function visibility(e, p, { night, boxes, corn }) {
  const eye = { x: e.x, y: e.y + 1.5 * e.scale, z: e.z }, d = { x: p.x - e.x, y: p.y + p.eye + 0.1 - eye.y, z: p.z - e.z };
  const flat = Math.hypot(d.x, d.z) || 1e-6, far = Math.hypot(flat, d.y);
  const range = sightRange(night) * (p.crouched ? 0.7 : 1);
  if (far > range) return 0;
  const heard = flat < (p.crouched ? 1.8 : 3.5); // close enough to notice without looking
  if (!heard && e.bait) return 0; // too busy eating
  if (!heard && (d.x * Math.sin(e.yaw + e.glance) + d.z * Math.cos(e.yaw + e.glance)) / flat < SIGHT.cone) return 0;
  if (!heard && cornBetween(e, p, corn) > (p.crouched ? 0.8 : 2.5)) return 0;
  if (hitWorld(eye, { x: d.x / far, y: d.y / far, z: d.z / far }, far, boxes)) return 0;
  return 1 - 0.75 * (far / range);
}

const rand0 = (n) => Math.random() * n;
const know = (e, at) => { e.goal = { x: at.x, z: at.z }; e.last = e.goal; e.trip = 0; };
// A walkable spot within `r` metres of a point.
export function nearby(at, r, reach, rand = Math.random) {
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * r, x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d;
    if (Math.max(Math.abs(x), Math.abs(z)) < ARENA - 1 && distanceAt(reach, x, z) < 65535) return { x, z };
  }
  return { x: at.x, z: at.z };
}
export const newMind = (goal) => ({ goal, last: goal, alert: 0, hunt: false, lost: 0, search: 9, idle: 0, trip: 0, glance: 0 });
// A noise, or a friend's call: come and look, without knowing exactly where the player is.
export function hear(e, at) {
  if (e.hunt) return;
  know(e, at);
  e.search = 9;
  e.alert = Math.max(e.alert, 0.45);
  e.bait = null;
}
export function provoke(e, p) { e.hunt = true; e.alert = 1; e.lost = 0; e.bait = null; know(e, p); }
// Corn on the ground: whoever is not right behind you drops everything for it.
export function tempt(e, bait) {
  if (e.bait || e.job || (e.hunt && e.lost < 0.5)) return;
  e.hunt = false; e.alert = 0; e.bait = bait; e.goal = bait; e.last = bait; e.trip = 0;
}

// Decides what a chicken knows and where it goes next. Returns how well it sees the player, and whether it has just spotted them.
export function think(e, p, env, dt) {
  if (e.job) { e.goal = e.job; e.trip = 0; return { seen: 0, spotted: false }; } // busy with the stink bomb
  if (e.bait?.gone) { e.bait = null; e.search = 4; e.idle = rand0(1.5); }
  const seen = visibility(e, p, env);
  e.alert = Math.max(0, Math.min(1, e.alert + (seen ? seen * 2.4 * (env.keen ?? 1) : e.hunt ? 0 : -0.2) * dt));
  const spotted = !e.hunt && seen > 0 && e.alert >= 1;
  if (spotted) { e.hunt = true; e.bait = null; }
  if (e.bait) return { seen, spotted };
  e.trip += dt;
  const there = Math.hypot(e.goal.x - e.x, e.goal.z - e.z) < 1.5 || e.trip > 14; // or it is taking too long: give up on that spot
  if (e.hunt) {
    e.lost = seen ? 0 : e.lost + dt;
    if (e.lost < 0.9) know(e, p); // still follows round the corner you just took
    else if (there) { e.hunt = false; e.alert = 0.6; e.search = 9; e.idle = 0.8; }
  } else if (seen && e.alert > 0.35) { know(e, p); e.search = 6; } // glimpsed something: go and look
  else {
    e.search -= dt;
    if (there && (e.idle -= dt) <= 0) {
      // Searches around where it lost you, then roams around where the flock last noticed you. It is never told where you are.
      e.goal = e.search > 0 ? nearby(e.last, 8, env.reach) : nearby(e.post ?? env.rumor, e.post ? 6 : 18, env.reach); // a guard stays near its post
      e.idle = 0.5 + Math.random();
      e.trip = 0;
    }
  }
  return { seen, spotted };
}
// One grab and it is done: from behind when it has no idea, from any side when it is dizzy.
export function canPluck(e, p) {
  const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 1e-6;
  if (e.dead || e.rise > 0 || e.flies || d > 1.4 + e.scale || Math.abs(p.y - e.y) > 1) return false;
  return e.woozy > 0 || (!e.hunt && (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / d < 0);
}
export const pace = (e) => (e.hunt || e.steals ? 1 : e.bait || e.search > 0 ? 0.75 : 0.5);
