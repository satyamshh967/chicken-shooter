import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ball = new THREE.SphereGeometry(1, 16, 11);
// A feather: a curved leaf along +Z, creased down the middle.
const quill = new THREE.PlaneGeometry(2, 2, 2, 5).rotateX(-Math.PI / 2).toNonIndexed();
for (let p = quill.attributes.position, i = 0; i < p.count; i++) {
  const x = p.getX(i), z = p.getZ(i), w = Math.sqrt(Math.max(0, 1 - ((z - 0.1) / (z > 0.1 ? 0.9 : 1.6)) ** 2));
  p.setXYZ(i, x * w, -0.35 * Math.abs(x) * w - 0.3 * z * z, z);
}
quill.computeVertexNormals();
const rod = new THREE.CylinderGeometry(1, 1, 1, 7);
const cone = new THREE.ConeGeometry(1, 1, 7);
export const eggShape = new THREE.SphereGeometry(1, 12, 9);
for (let p = eggShape.attributes.position, i = 0; i < p.count; i++) {
  const y = p.getY(i), k = 0.78 - 0.13 * y;
  p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
}
eggShape.computeVertexNormals();

// Vertex-coloured copy of a geometry, so a whole body part merges into one draw call.
export function tint(geo, color, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(matrix);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
export const at = (p, s = [1, 1, 1], r = [0, 0, 0]) => new THREE.Matrix4().compose(
  V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? V(s, s, s) : V(...s));

// Overlapping feathers laid backwards over an ellipsoid.
function plumage(out, center, radii, count, size, colors, bald = () => false) {
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count, a = i * 2.39996, q = Math.sqrt(1 - y * y);
    const on = V(q * Math.cos(a), y, q * Math.sin(a));
    if (bald(on)) continue;
    const normal = on.clone().divide(V(...radii)).normalize();
    const along = V(0, -0.35, -1).projectOnPlane(normal).normalize().addScaledVector(normal, 0.28).normalize();
    const side = new THREE.Vector3().crossVectors(normal, along).normalize();
    const m = new THREE.Matrix4().makeBasis(side, new THREE.Vector3().crossVectors(along, side), along);
    const s = size * (0.8 + Math.random() * 0.45);
    m.scale(V(s * 0.6, s * 0.6, s)).setPosition(on.multiply(V(...radii)).add(V(...center)).addScaledVector(along, s * 0.45));
    const shade = new THREE.Color(colors[Math.floor(Math.random() * colors.length)]).multiplyScalar(0.9 + Math.random() * 0.2);
    const g = tint(quill, shade, m), n = g.attributes.normal, c = g.attributes.color, z = quill.attributes.position;
    for (let k = 0; k < n.count; k++) { // lit mostly like the body underneath, darker at the root: reads as soft down
      const f = 0.72 + 0.2 * (z.getZ(k) + 1);
      n.setXYZ(k, normal.x * 0.75 + n.getX(k) * 0.25, normal.y * 0.75 + n.getY(k) * 0.25, normal.z * 0.75 + n.getZ(k) * 0.25);
      c.setXYZ(k, c.getX(k) * f, c.getY(k) * f, c.getZ(k) * f);
    }
    out.push(g);
  }
}

const ROT = { feathers: [0x6f7a55, 0x525c42, 0x8b8460, 0x5d5148], skin: 0x86605a, beak: 0x9a7a32, comb: 0x7a1f2e, legs: 0x8f8a4a, eye: 0xc8ff3a };
const LOOKS = {
  hero: { feathers: [0xe4dccd, 0xd6cbb8, 0xebe5da], skin: 0xf0d8c0, beak: 0xffa31a, comb: 0xe0201c, legs: 0xffa31a, eye: 0x120c0a, fat: 1, neck: 1, tail: 1 },
  rotter: { ...ROT, fat: 1, neck: 1, tail: 0.8, bald: 0.45 },
  runner: { ...ROT, feathers: [0x8a5a4a, 0x6b4038, 0xa07a58], fat: 0.7, neck: 1.5, tail: 0.5, bald: 0.85, eye: 0xff8a2a },
  spitter: { ...ROT, feathers: [0x4f6a4a, 0x3d5540, 0x6d8a4a], fat: 1.12, neck: 0.8, tail: 0.6, bald: 0.35, sac: true },
  tank: { ...ROT, feathers: [0x4a4656, 0x38353f, 0x5d5a6a], fat: 1.4, neck: 0.75, tail: 0.7, bald: 0.2, pot: true, eye: 0xff4a2a },
  boss: { ...ROT, feathers: [0x3b2438, 0x55233a, 0x2a2030, 0x6b3a2a], comb: 0xb01528, fat: 1.15, neck: 1.15, tail: 2, bald: 0.3, crown: true, sac: true, eye: 0xff3a1a },
};

export const SKIN = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
export const FLASH = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, emissive: 0xfff0c0, emissiveIntensity: 0.3 });
const glow = {};
const glowMaterial = (hex, power) => (glow[hex + power] ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power) }));

const cache = {};
function parts(type) {
  if (cache[type]) return cache[type];
  const o = LOOKS[type], rotten = type !== 'hero', f = o.fat;
  const body = [], head = [], eyes = [], wing = [], leg = [], sac = [];
  const c = [0, 0.88, 0], rad = [0.4 * f, 0.42 * (0.5 + f / 2), 0.55 * (0.7 + f * 0.3)];

  body.push(tint(ball, o.skin, at(c, rad)));
  const patches = Array.from({ length: 4 }, () => new THREE.Vector3().randomDirection());
  const bald = (n) => rotten && patches.some((p) => p.dot(n) > 1 - o.bald * 0.28);
  plumage(body, c, rad, 330, 0.15, o.feathers, bald);
  plumage(body, [0, 1.02, 0.3], [0.26 * f, 0.3, 0.26], 110, 0.12, o.feathers, bald);
  if (rotten) for (let i = 0; i < 4; i++) // ribs breaking through the left flank
    body.push(tint(new THREE.TorusGeometry(0.31, 0.022, 5, 10, 1.7), 0xe8dcc0, at([0.13 * f, 0.88, 0.22 - i * 0.13], [f, 1, 1], [0, 0, -0.75])));
  for (let i = 0; i < 9; i++) {
    const a = (i - 4) * 0.2, l = (0.3 + 0.08 * Math.cos(a * 3)) * o.tail;
    const color = new THREE.Color(o.feathers[i % o.feathers.length]).multiplyScalar(0.8);
    body.push(tint(ball, color, at([Math.sin(a) * 0.32, 1.12 + l * 0.75, -0.5 * (0.7 + f * 0.3) - l * 0.35], [0.05, l, 0.09], [-0.65, 0, -a])));
  }
  if (o.sac) for (const [x, y, z, r] of [[0, 0.68, 0.4, 0.17], [0.16, 0.78, 0.42, 0.12], [-0.17, 0.74, 0.41, 0.13], [0.05, 0.9, 0.47, 0.1], [-0.09, 0.56, 0.36, 0.11], [0.13, 0.6, 0.38, 0.09], [-0.12, 0.92, 0.45, 0.06], [0.27, 0.68, 0.33, 0.06]])
    sac.push(tint(ball, 0xffffff, at([x * f, y, z * f], r)));

  // Head: origin at the base of the neck.
  const n = 0.36 * o.neck, h = [0, n + 0.06, 0.13];
  head.push(tint(rod, o.skin, at([0, n / 2, 0.06], [0.1, n + 0.1, 0.1], [0.25, 0, 0])), tint(ball, o.skin, at(h, [0.17, 0.185, 0.19])));
  if (o.bald !== 0.85) plumage(head, [0, n / 2, 0.05], [0.15, n * 0.62, 0.15], 90, 0.085, o.feathers, bald);
  plumage(head, h, [0.165, 0.18, 0.18], 90, 0.06, o.feathers, (p) => p.z > 0.55 || bald(p));
  const [, y, z] = h;
  head.push(
    tint(cone, o.beak, at([0, y - 0.01, z + 0.27], [0.075, 0.24, 0.06], [Math.PI / 2 + 0.12, 0, 0])),
    tint(cone, new THREE.Color(o.beak).multiplyScalar(0.7), at([0, y - 0.075, z + 0.22], [0.055, 0.17, 0.035], [Math.PI / 2 + (rotten ? 0.5 : 0.2), 0, 0])),
    tint(ball, o.comb, at([0.035, y - 0.17, z + 0.16], [0.03, 0.075, 0.035])),
    tint(ball, o.comb, at([-0.035, y - 0.19, z + 0.16], [0.03, 0.09, 0.035])),
  );
  const big = o.crown ? 1.7 : 1;
  if (!o.pot) for (let i = 0; i < 4; i++)
    head.push(tint(ball, o.comb, at([rotten ? i * 0.012 : 0, y + 0.19 + (i === 1 ? 0.04 : 0) * big, z + 0.1 - i * 0.075], [0.026, (0.07 + (i === 1 ? 0.03 : 0)) * big, 0.05 * big], [-0.3 * i + 0.2, 0, rotten ? 0.3 : 0])));
  else {
    head.push(tint(new THREE.CylinderGeometry(0.21, 0.23, 0.2, 14), 0x8d949c, at([0, y + 0.16, z - 0.01])), tint(rod, 0x3a3d42, at([0.34, y + 0.2, z - 0.05], [0.022, 0.26, 0.022], [0, 0, Math.PI / 2])));
    head.push(tint(new THREE.TorusGeometry(0.23, 0.02, 6, 16), 0xb4bcc4, at([0, y + 0.07, z - 0.01], 1, [Math.PI / 2, 0, 0])));
  }
  if (o.crown) for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    head.push(tint(cone, 0xe0a92e, at([Math.sin(a) * 0.15, y + 0.2, z - 0.02 + Math.cos(a) * 0.15], [0.05, 0.17, 0.025], [0, a, 0])));
  }
  for (const s of [-1, 1]) {
    const r = rotten && s < 0 ? 0.062 : 0.045;
    eyes.push(tint(ball, 0xffffff, at([s * 0.125, y + 0.05, z + 0.12], r)));
    if (rotten) head.push(tint(ball, 0x0a0402, at([s * 0.135, y + 0.05, z + 0.12 + r * 0.8], [r * 0.24, r * 0.62, r * 0.3])), tint(rod, 0x1c1612, at([s * 0.115, y + 0.115, z + 0.155], [0.02, 0.13, 0.03], [0, s * 0.6, Math.PI / 2 + s * 0.5])));
  }

  // Wing: origin at the shoulder, hanging along +X; mirrored for the other side by rotating the group.
  wing.push(tint(ball, o.feathers[0], at([0.05, -0.12, -0.04], [0.075, 0.24, 0.28])));
  plumage(wing, [0.05, -0.12, -0.04], [0.08, 0.24, 0.28], 90, 0.12, o.feathers);
  for (let i = 0; i < 6; i++)
    wing.push(tint(ball, new THREE.Color(o.feathers[i % o.feathers.length]).multiplyScalar(0.75), at([0.06, -0.24 - i * 0.025, -0.2 - i * 0.045], [0.018, 0.055, 0.24], [0.35 + i * 0.12, 0, 0])));

  leg.push(tint(ball, o.feathers[0], at([0, -0.05, 0], [0.12, 0.17, 0.13])), tint(rod, o.legs, at([0, -0.34, 0.01], [0.028, 0.42, 0.028])));
  for (const a of [-0.5, 0, 0.5, Math.PI]) leg.push(tint(cone, o.legs, at([Math.sin(a) * 0.1, -0.555, Math.cos(a) * 0.1 + 0.02], [0.026, 0.22, 0.026], [Math.PI / 2, 0, -a])));

  const merged = Object.fromEntries(Object.entries({ body, head, eyes, wing, leg, sac }).filter(([, g]) => g.length).map(([k, g]) => [k, mergeGeometries(g)]));
  return (cache[type] = merged);
}

export function makeChicken(type) {
  const g = parts(type), o = LOOKS[type], root = new THREE.Group(), skins = [];
  const mesh = (geo, x = 0, y = 0, z = 0, material = SKIN) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = material === SKIN;
    if (material === SKIN) skins.push(m);
    return m;
  };
  const head = mesh(g.head, 0, 1.12, 0.34);
  head.add(mesh(g.eyes, 0, 0, 0, type === 'hero' ? SKIN_DARK : glowMaterial(o.eye, 2.2)));
  const wingL = mesh(g.wing, 0.36 * o.fat, 1.08, 0.1), wingR = mesh(g.wing, -0.36 * o.fat, 1.08, 0.1);
  wingR.scale.x = -1;
  const legL = mesh(g.leg, 0.17 * o.fat, 0.57, 0), legR = mesh(g.leg, -0.17 * o.fat, 0.57, 0);
  root.add(mesh(g.body), head, wingL, wingR, legL, legR);
  if (g.sac) root.add(mesh(g.sac, 0, 0, 0, SAC));
  return { root, head, headY: 0.42 * o.neck + 0.06, wingL, wingR, legL, legR, skins };
}
const SAC = new THREE.MeshPhysicalMaterial({ color: 0x8fbf2a, emissive: 0x4c8a08, emissiveIntensity: 0.75, roughness: 0.25, clearcoat: 1 });
const SKIN_DARK = new THREE.MeshStandardMaterial({ color: 0x100a08, roughness: 0.1 });

// First-person egg blaster, pointing down -Z.
export function makeBlaster() {
  const root = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.28 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4f57, metalness: 1, roughness: 0.38 });
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xb3261e, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6e4424, roughness: 0.6 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe8f0, roughness: 0.05, transparent: true, opacity: 0.22, clearcoat: 1, depthWrite: false });
  const shell = new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: 0.5 });
  const add = (geo, mat, p, r = [0, 0, 0], s = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p); m.rotation.set(...r); m.scale.setScalar(s);
    root.add(m);
    return m;
  };
  const side = [-Math.PI / 2, 0, 0];
  const bore = [[0.03, 0], [0.034, 0.02], [0.034, 0.26], [0.04, 0.29], [0.06, 0.36], [0.062, 0.37], [0.054, 0.37], [0.03, 0.29]];
  add(new THREE.LatheGeometry(bore.map((p) => new THREE.Vector2(...p)), 28), brass, [0, 0.01, -0.12], side);
  add(new THREE.CircleGeometry(0.031, 20), new THREE.MeshBasicMaterial({ color: 0x080504 }), [0, 0.01, -0.411]);
  for (const z of [-0.17, -0.27, -0.37]) add(new THREE.TorusGeometry(0.037, 0.007, 8, 24), steel, [0, 0.01, z]);
  add(new RoundedBoxGeometry(0.082, 0.105, 0.27, 4, 0.018), paint, [0, 0, 0]);
  add(new RoundedBoxGeometry(0.088, 0.022, 0.24, 3, 0.008), steel, [0, -0.045, 0]);
  add(new RoundedBoxGeometry(0.05, 0.05, 0.18, 4, 0.02), wood, [0, -0.045, -0.22]);
  add(new RoundedBoxGeometry(0.046, 0.14, 0.06, 4, 0.02), wood, [0, -0.105, 0.075], [0.35, 0, 0]);
  add(new RoundedBoxGeometry(0.052, 0.09, 0.2, 4, 0.022), wood, [0, -0.025, 0.21], [0.12, 0, 0]);
  add(new THREE.TorusGeometry(0.03, 0.005, 6, 16), steel, [0, -0.075, 0.01], [0, Math.PI / 2, 0]);
  add(new THREE.CylinderGeometry(0.05, 0.036, 0.03, 24), brass, [0, 0.065, 0.02]);
  add(new THREE.SphereGeometry(0.078, 28, 18), glass, [0, 0.14, 0.02]).renderOrder = 2;
  add(new THREE.TorusGeometry(0.079, 0.005, 8, 32), brass, [0, 0.14, 0.02], [Math.PI / 2, 0, 0]);
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 20), brass, [-0.044, 0.018, 0.06], [0, 0, Math.PI / 2]);
  add(new THREE.CircleGeometry(0.018, 20), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), [-0.0505, 0.018, 0.06], [0, -Math.PI / 2, 0]);
  for (let i = 0; i < 3; i++) add(ball, paint, [0, 0.055 + (i === 1 ? 0.006 : 0), -0.3 - i * 0.016], [0, 0, 0], 0.011);
  const eggs = [[0, 0.09, 0.02], [0.034, 0.105, 0.035], [-0.034, 0.105, 0.03], [0.002, 0.108, -0.018], [0.02, 0.143, 0.0], [-0.024, 0.146, 0.012], [0.005, 0.145, 0.05], [0.0, 0.18, 0.02]]
    .map((p, i) => add(eggShape, shell, p, [i, i * 2, i * 3], 0.024));

  const white = LOOKS.hero.feathers;
  const arm = (p, r) => {
    const g = [tint(ball, white[0], at([0, 0, 0.26], [0.05, 0.045, 0.31]))];
    plumage(g, [0, 0, 0.26], [0.05, 0.046, 0.32], 420, 0.036, white);
    for (let i = 0; i < 4; i++) g.push(tint(ball, white[i % 3], at([-0.03 + i * 0.02, 0.012 + 0.01 * Math.sin(i), -0.055], [0.014, 0.017, 0.06], [0.35, (i - 1.5) * -0.12, 0])));
    const m = new THREE.Mesh(mergeGeometries(g), SKIN);
    m.position.set(...p); m.rotation.set(...r);
    root.add(m);
    return m;
  };
  arm([0.03, -0.125, 0.12], [0.5, 0.35, 0.2]);
  const left = arm([-0.03, -0.085, -0.2], [0.62, -0.6, -0.3]);
  return { root, eggs, left, muzzle: V(0, 0.01, -0.5) };
}
