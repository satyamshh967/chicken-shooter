// Pure game rules: no three.js and no DOM, so `npm test` can run them in node.
export const ARENA = 50; // half-size of the square yard, in metres
export const GRAVITY = 22;
const N = ARENA * 2; // flow-field cells per side, 1 m each
const STEP = 0.4;

export const baseStats = () => ({
  damage: 22, fireRate: 7, eggs: 1, pierce: 0, blast: 0, crit: 0.05,
  mag: 24, reload: 1.5, maxHp: 100, lifesteal: 0, speed: 7, jumps: 1, dashEvery: 2,
});

export const POWERUPS = [
  { id: 'sauce', icon: '🌶️', name: 'Hot Sauce', text: '+25% egg damage', apply: (s) => (s.damage *= 1.25) },
  { id: 'corn', icon: '🌽', name: 'Popping Corn', text: '+20% fire rate', max: 8, apply: (s) => (s.fireRate *= 1.2) },
  { id: 'yolker', icon: '🥚', name: 'Double Yolker', text: '+1 egg per shot', max: 6, apply: (s) => (s.eggs += 1) },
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

// Saved progress comes from the browser, so it can be missing, damaged or edited: never trust its numbers.
export function readSave(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { /* damaged: start fresh */ }
  const whole = (n, max = 1e9) => Math.min(max, Math.max(0, Math.floor(n) || 0));
  const save = { xp: whole(raw?.xp), best: whole(raw?.best), ranks: {} };
  for (const n of NESTS) save.ranks[n.id] = whole(raw?.ranks?.[n.id], Math.min(NEST_SLOTS, eggsLeft(save)));
  return save;
}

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
  rotter: { xp: 10, hp: 60, speed: 4.4, damage: 9, scale: 1, reach: 1.7, cooldown: 1 },
  runner: { xp: 9, hp: 30, speed: 7.6, damage: 6, scale: 0.78, reach: 1.5, cooldown: 0.8 },
  spitter: { xp: 14, hp: 55, speed: 3.4, damage: 9, scale: 1.1, reach: 1.7, cooldown: 2.4, range: 17, volley: 1, shot: 11 },
  tank: { xp: 35, hp: 280, speed: 3, damage: 24, scale: 1.6, reach: 2.5, cooldown: 1.5 },
  boss: { xp: 250, hp: 1500, speed: 3, damage: 30, scale: 3, reach: 4.4, cooldown: 1.9, range: 28, volley: 5, shot: 11 },
};
export const hpScale = (wave) => 1.16 ** (wave - 1);
export const damageScale = (wave) => 1 + 0.07 * (wave - 1);

export function waveEnemies(wave) {
  const total = Math.min(60, 4 + wave * 3);
  const out = [];
  const add = (type, n) => { while (n-- > 0) out.push(type); };
  if (wave % 5 === 0) add('boss', 1);
  if (wave >= 4) add('tank', Math.min(10, Math.floor(wave / 3)));
  if (wave >= 3) add('spitter', Math.floor(total * 0.18));
  if (wave >= 2) add('runner', Math.floor(total * 0.3));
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
// Can a body as wide as `b` walk straight there? Checks both of its sides, so it cannot snag on a corner.
export function clearWalk(b, dx, dz, boxes) {
  const far = Math.hypot(dx, dz) || 1e-6, d = { x: dx / far, y: 0, z: dz / far };
  return [-0.95, 0.95].every((s) => !hitWorld({ x: b.x - d.z * b.r * s, y: b.y + 0.4, z: b.z + d.x * b.r * s }, d, far, boxes));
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
  if (!heard && (d.x * Math.sin(e.yaw + e.glance) + d.z * Math.cos(e.yaw + e.glance)) / flat < SIGHT.cone) return 0;
  if (!heard && cornBetween(e, p, corn) > (p.crouched ? 0.8 : 2.5)) return 0;
  if (hitWorld(eye, { x: d.x / far, y: d.y / far, z: d.z / far }, far, boxes)) return 0;
  return 1 - 0.75 * (far / range);
}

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
}
export function provoke(e, p) { e.hunt = true; e.alert = 1; e.lost = 0; know(e, p); }

// Decides what a chicken knows and where it goes next. Returns how well it sees the player, and whether it has just spotted them.
export function think(e, p, env, dt) {
  const seen = visibility(e, p, env);
  e.alert = Math.max(0, Math.min(1, e.alert + (seen ? seen * 2.4 : e.hunt ? 0 : -0.2) * dt));
  const spotted = !e.hunt && seen > 0 && e.alert >= 1;
  if (spotted) e.hunt = true;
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
      // Searches around where you were last seen, then roams your side of the yard so a wave cannot stall.
      e.goal = e.search > 0 ? nearby(e.last, 8, env.reach) : nearby(p, 22, env.reach);
      e.idle = 0.5 + Math.random();
      e.trip = 0;
    }
  }
  return { seen, spotted };
}
export const pace = (e) => (e.hunt ? 1 : e.search > 0 ? 0.75 : 0.5);
