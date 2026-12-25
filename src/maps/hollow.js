import * as THREE from 'three';

// A ribbed pumpkin on the ground, `r` metres wide each way. `face` is the way its carved face looks.
function pumpkin(k, x, z, r, face) {
  const g = new THREE.SphereGeometry(1, 28, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const f = 0.86 + 0.14 * Math.abs(Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 5)); p.setXYZ(i, p.getX(i) * f, p.getY(i) * 0.78, p.getZ(i) * f); }
  g.computeVertexNormals();
  k.leaves.push(
    k.tint(g, new THREE.Color().setHSL(k.rand(0.05, 0.075), 0.85, k.rand(0.27, 0.36)), k.at([x, r * 0.74, z], r, [0, k.rand(0, 6), 0])),
    k.tint(new THREE.CylinderGeometry(0.08, 0.15, 0.42, 6), 0x4c5a24, k.at([x, r * 1.6, z], r, [0.25, 0, 0.2])),
  );
  if (r > 0.7) k.solid(x, z, r * 1.6, r * 1.6, r * 1.4);
  if (face === undefined) return;
  // Eyes, nose and a jagged grin, pressed onto the skin.
  const holes = [[[-0.5, 0.16], [-0.16, 0.2], [-0.3, 0.46]], [[0.16, 0.2], [0.5, 0.16], [0.3, 0.46]], [[-0.08, 0.02], [0.08, 0.02], [0, 0.15]],
    [[-0.55, -0.1], [-0.36, -0.16], [-0.28, -0.08], [-0.14, -0.2], [0, -0.12], [0.14, -0.2], [0.28, -0.08], [0.36, -0.16], [0.55, -0.1], [0.3, -0.36], [0.12, -0.34], [0.05, -0.42], [-0.1, -0.36], [-0.3, -0.36]]];
  for (const h of holes) {
    const o = new THREE.ShapeGeometry(new THREE.Shape(h.map((c) => new THREE.Vector2(...c)))), q = o.attributes.position;
    for (let i = 0; i < q.count; i++) q.setZ(i, Math.sqrt(Math.max(0, 1 - q.getX(i) ** 2 - (q.getY(i) / 0.78) ** 2)) * 1.01);
    k.put(o, k.mat.lamp, [x, r * 0.74, z], [0, face, 0], r);
  }
  k.lights.push([x + Math.sin(face) * r * 1.5, r, z + Math.cos(face) * r * 1.5]);
}
const bark = 0x3d2f2b;
function deadTree(k, out, x, z, h) {
  const limb = (from, len, wide, lean, turn, more) => {
    const m = from.clone().multiply(k.at([0, 0, 0], 1, [0, turn, 0])).multiply(k.at([0, 0, 0], 1, [0, 0, lean]));
    out.push(k.tint(new THREE.CylinderGeometry(wide * 0.45, wide, len, 5).translate(0, len / 2, 0), bark, m));
    if (more) for (let i = 0; i < 3; i++) limb(m.clone().multiply(k.at([0, len * k.rand(0.6, 0.98), 0])), len * k.rand(0.45, 0.65), wide * 0.5, k.rand(0.5, 1.1), i * 2.1 + k.rand(0, 1), more - 1);
  };
  limb(k.at([x, 0, z]), h * 0.55, h * 0.055, k.rand(-0.12, 0.12), k.rand(0, 6), 2);
}

// Corn everywhere, with lanes between the fields: the map for creeping up on them.
export default {
  id: 'hollow', name: 'Pumpkin Hollow', text: 'Corn on all sides. Creep through it and pluck them one by one. Drops more coats', likes: 'coat', best: 5,
  start: { x: 0, z: 13 },
  sites: { A: { name: 'the crooked house', x: 0, z: -15 }, B: { name: 'the great pumpkin', x: 34, z: -17 }, C: { name: 'the old well', x: -22, z: 35 } },
  coop: { x: 27.6, z: 38 },
  hideouts: [{ x: -36, z: -4 }, { x: 20, z: 22 }, { x: -17, z: -36 }, { x: 40, z: 8 }, { x: 2, z: 34 }, { x: -42, z: 40 }, { x: 44, z: -40 }],
  corn: [[-19, 3, 7, 5], [-18, 19, 7, 6], [-37, -4, 6, 12], [19, 2, 6, 6], [20, 21, 8, 7], [40, 8, 6, 10], [-19, -16, 7, 5], [-17, -37, 9, 6], [18, -14, 5, 5], [3, 35, 9, 6], [-39, 22, 5, 7], [15, -38, 6, 5]].map(([x, z, hx, hz]) => ({ x, z, hx, hz })),
  rows: [1.1, 0.75],
  look: {
    fog: [0xc7a27a, 0xa04a2c, 0x1d1532], haze: 0.0095, skylight: [0xe8d2b8, 0xb08ab8, 0x7a68c8], bounce: 0x5a3a24,
    day: [[0.86, 0.68, 0.48], [0.3, 0.32, 0.46]], dusk: [[1, 0.4, 0.14], [0.55, 0.2, 0.3], [0.12, 0.08, 0.26]], dark: [[0.05, 0.03, 0.09], [0.012, 0.008, 0.03]], clear: -0.12,
    soil: [104, 72, 50], turf: [104, 82, 38], patch: [40, -8, -6], distance: 0x4a3620, grass: 40000, blade: { hue: 0.1, sat: 0.6, tall: 1.2 }, outside: 1800,
  },
  weather: { count: 380, color: 0xd9742a, size: 0.09, fall: 0.8, drift: 1.2 },
  bare(x, z) {
    const lane = Math.max(1 - Math.abs(x + Math.sin(z * 0.2) * 2) / 5, 1 - Math.abs(z - 11 + Math.sin(x * 0.15) * 2) / 3.4, 1 - Math.abs(z + 9 + Math.sin(x * 0.1) * 2) / 3.4, 1 - Math.abs(x - 29) / 3.4, 1 - Math.abs(x + 29) / 3);
    return THREE.MathUtils.smoothstep(lane, 0.05, 0.45);
  },
  build(k) {
    const { put, slab, solid, bale, crate, wall, rand } = k, { white, brown, grey, stone, roof, dark, lamp, steel } = k.mat;
    // The crooked house: every floor leans another way
    put(slab(10, 4.4, 7), grey, [0, 2.1, -24], [0, 0, 0.03]);
    put(slab(8.6, 3.6, 6.4), brown, [0.3, 6, -24], [0, 0.05, -0.05]);
    const gable = new THREE.ExtrudeGeometry(new THREE.Shape([[-3.7, 0], [0.5, 4.6], [3.7, 0]].map((p) => new THREE.Vector2(...p))), { depth: 8.6, bevelEnabled: false });
    put(gable, brown, [-3.9, 7.7, -24], [0, Math.PI / 2, 0.02]);
    for (const [s, a, w] of [[1, 0.98, 6.2], [-1, 0.86, 6.8]]) put(slab(9.8, 0.22, w), roof, [0.35, 9.9, -24 + s * 2 - 0.45], [s * a, 0, -0.03]);
    put(slab(2.6, 8.6, 2.6), grey, [5.4, 4.3, -22.6], [0.02, 0, -0.05]);
    put(new THREE.ConeGeometry(2.5, 4.4, 4), roof, [5.85, 10.6, -22.5], [0, Math.PI / 4, -0.1]);
    put(slab(0.9, 3.4, 0.9), stone, [-3, 11.4, -25], [0, 0, 0.09]);
    put(slab(1.5, 2.7, 0.14), dark, [-0.4, 1.4, -20.44], [0, 0, 0.03]);
    for (const [x, y, w, a] of [[-3.2, 2.5, 1.4, 0.03], [2.4, 2.6, 1.3, 0.03], [-2, 6.2, 1.2, -0.05], [2, 6, 1.3, -0.05], [5.5, 7, 0.8, -0.05]]) {
      const z = y > 5 ? (x > 5 ? -21.24 : -20.72) : -20.44;
      put(slab(w, w * 1.2, 0.1), lamp, [x, y, z], [0, 0, a]);
      for (const [dx, dy, ww, h] of [[0, 0, 0.1, w * 1.3], [0, 0, w * 1.1, 0.1], [0, -w * 0.65, w * 1.25, 0.16], [0, w * 0.65, w * 1.25, 0.16]]) put(slab(ww, h, 0.1), white, [x + dx, y + dy, z + 0.05], [0, 0, a]);
    }
    solid(0, -24, 10.4, 7.2, 8); solid(5.4, -22.6, 2.8, 2.8, 8.6);
    k.lights.push([0, 3.4, -18.4]);

    // The great pumpkin, and the rest of its family
    pumpkin(k, 34, -25, 5.4, 0);
    for (const [x, z, r, face] of [[-6.5, -17.5, 0.9, 0.3], [7.8, -17, 1.1, -0.4], [-8, 9, 1, 1.9], [10.5, 12, 0.85], [28, -21, 1.2], [40.5, -20, 1.3], [38, -18, 0.8], [-27, -9.5, 1.2, 0.8], [28, 8, 1.1, -1.4], [-28, 27, 1.2, 2.2], [11, -27, 1], [-9, -27, 1.2], [-6, 24, 1.1], [32, 27, 1.2, -2.2], [-44, -24, 1.3], [-30, -24, 1.1], [24, -30, 1.1], [6, -44, 1.2], [-32, -44, 1], [44, -8, 1.1], [-46, 10, 1.2], [14, 44, 1.2], [-12, 45, 1], [46, 30, 1.2], [-8, -8, 0.9], [9, -7, 1]]) pumpkin(k, x, z, r, face);
    for (let i = 0; i < 46; i++) { const a = rand(0, 7), d = rand(6, 13), [x, z] = i % 2 ? [34, -25] : [-22, -27]; if (Math.abs(x + Math.cos(a) * d) < 47 && z + Math.sin(a) * d > -47) pumpkin(k, x + Math.cos(a) * d, z + Math.sin(a) * d, rand(0.22, 0.5)); }

    // The old well
    put(new THREE.CylinderGeometry(1.5, 1.6, 1.1, 20, 1, true), stone, [-22, 0.55, 40]);
    put(new THREE.TorusGeometry(1.5, 0.16, 8, 24), stone, [-22, 1.12, 40], [Math.PI / 2, 0, 0]);
    put(new THREE.CircleGeometry(1.45, 20), dark, [-22, 0.9, 40], [-Math.PI / 2, 0, 0]);
    for (const x of [-1.5, 1.5]) put(slab(0.2, 3, 0.2), grey, [-22 + x, 1.5, 40]);
    put(new THREE.CylinderGeometry(0.12, 0.12, 3, 8), brown, [-22, 2.4, 40], [0, 0, Math.PI / 2]);
    put(new THREE.CylinderGeometry(0.03, 0.03, 1, 5), steel, [-22, 1.9, 40]);
    for (const s of [-1, 1]) put(slab(4, 0.14, 1.6), roof, [-22, 3.35, 40 + s * 0.6], [s * 0.7, 0, 0]);
    solid(-22, 40, 3, 3, 1.2);

    // Scarecrows watch the crossings
    for (const [x, z, a] of [[-10.5, -3, 0.4], [11, -4.5, -0.6], [-9, 27, 2.6], [30.5, 0, -1.2], [-28, 12, 1.2], [9.5, -33, 0.2], [32, 18, -2]]) {
      put(slab(0.16, 2.9, 0.16), grey, [x, 1.45, z]); put(slab(2.2, 0.13, 0.13), grey, [x, 2, z], [0, a, 0.06]);
      k.leaves.push(k.tint(new THREE.CylinderGeometry(0.32, 0.62, 1.2, 7, 1, true), 0x5a3f58, k.at([x, 1.55, z], 1, [0, a, 0])), k.tint(new THREE.BoxGeometry(1.9, 0.34, 0.3), 0x6b4a68, k.at([x, 2.02, z], 1, [0, a, 0.06])),
        k.tint(new THREE.SphereGeometry(0.34, 12, 8), 0xc8641c, k.at([x, 2.7, z], [1, 0.85, 1])), k.tint(new THREE.ConeGeometry(0.34, 0.6, 8), 0x2a2030, k.at([x, 3.2, z], 1, [0.1, 0, 0.15])), k.tint(new THREE.CylinderGeometry(0.6, 0.6, 0.05, 12), 0x2a2030, k.at([x, 2.95, z], 1, [0.06, 0, 0.08])));
      solid(x, z, 0.4, 0.4, 2.9);
    }
    for (const [x, z, h] of [[-9.5, -12, 9], [11.5, -21, 10], [-29, -31, 10], [27, -9, 8], [-9, 41, 9], [12, 30, 8], [-45, 33, 10], [45, 22, 9], [-26, 46, 8], [30, -44, 10], [-46, -12, 9], [38, 45, 9], [-3, -46, 10]]) { deadTree(k, k.leaves, x, z, h); solid(x, z, 0.9, 0.9, h * 0.5); }

    // Cover
    bale(4.5, 5); bale(-5, 4, 0, true); bale(9, 17); bale(-7.5, 15.5); bale(6, -12, 0, true); bale(-28.5, 4, 0, true); bale(29, -4); bale(29, 15, 0, true); bale(0, 25); bale(2.4, 25); bale(1.2, 25, 1);
    crate(-3, -10); crate(12, 8); crate(13.4, 8); crate(12.7, 8, 1); crate(-28, 19); crate(28, 29); crate(-31, -18); crate(24, -23); crate(44, 40); crate(-44, -40); crate(-42.6, -40);
    wall(-12, -25, 7, true); wall(13, -25, 6, true); wall(26, -31, 6, true); wall(-29, 34, 7, true); wall(-15, 32, 6, true); wall(30, 33, 8); wall(-6, -33, 7); wall(6, -31, 6); wall(-44, 14, 6); wall(38, -8, 8); wall(-28, -38, 7, true); wall(34, 25, 7);
    k.henhouse(32, 38);
    for (const [x, z] of [[-3.2, 0], [29, 10.5], [-29, -9], [-19, 30], [26, -14], [7, 27.5], [-33, 36]]) k.lantern(x, z);
    k.fence(brown);
  },
  horizon(k, out) {
    for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + k.rand(-0.06, 0.06), r = k.rand(68, 100); if (i % 3) deadTree(k, out, Math.cos(a) * r, Math.sin(a) * r, k.rand(11, 17)); else k.tree(out, Math.cos(a) * r, Math.sin(a) * r, k.rand(5, 8), k.rand(0.02, 0.07), 1.3); }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = k.rand(180, 250); out.push(k.tint(new THREE.SphereGeometry(1, 20, 10), i % 2 ? 0x3a2636 : 0x4a2c26, k.at([Math.cos(a) * r, -6, Math.sin(a) * r], [k.rand(70, 120), k.rand(24, 52), k.rand(50, 90)]))); }
  },
};
