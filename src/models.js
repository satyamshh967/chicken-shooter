import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Q, surface } from './quality.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const ball = new THREE.SphereGeometry(1, 16, 11);
// A feather: a curved leaf along +Z, creased down the middle.
const quills = [5, 2, 1].map((n, rough) => {
  const g = new THREE.PlaneGeometry(2, 2, 2, n).rotateX(-Math.PI / 2).toNonIndexed();
  for (let p = g.attributes.position, i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), w = rough > 1 ? 0.55 : Math.sqrt(Math.max(0, 1 - ((z - 0.1) / (z > 0.1 ? 0.9 : 1.6)) ** 2));
    p.setXYZ(i, x * w, -0.35 * Math.abs(x) * w - 0.3 * z * z, z);
  }
  g.computeVertexNormals();
  return g;
});
// How rough the thing being built is: 0 for close up, 1 a few steps away, 2 across the yard. Everything below follows it.
let rough = Q.birds[0][0];
const rougher = new Map(), FEWER = [1, 0.45, 0.16], WIDER = [1, 1.45, 2];
export const rod = new THREE.CylinderGeometry(1, 1, 1, 7);
export const cone = new THREE.ConeGeometry(1, 1, 7);
rougher.set(ball, [new THREE.SphereGeometry(1, 8, 6), new THREE.SphereGeometry(1, 6, 4)]);
rougher.set(rod, [new THREE.CylinderGeometry(1, 1, 1, 4, 1, true), new THREE.CylinderGeometry(1, 1, 1, 3, 1, true)]);
rougher.set(cone, [new THREE.ConeGeometry(1, 1, 4, 1, true), new THREE.ConeGeometry(1, 1, 3, 1, true)]);
export const eggShape = new THREE.SphereGeometry(1, 12, 9);
for (let p = eggShape.attributes.position, i = 0; i < p.count; i++) {
  const y = p.getY(i), k = 0.78 - 0.13 * y;
  p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
}
eggShape.computeVertexNormals();

// Vertex-coloured copy of a geometry, so a whole body part merges into one draw call.
export function tint(geo, color, matrix) {
  geo = rougher.get(geo)?.[rough - 1] ?? geo;
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(matrix);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
export const at = (p, s = [1, 1, 1], r = [0, 0, 0]) => new THREE.Matrix4().compose(
  V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? V(s, s, s) : V(...s));

// Overlapping feathers laid backwards over an ellipsoid.
export function plumage(out, center, radii, count, size, colors, bald = () => false) {
  const quill = quills[rough];
  count = Math.ceil(count * FEWER[rough]); size *= WIDER[rough];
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

// Placement with +Z pointing along `dir`.
export const facing = (p, dir, up = [0, 1, 0]) => {
  const z = V(...dir).normalize(), x = V(...up).cross(z).normalize();
  return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(...p);
};
// A long feather along +Z, flat side up, drooping by `bend` radians. `torn` is the share of barbs that broke off, `shaft` how bright the quill is.
export function plume(color, len, wide, bend = 0.4, torn = 0.2, n = 12, shaft = 1.7) {
  n = Math.max(3, Math.round(n * [1, 0.5, 0.3][rough]));
  const pos = [], col = [], c = new THREE.Color(color), mid = [];
  for (let i = 0, y = 0, z = 0; i <= n; i++) {
    mid.push([y, z]);
    y -= (Math.sin((bend * i) / n) * len) / n;
    z += (Math.cos((bend * i) / n) * len) / n;
  }
  const tri = (shade, points) => { for (const p of points) { pos.push(...p); col.push(c.r * shade, c.g * shade, c.b * shade); } };
  const edge = (i) => wide * Math.sin(Math.PI * (i / n) ** 0.75) ** 0.55;
  for (const s of [-1, 1]) for (let i = Math.round(n * 0.15), gap = 0, left; i < n; i++) { // the vane has one smooth edge, with notches a few barbs wide
    if (gap-- <= 0 && Math.random() < torn / 2.5) { gap = Math.floor(Math.random() * 4); left = 0.1 + Math.random() * 0.4; }
    const k = gap >= 0 ? left : 0.97 + Math.random() * 0.06, a = edge(i) * k, b = edge(i + 1) * k;
    const [y0, z0] = mid[i], [y1, z1] = mid[i + 1], root = [0, y0, z0], tip = [s * b, y1 - b * 0.3, z1 + b * 0.6];
    const barb = [root, [0, y1, z1], tip, root, tip, [s * a, y0 - a * 0.3, z0 + a * 0.6]];
    tri((0.62 + (0.4 * i) / n) * (0.9 + Math.random() * 0.2), s > 0 ? barb : barb.reverse());
  }
  for (let i = 0; i < n - 1; i++) { // the quill
    const [y0, z0] = mid[i], [y1, z1] = mid[i + 1], a = len * 0.014 * (1 - i / n), b = len * 0.014 * (1 - (i + 1) / n), e = len * 0.006;
    tri(shaft, [[-a, y0 + e, z0], [-b, y1 + e, z1], [b, y1 + e, z1], [-a, y0 + e, z0], [b, y1 + e, z1], [a, y0 + e, z0]]);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// A tapering horn along +Z that hooks down: beaks, claws, spurs, flames.
export const horn = (color, len, wide, high = wide, hook = 0.3, sides = 8) => {
  const g = new THREE.ConeGeometry(1, 1, rough ? 4 : sides, [5, 3, 1][rough], rough > 0).rotateX(Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getZ(i) + 0.5, k = 1 + 0.6 * u * (1 - u); p.setXYZ(i, p.getX(i) * wide * k, p.getY(i) * high * k - hook * len * u * u, u * len); }
  g.computeVertexNormals();
  return tint(g, color, at([0, 0, 0]));
};
// A picked bone from a to b, with a double knuckle at each end.
const bone = (out, a, b, r, color = 0xc9b98e) => {
  const p = V(...a), d = V(...b).sub(p), len = d.length(), m = facing(a, d.toArray(), Math.abs(d.x) > Math.abs(d.y) ? [0, 1, 0] : [0, 0, 1]);
  out.push(tint(rod, color, m.clone().multiply(at([0, 0, len / 2], [r, len, r], [Math.PI / 2, 0, 0]))));
  for (const z of [0, len]) for (const x of [-0.75, 0.75]) out.push(tint(knob, color, m.clone().multiply(at([x * r, 0, z], r * 1.35))));
};
const knob = new THREE.SphereGeometry(1, 8, 6);
rougher.set(knob, [new THREE.SphereGeometry(1, 5, 4), new THREE.SphereGeometry(1, 4, 3)]);
// Colours a coloured geometry point by point: fn(point, colour, i) changes the colour.
export function paint(g, fn) {
  const p = new THREE.Vector3(), c = new THREE.Color(), xyz = g.attributes.position.array, rgb = g.attributes.color.array;
  for (let i = 0; i < xyz.length; i += 3) {
    p.set(xyz[i], xyz[i + 1], xyz[i + 2]);
    c.setRGB(rgb[i], rgb[i + 1], rgb[i + 2]);
    fn(p, c, i);
    rgb[i] = c.r; rgb[i + 1] = c.g; rgb[i + 2] = c.b;
  }
  return g;
}
// Light a part gives off without a lamp: fn(point, colour, light, normal) sets the light. SKIN and FLASH both show it.
export function shine(g, fn) {
  const normals = g.attributes.normal.array, a = new Float32Array(normals.length), light = new THREE.Color(), n = new THREE.Vector3();
  paint(g, (p, c, i) => {
    fn(p, c, light.setRGB(0, 0, 0), n.set(normals[i], normals[i + 1], normals[i + 2]));
    a[i] = light.r; a[i + 1] = light.g; a[i + 2] = light.b;
  });
  return g.setAttribute('glow', new THREE.BufferAttribute(a, 3));
}

const ROT = { feathers: [0x6f7a55, 0x525c42, 0x8b8460, 0x5d5148], skin: 0x86605a, beak: 0x9a7a32, comb: 0x7a1f2e, legs: 0x8f8a4a, eye: 0xc8ff3a };
export const LOOKS = {
  hero: { feathers: [0xe4dccd, 0xd6cbb8, 0xebe5da], skin: 0xf0d8c0, beak: 0xffa31a, comb: 0xe0201c, legs: 0xffa31a, eye: 0x120c0a, fat: 1, neck: 1, tail: 1 },
  rotter: { ...ROT, fat: 1, neck: 1, tail: 0.8, bald: 0.45 },
  runner: { ...ROT, feathers: [0x8a5a4a, 0x6b4038, 0xa07a58], fat: 0.7, neck: 1.5, tail: 0.5, bald: 0.85, eye: 0xff8a2a },
  spitter: { ...ROT, feathers: [0x4f6a4a, 0x3d5540, 0x6d8a4a], fat: 1.12, neck: 0.8, tail: 0.6, bald: 0.35, sac: true },
  tank: { ...ROT, feathers: [0x4a4656, 0x38353f, 0x5d5a6a], fat: 1.4, neck: 0.75, tail: 0.7, bald: 0.2, pot: true, eye: 0xff4a2a },
  bucket: { ...ROT, feathers: [0x7a6f86, 0x5d5468, 0x93889c], fat: 1.05, neck: 0.85, tail: 0.8, bald: 0.3, bucket: true, eye: 0xffc62e },
  digger: { ...ROT, feathers: [0x5a3f2c, 0x3f2c20, 0x7a5a3c], fat: 0.95, neck: 1.05, tail: 0.6, bald: 0.4, hat: true, beak: 0x75808a, eye: 0xffe08a },
  broody: { ...ROT, feathers: [0xb08d5a, 0x8f6d42, 0xc9ab7a], fat: 1.5, neck: 0.75, tail: 0.6, bald: 0.15, scarf: true, eye: 0xff8a2a },
  peeper: { ...ROT, feathers: [0xb9b23e, 0x9a9434, 0xd0c95e], fat: 1.05, neck: 0.55, tail: 0.2, bald: 0.25 },
  thief: { ...ROT, feathers: [0x35303c, 0x25212b, 0x4a4354], fat: 0.8, neck: 1.3, tail: 0.9, bald: 0.1, sack: true, eye: 0xffffff },
  twin: { ...ROT, feathers: [0x4f8794, 0x396874, 0x74a5ae, 0x9a5a40], comb: 0xc22038, fat: 1.05, neck: 1.25, tail: 2, bald: 0.25, crown: true, eye: 0xff3a1a },
  boss: { ...ROT, feathers: [0x3b2438, 0x55233a, 0x2a2030, 0x6b3a2a], comb: 0xb01528, fat: 1.15, neck: 1.15, tail: 2, bald: 0.3, crown: true, sac: true, eye: 0xff3a1a },
  stinker: { ...ROT, feathers: [0x6b5c49, 0x4d443a, 0x877a68], skin: 0xdcb48a, comb: 0x9a4048, eye: 0xffe9a0, glare: 0.95, make: stinkerParts, headAt: [0, 0.93, 0.34], wingAt: [0.57, 0.72, 0.02], legAt: [0.2, 0.44, 0.03], headY: 0.17, hip: 0.55 },
  rotgut: { ...ROT, feathers: [0x2a3038, 0x213a42, 0x2d2e33, 0x38293f, 0x463c32], skin: 0x4a2a2c, beak: 0xb59a5a, comb: 0x7d1420, legs: 0x5d5a40, eye: 0xff5a14, glare: 3, make: rotgutParts, headAt: [0, 1.36, 0.34], wingAt: [0.33, 1.2, 0.12], legAt: [0.17, 0.8, -0.04], headY: 0.42 },
};

export const SKIN = surface({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
export const FLASH = surface({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, emissive: 0xfff0c0, emissiveIntensity: 0.3 });
// A vertex may carry its own light, from shine(). Geometry without any reads as zero.
SKIN.onBeforeCompile = FLASH.onBeforeCompile = (s) => {
  s.vertexShader = 'attribute vec3 glow; varying vec3 vGlow;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
  s.fragmentShader = 'varying vec3 vGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow;');
};
// Wet skin: glossy, and the light its vertices carry throbs with `beat`. One material per bird, so each has its own pulse.
function wet() {
  const m = surface({ vertexColors: true, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide, shadowSide: THREE.BackSide }); // shadows from the far side, or the tight skin shades itself in steps
  m.beat = { value: 1 };
  m.onBeforeCompile = (s) => {
    SKIN.onBeforeCompile(s);
    s.uniforms.beat = m.beat;
    s.fragmentShader = 'uniform float beat;\n' + s.fragmentShader.replace('+= vGlow', '+= vGlow * beat');
  };
  return m;
}
const glow = {};
const glowMaterial = (hex, power) => (glow[hex + power] ??= new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(hex).multiplyScalar(power) }));

const cache = {}, sore = {};
function parts(type, how) {
  if (cache[type + how]) return cache[type + how];
  const usual = rough;
  rough = how;
  try { return (cache[type + how] = build(type)); } finally { rough = usual; }
}
function build(type) {
  const o = LOOKS[type], rotten = type !== 'hero', f = o.fat;
  if (o.make) return o.make(o);
  const body = [], head = [], eyes = [], wing = [], leg = [], sac = [];
  const c = [0, 0.88, 0], rad = [0.4 * f, 0.42 * (0.5 + f / 2), 0.55 * (0.7 + f * 0.3)];

  const patches = (sore[type] ??= Array.from({ length: 4 }, () => new THREE.Vector3().randomDirection())); // in the same places from near and far
  const bald = (n) => rotten && patches.some((p) => p.dot(n) > 1 - o.bald * 0.28);
  const n0 = new THREE.Vector3(), down = new THREE.Color(o.feathers[0]).multiplyScalar(0.8); // from afar, colour stands in for the feathers that are left out
  body.push(rough < 2 ? tint(ball, o.skin, at(c, rad)) : paint(tint(ball, o.skin, at(c, rad)), (p, col) => { if (!bald(n0.set((p.x - c[0]) / rad[0], (p.y - c[1]) / rad[1], (p.z - c[2]) / rad[2]))) col.copy(down); }));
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
  if (!o.pot && !o.bucket && !o.hat && !o.scarf) for (let i = 0; i < 4; i++)
    head.push(tint(ball, o.comb, at([rotten ? i * 0.012 : 0, y + 0.19 + (i === 1 ? 0.04 : 0) * big, z + 0.1 - i * 0.075], [0.026, (0.07 + (i === 1 ? 0.03 : 0)) * big, 0.05 * big], [-0.3 * i + 0.2, 0, rotten ? 0.3 : 0])));
  if (o.pot) {
    head.push(tint(new THREE.CylinderGeometry(0.21, 0.23, 0.2, 14), 0x8d949c, at([0, y + 0.16, z - 0.01])), tint(rod, 0x3a3d42, at([0.34, y + 0.2, z - 0.05], [0.022, 0.26, 0.022], [0, 0, Math.PI / 2])));
    head.push(tint(new THREE.TorusGeometry(0.23, 0.02, 6, 16), 0xb4bcc4, at([0, y + 0.07, z - 0.01], 1, [Math.PI / 2, 0, 0])));
  }
  if (o.bucket) { // upside down over its whole head, with two holes to look through
    head.push(tint(new THREE.CylinderGeometry(0.2, 0.27, 0.42, 16), 0x9aa6ad, at([0, y + 0.1, z])), tint(new THREE.CylinderGeometry(0.238, 0.25, 0.07, 16), 0xb3261e, at([0, y + 0.02, z])), tint(new THREE.TorusGeometry(0.27, 0.018, 6, 18), 0xd4dde2, at([0, y - 0.11, z], 1, [Math.PI / 2, 0, 0])), tint(new THREE.TorusGeometry(0.26, 0.012, 5, 16, Math.PI), 0x5a6268, at([0, y - 0.09, z], [1, 0.9, 1], [-2.1, 0, 0])));
    for (const s of [-1, 1]) head.push(tint(ball, 0x14100e, at([s * 0.095, y + 0.13, z + 0.205], [0.058, 0.07, 0.03])));
  }
  if (o.hat) head.push(tint(new THREE.SphereGeometry(0.215, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0xe0a020, at([0, y + 0.06, z - 0.01], [1, 0.95, 1.08])), tint(new THREE.CylinderGeometry(0.25, 0.255, 0.022, 16), 0xb87c14, at([0, y + 0.065, z + 0.02])), tint(rod, 0x4a4e54, at([0, y + 0.17, z + 0.2], [0.05, 0.07, 0.05], [Math.PI / 2, 0, 0])));
  if (o.scarf) head.push(tint(ball, 0xb3261e, at([0, y + 0.05, z - 0.045], [0.215, 0.215, 0.2])), tint(cone, 0xb3261e, at([0, y - 0.12, z - 0.24], [0.13, 0.22, 0.05], [2.5, 0, 0])), ...[[0.1, 0.2, 0.05], [-0.09, 0.22, 0.03], [0, 0.255, -0.06], [0.17, 0.1, -0.06], [-0.17, 0.11, -0.07]].map(([a, b, c]) => tint(ball, 0xf8e9c8, at([a, y + b, z + c], 0.024))));
  if (o.sack) { // a black mask, and what it took from you on its back
    head.push(tint(new THREE.CylinderGeometry(0.187, 0.187, 0.085, 14, 1, true), 0x0c0a10, at([0, y + 0.05, z], [1, 1, 1.05])));
    body.push(tint(ball, 0xc9a76a, at([0, 1.24, -0.42], [0.34, 0.36, 0.33])), tint(cone, 0xb08f55, at([0, 1.62, -0.36], [0.13, 0.22, 0.13], [Math.PI, 0, 0])), tint(new THREE.TorusGeometry(0.075, 0.022, 6, 12), 0x7a2018, at([0, 1.54, -0.37], 1, [Math.PI / 2, 0, 0])), ...[[-0.1, 1.66, -0.3], [0.08, 1.68, -0.36], [0, 1.7, -0.44]].map((p) => tint(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12), 0xffc030, at(p, 1, [0.9, 0, p[0] * 5]))));
  }
  if (o.crown) for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    head.push(tint(cone, 0xe0a92e, at([Math.sin(a) * 0.15, y + 0.2, z - 0.02 + Math.cos(a) * 0.15], [0.05, 0.17, 0.025], [0, a, 0])));
  }
  for (const s of [-1, 1]) {
    const r = rotten && s < 0 ? 0.062 : 0.045;
    if (o.bucket) { eyes.push(tint(ball, 0xffffff, at([s * 0.095, y + 0.13, z + 0.225], [0.026, 0.034, 0.02]))); continue; }
    if (o.hat && s > 0) eyes.push(tint(ball, 0xffffff, at([0, y + 0.17, z + 0.235], [0.045, 0.045, 0.02]))); // the lamp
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

  return Object.fromEntries(Object.entries({ body, head, eyes, wing, leg, sac }).filter(([, g]) => g.length).map(([k, g]) => [k, mergeGeometries(g)]));
}

// A gas bag: skin blown up tight, a few feathers standing apart on it, patched and corked. Built around the hips.
function stinkerParts(o) {
  const body = [], head = [], eyes = [], wing = [], leg = [], skin = [], hue = new THREE.Color(), n = new THREE.Vector3();
  const { clamp, smoothstep } = THREE.MathUtils, any = () => new THREE.Vector3().randomDirection();
  const boils = [[-0.42, 0.0, 0.9, 0.13], [0.5, -0.32, 0.8, 0.11], [0.05, -0.42, 0.9, 0.07], [0.66, 0.2, 0.72, 0.08], [-0.76, -0.32, 0.57, 0.085], [-0.66, 0.42, 0.62, 0.055], [0.12, 0.06, 0.99, 0.05], [-0.18, -0.24, 0.95, 0.04],
    [0.95, -0.12, -0.25, 0.12], [-0.95, 0.12, -0.3, 0.11], [0.5, 0.5, -0.7, 0.09], [-0.5, 0.25, -0.83, 0.13], [0.35, -0.35, -0.87, 0.1], [-0.5, 0.75, -0.4, 0.07], [0.45, 0.85, -0.25, 0.06]]
    .map(([x, y, z, r]) => ({ n: V(x, y, z).normalize(), r }));
  // The skin in direction n: a lumpy balloon, and its colour there, sore around every boil.
  const on = (n, up = 0) => {
    const k = 1 + 0.045 * Math.sin(n.x * 4 + 1) * Math.sin(n.y * 5 + n.z * 3) + up;
    return V(n.x * 0.66 * k, 0.45 + n.y * 0.62 * k, n.z * 0.7 * k);
  };
  const tone = (n, c) => {
    const blot = Math.sin(n.x * 8 + n.y * 3) * Math.sin(n.z * 7 - n.y * 5) + 0.5 * Math.sin(n.x * 19) * Math.sin(n.y * 17 + n.z * 12);
    c.set(o.skin).lerp(hue.set(0x8d4f66), clamp(blot * 0.9 - 0.15, 0, 0.7)).lerp(hue.set(0xa3a35a), clamp(-blot * 0.8 - 0.1, 0, 0.6));
    for (const b of boils) { const d = (n.distanceTo(b.n) * 0.64) / b.r; if (d < 2.8) c.lerp(hue.set(0xa8322c), 0.82 * smoothstep(-d, -1.8, -0.8) + 0.12 * smoothstep(-d, -2.8, -1.8)); }
    return c.multiplyScalar(0.62 + 0.38 * smoothstep(n.y, -0.95, 0.3));
  };
  const halo = (n, light) => { for (const b of boils) { const k = 1 - (n.distanceTo(b.n) * 0.64) / b.r / 2.8; if (k > 0) light.add(hue.setRGB(0.2, 0.2, 0.02).multiplyScalar(k * k)); } };
  // Shapes, colours and lights a grid of points by hand: fn(i, n, colour, light) returns where point i goes. From `rim` on it slopes like the skin.
  const grow = (g, fn, rim = Infinity) => {
    const { position: p } = g.attributes, c = new THREE.Color(), light = new THREE.Color(), cs = new Float32Array(p.count * 3), ls = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { p.setXYZ(i, ...fn(i, n.fromBufferAttribute(p, i), c, light.setRGB(0, 0, 0))); c.toArray(cs, i * 3); light.toArray(ls, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3)).setAttribute('glow', new THREE.BufferAttribute(ls, 3)).deleteAttribute('uv').computeVertexNormals();
    for (let i = rim; i < p.count; i++) g.attributes.normal.setXYZ(i, ...n.set(p.getX(i) / 0.4356, (p.getY(i) - 0.45) / 0.3844, p.getZ(i) / 0.49).normalize());
    return g.toNonIndexed();
  };
  skin.push(grow(new THREE.SphereGeometry(1, 48 >> rough, 32 >> rough), (i, n, c, light) => { tone(n, c); halo(n, light); return on(n); }));
  if (rough < 2) boils.forEach((b, j) => { // a crooked mound of sore skin that ends in a glowing head
    const lay = facing([0, 0, 0], b.n, [0.1, 1, 0.2]), side = V(1, 0, 0).applyMatrix4(lay), up = V(0, 1, 0).applyMatrix4(lay);
    skin.push(grow(new THREE.SphereGeometry(1, 32, 9, 0, Math.PI * 2, 0, Math.PI / 2), (i, q, c, light) => {
      const row = Math.floor(i / 33), t = [0, 0.16, 0.3, 0.4, 0.45, 0.475, 0.5, 0.62, 0.8, 1][row], a = Math.atan2(q.z, q.x), top = row < 6;
      const w = t * 1.75 * b.r * (1 + 0.13 * Math.sin(a * 2 + j * 2) + 0.04 * Math.sin(a * 3 + j)), m = b.n.clone().addScaledVector(side, (Math.cos(a) * w) / 0.64).addScaledVector(up, (-Math.sin(a) * w) / 0.64).normalize();
      tone(m, c); halo(m, light);
      if (row === 5) light.copy(c.set(0x8a6a1c)).multiplyScalar(0.3); // where the head breaks through
      else if (top) light.copy(c.set(0xa8b012).lerp(hue.set(0xf0ec60), 1 - t / 0.46)).multiplyScalar(0.55 + 0.45 * (1 - t / 0.46)); else c.lerp(hue.set(0x741c1c), 0.55 * smoothstep(-t, -0.8, -0.49));
      return on(m).addScaledVector(b.n, b.r * (top ? 0.58 + 0.42 * Math.sqrt(1 - (t / 0.48) ** 2) : 0.6 * (1 - smoothstep(t, 0.4, 1)) ** 1.3) - 0.002); // the head sits on the mound like a bead
    }, 33 * 9));
  });
  const vein = (q, way, steps, r) => { // wanders, and forks halfway
    const path = [];
    for (let k = 0; k < steps; k++) {
      path.push(on(q, 0.001));
      if (r > 0.005 && k === 3) vein(q.clone(), way.clone().addScaledVector(any(), 1.5), 5, 0.0042);
      q.addScaledVector(way.addScaledVector(any(), 1.1).projectOnPlane(q).normalize(), 0.09 + 0.05 * Math.random()).normalize();
    }
    skin.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), steps * 2, r, 4), 0x73507e, at([0, 0, 0])));
  };
  if (!rough) for (let i = 0; i < 11; i++) vein(any(), any(), 9, 0.0062);
  const sack = V(0.3, 0.42, 0.86).normalize(), free = (n, r) => n.distanceTo(sack) > 0.36 && boils.every((b) => n.distanceTo(b.n) * 0.64 > b.r * 1.3 + r);
  for (let i = 0; i < 120; i++) { // each feather stands in its own goose pimple
    const y = 1 - (2 * (i + 0.5)) / 120, a = i * 2.39996, q = Math.sqrt(1 - y * y), m = V(q * Math.cos(a), y, q * Math.sin(a)).addScaledVector(any(), 0.08).normalize();
    if (!free(m, 0.01) || (m.z > 0.5 && Math.random() < 0.45)) continue;
    const dir = V(0, -0.6, -1).projectOnPlane(m).normalize().addScaledVector(m, 0.75).addScaledVector(any(), 0.3);
    skin.push(tint(cone, 0xc08a72, facing(on(m), m, [0.1, 1, 0.2]).multiply(at([0, 0, 0.008], [0.028, 0.036, 0.028], [Math.PI / 2, 0, 0]))));
    body.push(plume(o.feathers[i % 3], 0.17 + Math.random() * 0.1, 0.026, 0.9, 0.3, 16, 0.6).applyMatrix4(facing(on(m), dir, m)));
  }
  // A square of feed sack, sewn on where it leaked
  const patch = new THREE.PlaneGeometry(2, 2, 14, 14), pp = patch.attributes.position, spot = (u, v, up) => on(V(sack.x + u * 0.19 + v * 0.03, sack.y + v * 0.17, sack.z - v * 0.09).normalize(), up);
  for (let i = 0; i < pp.count; i++) pp.setXYZ(i, ...spot(pp.getX(i) * (1 + 0.06 * Math.sin(i * 7)), pp.getY(i) * (1 + 0.06 * Math.sin(i * 5)), 0.014));
  patch.computeVertexNormals();
  body.push(paint(tint(patch, 0x9c7a48, at([0, 0, 0])), (q, c, i) => { const cell = Math.floor(i / 18); c.multiplyScalar((cell + Math.floor(cell / 14)) % 2 ? 0.8 : 1.05); })); // woven: i / 18 counts the squares
  for (let i = 0; i < 16; i++) {
    const e = Math.floor(i / 4), k = ((i % 4) + 0.5) / 2 - 1, [u, v] = [[k, 1], [1, k], [k, -1], [-1, k]][e], out = e % 2 ? [u * 0.22, 0] : [0, v * 0.22];
    const thread = new THREE.CatmullRomCurve3([[-1, 0], [-0.7, 0.02], [0.6, 0.012], [1, -0.008]].map(([k, up]) => spot(u + k * out[0], v + k * out[1], up)));
    body.push(tint(new THREE.TubeGeometry(thread, 6, 0.0055, 5), 0x2a1c14, at([0, 0, 0])));
  }
  // The cork, and what is left of the tail
  skin.push(tint(new THREE.TorusGeometry(0.095, 0.035, 7, 16), 0x9c4f58, at([0, 0.47, -0.685], [1, 1, 0.9])));
  body.push(paint(tint(new THREE.CylinderGeometry(0.1, 0.075, 0.17, 14, 3), 0xc79a62, at([0, 0.475, -0.77], 1, [-Math.PI / 2 + 0.12, 0, 0])), (q, c) => c.multiplyScalar(0.72 + 0.4 * Math.abs(Math.sin(q.x * 90) * Math.sin(q.y * 80 + q.z * 60)))));
  for (let i = 0; i < 5; i++) body.push(plume(o.feathers[i % 3], 0.42 + 0.1 * Math.sin(i * 4), 0.05, 1.1, 0.3, 24, 0.6).applyMatrix4(facing([(i - 2) * 0.06, 0.8, -0.55], [(i - 2) * 0.3, 1, -0.45], [0, 0.5, 1])));

  // Head: a small one, holding its breath, and blue in the face from it.
  const h = V(0, 0.17, 0.11), face = new THREE.SphereGeometry(1, 28, 18), fp = face.attributes.position, cheek = [V(-0.88, -0.3, 0.38).normalize(), V(0.88, -0.3, 0.38).normalize()];
  const puff = (n) => Math.max(...cheek.map((c) => Math.exp(-((n.distanceTo(c) / 0.6) ** 2))));
  for (let i = 0; i < fp.count; i++) { n.fromBufferAttribute(fp, i); fp.setXYZ(i, ...n.multiplyScalar(0.1 + 0.095 * puff(n)).add(h)); }
  face.computeVertexNormals();
  head.push(paint(tint(face, 0x6d5a88, at([0, 0, 0])), (q, c) => c.lerp(hue.set(0xc9a0a8), smoothstep(puff(n.copy(q).sub(h).normalize()), 0.3, 0.95))), tint(ball, 0x4a3c5c, at([0, 0.03, 0.02], [0.13, 0.1, 0.12])));
  const { y, z } = h;
  for (const s of [-1, 1]) { // one eye bulges more, and both lids have given up
    const r = s < 0 ? 0.056 : 0.044, e = [s * 0.056, y + 0.075, z + 0.055];
    eyes.push(tint(ball, 0xffffff, at(e, r)));
    head.push(tint(ball, 0x0a0402, at([e[0] + 0.004, e[1] - 0.008, e[2] + r * 0.9], [r * 0.44, r * 0.44, r * 0.14])));
    head.push(tint(new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x5b4a78, at(e, r * 1.12, [0.32, 0, -s * 0.28])));
  }
  head.push(tint(cone, 0xc98f2c, at([0, y - 0.005, z + 0.17], [0.055, 0.15, 0.036], [Math.PI / 2 + 0.2, 0, 0])), tint(cone, 0x7d5a20, at([0, y - 0.042, z + 0.155], [0.05, 0.12, 0.03], [Math.PI / 2 - 0.12, 0, 0])));
  for (let i = 0; i < 3; i++) head.push(tint(ball, o.comb, at([0.025 + i * 0.024, y + 0.115 - i * 0.008, z - i * 0.045], [0.02, 0.06, 0.036], [0, 0, -0.9])));
  for (let i = 0; i < 60; i++) { // a ruff where the neck should be, its lower row hanging over the skin, and a few hairs
    const a = i * 0.246, top = i > 51, low = i > 25, dir = top ? any().add(V(0, 1.6, -0.6)) : V(Math.sin(a), low ? 0.1 + 0.3 * Math.random() : 0.7 + 0.5 * Math.random(), Math.cos(a) * 0.9);
    head.push(plume(o.feathers[i % 3], top ? 0.09 : 0.15, top ? 0.012 : 0.03, low ? 1.3 : 1.7, 0.3, top ? 6 : 12, 0.6).applyMatrix4(facing(top ? [0, y + 0.07, z - 0.05] : [Math.sin(a) * 0.12, low ? 0.02 : 0.045, 0.02 + Math.cos(a) * 0.11], dir, top ? [0, 0, 1] : [0, 1, 0])));
  }

  // Wings: too short to reach round the bag, so they stick out.
  wing.push(tint(ball, o.feathers[1], at([0, -0.12, 0], [0.04, 0.15, 0.1])));
  plumage(wing, [0, -0.12, 0], [0.045, 0.15, 0.1], 40, 0.09, o.feathers);
  for (let i = 0; i < 5; i++) wing.push(plume(o.feathers[i % 3], 0.26, 0.03, 0.3, 0.3, 16, 0.6).applyMatrix4(facing([0.01, -0.2, 0.03 - i * 0.03], [0, -1, 0.25 - i * 0.28], [1, 0, 0])));
  for (const g of wing) g.applyMatrix4(at([0, 0, 0], 1, [0, 0, 1]));

  leg.push(tint(ball, o.skin, at([0, -0.03, 0], [0.085, 0.1, 0.085])), tint(rod, o.legs, at([0, -0.22, 0.01], [0.026, 0.38, 0.026])));
  for (const a of [-0.55, 0, 0.55, Math.PI]) leg.push(tint(cone, o.legs, at([Math.sin(a) * 0.1, -0.425, Math.cos(a) * 0.1 + 0.02], [0.028, 0.22, 0.024], [Math.PI / 2, 0, -a])));

  for (const g of skin) if (!g.attributes.glow) g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  return Object.fromEntries(Object.entries({ body, head, eyes, wing, leg, wet: skin }).map(([k, g]) => [k, mergeGeometries(g)]));
}

// What the rot left of a prize cockerel: feathers on its right, bones on its left, and its last meal still glowing in between.
function rotgutParts(o) {
  const body = [], head = [], eyes = [], wing = [], wingR = [], leg = [], legR = [], guts = [];
  const { smoothstep } = THREE.MathUtils, BONE = 0xc9b98e, hue = new THREE.Color(), any = () => new THREE.Vector3().randomDirection(), pick = (i) => o.feathers[i % o.feathers.length], straw = [0x6b5426, 0x46371f, 0x7d6a3a, 0x22292a];
  const lay = (out, g, p, dir, up) => out.push(g.applyMatrix4(facing(p, dir, up)));
  const tube = (out, points, r, color, n = 14, sides = 6) => out.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), n, r, sides), color, at([0, 0, 0])));

  // The trunk is built lying flat (z along the spine), then reared up.
  const trunk = [], rear = at([0, 0.98, 0.02], 1, [-0.5, 0, 0]), R = [0.35, 0.34, 0.54], wide = (z) => Math.sqrt(1 - (z / 0.54) ** 2);
  trunk.push(tint(new THREE.SphereGeometry(1, 20, 14, Math.PI * 1.5, Math.PI), 0x3a1f22, at([0, 0, 0], R)));
  plumage(trunk, [0, 0, 0], [R[0] + 0.01, R[1] + 0.01, R[2] + 0.01], 560, 0.125, o.feathers, (n) => n.x > -0.02 + 0.1 * Math.sin(n.z * 14) * Math.sin(n.y * 11));
  for (let i = 0; i < 11; i++) { // spine
    const z = -0.5 + i * 0.095, y = 0.33 * wide(z * 0.8);
    trunk.push(tint(knob, BONE, at([0.01, y, z], [0.05, 0.045, 0.043])));
    lay(trunk, horn(BONE, 0.13 - 0.004 * i, 0.017, 0.03, 0.1, 5), [0.01, y + 0.01, z], [0, 1, -0.55], [0, 0, 1]);
  }
  for (let i = 0; i < 7; i++) { // ribs: one snapped, one gone below the joint
    const z = -0.3 + i * 0.112, w = wide(z), end = [-1.35, -1.3, -0.35, -1.3, -1.3, 0.1, -1.3][i], pts = [];
    for (let a = 1.5; a > end; a -= 0.24) pts.push([0.35 * w * Math.cos(a) * (i === 2 && a < 0.2 ? 1.2 : 1), 0.335 * w * Math.sin(a), z - 0.07 * Math.cos(a)]);
    tube(trunk, pts, 0.021, BONE, 16, 6);
    trunk.push(tint(knob, BONE, at(pts.at(-1), 0.03)));
  }
  trunk.push(tint(ball, BONE, at([0, -0.33, 0.1], [0.022, 0.07, 0.34], [-0.12, 0, 0])), tint(ball, BONE, at([0, -0.24, 0.36], [0.05, 0.05, 0.1], [-0.9, 0, 0]))); // keel
  tube(trunk, [[0.33, 0.145, 0.193], [0.27, 0.13, 0.34], [0.16, 0.0, 0.49], [0, -0.17, 0.52], [-0.17, 0.0, 0.5], [-0.24, 0.16, 0.4]], 0.02, BONE, 20); // wishbone, from one shoulder joint to the other
  trunk.push(tint(ball, BONE, at([0.12, 0.2, -0.4], [0.05, 0.13, 0.2], [0.35, 0, -0.5]))); // hip
  // Where the skin tore: a ragged lip, curled back over the feathers
  const lip = new THREE.PlaneGeometry(1, 1, 90, 3), lp = lip.attributes.position, jag = Array.from({ length: 90 }, () => 0.25 + Math.random() ** 2);
  for (let i = 0; i < lp.count; i++) { const k = i % 91, v = Math.floor(i / 91) / 3, a = (k / 90) * Math.PI * 2, u = v * jag[k % 90], r = 0.95 + 0.27 * Math.sin(Math.min(1, v * 1.6) * 2) * (0.6 + 0.4 * u); lp.setXYZ(i, 0.04 + 0.02 * Math.sin(a * 5) - 0.12 * u, Math.sin(a) * 0.335 * r, Math.cos(a) * 0.53 * r); }
  lip.computeVertexNormals();
  trunk.push(paint(tint(lip, 0x9a3a34, at([0, 0, 0])), (p, c) => c.lerp(hue.set(0x5a2a26), smoothstep(-p.x, -0.03, 0.05))));
  for (const g of trunk) body.push(g.applyMatrix4(rear));

  // Tail: long, broken sickles, spread so wide that they frame the bird from the front
  for (let i = 0; i < 36; i++) {
    const a = ((i % 18) - 8.5) * 0.165 + 0.06 * Math.sin(i * 9), back = i > 17, len = (back ? 1.1 : 1.75) * (0.75 + 0.35 * Math.random()) * (0.75 + 0.25 * Math.cos(a));
    lay(body, plume(pick(i), len, back ? 0.115 : 0.085, (back ? 1.3 : 0.9) + Math.random() * 0.8, i % 7 === 3 ? 0.92 : 0.28, back ? 22 : 40, 1.15), [Math.sin(a) * 0.12, 0.95 + 0.06 * Math.cos(a), -0.42], [Math.sin(a) * 1.35, Math.cos(a) * (back ? 0.7 : 1.5) + 0.15, back ? -0.9 : -0.2], [0, 0.3, 1]);
  }
  for (let i = 0; i < 24; i++) lay(body, plume(straw[i % 4], 0.36 + 0.16 * Math.random(), 0.042, 0.8, 0.3, 10), [-0.04 - 0.28 * Math.random(), 1.24 - 0.22 * Math.random(), -0.05 - 0.35 * Math.random()], [-0.4, -0.5, -0.9], [-0.5, 1, 0]);

  // First prize, some years ago
  const pin = [-0.17, 1.02, 0.5], face = V(-0.35, 0.05, 1).normalize(), show = facing(pin, face).scale(V(1.25, 1.25, 1.25));
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; body.push(tint(new THREE.CircleGeometry(1, 3), i % 2 ? 0x2f5fae : 0x234a8c, show.clone().multiply(at([Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.03 + (i % 2) * 0.004], [0.035, 0.03, 0.03], [0, i % 2 ? 0.35 : -0.35, a])))); }
  body.push(tint(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 18), 0xe9dfc4, show.clone().multiply(at([0, 0, 0.045], 1, [Math.PI / 2, 0, 0]))));
  for (const [x, y, w, h, r] of [[0.004, 0, 0.012, 0.06, 0], [-0.008, 0.02, 0.01, 0.026, -0.7], [0.004, -0.03, 0.034, 0.01, 0]]) body.push(tint(new THREE.BoxGeometry(w, h, 0.006), 0x8a1c1c, show.clone().multiply(at([x, y, 0.057], 1, [0, 0, r]))));
  for (const x of [-0.025, 0.028]) body.push(tint(new THREE.PlaneGeometry(0.045, 0.2, 1, 3), x < 0 ? 0x2f5fae : 0x234a8c, show.clone().multiply(at([x, -0.15, 0.02], 1, [0.15, x * 9, x * 5]))));

  // Guts, behind the ribs and out through the gap. The heart is what glows; the rest only lets it through.
  const way = [], core = V(0.05, 0.02, 0.1);
  for (let i = 0; i < 40; i++) { const a = i * 0.55; way.push([0.07 + 0.14 * Math.sin(a * 1.7 + 1), -0.13 + 0.11 * Math.sin(a * 2.3), 0.0 + 0.27 * Math.sin(a * 0.93)]); }
  way.push([0.17, -0.26, -0.12], [0.24, -0.42, -0.1], [0.22, -0.55, 0.01], [0.16, -0.47, 0.11], [0.15, -0.3, 0.13]);
  const path = new THREE.CatmullRomCurve3(way.map((p) => V(...p))), gut = new THREE.TubeGeometry(path, 260, 0.034, 7), gp = gut.attributes.position, mid = new THREE.Vector3(), q = new THREE.Vector3(), knot = (j) => 0.5 + 0.5 * Math.sin(j * 0.9);
  for (let i = 0; i < gp.count; i++) { const j = Math.floor(i / 8); path.getPointAt(Math.min(1, j / 260), mid); q.fromBufferAttribute(gp, i).sub(mid).multiplyScalar(0.8 + 0.5 * knot(j)).add(mid); gp.setXYZ(i, q.x, q.y, q.z); }
  gut.computeVertexNormals();
  const heart = tint(ball, 0xf4ffb0, at(core, [0.1, 0.12, 0.11])), wall = tint(new THREE.SphereGeometry(1, 16, 12, Math.PI * 1.5, Math.PI), 0x1f3a12, at([0.005, 0, 0], [0.315, 0.305, 0.49]));
  guts.push(paint(tint(gut, 0, at([0, 0, 0])), (p, c) => c.set(0xa8685c).lerp(hue.set(0x6d7a34), 0.5 + 0.5 * Math.sin(p.x * 40 + p.z * 25))), heart, wall);
  for (let i = 0; i < 6; i++) { const z = -0.28 + i * 0.12, w = wide(z); tube(guts, [1.4, 0.7, 0, -0.7, -1.3].map((a) => [-0.3 * w * Math.cos(a), 0.29 * w * Math.sin(a), z - 0.06 * Math.cos(a)]), 0.017, 0xb8ad7c, 12, 5); } // the far ribs, from inside
  const wetGuts = shine(mergeGeometries(guts), (p, c, light, n) => {
    const d = p.distanceTo(core), k = Math.max(0, 1 - d / 0.5);
    if (d < 0.125) light.setRGB(0.5, 1.5, 0.2);
    else light.setRGB(0.1 + 0.45 * c.r, 0.75 + c.g, 0.08 + 0.2 * c.b).multiplyScalar(0.05 + 1.35 * k * k * (0.35 + 0.65 * Math.abs(q.copy(core).sub(p).dot(n)) / d));
  }).applyMatrix4(rear);

  // Neck and head. The skull hangs forward like a vulture's.
  const neck = [[0, -0.04, -0.02], [0, 0.07, 0.03], [0, 0.17, 0.03], [0, 0.26, 0.0], [0, 0.34, 0.02], [0, 0.4, 0.09]], h = [0, 0.42, 0.2], [, y, z] = h;
  neck.forEach((p, i) => { head.push(tint(knob, BONE, at(p, [0.062, 0.05, 0.062]))); lay(head, horn(BONE, 0.1, 0.018, 0.028, 0.2, 5), p, [0, 0.35, -1], [0, 1, 0]); if (i) tube(head, [neck[i - 1], p], 0.036, 0x8d7f5c, 1, 6); });
  for (let i = 0; i < 40; i++) { // hackles down the right side and the back
    const k = Math.random(), a = -0.35 - Math.random() * 2.5, p = [Math.sin(a) * 0.07, 0.02 + k * 0.4, -0.02 + Math.cos(a) * 0.06 + k * 0.1];
    lay(head, plume(straw[i % 4], 0.24 + 0.18 * Math.random(), 0.036, 1.1, 0.25, 9), p, [Math.sin(a) * 0.9, -0.35, Math.cos(a) * 0.9 - 0.2], [0, 1, 0]);
  }
  head.push(tint(ball, BONE, at(h, [0.145, 0.15, 0.185])), tint(new THREE.SphereGeometry(1, 16, 12, Math.PI * 1.5, Math.PI), o.skin, at(h, [0.158, 0.162, 0.196])));
  plumage(head, h, [0.155, 0.16, 0.192], 130, 0.06, o.feathers, (n) => n.x > -0.12 || n.z > 0.5);
  lay(head, horn(o.beak, 0.36, 0.085, 0.075, 0.28, 10), [0, y - 0.015, z + 0.13], [0, -0.06, 1]);
  lay(head, horn(0x8d7440, 0.27, 0.06, 0.035, -0.1, 8), [0.012, y - 0.085, z + 0.1], [0.12, -0.62, 1]); // the jaw hangs
  for (let i = 0; i < 13; i++) { const s = i % 2 ? 1 : -1, k = 0.03 + Math.floor(i / 2) * 0.036; if (i !== 5) lay(head, horn(0xe2d6b0, 0.022 + 0.022 * Math.random(), 0.01, 0.01, 0, 5), [s * (0.074 - k * 0.17), y - 0.04 - k * k * 0.9, z + 0.14 + k], [s * 0.5 * (Math.random() - 0.3), -1, 0.7 * (Math.random() - 0.4)], [0, 0, 1]); } // hen's teeth
  // Left: an empty socket. Right: an eye on fire.
  const out = [0.72, 0.1, 0.7], sock = [0.088, y + 0.035, z + 0.1];
  head.push(tint(ball, 0x060403, facing(sock, out).scale(V(0.066, 0.07, 0.052))), tint(new THREE.TorusGeometry(0.07, 0.019, 6, 16), 0xe6dab8, facing(sock, out).multiply(at([0, 0, 0.012], [1, 1.06, 1]))));
  tube(head, [[0.1, y - 0.04, z + 0.13], [0.14, y - 0.06, z + 0.02], [0.09, y - 0.02, z - 0.13]], 0.014, BONE, 8, 5);
  const e = [-0.1, y + 0.04, z + 0.115];
  eyes.push(paint(tint(ball, 0, at(e, [0.058, 0.062, 0.05])), (p, c) => c.setRGB(1, 3.4, 5)));
  for (let i = 0; i < 9; i++) { const g = horn(0, 0.12 + 0.17 * Math.random(), 0.026, 0.02, -0.4, 6); lay(eyes, paint(g, (p, c) => c.setRGB(1, 2.8, 3).lerp(hue.setRGB(0.32, 0.1, 0), smoothstep(p.z, 0.0, 0.17))), [e[0] - 0.02 + 0.01 * (i - 4), e[1] + 0.02, e[2] - 0.015], [-0.45 + 0.17 * (i - 4), 1, -0.6 + 0.35 * Math.sin(i * 4)], [0, 1, 1]); }
  head.push(tint(ball, 0x0a0402, at([e[0] - 0.006, e[1], e[2] + 0.045], [0.014, 0.036, 0.014])), tint(ball, 0x1c1210, at([-0.095, y + 0.1, z + 0.14], [0.1, 0.026, 0.045], [0, -0.5, -0.5])));
  for (let i = 0; i < 5; i++) lay(head, horn(o.comb, 0.2 - 0.02 * Math.abs(i - 1) - (i === 3 ? 0.09 : 0), 0.022, 0.05, 0.25, 6), [-0.02, y + 0.12 - i * 0.012, z + 0.1 - i * 0.06], [-0.25, 1, -0.3 * i + 0.2], [0, 0, 1]);
  head.push(tint(ball, o.comb, at([-0.045, y - 0.2, z + 0.1], [0.026, 0.12, 0.035], [0.1, 0, 0.1])));
  // The crown has been stepped on
  const crown = [], gold = (g) => paint(g, (p, c) => c.lerp(hue.set(0x4f6a52), 0.5 * Math.max(0, Math.sin(p.x * 60) * Math.sin(p.z * 50 + p.y * 40))));
  crown.push(tint(new THREE.CylinderGeometry(0.17, 0.155, 0.07, 22, 2, true, 0.5, 5.2), 0xa87a26, at([0, 0, 0])));
  for (let i = 0; i < 7; i++) { const a = 0.75 + i * 0.8, stub = i === 2 || i === 5; lay(crown, horn(0xc08e2c, stub ? 0.05 : 0.17, 0.042, 0.016, i === 4 ? 0.9 : 0.05, 6), [Math.sin(a) * 0.166, 0.02, Math.cos(a) * 0.166], [Math.sin(a) * 0.25, 1, Math.cos(a) * 0.25], [Math.sin(a), 0, Math.cos(a)]); }
  for (const g of crown) head.push(gold(g.applyMatrix4(at([0.045, y + 0.14, z - 0.015], 1, [-0.05, 0.3, -0.36]))));

  // Wings, both built for the left side: this one is bones and a few rags
  const elbow = [0.1, -0.27, -0.2], wrist = [0.17, -0.45, 0.1], tip = [0.2, -0.72, -0.1];
  bone(wing, [0, 0, 0], elbow, 0.026); bone(wing, elbow, wrist, 0.02); bone(wing, [0.12, -0.24, -0.15], [0.19, -0.41, 0.09], 0.013); bone(wing, wrist, tip, 0.018); bone(wing, wrist, [0.21, -0.57, 0.1], 0.012);
  for (let i = 0; i < 7; i++) { const k = i / 6; lay(wing, plume(pick(i), 0.3 + 0.22 * k, 0.045, 0.4, 0.5, 12), [0.1 + 0.1 * k, -0.3 - 0.4 * k, -0.15 + 0.1 * Math.sin(k * 3)], [0.1, -1, -0.55 - 0.3 * Math.sin(i * 3)], [1, 0.2, 0]); }
  wingR.push(tint(ball, pick(0), at([0.05, -0.17, -0.05], [0.075, 0.27, 0.24])));
  plumage(wingR, [0.05, -0.17, -0.05], [0.085, 0.28, 0.25], 130, 0.12, o.feathers);
  for (let i = 0; i < 11; i++) lay(wingR, plume(pick(i), 0.72 - 0.03 * i, 0.06, 0.45, 0.32, 16), [0.09, -0.24 - 0.012 * i, 0.12 - i * 0.034], [0.22, -1, 0.12 - i * 0.12], [1, 0.25, 0]);

  // Legs: a drumstick picked clean on the left
  const foot = (out, color, r) => {
    for (const a of [-0.55, 0, 0.55, Math.PI]) {
      const l = a > 3 ? 0.1 : 0.15, d = [Math.sin(a), 0, Math.cos(a)], j = [d[0] * l, -0.765, d[2] * l + 0.03];
      bone(out, [0, -0.75, 0.03], j, r, color);
      lay(out, horn(0x1c1814, 0.12, 0.022, 0.022, 0.35, 6), j, [d[0], 0.12, d[2]]);
    }
    lay(out, horn(0x2a241c, 0.15, 0.024, 0.024, -0.35, 6), [0, -0.52, -0.05], [0, 0.1, -1]); // spur
  };
  bone(leg, [0, 0.02, 0.06], [0.02, -0.37, -0.09], 0.036); bone(leg, [0.02, -0.37, -0.09], [0, -0.74, 0.03], 0.026); foot(leg, BONE, 0.018);
  legR.push(tint(ball, pick(1), at([0, -0.12, 0.0], [0.12, 0.25, 0.15], [0.3, 0, 0])), tint(rod, o.legs, at([0, -0.55, -0.03], [0.032, 0.42, 0.032], [-0.3, 0, 0])));
  plumage(legR, [0, -0.12, 0], [0.13, 0.26, 0.16], 110, 0.1, o.feathers); foot(legR, o.legs, 0.022);

  // The guts light whatever is near them, and years of dirt brown everything unevenly. `by` is where the part hangs.
  const lamp = core.clone().applyMatrix4(rear), to = new THREE.Vector3();
  const aged = (g, [bx, by, bz] = [0, 0, 0]) => shine(mergeGeometries(g), (p, c, light, n) => {
    const grime = 1 - 0.55 * Math.max(0, Math.sin(p.x * 31 + p.y * 19) * Math.sin(p.y * 23 - p.z * 27));
    c.setRGB(c.r * grime, c.g * grime * (0.4 + 0.6 * grime), c.b * grime * grime);
    const d = to.set(lamp.x - p.x - bx, lamp.y - p.y - by, lamp.z - p.z - bz).length(), k = Math.max(0, 1 - d / 0.62);
    if (k) light.setRGB(0.2, 0.95, 0.1).multiplyScalar(k * k * (0.1 + 0.9 * Math.max(0, to.dot(n) / d)) * (0.12 + c.g));
    light.r += 0.01 + c.r * 0.16; light.g += 0.012 + c.g * 0.16; light.b += 0.016 + c.b * 0.18; // so big a bird must not turn into a hole in the sky
  });
  const [hx, hy, hz] = o.headAt, [wx, wy, wz] = o.wingAt, [lx, ly, lz] = o.legAt;
  return { body: aged(body), head: aged(head, [hx, hy, hz]), eyes: mergeGeometries(eyes), wing: aged(wing, [wx, wy, wz]), wingR: aged(wingR, [9, 0, 0]), leg: aged(leg, [lx, ly, lz]), legR: aged(legR, [9, 0, 0]), wet: wetGuts };
}

// The gold crown of a flock leader, to set on any head.
let gold;
export function makeCrown() {
  gold ??= mergeGeometries([tint(new THREE.TorusGeometry(0.14, 0.03, 6, 16), 0xffb21a, at([0, 0, 0], 1, [Math.PI / 2, 0, 0])), ...Array.from({ length: 6 }, (_, i) => tint(cone, 0xffc53a, at([Math.sin(i * 1.047) * 0.14, 0.1, Math.cos(i * 1.047) * 0.14], [0.05, 0.19, 0.03], [0, i * 1.047, 0])))]);
  return new THREE.Mesh(gold, new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xfff0c0 }));
}
export function makeChicken(type) {
  const looks = Q.birds.map(([how]) => parts(type, how)), g = looks[0], o = LOOKS[type], root = new THREE.Group(), skins = [], all = [];
  // The flock draws these (flock.js); here they are only a skeleton, so no layer shows them.
  const mesh = (key, x = 0, y = 0, z = 0, material = SKIN) => {
    const m = new THREE.Mesh(g[key], material);
    m.looks = looks.map((l) => l[key]);
    m.layers.disableAll();
    all.push(m);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = material === SKIN;
    if (material === SKIN) skins.push(m);
    return m;
  };
  const { headAt = [0, 1.12, 0.34], wingAt: [wx, wy, wz] = [0.36 * o.fat, 1.08, 0.1], legAt: [lx, ly, lz] = [0.17 * o.fat, 0.57, 0], headY = 0.42 * o.neck + 0.06 } = o;
  const head = mesh('head', ...headAt);
  head.add(mesh('eyes', 0, 0, 0, type === 'hero' ? SKIN_DARK : glowMaterial(o.eye, o.glare ?? 2.2)));
  const wingL = mesh('wing', wx, wy, wz), wingR = mesh(g.wingR ? 'wingR' : 'wing', -wx, wy, wz);
  wingR.scale.x = -1;
  const legL = mesh('leg', lx, ly, lz), legR = mesh(g.legR ? 'legR' : 'leg', -lx, ly, lz);
  const body = mesh('body');
  root.add(body, head, wingL, wingR, legL, legR);
  if (g.sac) root.add(mesh('sac', 0, 0, 0, SAC));
  const bird = { root, parts: all, head, headY, wingL, wingR, legL, legR, skins };
  if (o.hip) { // the stinker swells from the hips, and takes its head and wings along
    body.position.y = o.hip;
    body.add(head, wingL, wingR);
    bird.belly = body;
  }
  if (!g.wet) return bird;
  // Boils and guts throb by themselves, harder the more the body swells.
  const skin = mesh('wet', 0, 0, 0, wet());
  skin.castShadow = skin.receiveShadow = skin.alone = true; // its own beat, so it is drawn on its own
  skin.layers.set(0);
  body.add(skin);
  let phase = Math.random() * 9, last = performance.now();
  skin.onBeforeRender = () => {
    const now = performance.now(), swell = Math.max(0, body.scale.x - 1);
    phase += Math.min(0.1, (now - last) / 1000) * (3.5 + swell * 70);
    last = now;
    skin.material.beat.value = 0.75 + 0.35 * Math.sin(phase) + swell * 3;
    skin.material.emissive.set(body.material === FLASH ? 0x54503f : 0); // flashes with the rest when hit
  };
  return bird;
}
const SAC = surface({ color: 0x8fbf2a, emissive: 0x4c8a08, emissiveIntensity: 0.75, roughness: 0.25, clearcoat: 1 });
const SKIN_DARK = surface({ color: 0x100a08, roughness: 0.1 });
