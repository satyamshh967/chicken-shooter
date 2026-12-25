// Turns a map into a place: ground, plants, sky, weather and light around whatever the map builds from the kit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, smooth, nightAt } from './sim.js';
import { tint, at } from './models.js';
import { makeKit, noise, rand, texture } from './kit.js';
import { Q, surface } from './quality.js';

const LAND = ARENA + 12; // half-size of the detailed ground, past the fence
const wind = { value: 0 };
// How a map looks unless its own `look` says otherwise. Colours of light and fog are [day, dusk, night], blended by the height of the sun.
const LOOK = {
  fog: [0x9fb8d0, 0xb8705a, 0x0b1226], haze: 0.0055, skylight: [0xbcd4ff, 0x8fa6d8, 0x5f7fd0], bounce: 0x5a4428,
  day: [[0.62, 0.74, 0.86], [0.1, 0.27, 0.62]], dusk: [[1, 0.46, 0.2], [0.6, 0.3, 0.33], [0.06, 0.16, 0.34]], dark: [[0.022, 0.034, 0.075], [0.004, 0.008, 0.026]], // the sky from the horizon up
  clear: 0, // clouds: above 0 fewer, below 0 more
  soil: [158, 112, 62], turf: [88, 92, 42], patch: [38, 14, 0], distance: 0x4d4a24, water: 0x1d3a3c,
  grass: 62000, blade: { hue: 0.145, sat: 0.62, dark: 0.1, light: 0.27, tall: 1 }, outside: 3600,
};
const sky3 = { uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uDay: { value: 1 }, uDusk: { value: 0 }, uNight: { value: 0 }, uClear: { value: 0 }, uDayC: { value: [] }, uDuskC: { value: [] }, uDarkC: { value: [] } };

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
    fragmentShader: `#define OCTAVES ${Q.plain ? 3 : 5}
      varying vec3 vD; uniform vec3 uSun, uMoon, uDayC[2], uDuskC[3], uDarkC[2]; uniform float uWind, uDay, uDusk, uNight, uClear;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, r = 0.; for (int i = 0; i < OCTAVES; i++) { r += a * n(p); p = p * 2.03 + 7.1; a *= .5; } return r; }
      void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.), s = max(dot(d, uSun), 0.);
        vec3 dusk = mix(uDuskC[0], uDuskC[1], smoothstep(0., .2, y));
        dusk = mix(dusk, uDuskC[2], smoothstep(.08, .6, y));
        vec3 day = mix(uDayC[0], uDayC[1], smoothstep(0., .65, y));
        vec3 dark = mix(uDarkC[0], uDarkC[1], smoothstep(0., .6, y));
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
          float m = smoothstep(.44 + uClear, .72 + uClear, fbm(p)) * smoothstep(.01, .16, d.y);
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

// Snow, dust or spores: a box of specks that travels with the camera, moved entirely by the graphics chip.
function weather({ count, color, size, fall, drift }) {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: Math.round(count * Math.max(0.25, Q.grass)) * 3 }, () => Math.random() * 40), 3));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uWind: wind, uSize: { value: 1 }, uColor: { value: new THREE.Color() } },
    vertexShader: `uniform float uWind, uSize; varying float vA; void main(){ vec3 p = position + uWind * vec3(${drift.toFixed(2)}, ${(-fall).toFixed(2)}, ${(drift * 0.4).toFixed(2)});
      p.xz += vec2(sin(uWind * .9 + position.y), cos(uWind * .7 + position.x)) * .5;
      p = mod(p - cameraPosition, 40.) - 20. + cameraPosition; vec4 v = viewMatrix * vec4(p, 1.);
      vA = smoothstep(20., 12., -v.z) * smoothstep(.4, 1.5, -v.z) * step(0., p.y); gl_Position = projectionMatrix * v; gl_PointSize = uSize * (.6 + .8 * fract(position.x * 7.)) / -v.z; }`,
    fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA * .85 * smoothstep(.5, .15, length(gl_PointCoord - .5))); }',
  }));
  p.frustumCulled = false;
  const tone = new THREE.Color(color);
  p.onBeforeRender = (renderer) => { p.material.uniforms.uSize.value = size * renderer.domElement.height; };
  return { points: p, light(k) { p.material.uniforms.uColor.value.copy(tone).multiplyScalar(k); } };
}

const cornStalk = (k, far) => {
  const stalk = [tint(new THREE.CylinderGeometry(0.03, 0.045, 2.7, far ? 3 : 5, 1, true), 0x7d8436, at([0, 1.35, 0])), tint(new THREE.ConeGeometry(0.06, 0.5, far ? 3 : 5, 1, true), 0xc9a45a, at([0, 2.9, 0]))];
  if (!far) stalk.push(tint(new THREE.CapsuleGeometry(0.075, 0.2, 2, 6), 0xe0a92e, at([0.1, 1.5, 0], 1, [0, 0, -0.35])));
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(1.1, far ? 0.21 : 0.15, far ? 2 : 4, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getX(k) / 1.1 + 0.5; p.setXYZ(k, u * 0.95, p.getY(k) * (1.2 - u) + u * 0.5 - u * u * 0.75, 0); }
    g.computeVertexNormals();
    stalk.push(tint(g, new THREE.Color().setHSL(0.17 + (i % 3) * 0.02, 0.5, 0.24), at([0, 0.5 + i * 0.3, 0], 1, [0.5, i * 2.4, 0])));
  }
  return mergeGeometries(stalk);
};
function autumnHills(k, out) {
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rand(-0.08, 0.08), r = rand(80, 110);
    k.tree(out, Math.cos(a) * r, Math.sin(a) * r, rand(6, 9), rand(0.03, 0.11), 1.25);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2), r = rand(190, 270);
    out.push(tint(new THREE.SphereGeometry(1, 24, 12), i % 2 ? 0x3f3a2a : 0x4a3a30, at([Math.cos(a) * r, -6, Math.sin(a) * r], [rand(70, 120), rand(18, 42), rand(50, 90)])));
  }
}

export function buildWorld(scene, renderer, map) {
  const look = { ...LOOK, ...map.look, blade: { ...LOOK.blade, ...map.look?.blade } }, group = new THREE.Group(), owned = [];
  const mine = (x) => { owned.push(x); return x; }; // this map's own materials and pictures, thrown away with it
  const k = makeKit(), { boxes } = k, { corn = [], pond } = map;
  map.build(k);
  scene.add(group);
  for (const [mat, geos] of k.batches) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = m.receiveShadow = mat !== k.mat.lamp;
    group.add(m);
  }
  for (const [o] of k.turning) group.add(o);

  // Ground
  const picture = mine(texture(Q.ground, (g, s) => {
    const img = g.createImageData(s, s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const x = (i / s - 0.5) * LAND * 2, z = (j / s - 0.5) * LAND * 2, d = map.bare(x, z), n = noise(x * 0.3, z * 0.3), f = 0.72 + noise(x * 3, z * 3) * 0.3 + Math.random() * 0.14;
      const k = (j * s + i) * 4;
      img.data[k] = (d * look.soil[0] + (1 - d) * (look.turf[0] + n * look.patch[0])) * f;
      img.data[k + 1] = (d * look.soil[1] + (1 - d) * (look.turf[1] + n * look.patch[1])) * f;
      img.data[k + 2] = (d * look.soil[2] + (1 - d) * (look.turf[2] + n * look.patch[2])) * f;
      img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }));
  const grit = mine(texture(256, (g, s) => { for (let i = 0; i < 9000; i++) { const v = rand(60, 200); g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(rand(0, s), rand(0, s), rand(1, 4), rand(1, 4)); } }));
  grit.repeat.set(40, 40);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(LAND * 2, LAND * 2).rotateX(-Math.PI / 2), mine(surface({ map: picture, bumpMap: grit, bumpScale: 1.6, roughness: 0.97 })));
  const far = new THREE.Mesh(new THREE.CircleGeometry(380, 48).rotateX(-Math.PI / 2), mine(surface({ color: look.distance, roughness: 1 })));
  far.position.y = -0.06;
  ground.receiveShadow = far.receiveShadow = true;
  ground.renderOrder = 1; far.renderOrder = 2; // last, and the sky after them, so nothing is painted that something else covers
  group.add(ground, far);

  if (pond) {
  const shore = new THREE.CircleGeometry(pond.r, 40), edge = shore.attributes.position;
  for (let i = 1; i < edge.count; i++) { const a = Math.atan2(edge.getY(i), edge.getX(i)), k = 0.88 + 0.09 * Math.sin(a * 3) + 0.05 * Math.sin(a * 5 + 1); edge.setXY(i, edge.getX(i) * k, edge.getY(i) * k); }
  const water = new THREE.Mesh(shore.rotateX(-Math.PI / 2), mine(surface({ color: look.water, roughness: 0.06, metalness: 0.35 })));
  water.position.set(pond.x, 0.02, pond.z);
  water.receiveShadow = true;
  group.add(water);
  }

  // Instances split into tiles, so only the ones in view are drawn, and simple ones from `near` metres on.
  const tiled = [];
  const scatter = (fine, plain, mat, count, near, reach, place) => {
    const tiles = new Map();
    for (let i = 0; i < count; i++) {
      const p = place(i), key = `${Math.floor(p.x / 18)},${Math.floor(p.z / 18)}`;
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(at([p.x, 0, p.z], [p.s, p.s * rand(0.75, 1.3), p.s], [0, rand(0, 6.3), 0]));
    }
    for (const list of tiles.values()) {
      const [close, away] = [fine, plain].map((geo) => {
        const mesh = new THREE.InstancedMesh(geo, mat, 0);
        mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
      });
      close.instanceMatrix = away.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 16), 16);
      close.count = away.count = list.length;
      list.forEach((m, i) => close.setMatrixAt(i, m));
      close.computeBoundingSphere();
      away.boundingSphere = close.boundingSphere;
      tiled.push({ close, away, near: near * Q.reach, reach: reach * Q.reach });
    }
  };
  const tuft = (blades, parts, wide) => mergeGeometries(Array.from({ length: blades }, (_, i) => {
    const g = new THREE.PlaneGeometry(0.042, 0.5, 1, parts).toNonIndexed(), p = g.attributes.position;
    const color = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let k = 0; k < p.count; k++) {
      const h = p.getY(k) / 0.5 + 0.5;
      p.setXYZ(k, p.getX(k) * (1.05 - h) * wide, h * (0.34 + i * 0.03) * look.blade.tall, h * h * 0.2);
      c.setHSL(look.blade.hue + 0.08 * (1 - h), look.blade.sat, look.blade.dark + h * look.blade.light).toArray(color, k * 3);
    }
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.applyMatrix4(at([rand(-0.2, 0.2), 0, rand(-0.2, 0.2)], 1, [0, i * 0.9, 0]));
    // Upward normals light the grass like the ground it grows from.
    for (let k = 0, n = g.attributes.normal; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
    return g;
  }));
  const leafy = () => mine(surface({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
  const inside = (x, z) => boxes.some((q) => Math.abs(x - q.x) < q.hx && Math.abs(z - q.z) < q.hz);
  scatter(Q.plain ? tuft(5, 1, 2.2) : tuft(7, 2, 1), Q.plain ? tuft(3, 1, 3.4) : tuft(4, 1, 1.9), sway(leafy(), 0.16), Math.round(look.grass * Q.grass), 20, 60, () => {
    for (;;) {
      const x = rand(-54, 54), z = rand(-54, 54);
      if (map.bare(x, z) < Math.random() * 0.6 && !inside(x, z) && !(pond && Math.hypot(x - pond.x, z - pond.z) < pond.r - 0.6)) return { x, z, s: rand(0.55, 1.15) };
    }
  });

  // Tall plants inside the fence hide whoever is in them; more grow outside.
  const rows = [], [gapX, gapZ] = map.rows ?? [0.8, 0.55], outside = Math.round(look.outside * Math.max(0.3, Q.grass));
  for (const c of corn) for (let x = c.x - c.hx; x <= c.x + c.hx; x += gapX) for (let z = c.z - c.hz; z <= c.z + c.hz; z += gapZ) rows.push({ x: x + rand(-0.12, 0.12), z: z + rand(-0.12, 0.12), s: rand(0.85, 1.1) });
  const plant = map.plant ?? cornStalk;
  scatter(plant(k, Q.plain), plant(k, true), sway(leafy(), 0.03), rows.length + outside, 24, 140, (i) => {
    if (i < rows.length) return rows[i];
    for (;;) {
      const x = rand(-LAND, LAND), z = rand(-LAND, LAND);
      if (Math.max(Math.abs(x), Math.abs(z)) > ARENA + 1.6) return { x, z, s: rand(0.85, 1.15) };
    }
  });

  const horizon = [], scenery = mine(surface({ vertexColors: true, roughness: 1 }));
  (map.horizon ?? autumnHills)(k, horizon);
  group.add(new THREE.Mesh(mergeGeometries(horizon), scenery));
  if (k.leaves.length) {
    const trees = new THREE.Mesh(mergeGeometries(k.leaves), scenery);
    trees.castShadow = trees.receiveShadow = true;
    group.add(trees);
  }
  const air = map.weather && weather(map.weather);
  if (air) group.add(air.points);

  // Every real lamp is worked out for every pixel, so only the nearest lanterns get one. Always the same number: another number means new shaders.
  const lamps = Array.from({ length: Q.lamps }, () => new THREE.PointLight(0xffa850, 0, 24, 1.5));
  if (lamps.length) group.add(...lamps);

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
  const lampLight = new THREE.DirectionalLight(), fill = new THREE.HemisphereLight(0xffffff, look.bounce);
  lampLight.castShadow = Q.shadow > 0;
  lampLight.shadow.mapSize.set(Q.shadow, Q.shadow);
  Object.assign(lampLight.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: 1, far: 260 });
  lampLight.shadow.bias = -0.0004;
  lampLight.shadow.normalBias = 0.06;
  scene.fog = new THREE.FogExp2(0xffffff, look.haze);
  dome.renderOrder = 3;
  group.add(dome, lampLight, fill);
  sky3.uClear.value = look.clear;
  for (const [u, c] of [[sky3.uDayC, look.day], [sky3.uDuskC, look.dusk], [sky3.uDarkC, look.dark]]) u.value = c.map((v) => new THREE.Vector3(...v));

  const mood = ([day, dusk, night]) => ({ day: new THREE.Color(day), dusk: new THREE.Color(dusk), night: new THREE.Color(night) }), FOG = mood(look.fog), SKYLIGHT = mood(look.skylight);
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
    fill.intensity = (Q.plain ? 2.1 : 0.55) + night * 0.35; // without reflections, the sky has to light everything through this
    blend(scene.fog.color, FOG, day, dusk);
    scene.environmentIntensity = 0.85 - 0.35 * day * (1 - dusk) + night * 2.2;
    k.mat.lamp.color.set(0xffb45a).multiplyScalar(1.2 + 1.8 * Math.max(night, dusk));
    for (const l of lamps) l.intensity = 60 * night + 12 * dusk;
    air?.light(0.12 + 0.88 * day + 0.5 * dusk);
  }

  return {
    boxes, corn, pond, map,
    update(dt, t, camera) {
      wind.value += dt;
      for (const [o, speed] of k.turning) o.rotation.z += dt * speed;
      setTime(t);
      if (Q.bake && (bakeIn -= dt) <= 0) { bake(); bakeIn = Q.bake; }
      for (const { close, away, near, reach } of tiled) {
        const d = close.boundingSphere.center.distanceTo(camera.position);
        close.visible = d < near;
        away.visible = !close.visible && d < reach;
      }
      if (lamps.length < k.lights.length) k.lights.sort((a, b) => Math.hypot(a[0] - camera.position.x, a[2] - camera.position.z) - Math.hypot(b[0] - camera.position.x, b[2] - camera.position.z));
      lamps.forEach((l, i) => l.position.set(...(k.lights[i] ?? [0, -99, 0])));
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh || o.isLight) o.dispose(); });
      for (const x of owned) x.dispose();
      dome.material.dispose(); pmrem.dispose(); baked?.dispose();
      scene.environment = null;
    },
  };
}
