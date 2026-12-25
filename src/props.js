import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tint, at, ball, rod, cone } from './models.js';
import { surface } from './quality.js';

const V = (p) => new THREE.Vector3(...p);
const { clamp, lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;
// The same dice every time, so a player gets exactly the prop that was checked in the pictures.
let seed = 1;
const rand = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(rand(0, list.length))];

// How a surface takes light: [roughness, metalness, glow]. It travels with each vertex, so wood, tin, brass and a lamp share one material and one draw call.
const WOOD = [0.85, 0, 0], CLOTH = [0.95, 0, 0], PAINT = [0.4, 0, 0], SHELL = [0.42, 0, 0], WET = [0.16, 0, 0], TIN = [0.4, 0.85, 0], BRASS = [0.26, 1, 0], STEEL = [0.45, 0.9, 0];

// ---------- Printed matter: wood grain and lettering, all in one picture ----------
// Grain fills the top left quarter, linen the one below it; the bottom right corner stays white, for everything plain.
const PAGE = 1024, PRINT = { linen: [2, 514, 508, 508], up: [512, 0, 512, 80], milk: [512, 80, 512, 80], proof: [512, 160, 512, 80], days: [512, 240, 512, 240], best: [512, 480, 256, 128], clock: [512, 640, 256, 256], feed: [768, 640, 256, 256] };
function picture() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = PAGE;
  seed = 7;
  g.fillStyle = '#fff'; g.fillRect(0, 0, PAGE, PAGE);
  const streaks = (x, y, w, h, n, long, thick, flat) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (let i = 0; i < n; i++) {
      const a = rand(-long, flat ? w : h), b = rand(0, flat ? h : w), l = rand(long * 0.2, long), t = rand(1, thick);
      g.fillStyle = `rgba(${rand() < 0.65 ? '45,25,12' : '255,252,244'},${rand(0.03, 0.4 / (t + 1))})`;
      if (flat) g.fillRect(x + a, y + b, l, t); else g.fillRect(x + b, y + a, t, l);
    }
    g.restore();
  };
  g.fillStyle = '#e8e4de'; g.fillRect(0, 0, 512, 512); g.fillRect(512, 0, 512, 480); g.fillRect(0, 512, 512, 512);
  streaks(0, 0, 512, 512, 900, 380, 9); // along the board
  streaks(512, 0, 512, 480, 700, 380, 9, true); // boards with lettering lie the other way
  streaks(0, 512, 512, 512, 1500, 160, 2); streaks(0, 512, 512, 512, 1500, 160, 2, true); // cloth
  for (let i = 0; i < 9; i++) { // knots
    const x = rand(20, 490), y = rand(20, 490);
    for (let r = 9; r > 1; r -= 2) { g.fillStyle = `rgba(50,26,12,${0.12 + (9 - r) * 0.05})`; g.beginPath(); g.ellipse(x, y, r * 0.8, r * 1.7, 0, 0, 7); g.fill(); }
  }
  Object.assign(g, { textAlign: 'center', textBaseline: 'middle', fillStyle: '#1d1410' });
  const say = (text, key, y, size, font = 'Impact, sans-serif', wide = 0.92) => { const [a, b, w, h] = PRINT[key]; g.font = `${size}px ${font}`; g.fillText(text, a + w / 2, b + h * y, w * wide); };
  say('THIS WAY UP', 'up', 0.53, 62);
  say('MILK', 'milk', 0.54, 74);
  say('PECK PROOF', 'proof', 0.54, 74, undefined, 0.52); // between two straps
  say('DAYS SINCE THE', 'days', 0.17, 50); say('LAST INCIDENT', 'days', 0.4, 50); say('0', 'days', 0.77, 110);
  g.fillStyle = '#3d0b10';
  say('BEST BEFORE', 'best', 0.3, 36, '"Courier New", monospace'); say('3 MAY 1962', 'best', 0.62, 40, '"Courier New", monospace');
  g.fillStyle = '#e8e4de'; g.fillRect(...PRINT.feed);
  streaks(...PRINT.feed, 500, 160, 2); streaks(...PRINT.feed, 500, 160, 2, true);
  g.fillStyle = '#a3281f';
  say('GOOD FEED', 'feed', 0.86, 50);
  // The bird on the feed sack: healthy, for once.
  const [fx, fy] = PRINT.feed, dot = (x, y, a, b, turn = 0) => { g.beginPath(); g.ellipse(fx + x, fy + y, a, b, turn, 0, 7); g.fill(); };
  dot(122, 122, 62, 46, -0.15); dot(172, 76, 26, 28); dot(163, 100, 26, 34, 0.5); dot(66, 88, 18, 44, -0.6); dot(48, 102, 14, 38, -0.9);
  for (const [x, y] of [[158, 46], [172, 40], [186, 46]]) dot(x, y, 9, 12);
  g.beginPath(); g.moveTo(fx + 194, fy + 66); g.lineTo(fx + 224, fy + 78); g.lineTo(fx + 194, fy + 88); g.fill();
  for (const x of [108, 134]) { g.fillRect(fx + x, fy + 160, 7, 32); g.fillRect(fx + x - 8, fy + 188, 28, 6); }
  g.fillStyle = '#e8e4de'; dot(179, 72, 5, 5); dot(112, 118, 30, 5, 0.3); dot(104, 132, 24, 4, 0.3);
  // The clock: a cream dial with the last five minutes in red.
  const [cx, cy] = [PRINT.clock[0] + 128, PRINT.clock[1] + 128];
  g.fillStyle = '#c4261c'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 122, -Math.PI / 2 - TAU / 12, -Math.PI / 2); g.fill();
  g.fillStyle = '#1d1410'; g.font = '46px Impact, sans-serif';
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU, r = i % 5 ? 113 : 106; g.save(); g.translate(cx, cy); g.rotate(a); g.fillRect(i % 5 ? -1 : -3, -120, i % 5 ? 2 : 6, 120 - r); g.restore(); if (i % 5 === 0) g.fillText(i / 5 || 12, cx + Math.sin(a) * 82, cy - Math.cos(a) * 82 + 3); }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

let material;
function look() {
  if (material) return material;
  const map = picture();
  material = surface({ vertexColors: true, side: THREE.DoubleSide, map, bumpMap: map, bumpScale: 1.5 });
  material.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute vec3 finish; varying vec3 vFinish;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
    s.fragmentShader = 'varying vec3 vFinish;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vFinish.z;');
  };
  return material;
}

// The glow round a lamp. Bloom cannot make it: that goes by brightness, and pure red hardly has any.
let halo;
function glow() {
  if (halo) return halo;
  const c = document.createElement('canvas'), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  c.width = c.height = 128;
  for (const [k, a] of [[0, 1], [0.06, 0.8], [0.14, 0.42], [0.28, 0.17], [0.5, 0.055], [0.75, 0.014], [1, 0]]) r.addColorStop(k, `rgba(255,255,255,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return (halo = new THREE.CanvasTexture(c));
}

// ---------- Building blocks ----------
const HOME = at([0, 0, 0]), PLAIN = 1016 / PAGE;
// Adds a piece. Its own texture coordinates are kept only if `printed`; the rest is plain.
function add(out, geo, color, matrix = HOME, finish = WOOD, printed = false) {
  const src = geo.index ? geo.toNonIndexed() : geo, g = tint(src, color, matrix), n = g.attributes.position.count, f = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { f.set(finish, i * 3); uv[i * 2] = PLAIN; uv[i * 2 + 1] = 1 - PLAIN; }
  g.setAttribute('finish', new THREE.BufferAttribute(f, 3));
  g.setAttribute('uv', printed ? src.attributes.uv.clone() : new THREE.BufferAttribute(uv, 2));
  out.push(g);
  return g;
}
// Dirt, wear and soft shadow: multiplies the colours by f(x, y, z), or replaces them where f gives a colour.
function shade(g, f) {
  const p = g.attributes.position, c = g.attributes.color, old = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const k = f(p.getX(i), p.getY(i), p.getZ(i));
    (k.isColor ? k : old.fromBufferAttribute(c, i).multiplyScalar(k)).toArray(c.array, i * 3);
  }
  return g;
}
// Cheap lumpy noise from -1 to 1.
const lumps = (x, y, z) => Math.sin(x * 1.7 + y * 2.3) * Math.sin(y * 1.9 - z * 2.1 + 1) * 0.6 + Math.sin(z * 1.3 + x * 2.9 + 2) * 0.4;
// A skin given as f(u, v) -> [x, y, z]: cloth, bent tin, paint on an egg. The colour can change per cell, which keeps stripes and checks sharp; a cell without one is a hole.
function sheet(out, f, nu, nv, color, finish = CLOTH, key = '') {
  const e = 1e-3, grid = [], pos = [], nor = [], col = [], uvs = [], c = new THREE.Color();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, w = clamp(v, 2 * e, 1 - 2 * e), d = (a, b, x, y) => V(f(a, b)).sub(V(f(x, y)));
    grid.push([f(u, v), d(u + e, w, u - e, w).cross(d(u, w + e, u, w - e)).normalize().toArray(), [u, v]]);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const paint = typeof color === 'function' ? color((i + 0.5) / nu, (j + 0.5) / nv) : color, a = j * (nu + 1) + i;
    if (paint == null) continue;
    c.set(paint);
    for (const k of [a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1]) { pos.push(...grid[k][0]); nor.push(...grid[k][1]); uvs.push(...grid[k][2]); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry(), put = (name, list) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
  put('position', pos); put('normal', nor);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (key) print(g.attributes.uv, key);
  const m = add(out, g, 0xffffff, HOME, finish, !!key);
  m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return m;
}
// f(u, v) for an egg of half-height h: u goes round it from the front, v from its bottom to its top.
const egg = (h, lift = 0) => (u, v) => {
  const a = u * TAU, b = v * Math.PI, y = -Math.cos(b), r = Math.sin(b) * (0.78 - 0.13 * y) * h + lift;
  return [Math.sin(a) * r, y * (h + lift), Math.cos(a) * r];
};
// f(u, v) for something turned on a lathe. `profile` lists [radius, height] from the bottom up; `ribs` crimps it.
const spin = (profile, ribs = 0, deep = 0.05, below = 1) => (u, v) => {
  const t = clamp(v, 0, 1) * (profile.length - 1), i = Math.min(profile.length - 2, Math.floor(t)), k = t - i, a = u * TAU;
  const r = lerp(profile[i][0], profile[i + 1][0], k) * (1 + (v < below ? deep : 0) * Math.cos(a * ribs));
  return [Math.sin(a) * r, lerp(profile[i][1], profile[i + 1][1], k), Math.cos(a) * r];
};
// Moves the texture coordinates of vertices [from, to) onto one of the printed things.
function print(uv, key, from = 0, to = uv.count) {
  const [x, y, w, h] = PRINT[key];
  for (let i = from; i < to; i++) uv.setXY(i, (x + uv.getX(i) * w) / PAGE, 1 - (y + (1 - uv.getY(i)) * h) / PAGE);
}
// A sawn board: the grain runs along its longest side and the edges have worn paler. `text` is printed on its front.
function board(out, [w, h, d], color, p, r = [0, 0, 0], { edge = tone(color, 1.5), text } = {}) {
  const g = new RoundedBoxGeometry(w, h, d, 1, 0.007), { position, normal, uv } = g.attributes, size = [w, h, d], long = size.indexOf(Math.max(...size)), [a, b] = [0, 1, 2].filter((i) => i !== long);
  const u = rand(0.13, 0.37), v = rand(0, 1 - size[long] / 2.8), face = [(uv.count * 4) / 6, (uv.count * 5) / 6];
  if (text) print(uv, text, ...face);
  for (let i = 0; i < uv.count; i++) if (!text || i < face[0] || i >= face[1]) uv.setXY(i, u + position.getComponent(i, a) + position.getComponent(i, b), 0.5 + (v + (position.getComponent(i, long) + size[long] / 2) / 2.8) / 2);
  const m = add(out, g, tone(color, rand(0.85, 1.1)), at(p, 1, r), WOOD, true), worn = new THREE.Color(edge);
  for (let i = 0; i < uv.count; i++) if (Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))) < 0.9) worn.toArray(m.attributes.color.array, i * 3);
  return m;
}
const nail = (out, p, r = 0.009, color = 0x3b3632) => add(out, bead, color, at(p, r), STEEL);
// Builds pieces in their own space, then moves them into place together.
function group(out, matrix, build) {
  const g = [];
  build(g);
  for (const piece of g) out.push(piece.applyMatrix4(matrix));
}
// Rope along a curve, its strands wound round it; with `twist` 0, a plain wire.
function rope(out, points, r, color, finish = CLOTH, twist = 0.8, step = 2) {
  const curve = new THREE.CatmullRomCurve3(points.map(V)), n = Math.max(6, Math.ceil(curve.getLength() / r / step)), g = new THREE.TubeGeometry(curve, n, r, 6), q = new THREE.Quaternion(), p = new THREE.Vector3();
  if (twist) for (let i = 0; i <= n; i++) {
    const c = curve.getPointAt(i / n);
    q.setFromAxisAngle(g.tangents[i], i * twist);
    for (let k = i * 7; k < i * 7 + 7; k++) {
      p.fromBufferAttribute(g.attributes.position, k).sub(c).applyQuaternion(q).multiplyScalar(k % 7 % 3 ? 1.06 : 0.86).add(c); g.attributes.position.setXYZ(k, ...p);
      p.fromBufferAttribute(g.attributes.normal, k).applyQuaternion(q); g.attributes.normal.setXYZ(k, ...p);
    }
  }
  const m = add(out, g, color, HOME, finish), c = m.attributes.color.array;
  if (twist) for (let i = 0; i < c.length; i++) if (Math.floor(i / 18) % 3 === 2) c[i] *= 0.5; // the groove between two strands
  return m;
}
const lathe = (profile, n) => new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(...p)), n);
// Used by the hundred, so they are kept in the form add() needs.
const [bead, drop, nub, blade] = [new THREE.SphereGeometry(1, 6, 4), new THREE.SphereGeometry(1, 9, 6), new THREE.SphereGeometry(1, 5, 3), new THREE.ConeGeometry(1, 1, 3)].map((g) => g.toNonIndexed());
const tone = (color, k) => new THREE.Color(color).multiplyScalar(k);

// ---------- The props ----------
const RED = 0xb3261e, CREAM = 0xeadfc6;
const GRAIN = [0xf0b429, 0xe39a1c, 0xf7c84a, 0xc97a14];
// Plump golden grains, each lying its own way.
function grains(out, spots, size) {
  for (const [x, y, z, tilt = 1] of spots)
    add(out, nub, tone(pick(GRAIN), rand(0.85, 1.1)), at([x, y, z], [size * 0.42, size * 0.36, size * rand(0.7, 0.85)], [rand(-1, 1) * tilt, rand(0, TAU), rand(-1, 1) * tilt]), [0.32, 0.25, 0]);
}

const BUILD = {
  bomb(out) {
    const h = 0.066, band = (lo, hi, n, color) => sheet(out, (u, v) => egg(h, 0.0007)(u, lo(u) + v * (hi(u) - lo(u))), n, 2, color, PAINT);
    sheet(out, egg(h), 26, 18, CREAM, SHELL);
    band(() => 0.17, () => 0.27, 26, RED);
    band(() => 0.68, () => 0.77, 26, RED);
    const zig = (u) => 0.41 + 0.1 * Math.abs(((u * 8) % 1) * 2 - 1);
    band((u) => zig(u), (u) => zig(u) + 0.065, 32, RED);
    sheet(out, spin([[0.0225, 0.05], [0.0225, 0.0545], [0.0225, 0.0605], [0.0205, 0.065], [0.0195, 0.0665], [0.009, 0.068], [0.0075, 0.0695], [0.0075, 0.077], [0.003, 0.0785]], 16, 0.045, 0.3), 64, 16, 0xd9a441, BRASS);
    for (const s of [-1, 1]) { // above a zigzag, two dots are a face
      const p = egg(h, 0.0006)(s * 0.062, 0.622);
      add(out, bead, 0x17100c, at(p, [0.0085, 0.0085, 0.004], [-0.3, s * 0.39, 0]), WET);
      add(out, bead, tone(CREAM, 0.8), at([p[0], p[1] + 0.0052, p[2] + 0.0004], [0.0098, 0.0052, 0.0052], [-0.3, s * 0.39, s * -0.12]), SHELL);
    }
    rope(out, [[0, 0.076, 0], [0.002, 0.086, 0.002], [0.012, 0.092, 0.004], [0.022, 0.088, 0.003]], 0.0032, 0xb9a27a);
    add(out, bead, 0xff8a24, at([0.0235, 0.0875, 0.003], 0.0046), [1, 0, 6]);
  },
  corn(out) {
    const fat = (z) => 0.046 * Math.sqrt(Math.max(0, 1 - ((z - 0.01) / (z > 0.01 ? 0.13 : 0.2)) ** 2)); // blunt at the stalk, rounded at the tip
    add(out, ball, 0xc98a2a, at([0, 0, 0.02], [0.04, 0.04, 0.104]));
    for (let row = 0; row < 14; row++) for (let i = 0; i < 19; i++) {
      const z = -0.085 + i * 0.0118, r = fat(z), a = ((row + (i % 2) * 0.04) / 14) * TAU;
      if (rand() < 0.02 || r < 0.008) continue;
      add(out, nub, rand() < 0.03 ? 0x7a2a1a : tone(pick([0xffc21f, 0xffb412, 0xffd040]), rand(0.88, 1.05)), at([Math.sin(a) * r, Math.cos(a) * r, z], [r * 0.23, 0.0075, 0.0068], [0, 0, -a]), WET);
    }
    // Husk, pulled back over the stalk.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rand(-0.15, 0.15), long = rand(0.85, 1.15), curl = rand(0.7, 1.3), sin = Math.sin(a), cos = Math.cos(a);
      const leaf = sheet(out, (u, v) => { const x = (u - 0.5) * 0.07 * Math.sin(Math.PI * (v * 0.86 + 0.13)) ** 0.7, r = 0.034 + 0.062 * Math.sin(v * 2.1 * curl) * long - 9 * x * x; return [sin * r + cos * x, cos * r - sin * x, -0.074 + 0.026 * Math.sin(v * 2.6) - 0.085 * v * v * long]; }, 6, 8, (u) => (Math.floor(u * 6) % 2 ? 0xa9ba55 : 0x8fa445));
      shade(leaf, (x, y, z) => lerp(0.75, 1.5, smooth(-z, 0.07, 0.15)));
    }
    add(out, drop, 0x9db04e, at([0, 0, -0.076], [0.039, 0.039, 0.022]));
    add(out, rod, 0x9aa85a, at([0, 0, -0.11], [0.013, 0.05, 0.013], [Math.PI / 2, 0, 0]));
    for (let i = 0; i < 9; i++) { const a = i * 2.4, s = Math.sin(a), c = Math.cos(a); rope(out, [[s * 0.006, c * 0.006, 0.125], [s * 0.022, c * 0.02 - 0.003, 0.143], [s * 0.034, c * 0.028 - 0.016, 0.136]], 0.0014, pick([0x8a4a1e, 0xa8682e]), CLOTH, 0, 6); } // silk
    // Nobody walks past a buttered one.
    add(out, new RoundedBoxGeometry(0.05, 0.016, 0.042, 2, 0.005), 0xf2c84a, at([0.002, 0.054, 0.012], 1, [0.1, 0.35, -0.12]), [0.25, 0, 0]);
    for (const [x, y, z, sx, sy, sz, turn] of [[0, 0.046, 0.012, 0.036, 0.007, 0.032, 0], [0.033, 0.033, 0.018, 0.007, 0.022, 0.009, 0.75], [-0.034, 0.03, 0.004, 0.007, 0.026, 0.008, -0.8], [0.029, 0.038, -0.01, 0.006, 0.015, 0.007, 0.7], [-0.027, 0.039, 0.028, 0.006, 0.014, 0.007, -0.7]]) add(out, ball, 0xf7cf52, at([x, y, z], [sx, sy, sz], [0, 0, turn]), [0.12, 0, 0]);
  },
  grain(out) {
    const top = (r) => 0.115 * (1 - r / 0.15) ** 1.15;
    sheet(out, (u, v) => { const r = 0.145 * (1 - v); return [Math.sin(u * TAU) * r, top(r) - 0.012, Math.cos(u * TAU) * r]; }, 18, 6, 0xa8680e, PAINT);
    grains(out, Array.from({ length: 230 }, (_, i) => { const r = 0.15 * Math.sqrt((i + 0.5) / 230), a = i * 2.39996; return [Math.sin(a) * r, top(r), Math.cos(a) * r]; }), 0.032);
  },
};

// A stencilled egg, cracked across the middle, laid on any surface given as f(x, y).
function stencil(out, f, size, color) {
  const wide = (y) => Math.sqrt(Math.max(0, 1 - y * y)) * (0.78 - 0.13 * y), crack = (u) => -0.12 + 0.3 * Math.abs(((u * 3.5) % 1) * 2 - 1);
  for (const up of [0, 1]) sheet(out, (u, v) => { const y = up ? lerp(crack(u) + 0.09, 1, v) : lerp(-1, crack(u) - 0.09, v); return f((2 * u - 1) * wide(y) * size, y * size); }, 14, 9, color, [0.95, 0, 0.3]); // luminous paint: a crate that lands at night has to be found
}
const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);
const TIMBER = 0xb0824e, PINE = [0xb0824e, 0xa07243, 0xc0955f, 0x927049], HEMP = 0xcaa56c, STRAW = [0xd9ab4e, 0xc08f36, 0xe8c56e];
function straw(out, n, spot, size = 0.12) {
  for (let i = 0; i < n; i++) add(out, blade, pick(STRAW), at(spot(i), [size * 0.03, size * rand(0.6, 1.2), size * 0.03], [rand(-1.5, 1.5), rand(0, TAU), rand(-1.5, 1.5)]), CLOTH);
}

BUILD.crate = (out) => {
  const lid = [], S = 0.55, hang = 0.34;
  for (const x of [-0.4, 0.4]) board(out, [0.12, 0.07, 1.08], TIMBER, [x, 0.035, 0]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) board(out, [0.09, 0.95, 0.09], tone(TIMBER, 0.75), [x * 0.485, 0.53, z * 0.485]);
  add(out, new THREE.BoxGeometry(0.98, 0.7, 0.98), 0x8a6326, at([0, 0.43, 0]), CLOTH); // packed with straw: what shows between the slats
  for (let side = 0; side < 4; side++) group(out, at([0, 0, 0], 1, [0, (side * Math.PI) / 2, 0]), (o) => {
    for (let i = 0; i < 5; i++) {
      const y = 0.165 + i * 0.19, up = i === 2 && side % 2 === 1;
      board(o, [side % 2 ? 1.02 : 1.1, 0.162, 0.026], pick(PINE), [0, y, S - 0.013 + rand(-0.003, 0.003)], [0, 0, up ? Math.PI : rand(-0.008, 0.008)], { text: up ? 'up' : undefined });
      for (const x of [-0.485, 0.485]) for (const e of [-0.04, 0.04]) nail(o, [x + rand(-0.01, 0.01), y + e, S + 0.001]);
    }
    straw(o, 26, () => [rand(-0.44, 0.44), 0.07 + 0.19 * Math.floor(rand(0, 5)), S - 0.03], 0.13);
  });
  sheet(out, (u, v) => [lerp(-0.48, 0.48, u), 0.8 + 0.05 * Math.sin(u * 9) * Math.sin(v * 8), lerp(0.48, -0.48, v)], 10, 10, () => pick(STRAW));
  straw(out, 160, () => [rand(-0.45, 0.45), 0.83 + rand(0, 0.04), rand(-0.45, 0.45)], 0.22);
  for (const [x, z, c] of [[-0.2, 0.2, CREAM], [0.12, 0.24, CREAM], [0.27, -0.05, CREAM], [-0.28, -0.12, CREAM], [0.02, -0.02, 0xe8a91c]]) sheet(out, egg(0.115), 16, 12, c, c === CREAM ? SHELL : BRASS).applyMatrix4(at([x, 0.87, z], 1, [rand(-0.7, 0.7), 0, rand(-0.7, 0.7)]));

  // The lid turns about the top back edge.
  const drape = (x, z, lift = 0) => {
    const E = S + 0.012 + lift, over = (a) => Math.max(0, Math.abs(a) - S), dx = over(x), dz = over(z), corner = Math.min(dx, dz) * 0.5;
    const fold = (d, along) => d * (0.1 + 0.08 * Math.sin(along * 15) + 0.06 * Math.sin(along * 37 + 1));
    const puff = 0.02 * Math.cos(x * 9) * Math.cos(z * 4) - 0.014 * Math.exp(-(((Math.abs(x) - 0.3) / 0.05) ** 2));
    return [clamp(x, -E, E) + Math.sign(x) * (corner + fold(dx, z)), 0.075 + lift + puff - Math.max(dx, dz) - corner, S + clamp(z, -S, E) + corner + fold(dz, x + 1)];
  };
  for (let i = 0; i < 5; i++) board(lid, [0.205, 0.03, 1.08], pick(PINE), [(i - 2) * 0.217, 0.022, S]);
  for (const z of [0.12, 0.98]) board(lid, [1.06, 0.03, 0.1], tone(TIMBER, 0.8), [0, 0.05, z]);
  shade(sheet(lid, (u, v) => drape(lerp(-S - hang, S + hang, u), lerp(S + hang, -S, v)), 48, 40, RED, CLOTH, 'linen'), (x, y, z) => 0.8 + 0.3 * smooth(y, -0.35, 0.08) + 0.1 * lumps(x * 6, y * 6, z * 6));
  stencil(lid, (x, y) => drape(x, 0.02 - y, 0.003), 0.3, CREAM);
  stencil(lid, (x, y) => drape(x, S + 0.18 - y, 0.007), 0.145, CREAM);
  for (const s of [-1, 1]) stencil(lid, (x, y) => drape(s * (S + 0.18 - y), -s * x, 0.007), 0.145, CREAM);
  const flap = (x, d, lift = 0) => [-x, 1.072 - d, -S - 0.012 - lift - d * (0.09 + 0.06 * Math.sin(x * 15) + 0.05 * Math.sin(x * 37))]; // hangs from the crate itself, clear of the hinge
  for (const x of [-0.3, 0.3]) {
    rope(lid, [-0.55, -0.3, 0, 0.3, 0.5, 0.56, 0.62, 0.72, 0.88].map((z) => drape(x, z, 0.012)), 0.016, HEMP);
    rope(out, [[x, 0.9, 0.555], [x, 0.72, 0.562], [x, 0.4, 0.568], [x, 0.05, 0.565]], 0.016, HEMP);
    // Knotted round a nail in the top slat: what holds it when the lid is open.
    add(out, drop, HEMP, at([x, 0.9, 0.556], [0.031, 0.025, 0.016]), CLOTH); nail(out, [x, 0.915, 0.566], 0.012);
    for (const [e, y] of [[0.045, 0.935], [-0.05, 0.862]]) rope(out, [[x, 0.9, 0.553], [x + e * 0.6, 0.9, 0.553], [x + e, y, 0.552]], 0.0085, HEMP);
    rope(out, [[x, 1.07, -0.575], ...[0.1, 0.2, 0.3, 0.35].map((d) => flap(-x, d, 0.014)), [x, 0.55, -0.585], [x, 0.35, -0.568], [x, 0.05, -0.565]], 0.016, HEMP);
  }
  shade(sheet(out, (u, v) => flap(lerp(-S - 0.015, S + 0.015, u), hang * (1 - v)), 40, 8, RED, CLOTH, 'linen'), (x, y, z) => 0.8 + 0.3 * smooth(y, 0.65, 1.08) + 0.1 * lumps(x * 6, y * 6, z * 6));
  stencil(out, (x, y) => flap(x, 0.22 - y, 0.007), 0.108, CREAM); // small and low: the open lid hangs over the first 11 cm
  rope(lid, [-0.31, -0.15, 0, 0.15, 0.31].map((x) => drape(x, 0.02, 0.026 - Math.abs(x) * 0.02)), 0.016, HEMP);
  add(lid, new THREE.TorusGeometry(0.05, 0.011, 7, 18), 0x4a4640, at([0, 0.165, 0.57], 1, [0, 0.5, 0]), STEEL);
  return { lid };
};

const SHEET = 0xe9e2d0;
BUILD.chute = (out) => {
  // The sheet over s, t in [-1, 1]: a square whose corners and middles are roped, so it bellies up in between.
  const cloth = (s, t, lift = 0) => {
    const far = Math.max(Math.abs(s), Math.abs(t)), along = Math.min(Math.abs(s), Math.abs(t));
    const pull = 0.028 * far ** 4 * Math.sin(Math.atan2(s, t) * 24); // gathers along the hem
    return [s * (1.6 - 0.32 * t * t), 2.6 + lift - 0.56 * (Math.abs(s) ** 2.3 + Math.abs(t) ** 2.3) - 0.1 * s * s * t * t + 0.2 * far ** 5 * Math.sin(along * Math.PI) ** 2 + pull + 0.015 * Math.sin(s * 9 + t * 4) * Math.sin(t * 11), t * (1.6 - 0.32 * s * s)];
  };
  // Both faces are lit from above, as if light came through the cloth. `f(under)` gives either one.
  const both = (out, f, nu, nv, color, key) => {
    sheet(out, f(false), nu, nv, color, CLOTH, key);
    const under = sheet(out, f(true), nu, nv, (u, v) => tone(typeof color === 'function' ? color(1 - u, v) : color, 0.62), CLOTH, key), n = under.attributes.normal;
    for (let i = 0; i < n.array.length; i++) n.array[i] *= -1;
  };
  const skin = (s0, s1, t0, t1, nu, nv, color, lift = 0, turn = 0, key = '') => {
    both(out, (under) => (u, v) => { const a = (under ? 1 - u : u) - 0.5, b = v - 0.5, w = s1 - s0, h = t1 - t0; return cloth((s0 + s1) / 2 + a * w * Math.cos(turn) - b * h * Math.sin(turn), -(t0 + t1) / 2 - a * w * Math.sin(turn) - b * h * Math.cos(turn), under ? -lift - 0.012 : lift); }, nu, nv, color, key);
  };
  skin(-1, 1, -1, 1, 56, 40, (u) => [0, 3].includes(Math.floor(u * 56) % 7) ? 0x4a6a94 : SHEET, 0, 0, 'linen');
  const check = (a, b, n) => (u, v) => { const k = (Math.floor(u * n) % 2) + (Math.floor(v * n) % 2); return [SHEET, a, b][k]; };
  // A patch, with one big stitch after another across its edge.
  const patch = (s, t, w, h, turn, color, n = 14) => {
    skin(s - w / 2, s + w / 2, t - h / 2, t + h / 2, n, n, color, 0.012, turn);
    const sin = Math.sin(turn), cos = Math.cos(turn), sew = (a, b, dx, dy) => skin(s + a * cos - b * sin - dx, s + a * cos - b * sin + dx, t + a * sin + b * cos - dy, t + a * sin + b * cos + dy, 1, 1, 0x2a2420, 0.02, turn);
    for (let k = -0.42; k < 0.5; k += 0.14) for (const e of [-0.5, 0.5]) { sew(k * w, e * h, 0.006, 0.026); sew(e * w, k * h, 0.026, 0.006); }
  };
  patch(0.42, 0.35, 0.52, 0.5, 0.25, check(0xd2655a, 0xa3281f, 8), 16);
  patch(-0.5, 0.52, 0.42, 0.36, -0.3, 0xc9962e);
  patch(-0.35, -0.45, 0.5, 0.42, 0.12, check(0x5f9a86, 0x2c6455, 8), 16);
  // Somebody's long johns
  for (const [s, t, w, h] of [[0.52, -0.4, 0.44, 0.24], [0.39, -0.66, 0.17, 0.34], [0.65, -0.66, 0.17, 0.34]]) patch(s, t, w, h, 0, 0xa8443c);
  for (const [s, t] of [[1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]]) {
    const [x, y, z] = cloth(s, t);
    rope(out, [[x, y + 0.02, z], [x * 0.7, y * 0.68, z * 0.7], [x * 0.32, y * 0.3, z * 0.32], [0, 0.05, 0]], 0.015, HEMP, CLOTH, 0.8, 4);
    // Tied off in a knot. At a corner the tip of the sheet is left over, in between only a pinch of it.
    const tip = s && t;
    group(out, at([x, y, z], tip ? 1 : 0.6, [0, Math.atan2(x, z), 0]).multiply(at([0, 0, 0], 1, [1.45, 0, 0])), (o) => {
      both(o, (under) => (u, v) => { const x = (under ? 1 - u : u) - 0.5, wide = tip ? 0.03 + 0.3 * Math.sin(Math.PI * v ** 0.7) * (1 - 0.4 * v) : 0.04 + 0.32 * v; return [x * wide, 0.02 + v * (0.34 - 0.5 * x * x), 0.022 * Math.sin(Math.PI * v) * Math.cos(x * 18) + 0.16 * v * v]; }, 14, 6, (u) => (Math.floor(u * 14) % 5 ? SHEET : 0x4a6a94));
      add(o, bead, HEMP, at([0, 0.02, 0], [0.034, 0.024, 0.034]), CLOTH);
    });
  }
  for (const [a, b, c, d] of [[1, 0, 0, 1], [1, 0, 0, -1], [0, 1, 1, 0], [0, 1, -1, 0]]) rope(out, Array.from({ length: 41 }, (_, i) => cloth(a * (i / 20 - 1) + c, b * (i / 20 - 1) + d, -0.006)), 0.014, tone(SHEET, 0.85), CLOTH, 0, 4); // the hem, rolled
  add(out, ball, 0xb8945c, at([0, 0.07, 0], [0.05, 0.07, 0.05]), CLOTH);
};

const LETTERS = {
  A: (s, hole) => { s.setFromPoints([[-0.36, -0.38], [-0.14, 0.38], [0.14, 0.38], [0.36, -0.38], [0.15, -0.38], [0.11, -0.22], [-0.11, -0.22], [-0.15, -0.38]].map((p) => new THREE.Vector2(...p))); hole().setFromPoints([[-0.066, -0.06], [0.066, -0.06], [0, 0.19]].map((p) => new THREE.Vector2(...p))); },
  B: (s, hole) => {
    s.moveTo(-0.3, -0.38).lineTo(-0.3, 0.38).lineTo(0.07, 0.38).absarc(0.07, 0.19, 0.19, Math.PI / 2, -0.95, true).absarc(0.1, -0.17, 0.21, 0.95, -Math.PI / 2, true);
    hole().moveTo(-0.11, 0.25).lineTo(0.05, 0.25).absarc(0.05, 0.18, 0.07, Math.PI / 2, -Math.PI / 2, true).lineTo(-0.11, 0.11);
    hole().moveTo(-0.11, -0.08).lineTo(0.07, -0.08).absarc(0.07, -0.165, 0.085, Math.PI / 2, -Math.PI / 2, true).lineTo(-0.11, -0.25);
  },
  C: (s) => s.absarc(0, 0, 0.39, 0.72, TAU - 0.72, false).absarc(0, 0, 0.18, TAU - 0.86, 0.86, true),
};
function signpost(out, letter, color) {
  const Y = 1.96, R = 0.61, cut = (shape, depth) => { // sawn from a board, its grain running across
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: 10 }), { uv, position } = g.attributes, v = rand(0.65, 0.8);
    g.computeBoundingBox();
    const lo = g.boundingBox.min.y, tall = g.boundingBox.max.y - lo, k = Math.min(1, 0.46 / tall), u = rand(0.02, 0.48 - tall * k);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u + (position.getY(i) - lo) * k, v + position.getX(i) / 5.6);
    return g;
  };
  board(out, [0.13, 2.5, 0.13], 0x8d7c68, [0, 1.28, 0], [0, 0, 0.012]);
  for (const face of [0, Math.PI]) group(out, at([0, Y, 0], 1, [0, face, 0.03]), (o) => {
    for (let i = 0; i < 6; i++) { // sawn round, one plank at a time
      const lo = -R + (i * R) / 3 + 0.004, hi = lo + R / 3 - 0.008, r = R + rand(-0.012, 0.012), a = Math.asin(clamp(lo / r, -1, 1)), b = Math.asin(clamp(hi / r, -1, 1)), s = new THREE.Shape().absarc(0, 0, r, a, b, false).absarc(0, 0, r, Math.PI - b, Math.PI - a, false);
      add(o, cut(s, 0.026), tone(color, rand(0.8, 1.1)), at([0, 0, 0.068 + rand(-0.003, 0.003)]), [0.7, 0, 0.22], true); // painted to be found in the dark
      for (const x of [-0.035, 0.035]) nail(o, [x + rand(-0.01, 0.01), (lo + hi) / 2 + rand(-0.03, 0.03), 0.102]);
    }
    const s = new THREE.Shape();
    LETTERS[letter](s, () => { const h = new THREE.Path(); s.holes.push(h); return h; });
    add(o, cut(s, 0.024), 0xf4ead2, at([0, 0, 0.104]), [0.7, 0, 0.45], true);
    sheet(o, (u, v) => { const q = [[0.6, 0.05], [0.6, 0.118], [0.655, 0.118], [0.655, 0.05]], t = v * 3, k = Math.min(2, Math.floor(t)), r = lerp(q[k][0], q[k + 1][0], t - k), a = u * TAU; return [Math.sin(a) * r, Math.cos(a) * r, lerp(q[k][1], q[k + 1][1], t - k)]; }, 40, 3, () => tone(0xf4ead2, rand(0.82, 1)), [0.75, 0, 0.28]);
    for (let i = 0; i < 14; i++) { const a = ((i + 0.5) / 14) * TAU; add(o, bead, 0xffb45a, at([Math.sin(a) * 0.628, Math.cos(a) * 0.628, 0.135], 0.021), [1, 0, 1.7]); }
  });
  for (const face of [0, Math.PI]) group(out, at([0, 1.1, 0], 1, [0, face, -0.02]), (o) => {
    board(o, [0.56, 0.265, 0.022], 0xe6d9ba, [0, 0, 0.08], [0, 0, 0], { text: 'days', edge: 0x9a7a55 });
    for (const x of [-0.25, 0.25]) nail(o, [x, 0.1, 0.092]);
  });
  // It stands in a bucket of stones.
  sheet(out, spin([[0.16, 0], [0.2, 0.28], [0.212, 0.285], [0.205, 0.3], [0.19, 0.29], [0.18, 0.2]]), 22, 10, 0xa9b0b4, TIN);
  for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.05 + 0.025 * Math.sqrt(i) * 1.3; add(out, nub, tone(0x8f877c, rand(0.7, 1.2)), at([Math.sin(a) * r, 0.27 + rand(-0.01, 0.03), Math.cos(a) * r], [rand(0.04, 0.06), rand(0.03, 0.045), rand(0.04, 0.06)], [rand(0, 3), rand(0, 3), 0])); }
}
Object.entries({ A: 0xb52d22, B: 0x2069a0, C: 0x3c7f2c }).forEach(([k, c]) => (BUILD[k] = (out) => signpost(out, k, c)));

BUILD.feed = (out) => {
  const neck = 0.36, LINEN = 0xdcc8a0, side = new THREE.SplineCurve([[0.15, 0], [0.18, 0.05], [0.176, 0.14], [0.142, 0.25], [0.07, 0.325], [0.036, neck]].map((p) => new THREE.Vector2(...p)));
  // Square in plan where it is full, pleated where the string gathers it.
  const sack = (u, v, lift = 0) => {
    const { x, y } = side.getPoint(clamp(v, 0, 1)), a = u * TAU, sin = Math.sin(a), cos = Math.cos(a);
    const r = x * (Math.abs(sin) ** 3 + Math.abs(cos) ** 3) ** (-1 / 3) * (1 + 0.2 * smooth(v, 0.45, 1) * Math.cos(a * 10 + Math.sin(a * 2)) + 0.03 * Math.sin(a * 3 + y * 22)) + lift;
    return [sin * r * 1.12, y, cos * r * 0.9];
  };
  const grime = (x, y, z) => 0.62 + 0.38 * smooth(y, -0.02, 0.1) + 0.06 * lumps(x * 20, y * 20, z * 20);
  shade(sheet(out, sack, 48, 22, (u) => [6, 8].includes(Math.min(Math.floor(u * 48), 47 - Math.floor(u * 48))) ? RED : LINEN, CLOTH, 'linen'), grime);
  shade(sheet(out, (u, v) => sack(lerp(-0.105, 0.105, u), lerp(0.2, 0.72, v), 0.0012), 14, 10, LINEN, CLOTH, 'feed'), grime);
  shade(sheet(out, (u, v) => { const a = u * TAU, r = lerp(0.034, 0.088, v ** 0.8) * (1 + 0.3 * v * Math.cos(a * 9)); return [Math.sin(a) * r, neck + 0.13 * v + 0.014 * v * Math.sin(a * 5), Math.cos(a) * r]; }, 54, 5, LINEN, CLOTH, 'linen'), (x, y) => 0.45 + 0.6 * smooth(y, neck, neck + 0.1));
  for (const y of [-0.006, 0.006]) rope(out, Array.from({ length: 13 }, (_, i) => [Math.sin((i / 12) * TAU) * 0.044, neck + y, Math.cos((i / 12) * TAU) * 0.042]), 0.0065, 0x8a5a2a);
  for (const s of [-1, 1]) {
    rope(out, [[0, neck, 0.046], [s * 0.05, neck + 0.03, 0.06], [s * 0.085, neck + 0.005, 0.066], [s * 0.05, neck - 0.022, 0.062], [0, neck, 0.048]], 0.0055, 0x8a5a2a);
    rope(out, [[0, neck, 0.048], [s * 0.022, neck - 0.04, 0.085], [s * 0.034, neck - 0.09, 0.115]], 0.0055, 0x8a5a2a);
  }
  add(out, bead, 0x8a5a2a, at([0, neck, 0.05], [0.013, 0.012, 0.01]), CLOTH);
  // A mouse has been at the corner.
  sheet(out, (u, v) => { const a = u * TAU, r = v * (0.024 + 0.008 * Math.sin(a * 5)); return sack(0.115 + (Math.sin(a) * r) / 1.1, 0.13 + Math.cos(a) * r * 2.6, 0.002); }, 20, 2, 0x3a2410);
  grains(out, Array.from({ length: 70 }, (_, i) => { const r = 0.085 * Math.sqrt(i / 70), a = i * 2.39996; return [0.155 + Math.sin(a) * r, 0.006 + 0.055 * (1 - r / 0.085) ** 1.3, 0.165 + Math.cos(a) * r * 0.8]; }), 0.024);
  grains(out, Array.from({ length: 14 }, () => [0.12 + rand(-0.14, 0.12), 0.005, 0.2 + rand(-0.02, 0.09)]), 0.024);
};

// A flat strap along a curve: `wide` is the direction of its width. Dark at the edges, stitched beside them.
const LEATHER = 0x6b3d22;
function strap(out, points, wide, width) {
  const curve = new THREE.CatmullRomCurve3(points.map(V)), n = Math.ceil(curve.getLength() / 0.012), w = V(wide);
  return sheet(out, (u, v) => curve.getPoint(clamp(u, 0, 1)).addScaledVector(w, (v - 0.5) * width).toArray(), n, 6, (u, v) => { const row = Math.floor(v * 6); return row % 5 === 0 ? tone(LEATHER, 0.6) : (row === 1 || row === 4) && Math.floor(u * n) % 2 ? 0xc9a26a : LEATHER; }, [0.55, 0, 0]);
}
BUILD.vest = (out) => {
  // A decoy hen wears it: stuffed sacking on two pegs, with a whittled head and nails for eyes.
  const sacking = (f, nu, nv) => shade(sheet(out, f, nu, nv, 0xb8955e, CLOTH, 'linen'), (x, y) => 0.55 + 0.45 * smooth(y, 0.08, 0.28));
  sacking((u, v) => { const a = u * TAU, b = v * Math.PI, r = Math.sin(b); return [Math.sin(a) * r * 0.165, 0.25 - Math.cos(b) * 0.16, Math.cos(a) * r * 0.22 - 0.03]; }, 26, 16);
  sacking((u, v) => { const [x, y, z] = spin([[0.1, 0.33], [0.068, 0.41], [0.046, 0.47]])(u, v); return [x, y, z + 0.05 + v * 0.035]; }, 18, 4);
  board(out, [0.24, 0.022, 0.2], 0x8a5a34, [0, 0.011, -0.01]);
  for (const s of [-1, 1]) add(out, rod, 0xa9774a, at([s * 0.06, 0.06, -0.01], [0.011, 0.12, 0.011]), PAINT);
  add(out, ball, 0xb5814e, at([0, 0.495, 0.088], [0.046, 0.05, 0.053]), PAINT);
  add(out, cone, 0xd99a22, at([0, 0.487, 0.162], [0.021, 0.06, 0.017], [Math.PI / 2 + 0.1, 0, 0]), PAINT);
  for (let i = 0; i < 3; i++) add(out, ball, RED, at([0, 0.553 + (i === 1 ? 0.012 : 0), 0.118 - i * 0.032], [0.009, 0.028, 0.021], [-0.25 * i + 0.2, 0, 0]), PAINT);
  for (const s of [-1, 1]) { nail(out, [s * 0.041, 0.507, 0.114], 0.009, 0x17130f); add(out, ball, RED, at([s * 0.012, 0.452, 0.142], [0.01, 0.022, 0.011]), PAINT); }
  // Chest: a washboard, beaten out to make room for a breast and dented by beaks.
  const dents = [[0.05, 0.03], [-0.045, -0.035], [0.015, -0.085]];
  group(out, at([0, 0.232, 0.188], 1, [-0.14, 0, 0]), (o) => {
    sheet(o, (u, v) => { const x = lerp(-0.108, 0.108, u), y = lerp(-0.13, 0.085, v); return [x, y, 0.012 + 0.04 * Math.cos(x * 13) * Math.cos((y + 0.02) * 12) + 0.0045 * Math.sin(v * TAU * 12) - dents.reduce((d, [a, b]) => d + 0.022 * Math.exp(-((x - a) ** 2 + (y - b) ** 2) / 0.00022), 0)]; }, 24, 60, 0x9ca3a7, [0.52, 0.8, 0]);
    for (const x of [-1, 1]) board(o, [0.034, 0.4, 0.03], 0xc79a62, [x * 0.125, 0, 0]);
    board(o, [0.218, 0.088, 0.022], 0xd2a86e, [0, 0.142, 0.004], [0, 0, 0], { text: 'proof' });
    for (const y of [0.09, -0.143]) board(o, [0.22, 0.022, 0.032], 0xc79a62, [0, y, 0.006]);
    for (const x of [-0.125, 0.125]) for (const y of [0.16, 0.09, -0.143]) nail(o, [x, y, 0.016], 0.007);
  });
  // Back and flanks: a baking tray bent over like a saddle, bun cups outwards.
  const tray = (u, v) => { const a = lerp(-2.1, 2.1, u), z = lerp(-0.2, 0.05, v), r = Math.sqrt(1 - ((z + 0.03) / 0.27) ** 2); return [Math.sin(a) * 0.192 * r, 0.25 + Math.cos(a) * 0.182 * r, z]; };
  shade(sheet(out, tray, 36, 8, 0x7d858a, TIN), (x, y, z) => 0.8 + 0.3 * lumps(x * 18, y * 18, z * 18));
  for (const v of [0, 1]) rope(out, Array.from({ length: 19 }, (_, i) => tray(i / 18, v)), 0.006, 0x9aa2a6, TIN, 0);
  for (const u of [0, 1]) rope(out, Array.from({ length: 5 }, (_, i) => tray(u, i / 4)), 0.006, 0x9aa2a6, TIN, 0);
  const cup = lathe([[0.045, -0.004], [0.047, 0.003], [0.041, 0.004], [0.034, 0.032], [0.029, 0.035], [0, 0.035]], 14);
  for (const s of [-1, 1]) for (const [a, v] of [[0.95, 0.76], [0.95, 0.28], [1.6, 0.76], [1.6, 0.28]]) add(out, cup, tone(0x8a9296, rand(0.8, 1.15)), at(tray(0.5 + (s * a) / 4.2, v), 1, [0, 0, -s * a]), TIN);
  // Straps, buckles and fencing wire
  for (const s of [-1, 1]) {
    strap(out, [[s * 0.095, 0.336, 0.191], [s * 0.095, 0.4, 0.183], [s * 0.095, 0.434, 0.166], [s * 0.1, 0.437, 0.1], [s * 0.108, 0.42, 0.02], [s * 0.108, 0.405, -0.06]], [1, 0, 0], 0.036);
    add(out, new THREE.TorusGeometry(0.028, 0.005, 6, 4), 0xd9a441, at([s * 0.095, 0.377, 0.19], [1, 1, 1], [-0.14, 0, Math.PI / 4]), BRASS);
    nail(out, [s * 0.095, 0.344, 0.191], 0.006);
    rope(out, Array.from({ length: 8 }, (_, i) => (i % 2 ? [s * 0.143, 0.15 + i * 0.024, 0.198 - i * 0.004] : [...tray(0.5 + s * lerp(0.44, 0.22, i / 7), 1).slice(0, 2), 0.056])), 0.003, 0x8b9094, STEEL, 0, 5);
  }
  sheet(out, (u, v) => { const a = u * TAU, s = Math.sin(a), c = Math.cos(a); return [Math.sign(s) * Math.abs(s) ** 0.75 * 0.203, 0.235 + (v - 0.5) * 0.036, c * (c > 0 ? 0.27 : 0.225) - 0.02]; }, 60, 6, (u, v) => (Math.floor(v * 6) % 5 === 0 ? tone(LEATHER, 0.6) : LEATHER), [0.55, 0, 0]);
  add(out, new THREE.TorusGeometry(0.036, 0.0065, 6, 4), 0xd9a441, at([0, 0.235, 0.256], 1, [0, 0, Math.PI / 4]), BRASS);
  add(out, rod, 0xd9a441, at([0.011, 0.235, 0.262], [0.004, 0.045, 0.004], [0, 0, Math.PI / 2]), BRASS);
  // Every hen needs a tail.
  for (let i = 0; i < 5; i++) group(out, at([0, 0.29, -0.2], 1, [-0.55, 0, (i - 2) * -0.42]), (o) => {
    add(o, rod, 0xaab2b6, at([0, 0.09, 0], [0.006, 0.2, 0.004]), TIN);
    sheet(o, (u, v) => { const a = u * TAU, r = 1 - v; return [Math.sin(a) * r * 0.03, 0.215 + Math.cos(a) * r * 0.045, 0.014 * (r * r - 1)]; }, 14, 4, 0xa9afb2, [0.4, 0.95, 0]);
  });
};

BUILD.stink = (out) => {
  const W = 0.34, D = 0.31, H = 0.28, BLUE = 0x7f9aa0;
  for (const x of [-1, 1]) for (const z of [-1, 1]) board(out, [0.05, H, 0.05], tone(BLUE, 0.8), [x * (W - 0.03), H / 2, z * (D - 0.03)]);
  for (let side = 0; side < 4; side++) group(out, at([0, 0, 0], 1, [0, (side * Math.PI) / 2, 0]), (o) => {
    const [w, d] = side % 2 ? [D, W] : [W, D];
    for (let i = 0; i < 3; i++) {
      board(o, [w * 2 - (side % 2 ? 0.05 : 0), 0.076, 0.02], BLUE, [0, 0.045 + i * 0.094, d - 0.01], [0, 0, rand(-0.012, 0.012)], { text: i === 1 ? 'milk' : undefined, edge: 0xa58a62 });
      for (const x of [-1, 1]) for (const e of [-0.022, 0.022]) nail(o, [x * (w - 0.035), 0.045 + i * 0.094 + e, d + 0.001], 0.007);
    }
  });
  board(out, [W * 2 - 0.05, 0.02, D * 2 - 0.05], tone(BLUE, 0.5), [0, 0.03, 0]);
  straw(out, 170, (i) => { const a = i * 2.4; return [Math.sin(a) * rand(0.22, 0.31), rand(0.2, 0.29), Math.cos(a) * rand(0.2, 0.28)]; }, 0.17);

  const h = 0.385, GOO = 0xc4f53a, SLIME = [0.08, 0, 0.5], TAPE = [0.38, 0.2, 0], on = egg(h, 0.0015), hu = -0.1, hv = 0.7;
  // More acid than any grass, or it would vanish in it.
  const pale = new THREE.Color(0x9cc42c), sick = new THREE.Color(0x35600f), bruise = new THREE.Color(0x3a2036), ROT = [0.2, 0, 0.3];
  const sores = [[-0.2, 0.86, 0.15], [0.21, 0.62, 0.15], [0.07, 0.57, 0.11], [-0.03, 0.8, 0.07], [-0.24, 0.5, 0.13], [0.36, 0.74, 0.14], [0.5, 0.58, 0.17], [0.66, 0.8, 0.12], [0.12, 0.88, 0.07]].map(([u, v, r]) => [V(egg(h)(u, v)), r]), here = new THREE.Vector3(); // clear of the date
  const sore = (x, y, z) => { here.set(x, y, z); return smooth(Math.max(...sores.map(([p, r]) => 1.25 - p.distanceTo(here) / r)) + 0.3 * lumps(x * 13, y * 13, z * 13), 0, 0.8); };
  const rot = (x, y, z) => pale.clone().lerp(sick, clamp(smooth(-y, -0.25, 0.25) * 0.85 + 0.35 * lumps(x * 9, y * 9, z * 9), 0, 1)).lerp(bruise, sore(x, y, z) * 0.85);
  // The torn edge of the hole: angle, radius.
  const torn = [[0, 0.85], [0.3, 1.35], [0.62, 0.8], [1.25, 1.05], [1.6, 1.5], [1.95, 0.95], [2.7, 0.9], [3.05, 1.2], [3.5, 0.82], [4.25, 1.0], [4.6, 1.45], [4.95, 0.92], [5.65, 1.1], [TAU, 0.85]];
  const spot = (u, k, lift) => { const t = clamp(u, 0, 1) * 13, i = Math.min(12, Math.floor(t)), a = lerp(torn[i][0], torn[i + 1][0], t - i), r = 0.062 * k * lerp(torn[i][1], torn[i + 1][1], t - i); return egg(h, lift)(hu + (Math.sin(a) * r) / 1.2, hv + Math.cos(a) * r); };
  group(out, at([0, 0.45, -0.02], 1, [0.06, 0, -0.08]), (o) => {
    shade(sheet(o, egg(h), 64, 50, 0xffffff, ROT), rot);
    shade(sheet(o, (u, v) => egg(h, 0.0015)((u * 11) / 64, (34 + v * 5) / 50), 11, 5, 0xffffff, ROT, 'best'), rot); // cell for cell on the egg's own grid, or the two would cut through each other
    sheet(o, (u, v) => spot(u, v, 0.002), 13, 3, 0x050703, [1, 0, 0]);
    sheet(o, (u, v) => spot(u, lerp(0.98, 1.1, v), 0.007 - 0.006 * v), 13, 1, 0xc3cc92, SHELL);
    // Cracks, lit from inside.
    for (const path of [[[-0.05, 0.68], [-0.02, 0.61], [0.01, 0.63], [0.04, 0.53], [0.09, 0.55], [0.13, 0.44]], [[-0.15, 0.72], [-0.19, 0.67], [-0.22, 0.7], [-0.27, 0.58], [-0.3, 0.6]], [[-0.1, 0.77], [-0.06, 0.84], [0.02, 0.82], [0.08, 0.88]], [[-0.12, 0.64], [-0.14, 0.57], [-0.11, 0.52], [-0.13, 0.44]], [[0.44, 0.86], [0.49, 0.76], [0.52, 0.78], [0.55, 0.65], [0.61, 0.66], [0.63, 0.54]], [[0.52, 0.78], [0.57, 0.8], [0.6, 0.74]]]) for (const [wide, lift, color, finish] of [[0.02, 0.001, 0x141a08, SHELL], [0.008, 0.0025, 0xb9ff3a, [1, 0, 1.6]]])
      sheet(o, (u, v) => { const t = clamp(u, 0, 1) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(t)), k = t - i; return egg(h, lift)(lerp(path[i][0], path[i + 1][0], k) + (v - 0.5) * wide * 0.5 * (1 - u), lerp(path[i][1], path[i + 1][1], k) + (v - 0.5) * wide * (1 - u)); }, (path.length - 1) * 2, 1, color, finish);
    for (const turn of [0.5, -0.65]) sheet(o, (u, v) => { const a = (u - 0.5) * 0.3, b = (v - 0.5) * 0.055; return egg(h, 0.003 + turn * 0.001)(0.53 + (a * Math.cos(turn) - b * Math.sin(turn)) / 1.7, 0.69 + a * Math.sin(turn) + b * Math.cos(turn)); }, 12, 2, 0x8f9398, TAPE);
    // Something in there is awake, and bored.
    for (const s of [-1, 1]) group(o, at(egg(h, -0.006)(hu + s * 0.022, hv), 1, [-0.5, hu * TAU * 0.6, 0]), (e) => {
      add(e, ball, 0xffc62e, at([0, 0, 0], 0.026), [0.3, 0, 0.8]);
      add(e, bead, 0x050302, at([0, -0.003, 0.022], [0.007, 0.012, 0.007]), [1, 0, 0]);
      add(e, new THREE.SphereGeometry(0.0285, 14, 6, 0, TAU, 0, Math.PI / 2), 0x4d5a24, at([0, 0.001, 0], 1, [0.12, 0, s * -0.12]), SHELL);
    });
    for (const [u, v, l] of [[-0.13, 0.58, 0.07], [-0.09, 0.6, 0.05], [-0.055, 0.59, 0.03]]) { const [x, y, z] = on(u, v); add(o, ball, GOO, at([x, y, z], [0.012, l, 0.01], [-0.25, 0, 0]), SLIME); add(o, ball, GOO, at([x * 1.02, y - l, z * 1.03], [0.016, 0.021, 0.014]), SLIME); }
    for (let i = 0; i < 48; i++) { // cold sweat
      const u = rand(), v = rand(0.35, 0.95), r = rand(0.004, 0.011);
      if (Math.hypot(u - 0.9, v - hv) > 0.12) add(o, drop, 0xb4cf78, at(on(u, v), [r, r * rand(0.9, 2.2), r]), [0.03, 0, 0.12]);
    }
    for (const [lo, hi, w, c] of [[0.42, 0.51, 0.012, 0x7d8186], [0.47, 0.55, -0.02, 0x8f9398]]) sheet(o, (u, v) => egg(h, 0.004 + w * 0.05)(u, lerp(lo, hi, v) + w * Math.sin(u * TAU * 2)), 44, 2, c, TAPE);
    // One foot is already out.
    group(o, at(on(0.79, 0.62), 1.15, [0.1, 0.3, 1.0]), (f) => {
      sheet(f, (u, v) => { const a = u * TAU, r = 0.035 * (Math.floor(u * 9) % 2 ? 1.25 : 0.8) * v; return [Math.sin(a) * r, 0.004, Math.cos(a) * r]; }, 9, 1, 0x0a0d05, [1, 0, 0]);
      add(f, rod, 0x8f8a4a, at([0, 0.055, 0], [0.012, 0.12, 0.012]), SHELL); add(f, bead, 0x8f8a4a, at([0, 0.115, 0], 0.019), SHELL);
      for (const [a, long] of [[-0.75, 0.085], [-0.05, 0.1], [0.7, 0.085], [2.7, 0.05]]) for (const [k, thick, tall, c] of [[0.5, 0.012, 1, 0x8f8a4a], [1.05, 0.006, 0.35, 0x2a2210]]) add(f, cone, c, at([Math.sin(a) * long * k, 0.115 + Math.cos(a) * long * k, 0.012], [thick, long * tall, thick], [0, 0, -a]), SHELL);
    });
  });
  const clockAt = [0.1, 0.425, 0.325], tilt = [-0.16, 0.1, -0.05], R = 0.128;
  group(out, at(clockAt, 1, tilt), (o) => {
    add(o, lathe([[0, -0.05], [R * 0.85, -0.05], [R * 0.97, -0.035], [R, 0], [R, 0.03], [R * 0.97, 0.038], [R * 0.9, 0.038], [R * 0.88, 0.028]], 28), 0xb3261e, at([0, 0, 0], 1, [Math.PI / 2, 0, 0]), [0.3, 0.1, 0]);
    add(o, new THREE.TorusGeometry(R * 0.93, 0.008, 8, 32), 0xd9a441, at([0, 0, 0.037]), BRASS);
    const face = new THREE.CircleGeometry(R * 0.9, 32);
    print(face.attributes.uv, 'clock');
    add(o, face, 0xf3e8cc, at([0, 0, 0.029]), [0.35, 0, 0.12], true);
    add(o, cone, 0x1d1410, at([0.022, 0.02, 0.034], [0.007, 0.075, 0.002], [0, 0, -0.85]), PAINT); // the hour hand
    for (const s of [-1, 1]) {
      group(o, at([s * 0.075, 0.125, -0.005], 1, [0, 0, s * -0.5]), (b) => {
        add(b, lathe([[0.064, 0], [0.066, 0.006], [0.06, 0.028], [0.04, 0.05], [0, 0.058]], 20), 0xd9a441, HOME, BRASS);
        add(b, rod, 0x5a4a2a, at([0, 0, 0], [0.007, 0.05, 0.007]), STEEL); add(b, bead, 0xd9a441, at([0, 0.06, 0], 0.012), BRASS);
      });
      add(o, cone, 0xd9a441, at([s * 0.075, -0.13, 0], [0.016, 0.055, 0.016], [0, 0, Math.PI + s * 0.45]), BRASS);
    }
    add(o, rod, 0x8b9094, at([0, 0.15, 0], [0.005, 0.07, 0.005]), STEEL); add(o, ball, 0x8b9094, at([0, 0.187, 0], [0.024, 0.012, 0.012]), STEEL);
    rope(o, [[-0.06, 0.18, 0], [-0.045, 0.225, 0], [0, 0.24, 0], [0.045, 0.225, 0], [0.06, 0.18, 0]], 0.006, 0xd9a441, BRASS, 0);
  });
  // Too many wires
  for (const [c, points] of [
    [0xc4261c, [[0.2, 0.44, 0.31], [0.32, 0.5, 0.32], [0.35, 0.65, 0.2], [0.24, 0.76, 0.08], [0.07, 0.83, 0.02]]],
    [0xe8b41c, [[0, 0.36, 0.31], [-0.1, 0.33, 0.39], [-0.25, 0.4, 0.38], [-0.3, 0.54, 0.22], [-0.22, 0.67, 0.12]]],
    [0x17151a, [[0.02, 0.5, 0.31], [-0.05, 0.56, 0.35], [-0.17, 0.5, 0.36], [-0.26, 0.44, 0.24]]],
    [0x2f6fb0, [[0.21, 0.4, 0.31], [0.36, 0.36, 0.35], [0.42, 0.48, 0.16], [0.32, 0.6, 0], [0.18, 0.72, -0.08]]],
  ]) { rope(out, points, 0.0065, c, PAINT, 0, 5); add(out, rod, 0xd9a441, at(points.at(-1), [0.012, 0.03, 0.012], [0.6, 0, 0.5]), BRASS); }
  // Its lamp, in a cage
  const top = [0.03, 0.815, -0.01];
  add(out, lathe([[0.062, -0.01], [0.062, 0.012], [0.05, 0.018], [0.03, 0.02]], 18), 0x8b9094, at(top, 1.3), STEEL);
  for (let i = 0; i < 3; i++) add(out, new THREE.TorusGeometry(0.07, 0.004, 5, 14, Math.PI), 0x3b3632, at([top[0], top[1] + 0.045, top[2]], [1, 1.05, 1], [0, (i * Math.PI) / 3, 0]), STEEL);
  add(out, new THREE.TorusGeometry(0.071, 0.004, 5, 20), 0x3b3632, at([top[0], top[1] + 0.06, top[2]], 1, [Math.PI / 2, 0, 0]), STEEL);

  const lamp = [], hand = [];
  add(lamp, lathe([[0.04, 0.01], [0.054, 0.035], [0.055, 0.065], [0.04, 0.095], [0, 0.107]], 16), new THREE.Color(1.5, 1.5, 1.5)); // red glass: any brighter and the film look bleaches it to peach
  add(hand, cone, 0x1d1410, at([0, 0.042, 0.039], [0.0085, 0.11, 0.0025]), PAINT); add(hand, bead, 0x1d1410, at([0, -0.02, 0.039], [0.011, 0.011, 0.003]), PAINT); add(hand, bead, 0xd9a441, at([0, 0, 0.039], [0.01, 0.01, 0.006]), BRASS);
  return { lamp, hand, spots: { lamp: top, dial: [clockAt, tilt] } };
};

// A crop duster, seen from below for a few seconds. Its nose points along +Z.
BUILD.plane = (out) => {
  const hull = lathe([[0, -3.6], [0.22, -3.4], [0.42, -1.6], [0.62, 0.2], [0.66, 1.5], [0.5, 2.1], [0, 2.2]], 14), LIME = 0xc9962e;
  add(out, hull, RED, at([0, 0, 0], 1, [Math.PI / 2, 0, 0]), PAINT);
  for (const [y, z, w] of [[-0.35, 0.7, 5], [1.05, 0.9, 5.4]]) { // two wings, one over the other
    add(out, new THREE.BoxGeometry(w * 2, 0.12, 1.5), CREAM, at([0, y, z]), CLOTH);
    for (const s of [-1, 1]) add(out, new THREE.BoxGeometry(1.1, 0.13, 1.51), RED, at([s * (w - 1), y, z]), CLOTH);
  }
  for (const s of [-1, 1]) { for (const x of [1.4, 3.8]) add(out, new THREE.CylinderGeometry(0.04, 0.04, 1.4, 5), 0x4a3020, at([s * x, 0.35, 0.8]), WOOD); add(out, new THREE.CylinderGeometry(0.34, 0.34, 0.16, 12), 0x241c18, at([s * 0.8, -1.25, 1.1], 1, [0, 0, Math.PI / 2]), PAINT); }
  add(out, new THREE.BoxGeometry(3, 0.09, 0.9), CREAM, at([0, 0.1, -3.1]), CLOTH);
  add(out, new THREE.BoxGeometry(0.09, 1.2, 0.9), LIME, at([0, 0.65, -3.2]), CLOTH);
  add(out, new THREE.CylinderGeometry(1.25, 1.25, 0.02, 20), 0x6b5a48, at([0, 0, 2.35], 1, [Math.PI / 2, 0, 0]), CLOTH); // the propeller, too fast to see
};
const cache = {};
function parts(kind) {
  if (cache[kind]) return cache[kind];
  seed = 7;
  const body = [], { spots, ...more } = BUILD[kind](body) ?? {};
  return (cache[kind] = { spots, body: mergeGeometries(body), ...Object.fromEntries(Object.entries(more).map(([k, g]) => [k, mergeGeometries(g)])) });
}
export function makeProp(kind) {
  const g = parts(kind), root = new THREE.Group();
  const mesh = (geo, parent = root) => {
    const m = new THREE.Mesh(geo, look());
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  mesh(g.body);
  if (g.lid) { root.lid = mesh(g.lid); root.lid.position.set(0, 1.0, -0.55); }
  if (g.lamp) {
    root.lamp = mesh(g.lamp); root.lamp.position.set(...g.spots.lamp);
    root.lamp.material = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xff3a20 }); // its own, so two bombs can blink out of step
    root.lamp.castShadow = false;
    const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), eye = new THREE.Vector3(), here = new THREE.Vector3();
    shine.position.y = 0.055;
    shine.onBeforeRender = (r, s, camera) => {
      const m = shine.matrixWorld, far = eye.setFromMatrixPosition(camera.matrixWorld).sub(here.setFromMatrixPosition(m)).length();
      shine.material.color.copy(root.lamp.material.color).multiplyScalar(1.4); // it blinks along with the lamp
      m.scale(here.setScalar(Math.max(0.42, (far / 5) ** 0.75))); // shrinks more slowly than the bomb, so the thing you must find shows from afar
      for (let i = 0; i < 3; i++) m.elements[12 + i] += eye.getComponent(i) * Math.min(0.5, 0.35 / far); // in front of the egg, not halfway into it
    };
    root.lamp.add(shine);
    const dial = new THREE.Group(), [spot, tilt] = g.spots.dial; // it holds the clock's tilt: all the hand needs is rotation.z, 0 at twelve
    dial.position.set(...spot); dial.rotation.set(...tilt);
    root.add(dial);
    root.hand = mesh(g.hand, dial);
  }
  return root;
}
