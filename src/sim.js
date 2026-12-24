// Pure game rules: no three.js and no DOM, so `npm test` can run them in node.
export const ARENA = 30; // half-size of the square yard, in metres
export const GRAVITY = 22;
const N = ARENA * 2; // flow-field cells per side, 1 m each
const STEP = 0.4;

export const baseStats = () => ({
  damage: 22, fireRate: 7, eggs: 1, pierce: 0, blast: 0, crit: 0.05,
  mag: 24, reload: 1.5, maxHp: 100, lifesteal: 0, speed: 7, jumps: 1,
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

export const ENEMIES = {
  rotter: { hp: 60, speed: 4.4, damage: 9, scale: 1, reach: 1.7, cooldown: 1 },
  runner: { hp: 30, speed: 7.6, damage: 6, scale: 0.78, reach: 1.5, cooldown: 0.8 },
  spitter: { hp: 55, speed: 3.4, damage: 9, scale: 1.1, reach: 1.7, cooldown: 2.4, range: 17, volley: 1, shot: 11 },
  tank: { hp: 280, speed: 3, damage: 24, scale: 1.6, reach: 2.5, cooldown: 1.5 },
  boss: { hp: 1500, speed: 3, damage: 30, scale: 3, reach: 4.4, cooldown: 1.9, range: 28, volley: 5, shot: 11 },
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

// First thing a segment hits: the ground or a box. `d` is a unit vector. Returns {t, axis, sign} or null.
export function hitWorld(o, d, len, boxes) {
  let best = null;
  if (d.y < 0 && -o.y / d.y <= len) best = { t: -o.y / d.y, axis: 'y', sign: 1 };
  for (const q of boxes) {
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
export const distanceAt = (dist, x, z) => dist[cell(z) * N + cell(x)];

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
