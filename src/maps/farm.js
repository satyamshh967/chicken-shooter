import * as THREE from 'three';
import { noise, rand } from '../kit.js';

// A map: where things are, what it looks like, and build(k), which puts it together from the kit.
export default {
  id: 'farm', name: 'Home farm', text: 'Corn to hide in, a hay maze and an orchard',
  start: { x: 0, z: 13 },
  sites: { A: { name: 'the barn', x: 0, z: -16 }, B: { name: 'the farmhouse', x: 37, z: -28 }, C: { name: 'the orchard', x: -1.5, z: 33 } },
  coop: { x: 13.6, z: 9 }, // the ramp of the hen house
  hideouts: [{ x: -41, z: -4 }, { x: 40, z: 27 }, { x: -22, z: -41 }, { x: 38, z: -3 }, { x: -28, z: 45 }, { x: 42, z: -28 }, { x: 5, z: 43 }],
  corn: [{ x: -41, z: -1, hx: 7, hz: 11 }, { x: 40, z: 25, hx: 7, hz: 10 }, { x: -22, z: -41, hx: 7, hz: 5 }],
  pond: { x: -37, z: 38, r: 8 },
  // 1 on the worn dirt between the buildings, 0 in the grass.
  bare(x, z) {
    const path = Math.max(1 - Math.abs(x + Math.sin(z * 0.15) * 3) / 4.5, 1 - Math.abs(z - 1 + Math.sin(x * 0.12) * 3) / 4);
    return THREE.MathUtils.smoothstep(path + (noise(x * 0.45, z * 0.45) - 0.5) * 1.3 + (noise(x * 1.7, z * 1.7) - 0.5) * 0.5, 0.05, 0.5);
  },
  build(k) {
    const { put, slab, solid, bale, crate, roll, wall, tree, turning } = k, { red, white, brown, grey, stone, hay, tin, roof, teal, rubber, yellow, steel, lamp } = k.mat;
    // Barn
    const profile = [[-7, 0], [-7, 5.4], [-4.8, 8.3], [0, 10.2], [4.8, 8.3], [7, 5.4], [7, 0]];
    const hull = new THREE.ExtrudeGeometry(new THREE.Shape(profile.map((p) => new THREE.Vector2(...p))), { depth: 10, bevelEnabled: false });
    for (let uv = hull.attributes.uv, i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2, uv.getY(i) / 2);
    put(hull, red, [0, 0, -29]);
    for (let i = 1; i < 5; i++) {
      const [x1, y1] = profile[i], [x2, y2] = profile[i + 1], l = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1);
      put(slab(l + 0.5, 0.22, 11.4), roof, [(x1 + x2) / 2 - Math.sin(a) * 0.1, (y1 + y2) / 2 + Math.cos(a) * 0.1, -23.9], [0, 0, a]);
      put(slab(l + 0.3, 0.4, 0.16), white, [(x1 + x2) / 2, (y1 + y2) / 2 - 0.15, -18.85], [0, 0, a]);
    }
    put(slab(14.3, 0.7, 10.3), grey, [0, 0.35, -24]);
    for (const x of [-7, 7]) put(slab(0.35, 5.5, 0.35), white, [x, 2.75, -18.95]);
    for (const x of [-1.75, 1.75]) {
      put(slab(3.3, 4.3, 0.16), red, [x, 2.15, -18.9]);
      for (const y of [0.18, 4.12]) put(slab(3.4, 0.32, 0.1), white, [x, y, -18.78]);
      for (const e of [-1.55, 1.55]) put(slab(0.3, 4.2, 0.1), white, [x + e, 2.15, -18.78]);
      const b = Math.atan2(3.9, 3.1);
      for (const a of [b, -b]) put(slab(4.9, 0.26, 0.08), white, [x, 2.15, -18.77], [0, 0, a]);
    }
    put(slab(2, 1.9, 0.12), lamp, [0, 7, -18.98]);
    for (const x of [-1.05, 0, 1.05]) put(slab(0.16, 2.1, 0.14), white, [x, 7, -18.92]);
    for (const y of [6, 7, 8]) put(slab(2.25, 0.16, 0.14), white, [0, y, -18.91]);
    solid(0, -24, 14.4, 10.4, 9);

    // Silo
    put(new THREE.CylinderGeometry(2.6, 2.6, 12, 32), tin, [11.5, 6, -23]);
    put(new THREE.SphereGeometry(2.65, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), roof, [11.5, 12, -23], [0, 0, 0], [1, 0.75, 1]);
    for (let y = 1; y < 12; y += 2.2) put(new THREE.TorusGeometry(2.63, 0.06, 6, 40), steel, [11.5, y, -23], [Math.PI / 2, 0, 0]);
    for (let y = 0.4; y < 12; y += 0.45) put(new THREE.BoxGeometry(0.6, 0.05, 0.05), steel, [11.5, y, -20.25]);
    for (const x of [11.2, 11.8]) put(new THREE.BoxGeometry(0.06, 12, 0.06), steel, [x, 6, -20.25]);
    solid(11.5, -23, 5, 5, 12);

    k.henhouse(18, 9);

    // Tractor
    const T = [-15, 5];
    put(slab(1.5, 1.1, 2.6), teal, [T[0], 1.6, T[1] + 1.1]);
    put(slab(1.3, 0.8, 0.1), steel, [T[0], 1.6, T[1] + 2.43]);
    put(slab(1.9, 0.9, 1.7), teal, [T[0], 1.4, T[1] - 0.9]);
    for (const x of [-0.8, 0.8]) for (const z of [-1.65, -0.15]) put(new THREE.BoxGeometry(0.1, 1.5, 0.1), steel, [T[0] + x, 2.5, T[1] + z]);
    put(slab(2.1, 0.14, 2.1), teal, [T[0], 3.3, T[1] - 0.9]);
    put(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 12), steel, [T[0] + 0.45, 2.7, T[1] + 1.4]);
    for (const x of [-0.5, 0.5]) put(new THREE.SphereGeometry(0.16, 14, 10), lamp, [T[0] + x, 1.8, T[1] + 2.45]);
    for (const s of [-1, 1]) for (const [r, w, z] of [[1.05, 0.5, -1], [0.62, 0.36, 1.75]]) {
      put(new THREE.TorusGeometry(r * 0.74, r * 0.27, 10, 28), rubber, [T[0] + s * 1.15, r, T[1] + z], [0, Math.PI / 2, 0], [1, 1, w / (r * 0.54)]);
      put(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w * 0.7, 18), yellow, [T[0] + s * 1.15, r, T[1] + z], [0, 0, Math.PI / 2]);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; put(new THREE.BoxGeometry(w * 1.05, 0.1, 0.12), rubber, [T[0] + s * 1.15, r + Math.sin(a) * r * 0.98, T[1] + z + Math.cos(a) * r * 0.98], [-a, 0, 0]); }
    }
    solid(T[0], T[1] + 0.3, 2.8, 4.8, 2.2);

    // Cover
    bale(-6, -6); bale(-8.4, -6); bale(-7.2, -6, 1);
    bale(7, -7, 0, true); bale(7, -9.4, 0, true); bale(7, -8.2, 1, true);
    bale(4.5, 5); bale(-4.5, 9.5, 0, true); bale(-4.5, 7.1, 0, true);
    bale(-20, -12); bale(-22.4, -12); bale(-21.2, -12, 1); bale(21, -6, 0, true);
    bale(9, 20); bale(11.4, 20); bale(10.2, 20, 1); bale(-13, 21, 0, true); bale(-22, 18);
    crate(13, -2); crate(14.4, -2); crate(13.7, -2, 1); crate(-12, -17); crate(-1.5, -12); crate(0.2, 17); crate(1.6, 17); crate(24, 20); crate(-25, 2); crate(22, -17);
    roll(-9, 14); roll(15, -12); roll(-24, -22);
    wall(-20, 23, 8); wall(21, 29, 8); wall(-29, -30, 8, true); wall(26, -24, 7, true); wall(1, 28, 8); wall(-9, -38, 9); wall(9, -37, 8, true);
    wall(29, 9, 8, true); wall(-29, 17, 7); wall(-28, -4, 8, true); wall(17, -44, 8); wall(-20, 44, 7, true); wall(26, 44, 8); wall(46, 8, 5);

    // Hay maze in the east
    bale(35, -10); bale(37.4, -10); bale(35, -10, 1); bale(44, -9, 0, true); bale(44, -6.6, 0, true); bale(44, -7.8, 1, true);
    bale(39, -5.5); bale(41.4, -5.5); bale(35, -3, 0, true); bale(35, -0.6, 0, true); bale(35, -1.8, 1, true); bale(40, 0); bale(42.4, 0); bale(42.4, 0, 1); bale(38.5, 4, 0, true);
    // Odd cover in the outer yard
    bale(-26, 31); bale(-23.6, 31); bale(-24.8, 31, 1); bale(-12, -45, 0, true); bale(-44, 20); bale(20, -36, 0, true); bale(-44, -22); bale(-41.6, -22);
    crate(30, -30); crate(31.4, -30); crate(30, -30, 1); crate(-32, -44); crate(28, 37); crate(-30, 47); crate(4, -45); crate(5.4, -45);
    roll(22, -47); roll(-44, 27); roll(31, 47); roll(-2, -34);

    // Farmhouse
    put(slab(11, 4.6, 8), white, [38, 2.6, -37]);
    put(slab(11.3, 0.6, 8.3), stone, [38, 0.3, -37]);
    const attic = new THREE.ExtrudeGeometry(new THREE.Shape([[-4, 0], [0, 3.2], [4, 0]].map((p) => new THREE.Vector2(...p))), { depth: 11, bevelEnabled: false });
    put(attic, white, [32.5, 4.9, -37], [0, Math.PI / 2, 0]);
    for (const s of [-1, 1]) put(slab(12.2, 0.2, 5.7), roof, [38, 6.45, -37 + s * 2.2], [s * 0.675, 0, 0]);
    put(slab(1, 2.6, 1), stone, [41.5, 7.8, -38.4]);
    put(slab(1.3, 2.5, 0.14), brown, [38, 1.75, -32.95]);
    for (const x of [34.4, 41.6]) {
      put(slab(1.5, 1.5, 0.1), lamp, [x, 2.8, -32.97]);
      for (const o of [-0.78, 0, 0.78]) put(slab(0.12, 1.7, 0.12), brown, [x + o, 2.8, -32.92]);
      for (const o of [-0.8, 0, 0.8]) put(slab(1.7, 0.12, 0.12), brown, [x, 2.8 + o, -32.92]);
    }
    put(slab(11, 0.16, 2.4), roof, [38, 3.95, -31.9], [0.16, 0, 0]);
    for (const x of [32.9, 36.3, 39.7, 43.1]) { put(slab(0.18, 3.7, 0.18), grey, [x, 1.85, -30.95]); solid(x, -30.95, 0.25, 0.25, 3.7); }
    solid(38, -37, 11.2, 8.2, 8);

    // Orchard
    for (const z of [35, 40.5, 46]) for (const x of [-12, -5, 2, 9]) {
      const a = x + rand(-0.7, 0.7), b = z + rand(-0.7, 0.7);
      tree(k.leaves, a, b, 3.1, rand(0.02, 0.2), 0.8);
      solid(a, b, 0.8, 0.8, 3);
    }

    k.lights.push([0, 5.4, -17.4], [-4, 3.4, 2]); // the barn and the yard
    for (const [x, z] of [[-31, -14], [33, -26], [32, 5], [-1.5, 38], [-27, 38]]) k.lantern(x, z);
    k.fence();
    k.strings([[-9, -16], [-11, 0], [3, 11], [11, 3], [10, -15]]);

    // Windmill
    for (const x of [-38, -36]) for (const z of [-34, -32]) solid(x, z, 0.35, 0.35, 12);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(slab(0.22, 15, 0.22), grey, [-37 + x * 0.9, 7.4, -33 + z * 0.9], [-z * 0.055, 0, x * 0.055]);
    for (let y = 2; y < 14; y += 3) put(slab(2.4 - y * 0.1, 0.14, 2.4 - y * 0.1), grey, [-37, y, -33]);
    const blades = new THREE.Group();
    for (let i = 0; i < 14; i++) {
      const b = new THREE.Mesh(slab(0.75, 2.6, 0.05), tin);
      b.position.y = 2; b.rotation.y = 0.5;
      const arm = new THREE.Group();
      arm.rotation.z = (i / 14) * Math.PI * 2;
      blades.add(arm.add(b));
    }
    blades.position.set(-36.2, 15, -31.9);
    blades.rotation.y = 0.75;
    turning.push([blades, -0.7]);
  },
};
