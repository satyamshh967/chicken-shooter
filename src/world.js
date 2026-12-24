import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA } from './sim.js';
import { tint, at } from './models.js';

const SUN = new THREE.Vector3(-0.62, 0.4, 0.5).normalize();
const rand = (a, b) => a + Math.random() * (b - a);
const wind = { value: 0 };

function noise(x, z) {
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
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
    side: THREE.BackSide, depthWrite: false, uniforms: { uSun: { value: SUN }, uWind: wind },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uSun; uniform float uWind;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, r = 0.; for (int i = 0; i < 5; i++) { r += a * n(p); p = p * 2.03 + 7.1; a *= .5; } return r; }
      void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.), s = max(dot(d, uSun), 0.);
        vec3 c = mix(vec3(1.0, .46, .2), vec3(.6, .3, .33), smoothstep(0., .2, y));
        c = mix(c, vec3(.06, .16, .34), smoothstep(.08, .6, y));
        c += vec3(1., .5, .16) * (pow(s, 6.) * .55 + pow(s, 60.) * 1.1) + vec3(1., .8, .5) * smoothstep(.9988, .9994, s) * 9.;
        if (d.y > .01) {
          vec2 p = d.xz / (d.y + .14) * 1.9 + uWind * .006;
          float m = smoothstep(.44, .72, fbm(p)) * smoothstep(.01, .16, d.y);
          float lit = clamp(fbm(p) - fbm(p + uSun.xz * .22) + .45, 0., 1.);
          c = mix(c, mix(vec3(.34, .17, .25), vec3(1.5, .72, .38), lit) * (.75 + s * .7), m * .88);
        }
        if (d.y < 0.) c = mix(c, vec3(.13, .1, .05), smoothstep(0., -.08, d.y));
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

  const plankMap = planks(), strawMap = straw(), tinMap = corrugated();
  const wood = (color) => new THREE.MeshStandardMaterial({ color, map: plankMap, bumpMap: plankMap, bumpScale: 2.5, roughness: 0.85 });
  const red = wood(0xc4362a), white = wood(0xf3e8d4), brown = wood(0x9a6b42), grey = wood(0x8d8074);
  const hay = new THREE.MeshStandardMaterial({ map: strawMap, bumpMap: strawMap, bumpScale: 4, roughness: 1 });
  const tin = new THREE.MeshStandardMaterial({ color: 0xaeb6bc, map: tinMap, bumpMap: tinMap, bumpScale: 3, metalness: 0.65, roughness: 0.5 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x6b5a58, map: tinMap, bumpMap: tinMap, bumpScale: 3, metalness: 0.4, roughness: 0.6 });
  const teal = new THREE.MeshPhysicalMaterial({ color: 0x23777f, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.35 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17151a, roughness: 0.92 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe8a31c, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x5c6167, metalness: 0.9, roughness: 0.45 });
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb45a).multiplyScalar(3) });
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

  // Windmill beyond the fence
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
  const map = texture(1024, (g, s) => {
    const img = g.createImageData(s, s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const x = (i / s) * 80 - 40, z = (j / s) * 80 - 40, d = dirt(x, z), n = noise(x * 0.3, z * 0.3), f = 0.72 + noise(x * 3, z * 3) * 0.3 + Math.random() * 0.14;
      const k = (j * s + i) * 4;
      img.data[k] = (d * 158 + (1 - d) * (88 + n * 38)) * f;
      img.data[k + 1] = (d * 112 + (1 - d) * (92 + n * 14)) * f;
      img.data[k + 2] = (d * 62 + (1 - d) * 42) * f;
      img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  const grit = texture(256, (g, s) => { for (let i = 0; i < 9000; i++) { const v = rand(60, 200); g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rand(0, s), rand(0, s), rand(1, 4), rand(1, 4)); } });
  grit.repeat.set(26, 26);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, bumpMap: grit, bumpScale: 1.6, roughness: 0.97 }));
  const far = new THREE.Mesh(new THREE.CircleGeometry(380, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4d4a24, roughness: 1 }));
  far.position.y = -0.06;
  ground.receiveShadow = far.receiveShadow = true;
  scene.add(ground, far);

  const scatter = (geo, mat, count, place) => {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) { const p = place(); mesh.setMatrixAt(i, at([p.x, 0, p.z], [p.s, p.s * rand(0.75, 1.3), p.s], [0, rand(0, 6.3), 0])); }
    mesh.receiveShadow = true;
    scene.add(mesh);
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
  scatter(mergeGeometries(blade), sway(leafy(), 0.16), 26000, () => {
    for (;;) {
      const x = rand(-34, 34), z = rand(-34, 34);
      if (dirt(x, z) < Math.random() * 0.6 && !inside(x, z)) return { x, z, s: rand(0.55, 1.15) };
    }
  });

  const stalk = [tint(new THREE.CylinderGeometry(0.03, 0.045, 2.7, 5), 0x7d8436, at([0, 1.35, 0])), tint(new THREE.ConeGeometry(0.06, 0.5, 5), 0xc9a45a, at([0, 2.9, 0])), tint(new THREE.CapsuleGeometry(0.075, 0.2, 2, 6), 0xe0a92e, at([0.1, 1.5, 0], 1, [0, 0, -0.35]))];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(1.1, 0.15, 4, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getX(k) / 1.1 + 0.5; p.setXYZ(k, u * 0.95, p.getY(k) * (1.2 - u) + u * 0.5 - u * u * 0.75, 0); }
    g.computeVertexNormals();
    stalk.push(tint(g, new THREE.Color().setHSL(0.17 + (i % 3) * 0.02, 0.5, 0.24), at([0, 0.5 + i * 0.3, 0], 1, [0.5, i * 2.4, 0])));
  }
  scatter(mergeGeometries(stalk), sway(leafy(), 0.03), 2600, () => {
    for (;;) {
      const x = rand(-45, 45), z = rand(-45, 45);
      if (Math.max(Math.abs(x), Math.abs(z)) > ARENA + 1.6 && Math.hypot(x + 37, z + 33) > 3) return { x, z, s: rand(0.85, 1.15) };
    }
  });

  // Autumn trees and hills on the horizon
  const far3d = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rand(-0.1, 0.1), r = rand(52, 78), x = Math.cos(a) * r, z = Math.sin(a) * r, h = rand(5, 8);
    far3d.push(tint(new THREE.CylinderGeometry(0.3, 0.6, h, 7), 0x3b2a20, at([x, h / 2, z])));
    const hue = rand(0.03, 0.11);
    for (let k = 0; k < 34; k++) {
      const g = new THREE.IcosahedronGeometry(rand(0.6, 1.35), 1), p = g.attributes.position, q = rand(0, 9);
      for (let v = 0; v < p.count; v++) { const f = 0.5 + noise(p.getX(v) * 1.6 + q, p.getY(v) * 1.6 + p.getZ(v)); p.setXYZ(v, p.getX(v) * f, p.getY(v) * f, p.getZ(v) * f); }
      far3d.push(tint(g, new THREE.Color().setHSL(hue + rand(-0.02, 0.02), 0.7, rand(0.14, 0.34)), at([x, h + 0.8, z]).multiply(at(new THREE.Vector3().randomDirection().multiplyScalar(rand(1, 2.9)).toArray()))));
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2), r = rand(190, 270);
    far3d.push(tint(new THREE.SphereGeometry(1, 24, 12), i % 2 ? 0x3f3a2a : 0x4a3a30, at([Math.cos(a) * r, -6, Math.sin(a) * r], [rand(70, 120), rand(18, 42), rand(50, 90)])));
  }
  scene.add(new THREE.Mesh(mergeGeometries(far3d.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));

  // Light: the sky lights the scene, the sun shapes it.
  const dome = sky();
  const skyScene = new THREE.Scene().add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(skyScene, 0.02, 0.1, 1000).texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
  scene.add(dome);
  scene.fog = new THREE.FogExp2(0xb8705a, 0.0062);
  const sun = new THREE.DirectionalLight(0xffc078, 4.2);
  sun.position.copy(SUN).multiplyScalar(70);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 140 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, new THREE.HemisphereLight(0x8fa6d8, 0x5a4428, 0.55));

  return { boxes, update(dt) { wind.value += dt; blades.rotation.z -= dt * 0.7; } };
}
