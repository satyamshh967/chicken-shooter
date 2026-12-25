// The building blocks every map is made from. Outside a browser there are no textures, but the rest works, so tests can
// build a map in node and check that every place can be reached.
import * as THREE from 'three';
import { ARENA } from './sim.js';
import { tint, at } from './models.js';
import { Q, surface } from './quality.js';

export const rand = (a, b) => a + Math.random() * (b - a);
const lattice = Float32Array.from({ length: 4096 }, Math.random);
export function noise(x, z) {
  const h = (i, j) => lattice[((j & 63) << 6) | (i & 63)];
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}

export function texture(size, draw) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const planks = () => texture(512, (g, s) => {
  for (let i = 0; i < 6; i++) {
    const w = s / 6, v = 175 + rand(-22, 22);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(i * w, 0, w, s);
    for (let k = 0; k < 46; k++) {
      g.fillStyle = `rgba(${Math.random() < 0.6 ? '30,20,15' : '255,250,240'},${rand(0.03, 0.14)})`;
      g.fillRect(i * w + rand(0, w), rand(-80, s), rand(1, 3), rand(40, 300));
    }
    g.fillStyle = 'rgba(15,8,5,.85)';
    g.fillRect(i * w, 0, 4, s);
    for (const y of [40, 296]) { g.beginPath(); g.arc(i * w + w / 2, y, 4, 0, 7); g.fill(); }
  }
});
const straw = () => texture(512, (g, s) => {
  g.fillStyle = '#c79a45';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 6500; i++) {
    g.strokeStyle = `hsla(${rand(34, 48)},${rand(45, 75)}%,${rand(28, 78)}%,.75)`;
    g.lineWidth = rand(0.8, 2.2);
    const x = rand(0, s), y = rand(0, s), a = rand(-0.5, 0.5), l = rand(12, 42);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
});
const corrugated = () => texture(256, (g, s) => {
  for (let x = 0; x < s; x++) { const v = 165 + 60 * Math.sin((x / s) * Math.PI * 16); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, s); }
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(120,60,25,${rand(0.05, 0.3)})`; g.fillRect(rand(0, s), rand(0, s), rand(2, 9), rand(20, 90)); }
});

const stones = () => texture(512, (g, s) => {
  g.fillStyle = '#4a443e';
  g.fillRect(0, 0, s, s);
  for (let row = 0; row < 6; row++) for (let x = rand(-60, 0); x < s; ) {
    const w = rand(55, 125), v = rand(120, 185), h = s / 6;
    g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.92})`;
    g.beginPath(); g.roundRect(x + 3, row * h + 3, w - 6, h - 6, 16); g.fill();
    for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,36,30' : '235,230,220'},.16)`; g.fillRect(x + rand(6, w - 14), row * h + rand(6, h - 14), rand(2, 9), rand(2, 7)); }
    x += w;
  }
});

// Materials are shared by all maps, so going to another map does not draw their pictures again.
let shared;
function materials() {
  const plankMap = planks(), strawMap = straw(), tinMap = corrugated(), stoneMap = stones();
  const wood = (color) => surface({ color, map: plankMap, bumpMap: plankMap, bumpScale: 2.5, roughness: 0.85 });
  const metal = (color, metalness = 0.65, roughness = 0.5) => surface({ color, map: tinMap, bumpMap: tinMap, bumpScale: 3, metalness, roughness });
  const rock = (color) => surface({ color, map: stoneMap, bumpMap: stoneMap, bumpScale: 5, roughness: 0.95 });
  const paint = (color, roughness = 0.5, metalness = 0) => surface({ color, roughness, metalness });
  return {
    wood, metal, rock, paint,
    red: wood(0xc4362a), white: wood(0xf3e8d4), brown: wood(0x9a6b42), grey: wood(0x8d8074), stone: rock(0xb5aca0),
    hay: surface({ map: strawMap, bumpMap: strawMap, bumpScale: 4, roughness: 1 }), tin: metal(0xaeb6bc), roof: metal(0x6b5a58, 0.4, 0.6),
    teal: paint(0x23777f, 0.3), rubber: paint(0x17151a, 0.92), yellow: paint(0xe8a31c), steel: paint(0x5c6167, 0.45, 0.9), dark: paint(0x120c0a, 1),
    lamp: new THREE.MeshBasicMaterial(), // the world turns it up at dusk
  };
}

export function makeKit() {
  const mat = (shared ??= materials()), { red, white, brown, grey, stone, hay, rubber, lamp, dark, steel, yellow, teal } = mat;
  const boxes = [], batches = new Map(), lights = [], leaves = [], turning = [];
  // Adds a shape to the map. Everything of one material becomes a single mesh.
  const put = (geo, material, p, r = [0, 0, 0], s = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(at(p, s, r));
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(g);
  };
  // Box whose texture keeps the same scale whatever its size.
  const slab = (w, h, d, per = 2) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, off = Math.random();
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], f) => {
      for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * (u / per) + off, uv.getY(i) * (v / per));
    });
    return g;
  };
  // Something you cannot walk through, standing on the ground. Everything solid must be made of these.
  const solid = (x, z, w, d, top) => boxes.push({ x, z, hx: w / 2, hz: d / 2, top });

  const bale = (x, z, level = 0, turn = false) => {
    const [w, d] = turn ? [1.3, 2.4] : [2.4, 1.3], y = level * 1.2;
    put(slab(w, 1.2, d, 1.6), hay, [x, y + 0.6, z], [0, rand(-0.05, 0.05), 0]);
    for (const e of [-0.6, 0.6]) put(new THREE.BoxGeometry(turn ? 1.34 : 0.05, 1.23, turn ? 0.05 : 1.34), brown, [x + (turn ? 0 : e), y + 0.6, z + (turn ? e : 0)]);
    solid(x, z, w, d, y + 1.2);
  };
  const crate = (x, z, level = 0, s = 1.4) => {
    const y = level * s + s / 2;
    put(slab(s * 0.94, s * 0.94, s * 0.94, 1.4), brown, [x, y, z]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const e = (s / 2) * 0.93;
      put(slab(s, 0.13, 0.13), grey, [x, y + a * e, z + b * e]);
      put(slab(0.13, 0.13, s), grey, [x + a * e, y + b * e, z]);
      put(slab(0.13, s, 0.13), grey, [x + a * e, y, z + b * e]);
    }
    solid(x, z, s, s, (level + 1) * s);
  };
  const roll = (x, z) => {
    put(new THREE.CylinderGeometry(1.3, 1.3, 1.7, 32), hay, [x, 1.3, z], [0, 0, Math.PI / 2]);
    solid(x, z, 1.7, 2.4, 2.4);
  };
  // Chest height, so crouching behind one hides you.
  const wall = (x, z, len, turn = false) => {
    const [w, d] = turn ? [0.7, len] : [len, 0.7];
    put(slab(w, 1.1, d, 2.4), stone, [x, 0.55, z]);
    put(slab(w + 0.14, 0.16, d + 0.14, 2.4), stone, [x, 1.16, z]);
    solid(x, z, w, d, 1.24);
  };
  // A tree goes to `out`: k.leaves if it stands in the yard, the list you were given if it is only scenery.
  const tree = (out, x, z, h, hue, size = 1) => {
    out.push(tint(new THREE.CylinderGeometry(0.3 * size, 0.55 * size, h, 7), 0x3b2a20, at([x, h / 2, z])));
    for (let k = 0; k < 34; k++) {
      const g = new THREE.IcosahedronGeometry(rand(0.6, 1.35) * size, Q.grass < 1 && (Q.plain || out !== leaves) ? 0 : 1), p = g.attributes.position, q = rand(0, 9);
      for (let v = 0; v < p.count; v++) { const f = 0.5 + noise(p.getX(v) * 1.6 + q, p.getY(v) * 1.6 + p.getZ(v)); p.setXYZ(v, p.getX(v) * f, p.getY(v) * f, p.getZ(v) * f); }
      out.push(tint(g, new THREE.Color().setHSL(hue + rand(-0.02, 0.02), 0.7, rand(0.14, 0.34)), at([x, h + 0.8 * size, z]).multiply(at(new THREE.Vector3().randomDirection().multiplyScalar(rand(1, 2.9) * size).toArray()))));
    }
  };
  // A warm pool of light at a place worth finding in the dark.
  const lantern = (x, z) => {
    put(slab(0.18, 3.4, 0.18), grey, [x, 1.7, z]);
    put(new THREE.BoxGeometry(0.3, 0.42, 0.3), lamp, [x, 3.5, z]);
    put(new THREE.ConeGeometry(0.34, 0.24, 4), rubber, [x, 3.83, z], [0, Math.PI / 4, 0]);
    solid(x, z, 0.3, 0.3, 3.8);
    lights.push([x, 3.2, z + 0.5]);
  };
  // Poles with a string of bulbs from each one to the next.
  const strings = (poles) => {
    for (const [x, z] of poles) { put(slab(0.2, 5, 0.2), grey, [x, 2.5, z]); solid(x, z, 0.3, 0.3, 5); }
    poles.forEach(([x, z], i) => {
      const [x2, z2] = poles[(i + 1) % poles.length];
      const wire = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 4.9, z), new THREE.Vector3((x + x2) / 2, 3.4, (z + z2) / 2), new THREE.Vector3(x2, 4.9, z2));
      put(new THREE.TubeGeometry(wire, 20, 0.018, 4), rubber, [0, 0, 0]);
      for (const p of wire.getSpacedPoints(12).slice(1, -1)) put(new THREE.SphereGeometry(0.09, 10, 8), lamp, [p.x, p.y - 0.1, p.z]);
    });
  };
  const fence = (wood = grey) => {
    for (let i = -ARENA; i <= ARENA; i += 3) for (const s of [-1, 1]) {
      const e = s * (ARENA + 0.5);
      put(slab(0.24, 1.9, 0.24), wood, [i, 0.95, e], [0, 0, rand(-0.06, 0.06)]);
      put(slab(0.24, 1.9, 0.24), wood, [e, 0.95, i], [rand(-0.06, 0.06), 0, 0]);
      if (i < ARENA) for (const y of [0.65, 1.35]) {
        put(slab(3.1, 0.2, 0.08), wood, [i + 1.5, y, e], [0, 0, rand(-0.03, 0.03)]);
        put(slab(0.08, 0.2, 3.1), wood, [e, y, i + 1.5], [rand(-0.03, 0.03), 0, 0]);
      }
    }
  };
  // The hen house, where lost chicks go. Its ramp points to -x, so `coop` of a map is at [x - 4.4, z].
  const henhouse = (X, Z) => {
    put(slab(4, 2.2, 3.4), white, [X, 1.7, Z]);
    put(slab(4.1, 0.6, 3.5), brown, [X, 0.3, Z]);
    const gable = new THREE.ExtrudeGeometry(new THREE.Shape([[-1.7, 0], [0, 1.5], [1.7, 0]].map((p) => new THREE.Vector2(...p))), { depth: 4, bevelEnabled: false });
    put(gable, white, [X - 2, 2.8, Z], [0, Math.PI / 2, 0]);
    for (const s of [-1, 1]) put(slab(4.8, 0.14, 2.6), red, [X, 3.55, Z + s * 0.95], [s * 0.72, 0, 0]);
    put(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 28), brown, [X - 2.03, 1.45, Z], [0, 0, Math.PI / 2]);
    put(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 28), dark, [X - 2.05, 1.45, Z], [0, 0, Math.PI / 2]);
    put(slab(2.1, 0.1, 0.9), brown, [X - 2.85, 0.45, Z], [0, 0, 0.45]);
    solid(X, Z, 4.2, 3.6, 3.6);
  };
  return { mat, boxes, batches, lights, leaves, turning, put, slab, solid, bale, crate, roll, wall, tree, lantern, strings, fence, henhouse, noise, rand, texture, tint, at };
}
