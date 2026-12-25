// Small birds that are not part of the horde: their lookout, and the ones worth saving. Both face +Z, at real size.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKIN, tint, at, ball, rod, facing, plume, plumage, horn, paint, shine } from './models.js';

const V = (...p) => new THREE.Vector3(...p);
const { smoothstep } = THREE.MathUtils;
const once = (make) => { let made; return () => (made ??= make()); }; // geometry is built once and shared
const lay = (out, g, p, dir, up) => out.push(g.applyMatrix4(facing(p, dir, up)));
// The same parts and keys as makeChicken returns.
function assemble(g, places) {
  const root = new THREE.Group(), bird = { root, skins: [] };
  for (const [key, p] of Object.entries(places)) {
    const m = bird[key] = new THREE.Mesh(g[key], SKIN);
    m.position.set(...p);
    m.castShadow = m.receiveShadow = true;
    bird.skins.push(m);
    root.add(m);
  }
  return bird;
}

// ---------- The lookout ----------
const EYE = V(0.036, 0.03, 0.088); // in the head
const crowParts = once(() => {
  const black = [0x1d1c25, 0x282633, 0x15151c, 0x35323f], ash = [0x57525b, 0x47434d, 0x6a656c], body = [], head = [], leg = [], pick = (i) => black[i % 4];
  body.push(tint(ball, ash[1], at([0, 0, 0], [0.066, 0.062, 0.145])));
  plumage(body, [0, 0, -0.01], [0.07, 0.066, 0.15], 260, 0.042, ash);
  for (let i = 0; i < 9; i++) if (i !== 2) { // a wedge of a tail: one feather gone, one hanging the wrong way
    const a = (i - 4) * 0.15 + (i === 6 ? 0.35 : 0);
    lay(body, plume(pick(i), 0.25 - 0.014 * Math.abs(i - 4), 0.027, -0.15, 0.2, 9), [Math.sin(a) * 0.03, 0.012 - 0.002 * i, -0.115], [Math.sin(a), i === 6 ? -0.35 : 0, -Math.cos(a)], [0, 1, 0]);
  }
  // Wing: origin at the shoulder, spread along +X, so rotation.z flaps it. Each side has its own feathers missing.
  const wing = (gone, bent) => {
    const out = [tint(ball, black[0], at([0.1, 0.004, 0.028], [0.11, 0.014, 0.036], [0, -0.1, 0])), tint(ball, black[2], at([0.2, 0.006, 0.03], [0.06, 0.012, 0.024], [0, 0.35, 0]))];
    plumage(out, [0.105, 0.002, 0.012], [0.115, 0.014, 0.05], 110, 0.04, black);
    for (let i = 0; i < 8; i++) if (!gone.includes(i)) lay(out, plume(pick(i), 0.235 + 0.02 * Math.sin(i * 5), 0.024, 0.12, 0.22, 9), [0.018 + i * 0.024, 0.002 + i * 0.001, 0.006], [0.12 + i * 0.03, 0, -1], [0, 1, 0]);
    for (let i = 0; i < 7; i++) if (!gone.includes(i + 10)) { // the fingers
      const a = 0.42 + i * 0.2, crook = bent === i;
      lay(out, plume(pick(i + 1), (0.2 + 0.03 * Math.sin((i / 6) * Math.PI * 0.8)) * (crook ? 0.7 : 1), 0.0185, crook ? 0.9 : -0.35, 0.2, 10), [0.205 + i * 0.004, 0.006, 0.018 + i * 0.003], [Math.sin(a), 0, -Math.cos(a) + (crook ? -0.35 : 0)], [0, 1, 0]);
    }
    return out;
  };
  const wingL = wing([4], 9), wingR = wing([1, 12], 4);

  // Head: a bare scar where one eye was, and a stolen tail light screwed in for the other
  const h = [0, 0.02, 0.05];
  head.push(tint(ball, black[0], at(h, [0.056, 0.054, 0.062])));
  plumage(head, h, [0.057, 0.055, 0.063], 90, 0.026, black, (n) => n.z > 0.62);
  for (let i = 0; i < 26; i++) { // shaggy throat and a crest that never lies down
    const top = i > 18, a = i * 0.9, dir = top ? [0.5 * Math.sin(a), 1, -0.7 + 0.5 * Math.cos(a)] : [Math.sin(a), -0.25 + Math.cos(a) * 0.8, -0.55];
    lay(head, plume(pick(i), top ? 0.06 : 0.075, 0.011, 0.5, 0.2, 5), top ? [0.012 * Math.sin(a), 0.066, 0.04] : [Math.sin(a) * 0.045, 0.01 + Math.cos(a) * 0.045, 0.015], dir, [0, 0.2, 1]);
  }
  lay(head, horn(0x3a3638, 0.125, 0.022, 0.026, 0.16, 8), [0, 0.018, 0.092], [0, -0.05, 1]);
  lay(head, horn(0x2a2628, 0.1, 0.017, 0.012, -0.05, 7), [0, -0.002, 0.092], [0.03, -0.26, 1]);
  head.push(tint(ball, 0x9a7f7c, at([-0.038, 0.032, 0.078], [0.02, 0.017, 0.022])));
  for (const s of [-1, 1]) lay(head, tint(rod, 0x140e10, at([0, 0, 0], [0.0028, 0.03, 0.0028])), [-0.052, 0.034, 0.092], [-0.75, 0.1, 0.65], [s, 1, 0]);
  const out = [0.72, 0.12, 0.68];
  lay(head, paint(tint(new THREE.CylinderGeometry(0.025, 0.021, 0.026, 16, 6), 0xb98a3c, at([0, 0, 0], 1, [Math.PI / 2, 0, 0])), (p, c) => c.multiplyScalar(0.7 + 0.5 * Math.abs(Math.sin(p.z * 700)))), [EYE.x - 0.01, EYE.y - 0.002, EYE.z - 0.01], out);
  const wire = new THREE.CatmullRomCurve3([V(0.03, 0.03, 0.06), V(0.05, 0.075, 0.03), V(0.02, 0.085, -0.02), V(0.035, 0.05, -0.07), V(0.06, 0.02, -0.1)]);
  head.push(tint(new THREE.TubeGeometry(wire, 20, 0.0025, 4), 0x0d0c10, at([0, 0, 0])));

  // Legs folded back under the tail; rotation.x swings them down
  leg.push(tint(ball, ash[2], at([0, -0.008, -0.02], [0.018, 0.018, 0.035])), tint(rod, 0x2b2729, at([0, -0.018, -0.075], [0.005, 0.09, 0.005], [Math.PI / 2 - 0.12, 0, 0])));
  for (const a of [-0.4, 0, 0.4]) lay(leg, horn(0x2b2729, 0.05, 0.006, 0.006, 0.6, 5), [0, -0.013, -0.118], [Math.sin(a), 0.05, -Math.cos(a)], [0, 1, 0]);

  // The lamp reddens its own face and shoulders, and a trace of moonlight keeps the shape readable at night
  const lit = (list, by, moon = 1) => shine(mergeGeometries(list), (p, c, light, n) => {
    const d = p.add(by).distanceTo(EYE), k = Math.max(0, 1 - d / 0.19) ** 2;
    light.setRGB(0.05 + c.r * 0.2, 0.055 + c.g * 0.2, 0.072 + c.b * 0.2).multiplyScalar(moon * (0.65 + 0.35 * n.y * n.y)); // more on the flat of the wings than on the sides, which gives it a shape
    light.r += 0.5 * k * (0.1 + c.r); light.g += 0.05 * k * (0.1 + c.g);
  });
  const neck = V(0, -0.035, -0.125), shoulder = V(0.05, -0.005, -0.085);
  return { body: lit(body, neck), head: lit(head, V(), 0.4), wingL: lit(wingL, shoulder), wingR: lit(wingR, V(9)), leg: lit(leg, V(9)) };
});
const bulb = once(() => new THREE.MeshBasicMaterial({ vertexColors: true }));
// Red glass, dark at the rim, and the burnt glass down the middle makes a slit pupil.
const bulbShape = once(() => mergeGeometries([paint(tint(new THREE.SphereGeometry(1, 24, 16), 0, at([0, 0, 0], [0.022, 0.022, 0.02])), (p, c) => c.setRGB(1.5, 0.17, 0.04).multiplyScalar(0.06 + 1.1 * (1 - smoothstep(Math.hypot(p.x, p.y), 0.004, 0.022)))), tint(ball, 0x120202, at([0, 0, 0.0165], [0.0026, 0.0145, 0.0045]))]));
const glintMap = once(() => {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 128;
  const spot = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [k, a] of [[0, 1], [0.05, 0.75], [0.1, 0.28], [0.18, 0.09], [0.32, 0.028], [0.55, 0.007], [1, 0]]) spot.addColorStop(k, `rgba(255,255,255,${a})`);
  g.fillStyle = spot;
  g.fillRect(0, 0, 128, 128);
  for (const turn of [0, Math.PI / 2]) { // a thin cross, like light on a lens
    g.setTransform(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 64, 64);
    const ray = g.createLinearGradient(-62, 0, 62, 0);
    ray.addColorStop(0, 'rgba(255,255,255,0)'); ray.addColorStop(0.5, 'rgba(255,255,255,.4)'); ray.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ray;
    g.fillRect(-62, -1.1, 124, 2.2);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
});
export function makeCrow() {
  const g = crowParts();
  const crow = assemble({ ...g, legL: g.leg, legR: g.leg }, { head: [0, 0.035, 0.125], wingL: [0.05, 0.03, 0.04], wingR: [-0.05, 0.03, 0.04], legL: [0.028, -0.045, -0.05], legR: [-0.028, -0.045, -0.05], body: [0, 0, 0] });
  crow.wingR.scale.x = -1;
  crow.head.scale.setScalar(1.2);
  const eye = new THREE.Mesh(bulbShape(), bulb());
  eye.position.copy(EYE).add(V(0.001, 0.001, 0.001));
  eye.rotation.y = 0.8;
  // The glint: strongest when it looks straight at whoever is watching.
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintMap(), color: 0xff5a30, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  glint.position.copy(EYE).add(V(0.02, 0.004, 0.024));
  glint.scale.setScalar(0.42);
  const from = V(), to = V();
  glint.onBeforeRender = (r, s, camera) => {
    const far = to.setFromMatrixPosition(camera.matrixWorld).sub(from.setFromMatrixPosition(glint.matrixWorld)).length(), aim = to.dot(from.setFromMatrixColumn(crow.head.matrixWorld, 2).normalize()) / far;
    glint.matrixWorld.scale(from.setScalar(Math.max(1, (far / 7) ** 0.5))); // from 7 m on it shrinks more slowly than the bird, like any distant light
    glint.material.opacity = (0.3 + 0.7 * Math.max(0, aim) ** 6) * (0.88 + 0.12 * Math.sin(performance.now() / 130)) * Math.min(1, far / 6); // close up, the eye itself is enough
  };
  crow.head.add(eye, glint);
  return { ...crow, headY: 0.02 };
}

// ---------- The ones worth saving ----------
// Down: thousands of soft hairs, lit like the round body under them.
function down(out, center, radii, count, len, skip = () => false) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), side = V(), dir = V();
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count, a = i * 2.39996, q = Math.sqrt(1 - y * y), n = V(q * Math.cos(a), y, q * Math.sin(a));
    if (skip(n)) continue;
    const root = V(n.x * radii[0], n.y * radii[1], n.z * radii[2]).multiplyScalar(0.96).add(V(...center));
    dir.set(0, -0.6, -0.8).projectOnPlane(n).normalize().addScaledVector(n, 0.75).add(V().randomDirection().multiplyScalar(0.35)).normalize();
    side.crossVectors(n, dir).normalize().multiplyScalar(len * 0.24);
    const l = len * (0.7 + Math.random() * 0.6), tip = root.clone().addScaledVector(dir, l), pale = 0.5 + 0.5 * Math.random();
    for (const [p, k] of [[root.clone().add(side), 0], [root.clone().sub(side), 0], [tip, 1]]) {
      pos.push(...p); nor.push(...n);
      c.set(0xf2a91a).lerp(new THREE.Color(0xffe552), k ? 0.75 + 0.25 * pale : 0.45);
      col.push(c.r, c.g, c.b);
    }
  }
  out.push(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3)));
}
const chickParts = once(() => {
  const body = [], head = [], wing = [], leg = [], flag = [], yellow = 0xffd02a;
  body.push(tint(ball, yellow, at([0, 0.14, -0.008], [0.1, 0.095, 0.115])));
  down(body, [0, 0.14, -0.008], [0.102, 0.097, 0.117], 1500, 0.032);
  down(body, [0, 0.165, -0.11], [0.03, 0.03, 0.035], 160, 0.034); // tail tuft
  const h = [0, 0.055, 0.02], [, y, z] = h;
  head.push(tint(ball, yellow, at(h, [0.082, 0.078, 0.08])));
  down(head, h, [0.084, 0.08, 0.082], 1200, 0.024, (n) => n.z > 0.55 && Math.abs(n.x) < 0.75 && n.y < 0.45 && n.y > -0.5);
  for (const s of [-1, 1]) {
    head.push(tint(ball, 0xff8a66, at([s * 0.058, y - 0.02, z + 0.053], [0.016, 0.011, 0.005], [0, s * 0.75, 0])));
    head.push(tint(ball, 0x0b0706, at([s * 0.045, y + 0.006, z + 0.064], [0.0185, 0.021, 0.013], [0, s * 0.5, 0])));
    head.push(tint(ball, 0xffffff, at([s * 0.045 + 0.007, y + 0.015, z + 0.0765], 0.0055)), tint(ball, 0xffffff, at([s * 0.045 - 0.006, y - 0.002, z + 0.0765], 0.003)));
  }
  lay(head, horn(0xff8a1a, 0.034, 0.018, 0.011, 0.15, 8), [0, y - 0.006, z + 0.068], [0, -0.05, 1]);
  lay(head, horn(0xd9680f, 0.026, 0.014, 0.007, -0.1, 8), [0, y - 0.015, z + 0.068], [0, -0.35, 1]);
  for (let i = 0; i < 5; i++) lay(head, plume(0xffd83a, 0.05 + 0.012 * Math.sin(i * 3), 0.005, 1.4, 0, 6), [0, y + 0.074, z - 0.005], [(i - 2) * 0.35, 1, -0.35], [0, 0, 1]);

  wing.push(tint(ball, yellow, at([0.008, -0.035, -0.012], [0.016, 0.042, 0.045])));
  down(wing, [0.008, -0.035, -0.012], [0.018, 0.045, 0.048], 260, 0.028);
  leg.push(tint(rod, 0xff8a1a, at([0, -0.035, 0], [0.006, 0.07, 0.006])));
  for (const a of [-0.55, 0, 0.55, Math.PI]) lay(leg, horn(0xff8a1a, a > 3 ? 0.022 : 0.036, 0.006, 0.005, 0.1, 5), [0, -0.066, 0], [Math.sin(a), -0.02, Math.cos(a)]);

  // A piece of picnic cloth on a cane, held above the grass and corn that hide the chick itself. Nothing else in the fields is red and cream.
  flag.push(tint(rod, 0xb98f48, at([0, 1, 0], [0.01, 2, 0.01])));
  const cloth = new THREE.PlaneGeometry(1, 1, 12, 9), p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, w = p.getY(i); p.setXYZ(i, u * 0.8 - (u === 1 ? 0.04 * Math.abs(Math.sin(i * 7)) : 0), w * 0.6 * (1 - 0.1 * u) + 1.67 - 0.08 * u * u, 0.05 * Math.sin(u * 6.5 + w) * u); }
  cloth.computeVertexNormals();
  flag.push(paint(tint(cloth, 0xcfc8b8, at([0, 0, 0])), (q, c, i) => { const cell = Math.floor(i / 18); if ((Math.floor((cell % 12) / 3) + Math.floor(cell / 36)) % 2) c.set(0xcf2a1e); })); // i / 18: two triangles a cell

  const warm = (list, k = 0.1) => shine(mergeGeometries(list), (q, c, light) => light.copy(c).multiplyScalar(k)); // keeps its colour in the dark, far below what would bloom
  return { body: warm(body), head: warm(head), wing: warm(wing), leg: warm(leg), flag: warm(flag, 0.18) };
});
export function makeChick() {
  const g = chickParts();
  const chick = assemble({ ...g, wingL: g.wing, wingR: g.wing, legL: g.leg, legR: g.leg }, { head: [0, 0.205, 0.04], wingL: [0.088, 0.175, 0], wingR: [-0.088, 0.175, 0], legL: [0.04, 0.072, 0.005], legR: [-0.04, 0.072, 0.005], body: [0, 0, 0] });
  chick.wingR.scale.x = -1;
  // The flag stands at its left wing and tips outward when that wing flaps, so the pole never meets the head. Hide it once the chick is safe.
  const flag = new THREE.Mesh(g.flag, SKIN), gust = Math.random() * 9;
  flag.castShadow = true;
  flag.position.set(0.135, 0, 0.02);
  flag.rotation.order = 'ZYX';
  flag.onBeforeRender = () => { flag.rotation.y = 0.3 * Math.sin(performance.now() / 420 + gust); flag.rotation.z = -0.2 * chick.wingL.rotation.z; };
  chick.root.add(flag);
  return { ...chick, flag, headY: 0.055 };
}
