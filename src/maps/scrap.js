import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PAINTS = [0xa8402c, 0x2f6a78, 0xc08a2a, 0x5a6b3a, 0xb8b0a0, 0x47506a];
let steel; // the containers' own colours, made once

// Containers, wrecks and tyres to climb on. Every high place has steps up to it: a jump reaches 1.8 metres.
export default {
  id: 'scrap', name: 'Scrapyard', text: 'Stacks to climb. Up there you see everything, until they jump after you. Drops more boots', likes: 'boots', wins: 1,
  start: { x: 0, z: 13 },
  sites: { A: { name: 'the crane', x: -1, z: -16 }, B: { name: 'the car press', x: 34, z: -20 }, C: { name: 'the tyre ring', x: -2, z: 33 } },
  coop: { x: -39.6, z: 26 },
  hideouts: [{ x: -42, z: -10 }, { x: 42, z: 22 }, { x: -24, z: -42 }, { x: 18, z: -43 }, { x: 22, z: 44 }, { x: -20, z: 44 }, { x: 43, z: -40 }],
  corn: [{ x: -43, z: -10, hx: 5, hz: 9 }, { x: 42, z: 22, hx: 6, hz: 8 }, { x: -22, z: -43, hx: 8, hz: 4 }, { x: 20, z: 43, hx: 8, hz: 5 }],
  rows: [0.85, 0.7],
  look: {
    fog: [0xd2b392, 0xb85c38, 0x151c2e], haze: 0.0085, skylight: [0xf0dcc0, 0xc09090, 0x6880c0], bounce: 0x6a5038,
    day: [[0.88, 0.76, 0.6], [0.32, 0.46, 0.62]], dusk: [[1, 0.42, 0.16], [0.66, 0.3, 0.24], [0.1, 0.14, 0.3]], clear: 0.1,
    soil: [146, 108, 76], turf: [112, 92, 56], patch: [28, 6, -4], distance: 0x6a5238,
    grass: 24000, blade: { hue: 0.125, sat: 0.42, dark: 0.1, light: 0.3, tall: 1.15 }, outside: 1200,
  },
  weather: { count: 420, color: 0xd8b48a, size: 0.045, fall: 0.05, drift: 2.4 },
  bare: (x, z) => THREE.MathUtils.smoothstep(0.62 + Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2) * 0.3 + Math.cos(z * 0.23) * 0.24, 0.25, 0.8),
  plant(k, far) { // dry weeds, taller than you are
    const parts = [];
    for (let i = 0; i < (far ? 5 : 8); i++) {
      const g = new THREE.PlaneGeometry(far ? 0.13 : 0.08, 2.5 - (i % 3) * 0.35, 1, far ? 1 : 3), p = g.attributes.position, h = 2.5 - (i % 3) * 0.35;
      for (let v = 0; v < p.count; v++) { const y = p.getY(v) / h + 0.5; p.setXYZ(v, p.getX(v) * (1.1 - y * 0.6), y * h, y * y * 0.5); }
      g.computeVertexNormals();
      parts.push(k.tint(g, new THREE.Color().setHSL(0.12 + (i % 3) * 0.015, 0.42, 0.2 + (i % 4) * 0.035), k.at([Math.sin(i * 5) * 0.2, 0, Math.cos(i * 7) * 0.2], 1, [0, i * 2.4, 0])));
      if (i % 2) parts.push(k.tint(new THREE.ConeGeometry(0.06, 0.5, 4), 0x8a6a3a, k.at([Math.sin(i * 5) * 0.2 + Math.sin(i * 2.4) * 0.45, h * 0.98, Math.cos(i * 7) * 0.2 + Math.cos(i * 2.4) * 0.45])));
    }
    return mergeGeometries(parts);
  },
  build(k) {
    const { put, slab, solid, bale, crate, wall, rand } = k, { tin, roof, rubber, yellow, stone, dark, lamp, brown, grey } = k.mat, iron = k.mat.steel;
    steel ??= PAINTS.map((c) => k.mat.metal(c, 0.35, 0.7));
    const paint = (g, c, p, r, s = 1) => k.leaves.push(k.tint(g, c, k.at(p, s, r)));
    // A shipping container, 6 metres long and 2.5 high. `y` is what it stands on.
    const box = (x, z, turn, color, y = 0) => {
      const m = steel[color], put2 = (g, mat, [a, b, c], r = [0, 0, 0]) => put(g, mat, turn ? [x + c, y + b, z - a] : [x + a, y + b, z + c], [r[0], turn ? Math.PI / 2 : 0, r[2]]);
      put2(slab(5.9, 2.36, 2.3, 1.2), m, [0, 1.25, 0]);
      for (const a of [-2.95, 2.95]) for (const c of [-1.13, 1.13]) put2(slab(0.16, 2.5, 0.16), iron, [a, 1.25, c]);
      for (const b of [0.08, 2.42]) { for (const c of [-1.13, 1.13]) put2(slab(6, 0.16, 0.14), iron, [0, b, c]); for (const a of [-2.95, 2.95]) put2(slab(0.14, 0.16, 2.3), iron, [a, b, 0]); }
      for (const c of [-0.72, -0.24, 0.24, 0.72]) put2(slab(0.07, 2.1, 0.06), iron, [2.98, 1.25, c]);
      solid(x, z, turn ? 2.4 : 6, turn ? 6 : 2.4, y + 2.5);
    };
    // A wreck on its rims, or pressed flat to be one of a pile.
    const car = (x, z, turn, color, y = 0, flat = false) => {
      const m = k.at([x, y, z], 1, [0, (turn ? Math.PI / 2 : 0) + rand(-0.05, 0.05), 0]), add = (g, c, p, r, s = 1) => k.leaves.push(k.tint(g, c, m.clone().multiply(k.at(p, s, r)))), c = new THREE.Color(PAINTS[color]).lerp(new THREE.Color(0x6a4028), rand(0.15, 0.6)), h = flat ? 0.6 : 1;
      add(new THREE.BoxGeometry(4.2, 0.62 * h, 1.8), c, [0, 0.62 * h, 0]);
      add(new THREE.CylinderGeometry(1.35, 1.75, 0.66 * h, 4, 1), c, [-0.25, 1.24 * h, 0], [0, Math.PI / 4, 0], [1.05, 1, 0.72]);
      add(new THREE.CylinderGeometry(1.4, 1.72, 0.44 * h, 4, 1), 0x1a1e22, [-0.25, 1.21 * h, 0], [0, Math.PI / 4, 0], [1.09, 1, 0.74]);
      for (const a of [-1.35, 1.35]) for (const b of [-0.86, 0.86]) add(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 12), 0x17151a, [a, 0.38 * h, b], [Math.PI / 2, 0, 0], [1, 1, h]);
      for (const b of [-0.62, 0.62]) add(new THREE.BoxGeometry(0.06, 0.18, 0.36), 0xd8d2b8, [2.11, 0.7 * h, b]);
      solid(x, z, turn ? 1.8 : 4.2, turn ? 4.2 : 1.8, y + 1.55 * h);
    };
    const tyres = (x, z, n) => { for (let i = 0; i < n; i++) put(new THREE.TorusGeometry(0.42, 0.17, 7, 16), rubber, [x + rand(-0.05, 0.05), 0.15 + i * 0.3, z + rand(-0.05, 0.05)], [Math.PI / 2, 0, 0]); solid(x, z, 1.05, 1.05, n * 0.3); };
    const drum = (x, z, color) => { put(new THREE.CylinderGeometry(0.42, 0.42, 1.2, 16), steel[color], [x, 0.6, z]); for (const y of [0.05, 0.42, 0.8, 1.17]) put(new THREE.TorusGeometry(0.42, 0.03, 5, 16), iron, [x, y, z], [Math.PI / 2, 0, 0]); solid(x, z, 0.8, 0.8, 1.2); };

    // The crane, with a wreck hanging from its magnet
    const C = [0, -24];
    put(slab(5, 1.1, 5), stone, [C[0], 0.55, C[1]]);
    for (const x of [-1.1, 1.1]) for (const z of [-1.1, 1.1]) put(slab(0.24, 17, 0.24), yellow, [C[0] + x, 9, C[1] + z]);
    for (let y = 2; y < 17; y += 2) for (const s of [-1, 1]) { put(slab(3.1, 0.12, 0.12), yellow, [C[0], y, C[1] + s * 1.1], [0, 0, 0.72 * s]); put(slab(0.12, 0.12, 3.1), yellow, [C[0] + s * 1.1, y, C[1]], [0.72 * s, 0, 0]); }
    put(slab(3, 2.2, 3), yellow, [C[0], 18, C[1]]); put(slab(2.4, 1.2, 0.1), lamp, [C[0], 18.2, C[1] + 1.53]);
    for (const y of [19.4, 21]) for (const s of [-0.7, 0.7]) put(slab(24, 0.2, 0.2), yellow, [C[0] + 5, y, C[1] + s * (y > 20 ? 0.1 : 1)]);
    for (let x = -6; x < 17; x += 2) for (const s of [-1, 1]) put(slab(2.4, 0.1, 0.1), yellow, [C[0] + x, 20.2, C[1] + s * 0.4], [0, 0, x % 4 ? 0.8 : -0.8]);
    put(slab(3, 1.8, 2.4), stone, [C[0] - 6, 19, C[1]]);
    put(new THREE.CylinderGeometry(0.05, 0.05, 11.4, 5), iron, [C[0] + 13, 13.8, C[1]]); put(new THREE.CylinderGeometry(1, 1.1, 0.5, 18), iron, [C[0] + 13, 8, C[1]]);
    paint(new THREE.BoxGeometry(4.2, 0.7, 1.8), 0x8a3a2a, [C[0] + 13, 7.2, C[1]], [0.1, 0.4, 0.12]); paint(new THREE.BoxGeometry(2, 0.6, 1.6), 0x1f2428, [C[0] + 12.8, 7.6, C[1]], [0.1, 0.4, 0.12]);
    solid(C[0], C[1], 5.2, 5.2, 1.1); solid(C[0], C[1], 2.6, 2.6, 17);
    k.lights.push([0, 5, -19]);

    // The press: a frame, a ram and what came out of it
    const B = [34, -27];
    put(slab(7, 1, 4.4), iron, [B[0], 0.5, B[1]]);
    for (const x of [-3, 3]) for (const z of [-1.8, 1.8]) put(slab(0.5, 7, 0.5), yellow, [B[0] + x, 3.5, B[1] + z]);
    put(slab(7, 1.2, 4.6), yellow, [B[0], 7, B[1]]); put(slab(5, 0.9, 3.2), iron, [B[0], 4.2, B[1]]);
    for (const x of [-1.5, 1.5]) put(new THREE.CylinderGeometry(0.28, 0.28, 2.6, 12), tin, [B[0] + x, 5.6, B[1]]);
    for (let i = -3; i <= 3; i++) put(slab(0.5, 1.3, 0.06), i % 2 ? dark : lamp, [B[0] + i, 7, B[1] + 2.33], [0, 0, 0.5]);
    solid(B[0], B[1], 7, 4.6, 7.6);
    k.lights.push([34, 4, -23]);

    // Ways up: drum or crate, wreck, container, second container
    box(-14, -8, false, 0); box(-14, -8, false, 1, 2.5); car(-19.4, -8, true, 2); box(-14, -11.6, false, 4); crate(-9.7, -8.2);
    box(14, 2, true, 1); box(14, -4.4, true, 3); box(14, 2, true, 2, 2.5); crate(11.6, -6.4); car(14, 7.8, false, 0);
    box(-16, 14, true, 2); crate(-13.6, 12); box(-22.6, 15, true, 5); car(-19.4, 21, false, 4);
    box(20, 20, false, 5); box(20, 22.5, false, 0); box(20, 22.5, false, 4, 2.5); crate(15.6, 19.6); tyres(24, 19, 4);
    box(-30, -26, false, 3); box(-30, -28.5, false, 1); box(-30, -28.5, false, 0, 2.5); crate(-25.7, -26); car(-36, -26, true, 5);
    box(30, 4, true, 4); box(32.5, 4, true, 2); crate(30, 8.2); box(-31, 6, false, 1); car(-26, 5.6, true, 3); box(42, -8, false, 0); crate(37.8, -8);
    box(8, 41, false, 3); car(2.4, 42, false, 1); box(-34, 41, true, 0); crate(-34, 37); box(12, -36, true, 5); crate(14.4, -34);

    for (const [x, z] of [[-14, -11.2], [14, -2.4], [20, 20], [-30, -26]]) crate(x, z, 2.5 / 1.2, 1.2); // on a low container, the step to the one beside it

    for (const [x, z, t, n] of [[-7, -15, 1, 3], [24, -14, 0, 4], [44, -28, 1, 4], [-44, 10, 1, 3], [-12, -34, 0, 3], [34, 34, 0, 4], [-8, 22, 1, 2], [26, -40, 0, 3]]) for (let i = 0; i < n; i++) car(x, z, t, (i * 2 + n) % 6, i * 0.93, true); // piles of pressed cars
    for (const [x, z, t, c] of [[7, -11, 0, 2], [-7, 2, 1, 5], [6, 20, 1, 3], [-26, -14, 0, 0], [28, 13, 0, 1], [-14, 30, 0, 2], [-38, -34, 0, 4], [38, 42, 1, 0], [2, -40, 0, 5], [46, 4, 1, 2]]) car(x, z, t, c);

    // The tyre ring
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; if (i % 6 !== 1) tyres(-2 + Math.cos(a) * 6.4, 33 + Math.sin(a) * 5.4, i % 3 ? 4 : 3); }
    tyres(4.5, 5, 4); tyres(-4, 8, 4); tyres(-5.1, 8.3, 3); tyres(9, 14, 4); tyres(-10, 6, 5); tyres(36, 14, 4); tyres(-36, -8, 4); tyres(20, -24, 4); tyres(21.1, -24.4, 3);
    for (const [x, z, c] of [[5.6, 9, 0], [6.4, 9.5, 1], [-8.8, -5, 3], [9, -3, 2], [-24, 9, 0], [25, -8, 1], [25.8, -7.4, 0], [38, -18, 2], [-18, 38, 3], [-3, -10, 1], [28, 28, 2], [-40, 0, 1]]) drum(x, z, c);
    wall(-22, -20, 7); wall(24, -32, 6, true); wall(3, 27, 6); wall(-28, 24, 7, true); wall(38, 0, 6); wall(-4, -46, 8); wall(-44, 34, 6); wall(14, 32, 6, true); wall(-40, -20, 6); wall(28, 46, 7);
    bale(-46, 44); bale(46, -46);

    k.henhouse(-35.2, 26);
    for (const [x, z] of [[-3, -3], [24, 10], [-26, -6], [-24, 30], [38, -14], [-12, -24], [30, 40]]) k.lantern(x, z);
    k.fence(roof);
  },
  horizon(k, out) {
    for (let i = 0; i < 26; i++) { // heaps of scrap beyond the fence
      const a = (i / 26) * Math.PI * 2 + k.rand(-0.1, 0.1), r = k.rand(74, 110), h = k.rand(8, 20);
      out.push(k.tint(new THREE.ConeGeometry(h * 1.5, h, 7, 3), [0x5a4234, 0x4c4a48, 0x6a4a30][i % 3], k.at([Math.cos(a) * r, h / 2 - 1, Math.sin(a) * r], [1, 1, k.rand(0.7, 1.3)], [0, i, 0])));
      for (let j = 0; j < 7; j++) { const b = k.rand(0, 7), d = k.rand(0.2, 0.9); out.push(k.tint(new THREE.BoxGeometry(k.rand(2, 5), k.rand(0.6, 2), k.rand(1.4, 2.4)), PAINTS[(i + j) % 6], k.at([Math.cos(a) * r + Math.cos(b) * d * h, h * (1 - d / 1.5) - 1.6, Math.sin(a) * r + Math.sin(b) * d * h * 0.8], 1, [k.rand(-0.6, 0.6), k.rand(0, 6), k.rand(-0.6, 0.6)]))); }
    }
    for (let i = 0; i < 7; i++) { // pylons
      const a = i * 0.9 + 0.35, r = 150, x = Math.cos(a) * r, z = Math.sin(a) * r;
      for (const s of [-1, 1]) out.push(k.tint(new THREE.BoxGeometry(0.8, 46, 0.8), 0x3a3632, k.at([x + s * 3, 22, z], 1, [0, 0, s * 0.12])));
      for (const [y, w] of [[30, 20], [38, 15]]) out.push(k.tint(new THREE.BoxGeometry(w, 0.8, 0.8), 0x3a3632, k.at([x, y, z], 1, [0, -a + Math.PI / 2, 0])));
    }
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = k.rand(200, 270); out.push(k.tint(new THREE.SphereGeometry(1, 20, 10), i % 2 ? 0x6a4c36 : 0x7a5a40, k.at([Math.cos(a) * r, -8, Math.sin(a) * r], [k.rand(80, 130), k.rand(18, 34), k.rand(60, 90)]))); }
  },
};
