import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import '@fontsource/bowlby-one';
import * as sim from './sim.js';
import { makeChicken, makeBlaster, SKIN, FLASH } from './models.js';
import { buildWorld } from './world.js';
import { makeFx } from './fx.js';
import { sfx, unlock, setVolume } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const rand = (a, b) => a + Math.random() * (b - a);
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX_ALIVE = 26, EGG_SPEED = 75, EYE = 1.45;

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, outputBufferType: THREE.HalfFloatType, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.setEffects([new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.45, 1.05)]);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 900);
camera.rotation.order = 'YXZ';
scene.add(camera);
const world = buildWorld(scene, renderer);
const fx = makeFx(scene);
const grid = sim.blockedCells(world.boxes);
const reach = sim.flowField(grid, 0, 13); // everywhere a chicken can walk to
const env = { night: 0, boxes: world.boxes, corn: world.corn, reach };
// Paths to a spot never change, so the recent ones are kept.
const paths = new Map();
function pathTo(at) {
  const key = sim.cellAt(at.x, at.z);
  if (!paths.has(key)) {
    if (paths.size > 80) paths.delete(paths.keys().next().value);
    paths.set(key, sim.flowField(grid, at.x, at.z));
  }
  return paths.get(key);
}
// Signs above their heads: a question mark while they wonder, an exclamation mark when they spot you.
const sign = (text, color) => {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 128;
  Object.assign(g, { font: '110px Impact, sans-serif', textAlign: 'center', textBaseline: 'middle', lineWidth: 14, strokeStyle: '#1a0808', fillStyle: color, lineJoin: 'round' });
  g.strokeText(text, 64, 68);
  g.fillText(text, 64, 68);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, fog: false });
};
const WONDER = sign('?', '#ffc62e'), ALARM = sign('!', '#ff4a30');
const gun = makeBlaster();
gun.root.visible = false;
gun.root.traverse((o) => { o.frustumCulled = false; }); // always on screen
gun.root.scale.setScalar(0.8);
camera.add(gun.root);

// Home page: our bird stands on a hay bale while the rotten ones gather behind it.
const stage = new THREE.Group();
scene.add(stage);
const pose = (type, x, y, z, turn) => {
  const bird = makeChicken(type);
  bird.root.position.set(x, y, z);
  bird.root.rotation.y = turn;
  bird.root.scale.setScalar(sim.ENEMIES[type]?.scale ?? 1);
  stage.add(bird.root);
  return bird;
};
const hero = pose('hero', 4.5, 1.2, 5, 0.25);
const lurkers = [pose('rotter', 2.3, 0, 0.6, 0.4), pose('spitter', 7.2, 0, -0.6, -0.1), pose('runner', 5.6, 0, 1.6, 0), pose('tank', 0.4, 0, -4.5, 0.5), pose('rotter', 3.6, 0, -6, 0.2)];
let cheer = 0, lookX = 0, lookY = 0;

let save = sim.readSave(null);
try {
  save = sim.readSave(localStorage.coopSave);
  save.best = Math.max(save.best, +localStorage.coopBest || 0); // records from before levels existed
} catch { /* storage blocked: start fresh */ }
function store() {
  try { localStorage.coopSave = JSON.stringify(save); } catch { /* storage blocked: progress lasts until the tab closes */ }
}

const P = { r: 0.45, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, slide: 0, dash: 0, eye: EYE, crouched: false };
const v = new THREE.Vector3(), eye = new THREE.Vector3();
const keys = new Set();
let mode, stats, stacks, wave, kills, runXp, queue, spawnIn, clearIn, offers;
let enemies = [], eggs = [], rots = [], day = 0.3, dark = false;
let ammo, reloading, cool, firing = false, heat = 0, kick = 0, shake = 0, jumps = 0, bob = 0, swayX = 0, swayY = 0, time = 0;
let wantJump = 0, wantSlide = false, air = 0, charges = 0, lean = 0;

// ---------- Modes ----------
function setMode(next) {
  mode = next;
  for (const id of ['menu', 'pause', 'upgrade', 'dead']) $(id).hidden = id !== mode;
  $('hud').hidden = mode !== 'play';
  gun.root.visible = mode !== 'menu' && mode !== 'dead';
  stage.visible = mode === 'menu';
  $(mode)?.querySelector('.slot')?.append($('controls')); // one list of controls, shown on both the home and pause screens
  if (mode !== 'play') { keys.clear(); firing = false; }
}
async function lock() {
  try { await canvas.requestPointerLock(); } catch { setMode('pause'); } // browsers refuse for a second after Esc
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) { if (mode === 'pause') setMode('play'); } else if (mode === 'play') setMode('pause');
});

function clearYard() {
  for (const e of enemies) scene.remove(e.root);
  enemies = []; eggs = []; rots = [];
}
function goHome() {
  clearYard();
  setMode('menu');
  drawHome();
}
function startRun() {
  unlock();
  clearYard();
  stats = sim.baseStats(); stacks = {}; wave = 0; kills = 0; runXp = 0;
  for (const n of sim.NESTS) for (let i = 0; i < save.ranks[n.id]; i++) n.apply(stats);
  Object.assign(P, { x: 0, y: 0, z: 13, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: stats.maxHp, slide: 0, dash: 0, eye: EYE });
  day = 0.3; dark = false;
  charges = sim.DASH.charges; lean = heat = kick = shake = 0;
  ammo = stats.mag; reloading = cool = 0;
  drawPerks();
  nextWave();
}
function nextWave() {
  wave++;
  save.best = Math.max(save.best, wave);
  store();
  queue = sim.waveEnemies(wave).map((type) => ({ type, order: type === 'boss' ? -1 : Math.random() })).sort((a, b) => a.order - b.order).map((q) => q.type);
  spawnIn = 1.6; clearIn = null;
  setMode('play');
  lock();
  banner(wave % 5 ? `Wave ${wave}` : 'Rooster King');
  sfx.crow(wave % 5 ? 1 : 2.2);
}
function openUpgrades() {
  offers = sim.offer(stacks);
  $('cards').replaceChildren(...offers.map((p, i) => {
    const b = document.createElement('button'), had = stacks[p.id] ?? 0, now = sim.preview(stats, p);
    b.className = 'sack';
    b.innerHTML = `<kbd>${i + 1}</kbd><span class="icon" aria-hidden="true">${p.icon}</span><h3>${p.name}</h3><div>${p.text}</div><p>${now.label}<br><s>${now.from}</s> <b>${now.to}</b></p><footer>${had ? `You have ${had}` : 'New'}</footer>`;
    b.onclick = () => choose(i);
    return b;
  }));
  setMode('upgrade');
  document.exitPointerLock();
}
function choose(i) {
  const p = offers[i], before = stats.maxHp;
  p.apply(stats);
  stacks[p.id] = (stacks[p.id] ?? 0) + 1;
  P.hp = Math.min(stats.maxHp, P.hp + stats.maxHp - before);
  ammo = stats.mag; reloading = 0;
  sfx.pick();
  drawPerks();
  nextWave();
}
function die() {
  sfx.dead();
  const spare = sim.eggsLeft(save);
  $('result').textContent = `You reached wave ${wave}, dropped ${kills} rotten chicken${kills === 1 ? '' : 's'} and earned ${runXp} XP. Best wave: ${save.best}.`;
  $('spend').textContent = spare ? `Place ${spare} golden egg${spare === 1 ? '' : 's'}` : 'Go home';
  setMode('dead');
  document.exitPointerLock();
}

// ---------- Input ----------
const prefs = { aim: 1, volume: 0.6 };
try { Object.assign(prefs, JSON.parse(localStorage.coopPrefs)); } catch { /* none saved yet, or storage blocked */ }
for (const id of ['aim', 'volume']) {
  $(id).value = prefs[id];
  const apply = () => { prefs[id] = +$(id).value; setVolume(prefs.volume); }; // the slider keeps the value in range
  apply();
  $(id).oninput = () => { apply(); try { localStorage.coopPrefs = JSON.stringify(prefs); } catch { /* storage blocked */ } };
}
$('start').onclick = $('again').onclick = startRun;
$('resume').onclick = lock;
$('quit').onclick = $('spend').onclick = goHome;
function dash() {
  if (charges < 1) return;
  charges--;
  const w = wished(), still = !w.x && !w.z;
  P.vx = (still ? -Math.sin(P.yaw) : w.x) * sim.DASH.speed;
  P.vz = (still ? -Math.cos(P.yaw) : w.z) * sim.DASH.speed;
  P.dash = sim.DASH.time;
  P.slide = 0;
  fx.feathers.emit(P, 10, 0xfff6e6, { speed: 2, up: 1, size: 0.09, life: 0.8, spread: 0.8 });
  sfx.dash();
}
addEventListener('keydown', (e) => {
  if (mode === 'upgrade' && !e.repeat && offers[e.key - 1]) return choose(e.key - 1);
  if (mode !== 'play') return;
  if (e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyR') reload();
  if (e.code === 'KeyQ') dash();
  if (e.code === 'KeyC') wantSlide = true;
  if (e.code === 'Space') wantJump = 0.13;
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyC') wantSlide = false; });
addEventListener('mousedown', (e) => {
  if (mode !== 'play' || !document.pointerLockElement) return;
  if (e.button === 0) firing = true;
  if (e.button === 2) dash();
});
addEventListener('contextmenu', (e) => { if (mode === 'play') e.preventDefault(); });
addEventListener('mouseup', (e) => { if (e.button === 0) firing = false; });
addEventListener('mousemove', (e) => {
  lookX = (e.clientX / innerWidth) * 2 - 1; lookY = (e.clientY / innerHeight) * 2 - 1;
  if (mode !== 'play' || !document.pointerLockElement) return;
  P.yaw -= e.movementX * 0.0021 * prefs.aim;
  P.pitch = clamp(P.pitch - e.movementY * 0.0021 * prefs.aim, -1.5, 1.5);
  swayX = clamp(swayX + e.movementX * 0.0004, -0.05, 0.05);
  swayY = clamp(swayY + e.movementY * 0.0004, -0.04, 0.04);
});
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();

// ---------- Interface ----------
const shown = {};
function show(id, text) { if (shown[id] !== text) $(id).textContent = shown[id] = text; }
function fill(id, k) { $(id).style.transform = `scaleX(${clamp(k, 0, 1)})`; }
function banner(text) {
  $('banner').textContent = text;
  $('banner').animate([{ opacity: 0, transform: 'scale(1.35)' }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], 2300);
}
function drawPerks() {
  $('perks').replaceChildren(...sim.POWERUPS.filter((p) => stacks[p.id]).map((p) => {
    const s = document.createElement('span');
    s.title = p.name;
    s.innerHTML = `${p.icon} <b>${stacks[p.id]}</b>`;
    return s;
  }));
}
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
function drawLevel() {
  const { level, into, need } = sim.levelOf(save.xp);
  for (const id of ['level', 'hudLevel']) show(id, level);
  for (const id of ['xpBar', 'hudXp']) fill(id, into / need);
  show('xpText', `${into} of ${need} XP`);
}
const boxes = sim.NESTS.map((n) => {
  const b = document.createElement('button');
  b.className = 'nest';
  b.onclick = () => place(n, b);
  $('boxes').append(b);
  return b;
});
function drawHome() {
  drawLevel();
  const spare = sim.eggsLeft(save), stats = sim.baseStats();
  for (const n of sim.NESTS) for (let i = 0; i < save.ranks[n.id]; i++) n.apply(stats);
  const full = sim.NESTS.every((n) => save.ranks[n.id] === sim.NEST_SLOTS);
  show('best', save.best ? `Best wave: ${save.best}` : 'No runs yet');
  show('eggsLeft', full ? 'Every nest is full. Nothing left to upgrade.' : spare ? `You have ${plural(spare, 'golden egg')}. Pick a nest to place one.` : 'Each level earns a golden egg. Place it in a nest for a permanent upgrade.');
  sim.NESTS.forEach((n, i) => {
    const rank = save.ranks[n.id], done = rank === sim.NEST_SLOTS, now = sim.preview(stats, n);
    boxes[i].setAttribute('aria-disabled', done || !spare);
    boxes[i].innerHTML = `<h3>${n.name}</h3><p>${now.label}<br>${done ? `<b>${now.from}</b>, full` : `<s>${now.from}</s> <b>${now.to}</b>`}</p>
      <span class="eggs" role="img" aria-label="${rank} of ${sim.NEST_SLOTS} eggs placed">${Array.from({ length: sim.NEST_SLOTS }, (_, k) => `<i class="${k < rank ? 'laid' : k === rank && spare ? 'next' : ''}"></i>`).join('')}</span>`;
  });
}
function place(n, box) {
  if (!sim.eggsLeft(save) || save.ranks[n.id] >= sim.NEST_SLOTS) return;
  save.ranks[n.id]++;
  store();
  unlock();
  sfx.pick();
  cheer = 0.8;
  drawHome();
  if (!calm) [...box.querySelectorAll('.laid')].at(-1).animate([{ transform: 'translateY(-46px) rotate(-30deg)' }, { transform: 'translateY(4px) scale(1.12, .86)', offset: 0.7 }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.4, 0, .7, 1)' });
}
function gainXp(n) {
  const before = sim.levelOf(save.xp).level;
  save.xp += n; runXp += n;
  store();
  drawLevel();
  const { level } = sim.levelOf(save.xp);
  if (level === before) return;
  P.hp = Math.min(stats.maxHp, P.hp + 20);
  sfx.level();
  toast(`Level ${level}! You earned a golden egg`);
}
function toast(text) {
  $('toast').textContent = text;
  $('toast').animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none', offset: 0.08 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], 3200);
}
const numbers = Array.from({ length: 40 }, () => Object.assign(document.createElement('div'), { className: 'num' }));
document.body.append(...numbers);
function number(at, amount, kind) {
  v.copy(at).project(camera);
  if (!(Math.abs(v.z) <= 1)) return; // behind the camera, or level with it (not finite)
  const el = numbers.shift(), x = (v.x / 2 + 0.5) * innerWidth + rand(-34, 34), y = (0.5 - v.y / 2) * innerHeight - 12;
  numbers.push(el);
  el.textContent = Math.round(amount);
  el.style.color = ['#fff8e6', '#ffc62e', '#ff5a3c', '#8fe3ff'][kind];
  el.style.fontSize = [19, 26, 30, 30][kind] + 'px';
  el.animate([{ opacity: 1, transform: `translate(${x}px,${y}px) scale(1.5)` }, { opacity: 1, transform: `translate(${x}px,${y - 26}px)`, offset: 0.3 }, { opacity: 0, transform: `translate(${x}px,${y - 62}px)` }], 650);
}
function drawHud() {
  show('hp', Math.ceil(P.hp)); show('maxHp', `/ ${stats.maxHp}`);
  fill('hpBar', P.hp / stats.maxHp);
  $('life').classList.toggle('low', P.hp < stats.maxHp * 0.3);
  show('mag', ammo); show('magSize', reloading > 0 ? 'Reloading' : `/ ${stats.mag}`);
  fill('magBar', reloading > 0 ? 1 - reloading / stats.reload : ammo / stats.mag);
  const alive = enemies.filter((e) => !e.dead);
  show('waveNo', `Wave ${wave}`); show('left', `${queue.length + alive.length} left`);
  const hunters = alive.filter((e) => e.hunt), wary = Math.max(0, ...alive.map((e) => e.alert));
  const [state, open] = hunters.some((e) => e.lost < 0.9) ? ['Hunted', 1] : hunters.length ? ['They lost you', 0.6] : wary > 0.1 ? ['Noticed', 0.25 + wary * 0.6] : ['Hidden', 0.08];
  show('seen', state);
  $('sight').dataset.state = state;
  $('lids').style.transform = `scaleY(${open})`;
  drawRadar(alive);
  const boss = alive.find((e) => e.type === 'boss');
  $('boss').hidden = !boss;
  if (boss) fill('bossBar', boss.hp / boss.maxHp);
  fill('dash1', charges); fill('dash2', charges - 1);
  $('cross').style.setProperty('--gap', `${5 + heat * 16 + Math.hypot(P.vx, P.vz) * 0.6}px`);
}

const radar = $('radar').getContext('2d');
const SPAN = 34; // metres from the middle of the radar to its rim
function drawRadar(alive) {
  const g = radar, few = queue.length + alive.length <= 5;
  g.setTransform(2, 0, 0, 2, 200, 200);
  g.clearRect(-100, -100, 200, 200);
  g.save();
  g.beginPath(); g.arc(0, 0, 82, 0, 7); g.clip();
  g.fillStyle = dark ? '#141c30e6' : '#4b4a22e6';
  g.fillRect(-100, -100, 200, 200);
  g.rotate(P.yaw); g.scale(82 / SPAN, 82 / SPAN); g.translate(-P.x, -P.z);
  g.fillStyle = '#3f86a0'; g.beginPath(); g.arc(world.pond.x, world.pond.z, world.pond.r * 0.9, 0, 7); g.fill();
  g.fillStyle = '#a8a13a99'; for (const c of world.corn) g.fillRect(c.x - c.hx, c.z - c.hz, c.hx * 2, c.hz * 2);
  g.fillStyle = '#e0cda4'; for (const b of world.boxes) g.fillRect(b.x - b.hx, b.z - b.hz, b.hx * 2, b.hz * 2);
  g.strokeStyle = '#e0cda4'; g.lineWidth = 0.6; g.strokeRect(-sim.ARENA, -sim.ARENA, sim.ARENA * 2, sim.ARENA * 2);
  const range = sim.sightRange(env.night), half = Math.acos(sim.SIGHT.cone);
  for (const e of alive) if (!e.hunt && e.rise <= 0 && Math.hypot(e.x - P.x, e.z - P.z) < SPAN + range) { // where they are looking
    const a = Math.PI / 2 - e.yaw - e.glance, cone = g.createRadialGradient(e.x, e.z, 0, e.x, e.z, range);
    cone.addColorStop(0, e.alert > 0.1 ? '#ffc62ecc' : '#f8e9c899'); cone.addColorStop(1, '#f8e9c800');
    g.fillStyle = cone; g.beginPath(); g.moveTo(e.x, e.z); g.arc(e.x, e.z, range, a - half, a + half); g.fill();
  }
  for (const e of alive) {
    const dx = e.x - P.x, dz = e.z - P.z, d = Math.hypot(dx, dz) || 1, k = few ? Math.min(1, (SPAN - 1.5) / d) : 1; // the last few stay on the rim, so you can find them
    g.fillStyle = e.hunt ? '#ff4a30' : e.alert > 0.1 ? '#ffc62e' : '#a9e23c';
    g.beginPath(); g.arc(P.x + dx * k, P.z + dz * k, 0.9 + e.scale * 0.5, 0, 7); g.fill();
  }
  g.restore();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 6); g.lineTo(0, 3); g.lineTo(-5, 6); g.fill();
  // The rim is a clock: the sun crosses the top half, the moon the bottom half.
  g.lineWidth = 9;
  g.strokeStyle = '#e8a93a'; g.beginPath(); g.arc(0, 0, 88, Math.PI, 0); g.stroke();
  g.strokeStyle = '#27396e'; g.beginPath(); g.arc(0, 0, 88, 0, Math.PI); g.stroke();
  const a = Math.PI * (1 + day * 2);
  g.fillStyle = day < 0.5 ? '#fff3b8' : '#dfe8ff'; g.strokeStyle = '#1a0808'; g.lineWidth = 2;
  g.beginPath(); g.arc(Math.cos(a) * 88, Math.sin(a) * 88, 8, 0, 7); g.fill(); g.stroke();
}

// ---------- Player ----------
// Where a sound comes from, left to right, relative to where we look.
const pan = (o) => clamp(((o.x - P.x) * Math.cos(P.yaw) - (o.z - P.z) * Math.sin(P.yaw)) / 12, -0.9, 0.9);

function reload() {
  if (reloading > 0 || ammo === stats.mag) return;
  reloading = stats.reload;
  sfx.reload(stats.reload);
}
function fire() {
  ammo--;
  heat = Math.min(1, heat + 0.13);
  kick = Math.min(1.6, kick + 0.55);
  P.pitch = Math.min(1.5, P.pitch + 0.0045);
  P.yaw += rand(-0.003, 0.003);
  camera.updateMatrixWorld(true);
  const muzzle = gun.root.localToWorld(gun.muzzle.clone());
  const spread = 0.004 + heat * 0.022 + Math.hypot(P.vx, P.vz) * 0.0012 + (stats.eggs - 1) * 0.008;
  for (let i = 0; i < stats.eggs; i++) {
    const a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * spread;
    v.set(Math.cos(a) * r, Math.sin(a) * r, -1).normalize().applyEuler(camera.rotation);
    eggs.push({ x: camera.position.x, y: camera.position.y, z: camera.position.z, dx: v.x, dy: v.y, dz: v.z, vx: v.x, vy: v.y, vz: v.z, lead: muzzle.clone().sub(camera.position).addScaledVector(v, -0.5), gone: 0, pierce: stats.pierce, hit: [] });
  }
  fx.glow.emit(muzzle, 3, 0xffa040, { speed: 1.2, size: 0.1, life: 0.09, spread: 0.02 });
  fx.flash(muzzle, 9, 0xffb060);
  sfx.shoot();
  for (const e of enemies) if (!e.dead && !e.hunt && Math.hypot(e.x - P.x, e.z - P.z) < 26) sim.hear(e, sim.nearby(P, 4, reach));
}
function hurtPlayer(amount, from) {
  if (mode !== 'play' || P.dash > 0) return; // a dash dodges everything
  P.hp = Math.max(0, P.hp - amount * sim.damageScale(wave));
  shake = Math.min(1, shake + 0.5);
  sfx.hurt();
  $('hurt').animate([{ opacity: 1 }, { opacity: 0 }], 520);
  const angle = Math.atan2(from.x - P.x, from.z - P.z) - P.yaw + Math.PI;
  $('from').style.transform = `rotate(${-angle}rad)`;
  $('from').animate([{ opacity: 1 }, { opacity: 0 }], 900);
  if (P.hp <= 0) die();
}
// The direction the movement keys ask for, as a unit vector, or zero.
function wished() {
  const f = keys.has('KeyW') - keys.has('KeyS'), s = keys.has('KeyD') - keys.has('KeyA'), l = Math.hypot(f, s) || 1;
  const sin = Math.sin(P.yaw), cos = Math.cos(P.yaw);
  return { x: (s * cos - f * sin) / l, z: (-s * sin - f * cos) / l };
}
function updatePlayer(dt) {
  charges = Math.min(sim.DASH.charges, charges + dt / stats.dashEvery);
  wantJump -= dt;
  P.slide = Math.max(-1, P.slide - dt);
  // Holding Space hops again on landing, before friction can bite, so speed carries over.
  if ((wantJump > 0 || (keys.has('Space') && P.grounded)) && jumps < stats.jumps) {
    P.vy = 8.6; jumps++; wantJump = 0; P.slide = Math.min(P.slide, 0); P.grounded = false;
    sfx.jump();
    if (jumps > 1) fx.feathers.emit(P, 8, 0xfff6e6, { speed: 2.5, size: 0.09, life: 0.9, spread: 0.7 });
  }
  const speed = Math.hypot(P.vx, P.vz);
  if (wantSlide && P.grounded && speed > 4 && P.slide < -0.25) {
    const push = Math.max(1, (stats.speed * 1.5) / speed);
    P.vx *= push; P.vz *= push;
    P.slide = 0.7; wantSlide = false;
    sfx.slide();
  }
  P.crouched = keys.has('KeyC') && P.grounded && P.slide <= 0;
  if (P.crouched) wantSlide = false;
  if (P.slide > 0 && Math.random() < dt * 40) fx.goo.emit(P, 1, 0x7a5535, { speed: 1.6, up: 1.6, size: 0.05, spread: 0.6, life: 0.5 });
  if (P.dash > 0) { P.dash -= dt; P.vy = 0; } else sim.drive(P, wished(), stats.speed * (P.crouched ? 0.5 : 1), dt);
  const falling = P.vy;
  sim.moveBody(P, world.boxes, dt);
  if (P.grounded) {
    if (air > 0.25) P.eye -= clamp(-falling * 0.022, 0, 0.3); // knees bend on landing
    jumps = air = 0;
  } else if ((air += dt) > 0.1) jumps = Math.max(jumps, 1); // a jump just after leaving a ledge still counts as the first

  heat = Math.max(0, heat - dt * 1.7);
  if (reloading > 0 && (reloading -= dt) <= 0) ammo = stats.mag;
  cool -= dt;
  while (firing && reloading <= 0 && cool <= 0) {
    if (ammo <= 0) { sfx.empty(); reload(); break; }
    fire();
    cool += 1 / stats.fireRate;
  }
  cool = Math.max(cool, -dt);
  if (ammo <= 0) reload();
}
function updateCamera(dt) {
  const moving = P.grounded ? Math.hypot(P.vx, P.vz) : 0;
  bob += dt * moving * 1.45;
  shake = Math.max(0, shake - dt * 1.9);
  kick *= Math.exp(-dt * 13);
  swayX *= Math.exp(-dt * 9); swayY *= Math.exp(-dt * 9);
  const j = calm ? 0 : shake * shake;
  P.eye += ((P.slide > 0 ? 0.8 : P.crouched ? 0.75 : EYE) - P.eye) * ease(12, dt);
  const side = P.vx * Math.cos(P.yaw) - P.vz * Math.sin(P.yaw), fast = Math.max(0, Math.hypot(P.vx, P.vz) - stats.speed);
  lean += ((calm ? 0 : clamp(-side * 0.003, -0.04, 0.04) + (P.slide > 0 ? 0.05 : 0)) - lean) * ease(9, dt);
  camera.fov += (75 + (calm ? 0 : Math.min(13, fast * 1.7)) - camera.fov) * ease(10, dt);
  camera.updateProjectionMatrix();
  camera.position.set(P.x + rand(-j, j) * 0.12, P.y + P.eye + (calm ? 0 : Math.sin(bob * 2) * 0.03 * Math.min(1, moving / 5)) + rand(-j, j) * 0.12, P.z + rand(-j, j) * 0.12);
  camera.rotation.set(P.pitch, P.yaw, mode === 'dead' ? 0.6 : lean + rand(-j, j) * 0.05);
  const r = reloading > 0 ? Math.sin((1 - reloading / stats.reload) * Math.PI) : 0;
  gun.root.position.set(0.19 - swayX + Math.sin(bob) * 0.008, -0.215 + swayY - Math.abs(Math.cos(bob)) * 0.01 - r * 0.13, -0.46 + kick * 0.045);
  gun.root.rotation.set(kick * 0.075 - swayY + r * 0.55, 0.05 - swayX * 1.5, r * 0.5 + lean * 2.5);
  gun.left.position.y = -0.085 - r * 0.16;
  const full = reloading > 0 ? 1 - reloading / stats.reload : ammo / stats.mag;
  gun.eggs.forEach((m, i) => (m.visible = i < Math.ceil(full * gun.eggs.length)));
}

// ---------- Rotten chickens ----------
function spawn(type) {
  const spec = sim.ENEMIES[type], bird = makeChicken(type);
  let x, z, tries = 0;
  const edge = sim.ARENA - 2;
  do { x = rand(-edge, edge); z = rand(-edge, edge); }
  while (++tries < 300 && (Math.abs(Math.hypot(x - P.x, z - P.z) - 30) > 12 || sim.distanceAt(reach, x, z) === 65535));
  const mark = new THREE.Sprite(WONDER);
  mark.position.y = 2.15;
  mark.scale.setScalar(0.6);
  bird.root.add(mark);
  bird.root.scale.setScalar(spec.scale);
  scene.add(bird.root);
  const hp = spec.hp * sim.hpScale(wave);
  enemies.push({ ...bird, ...spec, ...sim.newMind(sim.nearby(P, 12, reach)), mark, shout: 0, side: rand(-1, 1), type, x, y: 0, z, vx: 0, vy: 0, vz: 0, r: Math.min(0.45 * spec.scale, 0.8), hp, maxHp: hp, speed: spec.speed * rand(0.9, 1.1), rise: 1, wait: rand(0.2, 1), windup: 0, step: rand(0, 6), flash: 0, dead: 0, yaw: Math.atan2(P.x - x, P.z - z), talk: rand(1, 8) });
  bird.root.position.set(x, -9, z);
}
const headOf = (e, out) => e.head.localToWorld(out.set(0, e.headY, 0.14));

function hurtEnemy(e, amount, kind, at) {
  e.hp -= amount;
  e.flash = 0.07;
  sim.provoke(e, P);
  number(at, amount, kind);
  if (e.hp > 0) return;
  kills++;
  gainXp(e.xp);
  e.dead = 0.001;
  e.mark.visible = false;
  e.spin = rand(-1, 1) > 0 ? 1 : -1;
  P.hp = Math.min(stats.maxHp, P.hp + stats.lifesteal);
  v.set(e.x, e.y + 0.9 * e.scale, e.z);
  fx.feathers.emit(v, e.type === 'boss' ? 160 : 26, 0x7d8560, { speed: 5 * Math.sqrt(e.scale), up: 2, size: 0.13 * Math.sqrt(e.scale), life: 1.7, spread: 0.6 * e.scale });
  fx.goo.emit(v, e.type === 'boss' ? 90 : 16, 0x7ea82a, { speed: 5, up: 3, size: 0.07 * e.scale, life: 0.8, spread: 0.4 * e.scale });
  fx.splat(v.set(e.x, 0, e.z), new THREE.Vector3(0, 1, 0), 0.8 * e.scale, 0x8fae3a);
  sfx.squawk(pan(e), Math.sqrt(e.scale));
  if (e.type === 'boss') { shake = 1; sfx.boom(pan(e)); }
}
function updateEnemy(e, dt) {
  const { root } = e;
  e.flash -= dt;
  const skin = e.flash > 0 ? FLASH : SKIN;
  if (e.skins[0].material !== skin) for (const m of e.skins) m.material = skin;

  if (e.dead) { // topple over, then sink away
    e.dead += dt;
    const k = Math.min(1, e.dead / 0.35);
    root.rotation.z = e.spin * k * k * 1.5;
    root.position.y = Math.max(0, e.y - e.dead * 5) + Math.sin(k * Math.PI) * 0.25 + 0.3 * e.scale * k - Math.max(0, e.dead - 2) * 1.4 * e.scale;
    e.wingL.rotation.z = e.wingR.rotation.z = 1.1 * k;
    e.legL.rotation.x = Math.sin(e.dead * 26) * 0.6 * Math.max(0, 1 - e.dead);
    e.legR.rotation.x = -e.legL.rotation.x;
    if (e.dead > 3) scene.remove(root);
    return;
  }

  const dx = P.x - e.x, dz = P.z - e.z, dist = Math.hypot(dx, dz) || 1e-3, dy = P.y - e.y;
  if (e.rise > 0) { // claw out of the ground
    e.rise -= dt * 1.3;
    root.position.set(e.x + rand(-0.03, 0.03), -1.7 * e.scale * Math.max(0, e.rise) ** 1.5, e.z);
    root.rotation.y = e.yaw;
    e.wingL.rotation.z = 1.4 + Math.sin(time * 22) * 0.4;
    e.wingR.rotation.z = -e.wingL.rotation.z;
    if (Math.random() < dt * 40) fx.goo.emit(root.position.clone().setY(0.1), 2, 0x5b4025, { speed: 2.6, up: 3, size: 0.09 * e.scale, spread: e.scale, life: 0.6 });
    return;
  }

  const { seen, spotted } = sim.think(e, P, env, dt);
  if (spotted) { // call the others over
    e.shout = 1.3;
    sfx.alarm(pan(e), Math.sqrt(e.scale));
    for (const o of enemies) if (o !== e && !o.dead && Math.hypot(o.x - e.x, o.z - e.z) < 16) sim.hear(o, P);
  }
  e.shout -= dt;
  e.mark.visible = e.shout > 0 || (!e.hunt && e.alert > 0.1);
  e.mark.material = e.shout > 0 ? ALARM : WONDER;
  const near = e.hunt && e.lost < 0.5 && dist < e.reach && Math.abs(dy) < 1.5 * e.scale;
  const shoots = e.range && !near && e.hunt && seen && dist < e.range;

  e.wait -= dt;
  if (e.windup > 0) {
    e.windup -= dt;
    if (e.windup <= 0) {
      e.wait = e.cooldown * rand(0.85, 1.2);
      if (e.throwing) {
        sfx.spit(pan(e));
        const from = headOf(e, new THREE.Vector3()), t = clamp(dist / 17, 0.35, 1.6), base = Math.atan2(P.x + P.vx * t * 0.5 - from.x, P.z + P.vz * t * 0.5 - from.z);
        for (let i = 0; i < e.volley; i++) {
          const a = base + (i - (e.volley - 1) / 2) * 0.17;
          rots.push({ x: from.x, y: from.y, z: from.z, vx: (Math.sin(a) * dist) / t, vz: (Math.cos(a) * dist) / t, vy: (P.y + 0.9 - from.y) / t + 0.5 * 14 * t, damage: e.shot, from: e });
        }
      } else if (dist < e.reach * 1.2 && Math.abs(dy) < 1.7 * e.scale) hurtPlayer(e.damage, e);
    }
  } else if (e.wait <= 0 && (near || shoots)) {
    e.windup = e.windupFull = near ? 0.32 : 0.6;
    e.throwing = !near;
  }

  let ax = e.goal.x - e.x, az = e.goal.z - e.z;
  const open = Math.hypot(ax, az) < 30 && sim.clearWalk(e, ax, az, world.boxes);
  if (open && e.hunt && seen) { // cut off a running player, and come in from the side so a pack surrounds instead of queueing
    const lead = Math.min(dist / e.speed, 0.8) * 0.6, wide = dist > 5 ? Math.min(5, dist * 0.35) * e.side : 0;
    const sx = dx + P.vx * lead - (dz / dist) * wide, sz = dz + P.vz * lead + (dx / dist) * wide;
    if (sim.clearWalk(e, sx, sz, world.boxes)) { ax = sx; az = sz; }
  }
  // Walk straight when nothing is in the way, otherwise follow the path around it.
  const far = Math.hypot(ax, az) || 1e-3, direct = { x: ax / far, z: az / far };
  const way = (!open && sim.steer(pathTo(e.goal), e.x, e.z)) || direct;
  let wx = way.x, wz = way.z;
  const hold = e.windup > 0 || near || (shoots && dist < e.range * 0.7) || (!e.hunt && far < 1.5);
  if (hold) wx = wz = 0;
  for (const o of enemies) {
    if (o === e || o.dead) continue;
    const ox = e.x - o.x, oz = e.z - o.z, gap = (e.r + o.r) * 1.15, d = Math.hypot(ox, oz);
    if (d < gap && d > 1e-3) { const push = ((gap - d) / gap) * 2.2; wx += (ox / d) * push; wz += (oz / d) * push; }
  }
  const k = ease(8, dt);
  const top = e.speed * sim.pace(e);
  e.vx += (wx * top - e.vx) * k;
  e.vz += (wz * top - e.vz) * k;
  if (e.hunt && e.grounded && dy > 0.9 && dist < 4) { e.vy = Math.sqrt(2 * sim.GRAVITY * (dy + 0.7)); sfx.jump(); } // no safe perch for the player
  sim.moveBody(e, world.boxes, dt);
  const gx = e.x - P.x, gz = e.z - P.z, gone = Math.hypot(gx, gz) || 1, gap = 0.45 + 0.8 * e.scale;
  if (gone < gap && Math.abs(dy) < 1.5 * e.scale) { e.x += gx * (gap / gone - 1); e.z += gz * (gap / gone - 1); } // a crowd must not push one inside the camera

  const speed = Math.hypot(e.vx, e.vz);
  const face = e.hunt && (seen || near) ? Math.atan2(dx, dz) : speed > 0.4 ? Math.atan2(e.vx, e.vz) : e.yaw;
  e.yaw += Math.atan2(Math.sin(face - e.yaw), Math.cos(face - e.yaw)) * ease(e.hunt ? 9 : 5, dt);
  e.glance += ((e.hunt ? 0 : Math.sin(time * 1.3 + e.side * 9) * 0.75) - e.glance) * ease(6, dt); // looks around while searching
  e.head.rotation.y = e.glance;
  e.step += (dt * speed * 3.1) / e.scale;
  const stride = Math.min(1, speed / 2), swing = Math.sin(e.step) * 0.85 * stride;
  root.position.set(e.x, e.y + Math.abs(Math.cos(e.step)) * 0.07 * stride * e.scale, e.z);
  root.rotation.set(0.1 * stride, e.yaw, Math.sin(e.step) * 0.07 * stride);
  e.legL.rotation.x = swing; e.legR.rotation.x = -swing;
  const w = e.windup > 0 ? 1 - e.windup / e.windupFull : 0;
  const strike = e.wait > e.cooldown * 0.75 ? 1 : 0;
  e.head.rotation.x += ((w ? -0.85 * w : strike * 0.95) + (w ? 0 : Math.sin(e.step * 2) * 0.13 * stride) - e.head.rotation.x) * ease(strike ? 30 : 14, dt);
  e.head.position.z = 0.34 + Math.sin(e.step * 2) * 0.05 * stride;
  const flap = e.grounded ? 0.12 + w * 0.9 + Math.sin(e.step) * 0.1 * stride : 0.8 + Math.sin(time * 34) * 0.7;
  e.wingL.rotation.z = flap; e.wingR.rotation.z = -flap;

  if (Math.random() < dt * 2.2) fx.glow.emit(v.set(e.x, e.y + 1.1 * e.scale, e.z), 1, 0x2f4a0a, { speed: 0.3, up: 0.7, size: 0.3 * e.scale, life: 1.3, spread: 0.6 });
  if ((e.talk -= dt) < 0) { e.talk = rand(4, 11); if (dist < 20) sfx.cluck(pan(e), Math.sqrt(e.scale)); }
}

// ---------- Projectiles ----------
const centre = new THREE.Vector3();
// Nearest enemy along a step of flight, as {e, t, head}.
function hitEnemy(o, d, len, skip) {
  let best = null;
  for (const e of enemies) {
    if (e.dead || e.rise > 0.6 || skip.includes(e)) continue;
    for (const head of [true, false]) {
      const r = (head ? 0.27 : 0.52) * e.scale;
      if (head) headOf(e, centre); else centre.set(e.x, e.y + 0.85 * e.scale, e.z);
      centre.sub(o);
      const t = clamp(centre.dot(d), 0, len);
      if (centre.addScaledVector(d, -t).lengthSq() < r * r && (!best || t < best.t - (best.e === e ? 0.6 * e.scale : 0))) best = { e, t, head };
    }
  }
  return best;
}
function explode(at, skip) {
  const r = stats.blast;
  fx.glow.emit(at, 7, 0xff8a24, { speed: 2.5, size: r * 0.3, life: 0.28, spread: r * 0.4 });
  fx.goo.emit(at, 8, 0xffb21a, { speed: 6, up: 2, size: 0.07, life: 0.6 });
  fx.flash(at, 30, 0xff9a3a);
  sfx.boom(pan(at));
  for (const e of enemies) {
    if (e.dead || e === skip || e.rise > 0.6) continue;
    centre.set(e.x, e.y + 0.8 * e.scale, e.z);
    if (centre.distanceTo(at) < r + 0.5 * e.scale) hurtEnemy(e, stats.damage * 0.5, 0, centre.clone());
  }
}
function updateEggs(dt) {
  const o = new THREE.Vector3(), d = new THREE.Vector3(), at = new THREE.Vector3(), normal = new THREE.Vector3();
  eggs = eggs.filter((g) => {
    const len = EGG_SPEED * dt;
    o.set(g.x, g.y, g.z); d.set(g.dx, g.dy, g.dz);
    const wall = sim.hitWorld(o, d, len, world.boxes);
    for (let hit; (hit = hitEnemy(o, d, wall ? wall.t : len, g.hit)); ) {
      const { e, t, head } = hit, crit = Math.random() < stats.crit, sneak = !e.hunt; // it had not spotted you: double damage
      at.copy(o).addScaledVector(d, t);
      g.hit.push(e);
      hurtEnemy(e, stats.damage * (head ? 2 : 1) * (crit ? 2 : 1) * (sneak ? 2 : 1), sneak ? 3 : head ? 2 : crit ? 1 : 0, at);
      $('marker').style.color = e.dead ? '#ff4a30' : '#fff';
      $('marker').animate([{ opacity: 1, transform: `scale(${e.dead ? 1.5 : 1.15})` }, { opacity: 0, transform: 'none' }], e.dead ? 320 : 170);
      sfx.hit(head);
      fx.goo.emit(at, 6, 0xffb21a, { speed: 3.5, up: 1, size: 0.045, life: 0.45 });
      fx.goo.emit(at, 3, 0xfff6e0, { speed: 3, size: 0.035, life: 0.4 });
      fx.feathers.emit(at, 2, 0x7d8560, { speed: 2.5, up: 1, size: 0.09, life: 1 });
      e.vx += g.dx * (3 / e.scale); e.vz += g.dz * (3 / e.scale);
      if (stats.blast) explode(at, e);
      if (g.pierce-- <= 0) return false;
    }
    if (wall) {
      at.copy(o).addScaledVector(d, wall.t);
      normal.set(0, 0, 0)[wall.axis] = wall.sign;
      fx.splat(at, normal, rand(0.13, 0.22));
      fx.goo.emit(at, 4, 0xfff3d8, { speed: 2.4, up: 1, size: 0.035, life: 0.4 });
      if (stats.blast) explode(at); else sfx.splat(pan(at));
      return false;
    }
    g.x += g.dx * len; g.y += g.dy * len; g.z += g.dz * len;
    return (g.gone += len) < 90;
  });
}
function updateRots(dt) {
  const d = new THREE.Vector3(), normal = new THREE.Vector3();
  rots = rots.filter((g) => {
    g.vy -= 14 * dt;
    d.set(g.vx, g.vy, g.vz);
    const len = d.length() * dt;
    const wall = sim.hitWorld(g, d.normalize(), len, world.boxes);
    if (wall) {
      v.set(g.x, g.y, g.z).addScaledVector(d, wall.t);
      normal.set(0, 0, 0)[wall.axis] = wall.sign;
      fx.splat(v, normal, 0.5, 0x86c02a);
    } else {
      g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
      if (Math.random() < dt * 30) fx.glow.emit(g, 1, 0x3f7a10, { speed: 0.2, size: 0.16, life: 0.4 });
      if (Math.hypot(g.x - P.x, g.z - P.z) > 0.75 || g.y < P.y - 0.2 || g.y > P.y + P.eye + 0.35 || P.dash > 0) return true;
      hurtPlayer(g.damage, g.from);
      return false;
    }
    fx.goo.emit(v, 14, 0x86c02a, { speed: 4, up: 2, size: 0.07, life: 0.6 });
    fx.glow.emit(v, 3, 0x4f8a14, { speed: 0.8, size: 0.5, life: 0.5 });
    sfx.splat(pan(v));
    return false;
  });
}

// ---------- Loop ----------
function step(dt) {
  day = sim.passTime(day, dt);
  env.night = sim.nightAt(day);
  if (dark !== env.night > 0.5) {
    dark = !dark;
    if (dark) sfx.hoot(); else sfx.crow();
    toast(dark ? 'Night falls. They cannot see as far' : 'Sunrise. They can see further again');
  }
  updatePlayer(dt);
  updateCamera(dt);
  if (queue.length && (spawnIn -= dt) <= 0 && enemies.filter((e) => !e.dead).length < MAX_ALIVE) {
    spawn(queue.shift());
    spawnIn = Math.max(0.22, 1.1 - wave * 0.06);
  }
  for (const e of enemies) { updateEnemy(e, dt); if (mode !== 'play') return; }
  enemies = enemies.filter((e) => e.dead < 3);
  updateEggs(dt);
  updateRots(dt);
  if (mode !== 'play') return;
  if (!queue.length && enemies.every((e) => e.dead)) {
    if (clearIn === null) { clearIn = 1.7; rots = []; P.hp = Math.min(stats.maxHp, P.hp + 25); sfx.clear(); banner('Wave cleared'); }
    else if ((clearIn -= dt) <= 0) openUpgrades();
  }
}
const timer = new THREE.Timer();
timer.connect(document);
function frame() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  if (mode === 'play') {
    time += dt;
    step(clearIn !== null && clearIn > 1.1 ? dt * 0.3 : dt); // slow motion on the last kill
    drawHud();
  } else if (mode === 'menu') {
    time += dt;
    cheer = Math.max(0, cheer - dt);
    const k = ease(4, dt), a = 0.2 + (calm ? 0 : Math.sin(time * 0.15) * 0.06);
    camera.position.set(4.5 + Math.sin(a) * 3.9, 2.35, 5 + Math.cos(a) * 3.9);
    camera.lookAt(4.5, 2.1, 5);
    // The hero watches the pointer, and hops when an egg goes into a nest.
    hero.head.rotation.y += (lookX * 0.9 - hero.head.rotation.y) * k;
    hero.head.rotation.x += (lookY * 0.35 - hero.head.rotation.x) * k;
    hero.root.position.y = 1.2 + Math.abs(Math.sin(cheer * 8)) * 0.3 * cheer;
    hero.wingL.rotation.z = 0.1 + Math.sin(time * 2) * 0.04 + (cheer ? 0.6 + Math.sin(time * 40) * 0.5 : 0);
    hero.wingR.rotation.z = -hero.wingL.rotation.z;
    lurkers.forEach((b, i) => {
      b.head.rotation.set(Math.sin(time * 1.1 + i * 2) * 0.12, Math.sin(time * 0.5 + i * 1.7) * 0.35, Math.sin(time * 0.7 + i) * 0.15);
      b.root.rotation.z = Math.sin(time * 0.9 + i * 1.3) * 0.05;
    });
  } else if (mode === 'dead') updateCamera(dt);
  if (mode !== 'pause') { world.update(dt, mode === 'menu' ? 0.44 : day, camera); fx.update(dt, camera, eggs, rots); }
  renderer.render(scene, camera);
}
goHome();
// Draw the gun and a sign once behind the home page, so building their shaders does not freeze a fight.
const warm = new THREE.Sprite(ALARM);
warm.frustumCulled = false;
gun.root.add(warm);
gun.root.visible = true;
frame();
gun.root.remove(warm);
gun.root.visible = false;
renderer.setAnimationLoop(frame);

if (import.meta.env.DEV) window.coop = { P, step, renderer, camera, scene, get s() { return { mode, wave, kills, ammo, stats, stacks, enemies, eggs, rots, queue, charges, jumps, save, env, day }; }, set day(t) { day = t; }, set firing(f) { firing = f; }, set stats(o) { Object.assign(stats, o); }, set wave(n) { wave = n; }, spawn };
