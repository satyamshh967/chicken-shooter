import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint, at, eggShape } from './models.js';
import { Q as LEVEL, surface } from './quality.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
const UP = new THREE.Vector3(0, 0, 1);

const instanced = (scene, geo, mat, max) => {
  const m = new THREE.InstancedMesh(geo, mat, max);
  m.frustumCulled = false; // instances move far from where the bounds were measured
  m.setColorAt(0, C.set(0xffffff));
  m.count = 0;
  scene.add(m);
  return m;
};

// One pool per particle look. When it is full, the oldest particle is reused.
class Pool {
  constructor(scene, geo, mat, max, { gravity = 0, drag = 0, billboard = false, grow = 0, swell = false }) {
    Object.assign(this, { gravity, drag, billboard, grow, swell, max, items: [], mesh: instanced(scene, geo, mat, max) });
  }
  emit(p, n, color, { speed = 3, up = 0, size = 0.1, life = 0.7, spread = 0.1 } = {}) {
    for (let i = 0; i < n; i++) {
      const d = new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.35 + Math.random() * 0.65));
      if (this.items.length >= this.max) this.items.shift();
      this.items.push({
        x: p.x + (Math.random() - 0.5) * spread, y: p.y + (Math.random() - 0.5) * spread, z: p.z + (Math.random() - 0.5) * spread,
        vx: d.x, vy: d.y + up, vz: d.z, spin: Math.random() * 9, size: size * (0.6 + Math.random() * 0.8), age: 0, life: life * (0.7 + Math.random() * 0.6), color,
      });
    }
  }
  update(dt, camera) {
    this.items = this.items.filter((o) => (o.age += dt) < o.life);
    this.mesh.count = this.items.length;
    this.items.forEach((o, i) => {
      const k = Math.exp(-this.drag * dt), left = 1 - o.age / o.life;
      o.vx *= k; o.vz *= k; o.vy = o.vy * k - this.gravity * dt;
      o.x += o.vx * dt; o.z += o.vz * dt; o.y = Math.max(0.03, o.y + o.vy * dt);
      if (this.billboard) Q.copy(camera.quaternion);
      else Q.setFromEuler(E.set(o.spin + o.age * 5, o.spin * 2, o.age * 4));
      const near = Math.min(1, S.set(o.x, o.y, o.z).distanceTo(camera.position) / 3); // shrink close up, so nothing blocks the view
      M.compose(S.clone(), Q, S.setScalar(o.size * near * (this.swell ? Math.sin(Math.PI * left) : this.grow ? 1 + this.grow * (1 - left) : Math.min(1, left * 3))));
      this.mesh.setMatrixAt(i, M);
      this.mesh.setColorAt(i, this.billboard && !this.swell ? C.set(o.color).multiplyScalar(left * left) : C.set(o.color));
    });
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}

export function makeFx(scene) {
  const feather = new THREE.SphereGeometry(1, 12, 8).scale(0.32, 0.06, 1);
  const lit = () => surface({ roughness: 0.45 });
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.35, '#888'); grad.addColorStop(1, '#000');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);

  const pools = {
    feathers: new Pool(scene, feather, surface({ roughness: 0.9 }), 500, { gravity: 3.2, drag: 2.6 }),
    goo: new Pool(scene, new THREE.SphereGeometry(1, 7, 6), lit(), 500, { gravity: 15, drag: 0.6 }),
    // Additive: fading the colour to black fades the particle out.
    glow: new Pool(scene, new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 500, { drag: 2, billboard: true, grow: 1.4 }),
  };

  // Gas hides what is behind it, so it is not additive: puffs swell up and shrink away.
  const cloud = document.createElement('canvas'), k = cloud.getContext('2d');
  cloud.width = cloud.height = 64;
  for (let i = 0; i < 26; i++) {
    const x = 32 + (Math.random() - 0.5) * 30, y = 32 + (Math.random() - 0.5) * 30, r = 7 + Math.random() * 9, soft = k.createRadialGradient(x, y, 0, x, y, r);
    soft.addColorStop(0, 'rgba(255,255,255,.2)'); soft.addColorStop(1, 'rgba(255,255,255,0)');
    k.fillStyle = soft; k.fillRect(0, 0, 64, 64);
  }
  pools.gas = new Pool(scene, new THREE.PlaneGeometry(2, 2), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(cloud), emissive: 0x27380a, transparent: true, depthWrite: false }), 160, { drag: 0.7, billboard: true, swell: true });

  // Eggs that miss fry on whatever they hit.
  const white = new THREE.CircleGeometry(1, 26), p = white.attributes.position;
  for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), r = 0.78 + 0.14 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 5); p.setXY(i, Math.cos(a) * r, Math.sin(a) * r); }
  const fried = mergeGeometries([tint(white, 0xfff8ea, at([0, 0, 0.012])), tint(new THREE.SphereGeometry(0.36, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xffa50e, at([0.08, 0.05, 0.012], [1, 1, 0.5], [Math.PI / 2, 0, 0]))]);
  const splats = instanced(scene, fried, surface({ vertexColors: true, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -2 }), 160);
  splats.receiveShadow = true;
  let next = 0;

  const eggs = instanced(scene, eggShape, surface({ color: 0xfff1d6, emissive: 0xffc26a, emissiveIntensity: 0.55, roughness: 0.4 }), 400);
  const rots = instanced(scene, eggShape, surface({ color: 0x2c4a12, emissive: 0x7dff1a, emissiveIntensity: 1.5, roughness: 0.35 }), 120);
  const light = new THREE.PointLight(0xffb060, 0, 14, 1.6);
  if (!LEVEL.plain) scene.add(light);

  const draw = (mesh, list, size, stretch) => {
    mesh.count = Math.min(list.length, mesh.instanceMatrix.count);
    for (let i = 0; i < mesh.count; i++) {
      const o = list[i], k = o.lead ? Math.max(0, 1 - o.gone / 7) : 0; // starts at the muzzle, joins the aim line
      Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), S.set(o.vx, o.vy, o.vz).normalize());
      const s = size * (o.size ?? 1);
      M.compose(new THREE.Vector3(o.x + (o.lead?.x ?? 0) * k, o.y + (o.lead?.y ?? 0) * k, o.z + (o.lead?.z ?? 0) * k), Q, S.set(s, s * stretch, s));
      mesh.setMatrixAt(i, M);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    ...pools,
    flash(at, power, color) { light.position.copy(at); light.color.set(color); light.intensity = Math.max(light.intensity, power); },
    splat(at, normal, size, color = 0xffffff) {
      Q.setFromUnitVectors(UP, normal).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.random() * 6.3));
      splats.setMatrixAt(next, M.compose(S.copy(at).addScaledVector(normal, 0.01 + next * 0.0002).clone(), Q, S.setScalar(size)));
      splats.setColorAt(next, C.set(color));
      next = (next + 1) % 160;
      splats.count = Math.max(splats.count, next || 160);
      splats.instanceMatrix.needsUpdate = splats.instanceColor.needsUpdate = true;
    },
    update(dt, camera, eggList, rotList) {
      for (const k in pools) pools[k].update(dt, camera);
      light.intensity *= Math.exp(-dt * 16);
      draw(eggs, eggList, 0.085, 1.7);
      draw(rots, rotList, 0.2, 1.2);
    },
  };
}
