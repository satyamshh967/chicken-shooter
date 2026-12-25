// What lies on the ground: coins, boosts and gear. All of it flies to you once you are close, or when the wave is over.
import * as THREE from 'three';
import { BOOSTS } from './sim.js';
import { SLOTS, RIBBONS } from './loot.js';
import { tint, at } from './models.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface } from './quality.js';

const MOST = 60; // coins at once; more are added to those that lie there
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), W = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const rand = (a, b) => a + Math.random() * (b - a);

// A round badge with a picture on it, readable from across the yard.
const badges = {};
function badge(icon, color, [art, tint] = []) {
  if (badges[icon + color]) return badges[icon + color];
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 128;
  g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fillStyle = '#24120aee'; g.fill();
  g.lineWidth = 9; g.strokeStyle = color; g.stroke();
  if (art) {
    g.translate(24, 24); g.scale(5 / 3, 5 / 3);
    g.fillStyle = tint; g.fill(new Path2D(art[0])); g.fillStyle = '#0007'; g.fill(new Path2D(art[1]));
  } else Object.assign(g, { font: '66px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif', textAlign: 'center', textBaseline: 'middle', fillStyle: '#fff' }).fillText(icon, 64, 70);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return (badges[icon + color] = new THREE.SpriteMaterial({ map, fog: false }));
}
// A thin beam of light that fades out upwards, only over the better gear.
const beam = new THREE.CylinderGeometry(0.03, 0.08, 5, 8, 1, true).translate(0, 2.8, 0);
beam.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: beam.attributes.position.count * 3 }, (_, i) => (beam.attributes.position.getY(Math.floor(i / 3)) > 2 ? 0 : 0.45)), 3));
const lights = {};
const light = (color) => (lights[color] ??= new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));

export function makeDrops(scene) {
  let things = [];
  // A coin with a little egg on both sides.
  const gold = mergeGeometries([tint(new THREE.CylinderGeometry(1, 1, 0.22, 14), 0xffb21a, at([0, 0, 0], 1, [Math.PI / 2, 0, 0])), tint(new THREE.SphereGeometry(0.5, 8, 6), 0xffe9a8, at([0, 0, 0], [0.8, 1.1, 0.36]))]);
  const pile = new THREE.InstancedMesh(gold, surface({ vertexColors: true, roughness: 0.3, metalness: 0.35, emissive: 0x5a3300 }), MOST);
  pile.frustumCulled = false; pile.count = 0;
  scene.add(pile);
  const toss = (p, more) => things.push({ x: p.x, y: (p.y ?? 0) + 0.7, z: p.z, floor: p.y ?? 0, vx: rand(-2.6, 2.6), vy: rand(3.5, 6), vz: rand(-2.6, 2.6), age: 0, turn: rand(0, 6), ...more });
  const coinsNow = () => things.filter((t) => t.coin);
  const remove = (t) => { if (t.mesh) scene.remove(t.mesh); };

  return {
    // `amount` coins burst out at p.
    coins(p, amount) {
      const n = Math.min(10, Math.max(1, Math.round(amount / 25)));
      for (let i = 0; i < n; i++) {
        const coin = Math.floor(amount / n) + (i < amount % n ? 1 : 0), lying = coinsNow();
        if (lying.length >= MOST) lying[Math.floor(Math.random() * lying.length)].coin += coin; else toss(p, { coin });
      }
    },
    // A boost by its id, or a piece of gear.
    thing(p, what) {
      const gear = typeof what !== 'string', s = gear && SLOTS[what.slot], { icon, color } = gear ? { icon: what.slot + what.tier, color: RIBBONS[what.ribbon].color } : BOOSTS[what], mesh = new THREE.Group(), face = new THREE.Sprite(badge(icon, color, gear ? [s.art, s.kinds[what.tier][1]] : []));
      face.scale.setScalar(gear ? 0.8 : 0.62);
      face.position.y = 0.35;
      face.renderOrder = 1; // in front of its beam
      mesh.add(face);
      if (gear && what.ribbon > 1) mesh.add(new THREE.Mesh(beam, light(color)));
      scene.add(mesh);
      toss(p, { mesh, face, ...(gear ? { gear: what } : { boost: what }) });
    },
    // Returns what you picked up. `all`: everything comes, however far. `magnet`: every coin does.
    update(dt, P, reach, all, magnet) {
      const got = [], y = P.y + 0.75;
      things = things.filter((t) => {
        t.age += dt;
        const d = Math.hypot(P.x - t.x, P.z - t.z, y - t.y);
        if (t.fly || (t.age > 0.4 && (all || d < reach || (magnet && t.coin)))) {
          t.fly = (t.fly ?? 0) + dt;
          const step = Math.min(d, (7 + 38 * t.fly) * dt);
          if (d - step < 0.45) { got.push(t); remove(t); return false; }
          t.x += ((P.x - t.x) / d) * step; t.y += ((y - t.y) / d) * step; t.z += ((P.z - t.z) / d) * step;
        } else if (t.vy || t.y > t.floor) {
          t.vy -= 20 * dt;
          t.x += t.vx * dt; t.z += t.vz * dt; t.y += t.vy * dt;
          const rest = t.floor + (t.coin ? 0.24 : 0.3);
          if (t.y < rest) { t.y = rest; t.vy = t.vy < -2.5 ? -t.vy * 0.4 : 0; t.vx *= 0.5; t.vz *= 0.5; if (!t.vy) t.floor = t.y; }
        }
        if (t.mesh) { t.mesh.position.set(t.x, t.y, t.z); t.face.position.y = 0.35 + Math.sin(t.age * 3) * 0.07; }
        return true;
      });
      let n = 0;
      for (const t of things) if (t.coin) {
        const size = t.coin < 30 ? 0.13 : t.coin < 90 ? 0.17 : 0.24;
        pile.setMatrixAt(n++, M.compose(W.set(t.x, t.y, t.z), Q.setFromAxisAngle(UP, t.turn + t.age * 3), S.setScalar(size)));
      }
      pile.count = n;
      pile.instanceMatrix.needsUpdate = true;
      return got;
    },
    clear() { things.forEach(remove); things = []; pile.count = 0; },
    get things() { return things; },
  };
}
