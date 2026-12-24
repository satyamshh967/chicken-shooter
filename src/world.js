import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, smooth, nightAt } from './sim.js';
import { tint, at } from './models.js';

const LAND = ARENA + 12; // half-size of the detailed ground, past the fence
// Three moods, blended by the height of the sun.
const mood = (day, dusk, night) => ({ day: new THREE.Color(day), dusk: new THREE.Color(dusk), night: new THREE.Color(night) });
const FOG = mood(0x9fb8d0, 0xb8705a, 0x0b1226), SKYLIGHT = mood(0xbcd4ff, 0x8fa6d8, 0x5f7fd0);
const sky3 = { uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uDay: { value: 1 }, uDusk: { value: 0 }, uNight: { value: 0 } };
const rand = (a, b) => a + Math.random() * (b - a);
const wind = { value: 0 };

const lattice = Float32Array.from({ length: 4096 }, Math.random);
function noise(x, z) {
  const h = (i, j) => lattice[((j & 63) << 6) | (i & 63)];
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
// 1 on the worn dirt between the buildings, 0 in the grass.
function dirt(x, z) {
  const path = Math.max(1 - Math.abs(x + Math.sin(z * 0.15) * 3) / 4.5, 1 - Math.abs(z - 1 + Math.sin(x * 0.12) * 3) / 4);
  return THREE.MathUtils.smoothstep(path + (noise(x * 0.45, z * 0.45) - 0.5) * 1.3 + (noise(x * 1.7, z * 1.7) - 0.5) * 0.5, 0.05, 0.5);
}

function texture(size, draw) {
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

function sway(material, amount) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind;
    s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float ph = instanceMatrix[3].x * .35 + instanceMatrix[3].z * .28;
      float bend = max(position.y, 0.) * ${amount.toFixed(3)};
      transformed.x += (sin(uWind * 1.7 + ph) + .4 * sin(uWind * 4.1 + ph * 3.)) * bend;
      transformed.z += cos(uWind * 1.3 + ph) * bend * .6;`);
  };
  material.customProgramCacheKey = () => 'sway' + amount;
  return material;
}

function sky() {
  return new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...sky3, uWind: wind },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uSun, uMoon; uniform float uWind, uDay, uDusk, uNight;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, r = 0.; for (int i = 0; i < 5; i++) { r += a * n(p); p = p * 2.03 + 7.1; a *= .5; } return r; }
      void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.), s = max(dot(d, uSun), 0.);
        vec3 dusk = mix(vec3(1.0, .46, .2), vec3(.6, .3, .33), smoothstep(0., .2, y));
        dusk = mix(dusk, vec3(.06, .16, .34), smoothstep(.08, .6, y));
        vec3 day = mix(vec3(.62, .74, .86), vec3(.1, .27, .62), smoothstep(0., .65, y));
        vec3 dark = mix(vec3(.022, .034, .075), vec3(.004, .008, .026), smoothstep(0., .6, y));
        vec3 c = mix(mix(dark, day, uDay), dusk, uDusk);
        float up = 1. - uNight, m0 = max(dot(d, uMoon), 0.);
        c += up * (mix(vec3(1., .5, .16), vec3(.5, .45, .35), uDay * (1. - uDusk)) * (pow(s, 6.) * .5 + pow(s, 60.) * 1.1) + vec3(1., .8, .5) * smoothstep(.9988, .9994, s) * 9.);
        if (uNight > .01 && d.y > 0.) {
          vec2 q = d.xz / (d.y + .35) * 58.; vec2 id = floor(q); float r = h(id);
          vec2 at = fract(q) - .5 - (vec2(h(id + 3.1), h(id + 7.7)) - .5) * .6;
          c += uNight * smoothstep(.1, .0, length(at)) * step(.93, r) * (.4 + 1.6 * h(id + 1.7)) * (.7 + .3 * sin(uWind * 3. + r * 90.)) * smoothstep(0., .25, d.y);
          float disc = smoothstep(.99885, .9990, m0);
          c = mix(c, vec3(1.5, 1.6, 1.8) * (.72 + .4 * n(d.xy * 46.)), disc * uNight);
          c += uNight * vec3(.3, .4, .7) * (pow(m0, 40.) * .25 + pow(m0, 500.) * .5);
        }
        if (d.y > .01) {
          vec2 p = d.xz / (d.y + .14) * 1.9 + uWind * .006;
          float m = smoothstep(.44, .72, fbm(p)) * smoothstep(.01, .16, d.y);
          float lit = clamp(fbm(p) - fbm(p + uSun.xz * .22) + .45, 0., 1.);
          vec3 puff = mix(mix(vec3(.02, .028, .055), vec3(.09, .11, .19), lit), mix(vec3(.5, .56, .66), vec3(1.15, 1.12, 1.06), lit), uDay);
          puff = mix(puff, mix(vec3(.34, .17, .25), vec3(1.5, .72, .38), lit) * (.75 + s * .7), uDusk);
          c = mix(c, puff, m * .88);
        }
        if (d.y < 0.) c = mix(c, vec3(.13, .1, .05) * (.12 + .88 * up), smoothstep(0., -.08, d.y));
        gl_FragColor = vec4(c, 1.);
      }`,
  }));
}

export function buildWorld(scene, renderer) {
  const boxes = [], batches = new Map();
  const put = (geo, mat, p, r = [0, 0, 0], s = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(at(p, s, r));
    batches.set(mat, [...(batches.get(mat) ?? []), g]);
  };
  // Box whose texture keeps the same scale whatever its size.
  const slab = (w, h, d, per = 2) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, off = Math.random();
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], f) => {
      for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * (u / per) + off, uv.getY(i) * (v / per));
    });
    return g;
  };
  const solid = (x, z, w, d, top) => boxes.push({ x, z, hx: w / 2, hz: d / 2, top });

  const plankMap = planks(), strawMap = straw(), tinMap = corrugated(), stoneMap = stones();
  const wood = (color) => new THREE.MeshStandardMaterial({ color, map: plankMap, bumpMap: plankMap, bumpScale: 2.5, roughness: 0.85 });
  const red = wood(0xc4362a), white = wood(0xf3e8d4), brown = wood(0x9a6b42), grey = wood(0x8d8074);
  const hay = new THREE.MeshStandardMaterial({ map: strawMap, bumpMap: strawMap, bumpScale: 4, roughness: 1 });
  const tin = new THREE.MeshStandardMaterial({ color: 0xaeb6bc, map: tinMap, bumpMap: tinMap, bumpScale: 3, metalness: 0.65, roughness: 0.5 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x6b5a58, map: tinMap, bumpMap: tinMap, bumpScale: 3, metalness: 0.4, roughness: 0.6 });
  const teal = new THREE.MeshPhysicalMaterial({ color: 0x23777f, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.35 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17151a, roughness: 0.92 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe8a31c, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x5c6167, metalness: 0.9, roughness: 0.45 });
  const lamp = new THREE.MeshBasicMaterial();
  const dark = new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 1 });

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

  // Coop
  put(slab(4, 2.2, 3.4), white, [18, 1.7, 9]);
  put(slab(4.1, 0.6, 3.5), brown, [18, 0.3, 9]);
  const gable = new THREE.ExtrudeGeometry(new THREE.Shape([[-1.7, 0], [0, 1.5], [1.7, 0]].map((p) => new THREE.Vector2(...p))), { depth: 4, bevelEnabled: false });
  put(gable, white, [16, 2.8, 9], [0, Math.PI / 2, 0]);
  for (const s of [-1, 1]) put(slab(4.8, 0.14, 2.6), red, [18, 3.55, 9 + s * 0.95], [s * 0.72, 0, 0]);
  put(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 28), brown, [15.97, 1.45, 9], [0, 0, Math.PI / 2]);
  put(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 28), dark, [15.95, 1.45, 9], [0, 0, Math.PI / 2]);
  put(slab(2.1, 0.1, 0.9), brown, [15.15, 0.45, 9], [0, 0, 0.45]);
  solid(18, 9, 4.2, 3.6, 3.6);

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
  const bale = (x, z, level = 0, turn = false) => {
    const [w, d] = turn ? [1.3, 2.4] : [2.4, 1.3], y = level * 1.2;
    put(slab(w, 1.2, d, 1.6), hay, [x, y + 0.6, z], [0, rand(-0.05, 0.05), 0]);
    for (const e of [-0.6, 0.6]) put(new THREE.BoxGeometry(turn ? 1.34 : 0.05, 1.23, turn ? 0.05 : 1.34), brown, [x + (turn ? 0 : e), y + 0.6, z + (turn ? e : 0)]);
    solid(x, z, w, d, y + 1.2);
  };
  bale(-6, -6); bale(-8.4, -6); bale(-7.2, -6, 1);
  bale(7, -7, 0, true); bale(7, -9.4, 0, true); bale(7, -8.2, 1, true);
  bale(4.5, 5); bale(-4.5, 9.5, 0, true); bale(-4.5, 7.1, 0, true);
  bale(-20, -12); bale(-22.4, -12); bale(-21.2, -12, 1); bale(21, -6, 0, true);
  bale(9, 20); bale(11.4, 20); bale(10.2, 20, 1); bale(-13, 21, 0, true); bale(-22, 18);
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
  crate(13, -2); crate(14.4, -2); crate(13.7, -2, 1); crate(-12, -17); crate(-1.5, -12); crate(0.2, 17); crate(1.6, 17); crate(24, 20); crate(-25, 2); crate(22, -17);
  for (const [x, z] of [[-9, 14], [15, -12], [-24, -22]]) {
    put(new THREE.CylinderGeometry(1.3, 1.3, 1.7, 32), hay, [x, 1.3, z], [0, 0, Math.PI / 2]);
    solid(x, z, 1.7, 2.4, 2.4);
  }

  // Low stone walls: chest height, so crouching behind one hides you
  const stone = new THREE.MeshStandardMaterial({ color: 0xb5aca0, map: stoneMap, bumpMap: stoneMap, bumpScale: 5, roughness: 0.95 });
  const wall = (x, z, len, turn = false) => {
    const [w, d] = turn ? [0.7, len] : [len, 0.7];
    put(slab(w, 1.1, d, 2.4), stone, [x, 0.55, z]);
    put(slab(w + 0.14, 0.16, d + 0.14, 2.4), stone, [x, 1.16, z]);
    solid(x, z, w, d, 1.24);
  };
  wall(-20, 23, 8); wall(21, 29, 8); wall(-29, -30, 8, true); wall(26, -24, 7, true); wall(1, 28, 8); wall(-9, -38, 9); wall(9, -37, 8, true);
  wall(29, 9, 8, true); wall(-29, 17, 7); wall(-28, -4, 8, true); wall(17, -44, 8); wall(-20, 44, 7, true); wall(26, 44, 8); wall(46, 8, 5);

  // Hay maze in the east
  bale(35, -10); bale(37.4, -10); bale(35, -10, 1); bale(44, -9, 0, true); bale(44, -6.6, 0, true); bale(44, -7.8, 1, true);
  bale(39, -5.5); bale(41.4, -5.5); bale(35, -3, 0, true); bale(35, -0.6, 0, true); bale(35, -1.8, 1, true); bale(40, 0); bale(42.4, 0); bale(42.4, 0, 1); bale(38.5, 4, 0, true);
  // Odd cover in the outer yard
  bale(-26, 31); bale(-23.6, 31); bale(-24.8, 31, 1); bale(-12, -45, 0, true); bale(-44, 20); bale(20, -36, 0, true); bale(-44, -22); bale(-41.6, -22);
  crate(30, -30); crate(31.4, -30); crate(30, -30, 1); crate(-32, -44); crate(28, 37); crate(-30, 47); crate(4, -45); crate(5.4, -45);
  for (const [x, z] of [[22, -47], [-44, 27], [31, 47], [-2, -34]]) {
    put(new THREE.CylinderGeometry(1.3, 1.3, 1.7, 32), hay, [x, 1.3, z], [0, 0, Math.PI / 2]);
    solid(x, z, 1.7, 2.4, 2.4);
  }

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
  const leaves = [], tree = (out, x, z, h, hue, size = 1) => {
    out.push(tint(new THREE.CylinderGeometry(0.3 * size, 0.55 * size, h, 7), 0x3b2a20, at([x, h / 2, z])));
    for (let k = 0; k < 34; k++) {
      const g = new THREE.IcosahedronGeometry(rand(0.6, 1.35) * size, 1), p = g.attributes.position, q = rand(0, 9);
      for (let v = 0; v < p.count; v++) { const f = 0.5 + noise(p.getX(v) * 1.6 + q, p.getY(v) * 1.6 + p.getZ(v)); p.setXYZ(v, p.getX(v) * f, p.getY(v) * f, p.getZ(v) * f); }
      out.push(tint(g, new THREE.Color().setHSL(hue + rand(-0.02, 0.02), 0.7, rand(0.14, 0.34)), at([x, h + 0.8 * size, z]).multiply(at(new THREE.Vector3().randomDirection().multiplyScalar(rand(1, 2.9) * size).toArray()))));
    }
  };
  for (const z of [35, 40.5, 46]) for (const x of [-12, -5, 2, 9]) {
    const a = x + rand(-0.7, 0.7), b = z + rand(-0.7, 0.7);
    tree(leaves, a, b, 3.1, rand(0.02, 0.2), 0.8);
    solid(a, b, 0.8, 0.8, 3);
  }

  // Lanterns: a warm pool of light at each place worth finding in the dark
  const lights = [[0, 5.4, -17.4], [-4, 3.4, 2]].map((p) => new THREE.PointLight(0xffa850, 0, 24, 1.5).translateX(p[0]).translateY(p[1]).translateZ(p[2]));
  for (const [x, z] of [[-31, -14], [33, -26], [32, 5], [-1.5, 38], [-27, 38]]) {
    put(slab(0.18, 3.4, 0.18), grey, [x, 1.7, z]);
    put(new THREE.BoxGeometry(0.3, 0.42, 0.3), lamp, [x, 3.5, z]);
    put(new THREE.ConeGeometry(0.34, 0.24, 4), rubber, [x, 3.83, z], [0, Math.PI / 4, 0]);
    solid(x, z, 0.3, 0.3, 3.8);
    lights.push(new THREE.PointLight(0xffa850, 0, 24, 1.5).translateX(x).translateY(3.2).translateZ(z + 0.5));
  }
  scene.add(...lights);

  // Fence, lamp posts and the string lights between them
  for (let i = -ARENA; i <= ARENA; i += 3) for (const s of [-1, 1]) {
    const e = s * (ARENA + 0.5);
    put(slab(0.24, 1.9, 0.24), grey, [i, 0.95, e], [0, 0, rand(-0.06, 0.06)]);
    put(slab(0.24, 1.9, 0.24), grey, [e, 0.95, i], [rand(-0.06, 0.06), 0, 0]);
    if (i < ARENA) for (const y of [0.65, 1.35]) {
      put(slab(3.1, 0.2, 0.08), grey, [i + 1.5, y, e], [0, 0, rand(-0.03, 0.03)]);
      put(slab(0.08, 0.2, 3.1), grey, [e, y, i + 1.5], [rand(-0.03, 0.03), 0, 0]);
    }
  }
  const poles = [[-9, -16], [-11, 0], [3, 11], [11, 3], [10, -15]];
  for (const [x, z] of poles) { put(slab(0.2, 5, 0.2), grey, [x, 2.5, z]); solid(x, z, 0.3, 0.3, 5); }
  poles.forEach(([x, z], i) => {
    const [x2, z2] = poles[(i + 1) % poles.length];
    const wire = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 4.9, z), new THREE.Vector3((x + x2) / 2, 3.4, (z + z2) / 2), new THREE.Vector3(x2, 4.9, z2));
    put(new THREE.TubeGeometry(wire, 20, 0.018, 4), rubber, [0, 0, 0]);
    for (const p of wire.getSpacedPoints(12).slice(1, -1)) put(new THREE.SphereGeometry(0.09, 10, 8), lamp, [p.x, p.y - 0.1, p.z]);
  });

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
  scene.add(blades);

  for (const [mat, geos] of batches) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = m.receiveShadow = mat !== lamp;
    scene.add(m);
  }

  // Ground
  const map = texture(2048, (g, s) => {
    const img = g.createImageData(s, s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const x = (i / s - 0.5) * LAND * 2, z = (j / s - 0.5) * LAND * 2, d = dirt(x, z), n = noise(x * 0.3, z * 0.3), f = 0.72 + noise(x * 3, z * 3) * 0.3 + Math.random() * 0.14;
      const k = (j * s + i) * 4;
      img.data[k] = (d * 158 + (1 - d) * (88 + n * 38)) * f;
      img.data[k + 1] = (d * 112 + (1 - d) * (92 + n * 14)) * f;
      img.data[k + 2] = (d * 62 + (1 - d) * 42) * f;
      img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  const grit = texture(256, (g, s) => { for (let i = 0; i < 9000; i++) { const v = rand(60, 200); g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rand(0, s), rand(0, s), rand(1, 4), rand(1, 4)); } });
  grit.repeat.set(40, 40);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(LAND * 2, LAND * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, bumpMap: grit, bumpScale: 1.6, roughness: 0.97 }));
  const far = new THREE.Mesh(new THREE.CircleGeometry(380, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4d4a24, roughness: 1 }));
  far.position.y = -0.06;
  ground.receiveShadow = far.receiveShadow = true;
  scene.add(ground, far);

  const pond = { x: -37, z: 38, r: 8 };
  const shore = new THREE.CircleGeometry(pond.r, 40), edge = shore.attributes.position;
  for (let i = 1; i < edge.count; i++) { const a = Math.atan2(edge.getY(i), edge.getX(i)), k = 0.88 + 0.09 * Math.sin(a * 3) + 0.05 * Math.sin(a * 5 + 1); edge.setXY(i, edge.getX(i) * k, edge.getY(i) * k); }
  const water = new THREE.Mesh(shore.rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d3a3c, roughness: 0.06, metalness: 0.35 }));
  water.position.set(pond.x, 0.02, pond.z);
  water.receiveShadow = true;
  scene.add(water);

  // Instances split into tiles, so only the ones in view are drawn.
  const tiled = [];
  const scatter = (geo, mat, count, reach, place) => {
    const tiles = new Map();
    for (let i = 0; i < count; i++) {
      const p = place(i), key = `${Math.floor(p.x / 18)},${Math.floor(p.z / 18)}`;
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(at([p.x, 0, p.z], [p.s, p.s * rand(0.75, 1.3), p.s], [0, rand(0, 6.3), 0]));
    }
    for (const list of tiles.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      tiled.push({ mesh, reach });
    }
  };
  const blade = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(0.042, 0.5, 1, 3).toNonIndexed(), p = g.attributes.position;
    const color = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let k = 0; k < p.count; k++) {
      const h = p.getY(k) / 0.5 + 0.5;
      p.setXYZ(k, p.getX(k) * (1.05 - h), h * (0.34 + i * 0.03), h * h * 0.2);
      c.setHSL(0.145 + 0.08 * (1 - h), 0.62, 0.1 + h * 0.27).toArray(color, k * 3);
    }
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.applyMatrix4(at([rand(-0.2, 0.2), 0, rand(-0.2, 0.2)], 1, [0, i * 0.9, 0]));
    // Upward normals light the grass like the ground it grows from.
    for (let k = 0, n = g.attributes.normal; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
    blade.push(g);
  }
  const leafy = () => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  const inside = (x, z) => boxes.some((q) => Math.abs(x - q.x) < q.hx && Math.abs(z - q.z) < q.hz);
  scatter(mergeGeometries(blade), sway(leafy(), 0.16), 62000, 60, () => {
    for (;;) {
      const x = rand(-54, 54), z = rand(-54, 54);
      if (dirt(x, z) < Math.random() * 0.6 && !inside(x, z) && Math.hypot(x - pond.x, z - pond.z) > pond.r - 0.6) return { x, z, s: rand(0.55, 1.15) };
    }
  });

  const stalk = [tint(new THREE.CylinderGeometry(0.03, 0.045, 2.7, 5), 0x7d8436, at([0, 1.35, 0])), tint(new THREE.ConeGeometry(0.06, 0.5, 5), 0xc9a45a, at([0, 2.9, 0])), tint(new THREE.CapsuleGeometry(0.075, 0.2, 2, 6), 0xe0a92e, at([0.1, 1.5, 0], 1, [0, 0, -0.35]))];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(1.1, 0.15, 4, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getX(k) / 1.1 + 0.5; p.setXYZ(k, u * 0.95, p.getY(k) * (1.2 - u) + u * 0.5 - u * u * 0.75, 0); }
    g.computeVertexNormals();
    stalk.push(tint(g, new THREE.Color().setHSL(0.17 + (i % 3) * 0.02, 0.5, 0.24), at([0, 0.5 + i * 0.3, 0], 1, [0.5, i * 2.4, 0])));
  }
  // Standing corn inside the fence hides whoever is in it; more grows outside.
  const corn = [{ x: -41, z: -1, hx: 7, hz: 11 }, { x: 40, z: 25, hx: 7, hz: 10 }, { x: -22, z: -41, hx: 7, hz: 5 }], rows = [];
  for (const c of corn) for (let x = c.x - c.hx; x <= c.x + c.hx; x += 0.8) for (let z = c.z - c.hz; z <= c.z + c.hz; z += 0.55) rows.push({ x: x + rand(-0.12, 0.12), z: z + rand(-0.12, 0.12), s: rand(0.85, 1.1) });
  scatter(mergeGeometries(stalk), sway(leafy(), 0.03), rows.length + 3600, 140, (i) => {
    if (i < rows.length) return rows[i];
    for (;;) {
      const x = rand(-LAND, LAND), z = rand(-LAND, LAND);
      if (Math.max(Math.abs(x), Math.abs(z)) > ARENA + 1.6) return { x, z, s: rand(0.85, 1.15) };
    }
  });

  // Autumn trees and hills on the horizon
  const far3d = [];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rand(-0.08, 0.08), r = rand(80, 110);
    tree(far3d, Math.cos(a) * r, Math.sin(a) * r, rand(6, 9), rand(0.03, 0.11), 1.25);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2), r = rand(190, 270);
    far3d.push(tint(new THREE.SphereGeometry(1, 24, 12), i % 2 ? 0x3f3a2a : 0x4a3a30, at([Math.cos(a) * r, -6, Math.sin(a) * r], [rand(70, 120), rand(18, 42), rand(50, 90)])));
  }
  const scenery = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const orchard = new THREE.Mesh(mergeGeometries(leaves), scenery);
  orchard.castShadow = orchard.receiveShadow = true;
  scene.add(new THREE.Mesh(mergeGeometries(far3d), scenery), orchard);

  // Light: the sky lights the scene, and one lamp in the sky is the sun by day and the moon by night.
  const dome = sky(), skyScene = new THREE.Scene().add(new THREE.Mesh(dome.geometry, dome.material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let baked = null;
  function bake() {
    const old = baked;
    baked = pmrem.fromScene(skyScene, 0.02, 0.1, 1000, { size: 64 });
    scene.environment = baked.texture;
    old?.dispose();
  }
  const lampLight = new THREE.DirectionalLight(), fill = new THREE.HemisphereLight(0xffffff, 0x5a4428);
  lampLight.castShadow = true;
  lampLight.shadow.mapSize.set(4096, 4096);
  Object.assign(lampLight.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 1, far: 260 });
  lampLight.shadow.bias = -0.0004;
  lampLight.shadow.normalBias = 0.06;
  scene.fog = new THREE.FogExp2(0xffffff, 0.0055);
  scene.add(dome, lampLight, fill);

  const blend = (out, m, day, dusk) => out.copy(m.night).lerp(m.day, day).lerp(m.dusk, dusk);
  const LOW = new THREE.Color(0xff9a4a), HIGH = new THREE.Color(0xfff0d8), MOON = new THREE.Color(0x9db8ff);
  let bakeIn = 0;
  function setTime(t) {
    const a = t * Math.PI * 2, height = Math.sin(a), night = nightAt(t);
    const day = smooth(-0.05, 0.4, height), dusk = 1 - smooth(0.12, 0.62, Math.abs(height - 0.1));
    sky3.uSun.value.set(Math.cos(a), height, 0.5).normalize();
    sky3.uMoon.value.set(-Math.cos(a), -height, 0.5).normalize();
    sky3.uDay.value = day; sky3.uDusk.value = dusk; sky3.uNight.value = night;
    const sunUp = height > -0.02; // both lights are at zero when they trade places
    lampLight.position.copy(sunUp ? sky3.uSun.value : sky3.uMoon.value).multiplyScalar(130);
    lampLight.intensity = sunUp ? (4.2 - 1.5 * day * (1 - dusk)) * smooth(-0.02, 0.22, height) : 1.5 * smooth(-0.02, -0.25, height);
    if (sunUp) lampLight.color.copy(LOW).lerp(HIGH, smooth(0.1, 0.7, height)); else lampLight.color.copy(MOON);
    blend(fill.color, SKYLIGHT, day, dusk);
    fill.intensity = 0.55 + night * 0.35;
    blend(scene.fog.color, FOG, day, dusk);
    scene.environmentIntensity = 0.85 - 0.35 * day * (1 - dusk) + night * 2.2;
    lamp.color.set(0xffb45a).multiplyScalar(1.2 + 1.8 * Math.max(night, dusk));
    for (const l of lights) l.intensity = 60 * night + 12 * dusk;
  }

  return {
    boxes, corn, pond,
    update(dt, t, camera) {
      wind.value += dt;
      blades.rotation.z -= dt * 0.7;
      setTime(t);
      if ((bakeIn -= dt) <= 0) { bake(); bakeIn = 1; }
      for (const { mesh, reach } of tiled) mesh.visible = mesh.boundingSphere.center.distanceTo(camera.position) < reach;
    },
  };
}
