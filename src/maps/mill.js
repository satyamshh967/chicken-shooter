import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SNOW = 0xeef4fa, river = (x) => -7 + Math.sin(x * 0.12) * 2.4; // where its middle is
// Rounds of branches, each with snow on it. `rings` fewer for those far away.
function fir(k, out, x, z, h, rings = 5) {
  out.push(k.tint(new THREE.CylinderGeometry(h * 0.02, h * 0.035, h * 0.3, 6), 0x4a3426, k.at([x, h * 0.14, z])));
  for (let i = 0; i < rings; i++) {
    const t = i / rings, r = h * 0.24 * (1 - t * 0.82), y = h * (0.3 + t * 0.62), a = k.rand(0, 6);
    out.push(k.tint(new THREE.ConeGeometry(r, h * 0.3, 9), new THREE.Color().setHSL(0.42, 0.34, 0.12 + t * 0.04), k.at([x, y, z], 1, [0, a, 0])));
    out.push(k.tint(new THREE.ConeGeometry(r * 0.74, h * 0.225, 9), SNOW, k.at([x, y + h * 0.045, z], 1, [0, a, 0])));
  }
}
// Open snow and a frozen river: you see them from far away, and they see you.
export default {
  id: 'mill', name: 'Frozen Mill', text: 'Open snow and long shots. They see you from far away too. Drops more barrels', likes: 'barrel', best: 10,
  start: { x: 0, z: 13 },
  sites: { A: { name: 'the mill', x: -1, z: -15 }, B: { name: 'the log yard', x: 35, z: -30 }, C: { name: 'the ice pond', x: -22, z: 26 } },
  coop: { x: 29.6, z: 20 },
  hideouts: [{ x: -40, z: -4 }, { x: 40, z: 38 }, { x: -36, z: -38 }, { x: 24, z: -40 }, { x: 6, z: 42 }, { x: -44, z: 40 }, { x: 43, z: -8 }],
  corn: [{ x: -40, z: -5, hx: 6, hz: 8 }, { x: 38, z: 38, hx: 8, hz: 6 }, { x: 4, z: 41, hx: 8, hz: 5 }, { x: 22, z: -41, hx: 7, hz: 5 }],
  rows: [1.5, 1.3],
  pond: { x: -22, z: 36, r: 9 },
  look: {
    fog: [0xd4e2ee, 0xd0948c, 0x1a2a48], haze: 0.0048, skylight: [0xd8e8ff, 0xb8a4dc, 0x6f92e0], bounce: 0x8a96a8,
    day: [[0.74, 0.85, 0.95], [0.2, 0.4, 0.72]], dusk: [[1, 0.56, 0.42], [0.62, 0.42, 0.56], [0.12, 0.2, 0.42]], dark: [[0.03, 0.055, 0.11], [0.005, 0.012, 0.035]], clear: 0.04,
    soil: [178, 190, 204], turf: [214, 224, 234], patch: [-20, -12, -4], distance: 0xc4d0dc, water: 0x9cc8dc,
    grass: 9000, blade: { hue: 0.5, sat: 0.12, dark: 0.32, light: 0.34, tall: 0.9 }, outside: 420,
  },
  weather: { count: 2200, color: 0xffffff, size: 0.055, fall: 1.3, drift: 0.9 },
  bare(x, z) {
    const track = Math.max(1 - Math.abs(x + Math.sin(z * 0.13) * 3) / 3.4, 1 - Math.abs(z - 13 + Math.sin(x * 0.1) * 4) / 3, 3.6 - Math.abs(z - river(x)));
    return THREE.MathUtils.smoothstep(track, 0.05, 0.6);
  },
  plant(k, far) { // young firs
    const parts = [];
    for (let i = 0; i < 3; i++) parts.push(k.tint(new THREE.ConeGeometry(0.75 - i * 0.19, 1.15, far ? 5 : 8), 0x24483c, k.at([0, 0.75 + i * 0.62, 0], 1, [0, i, 0])), k.tint(new THREE.ConeGeometry(0.52 - i * 0.13, 0.82, far ? 5 : 8), SNOW, k.at([0, 0.96 + i * 0.62, 0], 1, [0, i, 0])));
    return mergeGeometries(parts);
  },
  build(k) {
    const { put, slab, solid, bale, crate, wall, rand } = k, { white, brown, grey, stone, dark, lamp, steel } = k.mat;
    const snow = (g, p, s = 1, r) => k.leaves.push(k.tint(g, SNOW, k.at(p, s, r)));
    const cap = (w, d, p, r) => snow(new THREE.BoxGeometry(w, 0.3, d), p, 1, r);
    // A house with a snowy roof; its door looks to +z
    const cabin = (x, z, w, h, d, low, high) => {
      put(slab(w, h * 0.45, d), low, [x, h * 0.225, z]); put(slab(w + 0.3, h * 0.55, d + 0.3), high, [x, h * 0.725, z]);
      const up = d * 0.42;
      put(new THREE.ExtrudeGeometry(new THREE.Shape([[-d / 2 - 0.15, 0], [0, up], [d / 2 + 0.15, 0]].map((p) => new THREE.Vector2(...p))), { depth: w + 0.3, bevelEnabled: false }), high, [x - w / 2 - 0.15, h, z], [0, Math.PI / 2, 0]);
      const a = Math.atan2(up, d / 2), l = Math.hypot(up, d / 2) + 0.9;
      for (const s of [-1, 1]) { put(slab(w + 1.2, 0.16, l), brown, [x, h + up / 2 - 0.02, z + s * (d / 4 + 0.12)], [s * a, 0, 0]); cap(w + 1.3, l, [x, h + up / 2 + 0.22, z + s * (d / 4 + 0.16)], [s * a, 0, 0]); }
      put(slab(1.5, 2.6, 0.2), dark, [x, 1.3, z + d / 2 + 0.03]);
      for (const s of [-1, 1]) for (const y of h > 6 ? [2.2, h * 0.72] : [2.1]) { put(slab(1.1, 1.3, 0.14), lamp, [x + s * w * 0.3, y, z + d / 2 + 0.12]); for (const [ww, hh] of [[0.1, 1.4], [1.2, 0.1]]) put(slab(ww, hh, 0.12), white, [x + s * w * 0.3, y, z + d / 2 + 0.17]); }
      solid(x, z, w + 0.4, d + 0.4, h + up * 0.6);
      k.lights.push([x, 2.6, z + d / 2 + 1.6]);
    };
    cabin(-1, -25, 11, 8, 8, stone, brown);
    cabin(-34, -26, 7, 3.6, 6, stone, grey);
    // The wheel, frozen fast in the race beside the mill
    const W = [7.6, 3.2, -24];
    for (const s of [-1, 1]) put(new THREE.TorusGeometry(3.6, 0.17, 6, 28), brown, [W[0] + s * 0.7, W[1], W[2]], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; put(slab(1.6, 0.1, 1), brown, [W[0], W[1] + Math.sin(a) * 3.6, W[2] + Math.cos(a) * 3.6], [-a, 0, 0]); if (i % 2) for (const s of [-1, 1]) put(slab(0.12, 7.1, 0.16), grey, [W[0] + s * 0.7, W[1], W[2]], [a, 0, 0]); }
    put(new THREE.CylinderGeometry(0.28, 0.28, 3.4, 10), steel, [W[0] - 0.6, W[1], W[2]], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 14; i++) snow(new THREE.ConeGeometry(0.09, rand(0.5, 1.5), 5), [W[0] + rand(-0.7, 0.7), rand(0.6, 5.4), W[2] + rand(-3, 3)], 1, [Math.PI, 0, 0]);
    solid(W[0], W[2], 1.9, 7.4, 6.8);

    // The river runs across the yard, frozen hard enough to walk on
    const ice = new THREE.PlaneGeometry(100, 6.5, 60, 1).rotateX(-Math.PI / 2), p = ice.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (0.85 + 0.2 * Math.sin(p.getX(i) * 0.4)) + river(p.getX(i)));
    put(ice, (k.mat.ice ??= k.mat.paint(0x9cc8dc, 0.08, 0.2)), [0, 0.025, 0]);
    for (const x of [-26, 0, 27]) { // bridges
      const z = river(x);
      put(slab(4, 0.1, 9), brown, [x, 0.06, z]);
      for (const s of [-1, 1]) { put(slab(0.16, 0.14, 9), grey, [x + s * 2, 1.3, z]); for (const e of [-4.2, 0, 4.2]) put(slab(0.18, 1.3, 0.18), grey, [x + s * 2, 0.75, z + e]); solid(x + s * 2, z, 0.2, 9, 1.35); }
    }

    // Logs: a stack hides you when you crouch, two on top of each other when you stand
    const logs = (x, z, rows, turn) => {
      for (let r = 0; r < rows; r++) for (let i = 0; i < rows + 1 - r; i++) { const o = (i - (rows - r) / 2) * 0.72, y = 0.36 + r * 0.62; put(new THREE.CylinderGeometry(0.36, 0.36, 5, 10), brown, turn ? [x + o, y, z] : [x, y, z + o], turn ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2]); }
      const w = rows * 0.72 + 0.72; cap(turn ? 0.9 : 4.7, turn ? 4.7 : 0.9, [x, rows * 0.62 + 0.14, z]); solid(x, z, turn ? w : 5, turn ? 5 : w, rows * 0.62 + 0.2);
    };
    for (const [x, z, n, t] of [[35, -36, 4], [27, -31, 3, 1], [43, -30, 4, 1], [34, -24, 2], [14, 1, 2], [-13, 6, 2, 1], [-15, -16, 3], [16, -17, 2, 1], [-4, 27, 2], [20, 31, 3], [-36, 12, 2], [40, 8, 2, 1], [-14, -40, 2], [8, -40, 3, 1], [-46, -20, 2, 1], [44, 24, 2]]) logs(x, z, n, t);
    put(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 28), steel, [39.5, 1.2, -24], [Math.PI / 2, 0, 0]); put(slab(4.6, 0.9, 1.4), grey, [39.5, 0.75, -24]); solid(39.5, -24, 4.6, 1.4, 1.2); // the saw

    // Drifts, and hens made of snow
    for (const [x, z, r] of [[-8, -3, 1.6], [9, 9, 1.4], [22, 12, 1.8], [-24, 14, 1.7], [-30, 2, 1.6], [30, -14, 1.7], [12, 22, 1.5], [-12, 20, 1.5], [-42, 26, 1.8], [30, 30, 1.6], [46, 14, 1.6], [-24, -44, 1.7], [44, -44, 1.6], [-8, 46, 1.5], [18, -8, 1.3], [-18, -28, 1.6]]) { snow(new THREE.SphereGeometry(1, 14, 8), [x, 0, z], [r * 1.5, r * 0.85, r]); solid(x, z, r * 2.2, r * 1.3, r * 0.72); }
    for (const [x, z, a] of [[-5.5, 7, 0.6], [24, 3, -0.8], [-17, 24, 2], [10, 33, 3], [-40, -14, 1], [38, -18, 0], [28, 43, -2.4]]) {
      for (const [y, r] of [[0.6, 0.72], [1.5, 0.48], [2.1, 0.32]]) snow(new THREE.SphereGeometry(r, 14, 10), [x, y, z]);
      const s = Math.sin(a), c = Math.cos(a);
      k.leaves.push(k.tint(new THREE.ConeGeometry(0.1, 0.34, 6), 0xe07a1e, k.at([x + s * 0.42, 2.08, z + c * 0.42], 1, [0, a, 0]).multiply(k.at([0, 0, 0], 1, [Math.PI / 2, 0, 0]))), k.tint(new THREE.BoxGeometry(0.08, 0.3, 0.36), 0xc4362a, k.at([x, 2.46, z], 1, [0, a, 0])));
      for (const e of [-0.13, 0.13]) k.leaves.push(k.tint(new THREE.SphereGeometry(0.045, 6, 5), 0x1a1a22, k.at([x + s * 0.28 + c * e, 2.2, z + c * 0.28 - s * e])));
      solid(x, z, 1.3, 1.3, 2);
    }
    for (const [x, z, h] of [[-16, -9, 8], [13, -24, 10], [-26, -14, 9], [24, -20, 9], [-22, -36, 11], [46, -20, 10], [-46, 8, 10], [18, 18, 8], [-34, 20, 9], [-10, 36, 9], [22, 44, 10], [46, 46, 10], [-44, -44, 11], [36, 14, 9], [0, -44, 10], [-32, 46, 10]]) { fir(k, k.leaves, x, z, h); solid(x, z, 1, 1, h * 0.4); }

    bale(4.5, 5); bale(-7, 12, 0, true); crate(5, -13); crate(6.4, -13); crate(-10, -21); crate(-29, -21); crate(-27.6, -21); crate(16, 8); crate(29, -26); crate(-34, 30);
    wall(-19, 2, 7); wall(20, -1, 6, true); wall(8, 17, 6); wall(-6, -36, 7); wall(30, 9, 7); wall(-30, 24, 6, true); wall(14, 38, 6, true); wall(33, -4, 7); wall(-42, 34, 7);
    k.henhouse(34, 20);
    for (const [x, z] of [[-2.8, -3], [3, 19], [25, -14], [-28, 8], [30, 26], [-13, 30], [-30, -18]]) k.lantern(x, z);
    k.fence();
  },
  horizon(k, out) {
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2 + k.rand(-0.05, 0.05), r = k.rand(66, 104); fir(k, out, Math.cos(a) * r, Math.sin(a) * r, k.rand(12, 19), 4); }
    for (let i = 0; i < 16; i++) { // mountains, white above and blue rock below
      const a = (i / 16) * Math.PI * 2 + k.rand(-0.1, 0.1), r = k.rand(200, 280), h = k.rand(60, 120), w = h * k.rand(0.8, 1.1), turn = k.rand(0, 6);
      out.push(k.tint(new THREE.ConeGeometry(w, h, 6), 0x7f92aa, k.at([Math.cos(a) * r, h / 2 - 8, Math.sin(a) * r], 1, [0, turn, 0])), k.tint(new THREE.ConeGeometry(w * 0.56, h * 0.56, 6), SNOW, k.at([Math.cos(a) * r, h * 0.72 - 7.6, Math.sin(a) * r], 1.02, [0, turn, 0])));
    }
  },
};
