import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import '@fontsource/bowlby-one';
import * as sim from './sim.js';
import * as loot from './loot.js';
import * as book from './book.js';
import { readSave } from './save.js';
import { makeDrops } from './drops.js';
import { makeHome, endCard, money } from './home.js';
import { makeCrown, makeChicken, SKIN, FLASH } from './models.js';
import { makeGuns } from './guns.js';
import { makeFlock } from './flock.js';
import { makeProp } from './props.js';
import { makeChick, makeCrow } from './critters.js';
import { buildWorld } from './world.js';
import { MAPS, isOpen } from './maps/index.js';
import { Q, level, below } from './quality.js';
import { makeFx } from './fx.js';
import { sfx, unlock, setVolume, setMusic, score } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const rand = (a, b) => a + Math.random() * (b - a);
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX_ALIVE = 26, EYE = 1.45;

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.smooth, ...(Q.glow && { outputBufferType: THREE.HalfFloatType }), powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = Q.shadow > 0;
renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking makes the browser wait for every shader
renderer.shadowMap.autoUpdate = renderer.info.autoReset = false;
document.body.dataset.level = level;
let shot = 0; // frames drawn
if (Q.glow) renderer.setEffects([new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.45, 1.05)]);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 900);
camera.rotation.order = 'YXZ';
scene.add(camera);
const fx = makeFx(scene), drops = makeDrops(scene);
// Paths to a spot never change while you stay on a map, so the recent ones are kept.
const paths = new Map(), posts = [];
let world, grid, reach, env;
function loadMap(map) {
  world?.dispose();
  scene.remove(...posts.splice(0));
  paths.clear();
  world = buildWorld(scene, renderer, map);
  shot = 0; // its shadows have to be drawn before anything else
  for (const [id, s] of Object.entries(map.sites)) { // signposts at the places a stink bomb can go
    const post = makeProp(id);
    post.position.set(s.x - 2, 0, s.z - 0.6);
    scene.add(post);
    posts.push(post);
    world.boxes.push({ x: s.x - 2, z: s.z - 0.6, hx: 0.1, hz: 0.1, top: 2.6 });
  }
  grid = sim.blockedCells(world.boxes);
  reach = sim.flowField(grid, map.start.x, map.start.z); // everywhere a chicken can walk to
  env = { night: 0, boxes: world.boxes, corn: world.corn, reach, rumor: { x: 0, z: 0 }, keen: 1 }; // rumor: where the flock last noticed you
}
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
const WONDER = sign('?', '#ffc62e'), ALARM = sign('!', '#ff4a30'), DIZZY = sign('★', '#fff');
const GUN = Object.fromEntries(sim.GUNS.map((g) => [g.id, g])), models = makeGuns();
for (const { root } of Object.values(models)) {
  root.visible = false;
  root.traverse((o) => { o.frustumCulled = false; }); // always on screen
  root.scale.setScalar(0.8);
  camera.add(root);
}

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
const drawFlock = makeFlock(scene);
scene.onBeforeRender = () => drawFlock(mode === 'menu' ? [hero, ...lurkers] : [...enemies, ...thrown.flatMap((t) => t.bird ?? [])], camera);

let save = readSave(null);
// Every change starts from what is stored now, so two open tabs cannot erase each other's progress.
function change(edit) {
  try { save = readSave(localStorage.coopSave); } catch { /* storage blocked: progress lasts until the tab closes */ }
  edit(save);
  try { localStorage.coopSave = JSON.stringify(save); } catch { /* storage blocked */ }
}
change((s) => { try { s.best = Math.max(s.best, +localStorage.coopBest || 0); } catch { /* storage blocked */ } }); // records from before levels existed
const chosen = () => MAPS.find((m) => m.id === save.map);
loadMap(chosen());
// News waits on the next card, where there is time to read it.
function tell(text) { $('news').appendChild(document.createElement('li')).textContent = text; }
function advance(edit) {
  const shut = MAPS.filter((m) => !isOpen(m, save));
  change(edit);
  for (const m of shut) if (isOpen(m, save)) tell(`New map: ${m.name}. Pick it at home`);
}
addEventListener('storage', (e) => { if (e.key === 'coopSave' && mode === 'menu') { change(() => {}); drawHome(); } });

const P = { r: 0.45, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, slide: 0, dash: 0, eye: EYE, crouched: false };
const v = new THREE.Vector3(), eye = new THREE.Vector3();
const keys = new Set();
let mode, stats, stacks, wave, kills, runXp, queue, spawnIn, clearIn, offers;
let enemies = [], eggs = [], rots = [], day = 0.3, dark = false;
let guns, bag, thrown = [], held = 'blaster', gear, ammo, coins, picked, swapping = 0, aiming = false; // `gear` is the run's stats with the held gun's own numbers worked in
let reloading, cool, firing = false, heat = 0, kick = 0, shake = 0, jumps = 0, bob = 0, swayX = 0, swayY = 0, time = 0;
let quiet = 0, beat = 0, prey = null, opened = 0;
let running = false, tally = {}, banked = {}, before = {}, found = [], findRate = 0, killer = ''; // what this run has counted, and how much of it the save already has
let boosts = {}, boostBag = [], boostAt = 0, chime = 0, chimeAt = 0, recent = [], livesAt = 0, unhurt = true, unseen = 0;
const count = (key, n = 1) => (tally[key] = (tally[key] ?? 0) + n), top = (key, n) => (tally[key] = Math.max(tally[key] ?? 0, n));
let wantJump = 0, wantSlide = false, air = 0, charges = 0, lean = 0;

// ---------- Modes ----------
function setMode(next) {
  mode = next;
  for (const id of ['menu', 'pause', 'upgrade', 'dead', 'won']) $(id).hidden = id !== mode;
  $('hud').hidden = mode !== 'play';
  models[held].root.visible = mode === 'play';
  stage.visible = mode === 'menu';
  if (['upgrade', 'won', 'dead'].includes(mode)) $(mode).querySelector('h2').after($('news'));
  $(mode)?.querySelector('.slot')?.append($('setup')); // one set of settings and controls, shown on both the home and pause screens
  opened = performance.now();
  if (mode !== 'play') firing = aiming = false;
}
async function lock() {
  try { await canvas.requestPointerLock(); } catch { // browsers refuse for a second after Esc
    if (mode === 'play') setMode('pause');
    $('resume').textContent = 'One second';
    setTimeout(() => { $('resume').textContent = 'Back to the yard'; if (mode === 'pause') canvas.requestPointerLock()?.catch(() => {}); }, 1300);
  }
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) { if (mode === 'pause') setMode('play'); } else if (mode === 'play') setMode('pause');
});

function clearYard() {
  for (const e of [...enemies.map((e) => e.root), ...thrown.map((t) => t.mesh)]) scene.remove(e);
  enemies = []; eggs = []; rots = []; thrown = []; clouds = []; drops.clear();
  endTask();
}
function goHome() {
  endRun();
  clearYard();
  setMode('menu');
  if (redraw) return location.reload();
  drawHome();
}
// Writes down what the run has counted so far, and pays for quests.
function keepBook() {
  let done;
  change((s) => { done = book.bank(s, tally, banked); });
  for (const q of done) { tell(`Quest done: ${q.text}. ${book.REWARD[q.hard]} coins are waiting at home`); sfx.level(); }
}
// What is in your pocket when the run is over goes home with you.
function endRun() {
  if (!running) return;
  running = false;
  for (const { gear } of drops.things) if (gear) { found.push(gear); change((s) => loot.add(s, gear)); } // nothing you earned stays in the mud
  keepBook();
  change((s) => (s.coins += coins));
  home.bring(found.length);
}
addEventListener('pagehide', endRun); // closing the tab ends the run, but does not cost you anything
function startRun() {
  unlock();
  endRun();
  clearYard();
  stats = sim.baseStats(); stacks = {}; wave = 0; kills = 0; runXp = 0;
  for (const n of sim.NESTS) for (let i = 0; i < save.ranks[n.id]; i++) n.apply(stats);
  loot.dress(stats, save.items);
  before = { ...save.record };
  running = true; tally = { runs: 1 }; banked = {}; found = []; boosts = {}; boostBag = []; boostAt = time; recent = []; livesAt = 0; killer = '';
  Object.assign(P, { ...world.map.start, y: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: stats.maxHp, vest: 0, slide: 0, dash: 0, eye: EYE });
  dark = false;
  charges = sim.DASH.charges; lean = heat = kick = shake = 0;
  guns = [...new Set(['blaster', save.gun])]; bag = { bomb: 1, corn: 1, flare: 0 }; coins = 0; ammo = {}; cool = 0;
  hold(save.gun);
  restock();
  drawPerks();
  nextWave();
}
function hold(id) {
  models[held].root.visible = false;
  held = id;
  models[held].root.visible = true;
  gear = sim.armed(stats, GUN[held]);
  reloading = 0; aiming = false; swapping = 0.3;
}
function swap(id) {
  if (!id || id === held) return;
  hold(id);
  sfx.swap();
}
// Fills every magazine, after a powerup or a purchase may have changed its size.
function restock() {
  gear = sim.armed(stats, GUN[held]);
  for (const id of guns) ammo[id] = sim.armed(stats, GUN[id]).mag;
  reloading = 0;
}
function nextWave() {
  wave++;
  $('news').textContent = '';
  queue = sim.waveEnemies(wave).map((type) => ({ type, order: sim.ENEMIES[type].king ? -1 : Math.random() })).sort((a, b) => a.order - b.order).map((q) => q.type);
  spawnIn = 1.6; clearIn = null; quiet = 0; unhurt = true; unseen = 0;
  findRate = wave % 5 ? 0.35 / queue.length : 0;
  leaders = wave > 3 && wave % 5 ? 1 : 0;
  if (wave > 2 && wave % 5 && Math.random() < 0.35) queue.splice(Math.ceil(queue.length / 2), 0, 'thief');
  env.rumor = { x: 0, z: 0 }; env.keen = wave <= 3 ? 0.5 : 1; // slower to notice you while you learn
  day = sim.hoursOf(wave)[0];
  beginTask();
  setMode('play');
  lock();
  banner({ yard: `Wave ${wave}`, crate: 'Supply drop', chicks: 'Lost chicks', stink: 'Stink bomb', king: { boss: 'Rooster King', twin: 'Royal Twins', rotgut: 'Rotgut' }[sim.kingOf(wave)] }[task]);
  sfx.crow(wave % 5 ? 1 : 2.2);
  if (save.best < wave && TIPS[wave]) setTimeout(() => toast(TIPS[wave], 6500), 2600);
}
// One thing to try in each of your first waves.
const TIPS = {
  1: 'They have not seen you yet. Get close behind one and press E',
  2: 'Shots carry. Walls and corn hide you, crouched even better',
  3: 'A badly hurt one goes dizzy. Dash through it to heal',
  5: 'He cannot turn while he charges. Let him hit a wall',
};
function openUpgrades() {
  for (const t of drops.update(9, P, Infinity, true)) take(t);
  picked = spoiled; rolls = 0;
  show('pick', `${spoiled ? 'They blew up the feed, so there is no powerup this time.' : 'Pick one powerup. It lasts the whole run and stacks.'} You have ${Math.ceil(P.hp)} of ${Math.round(stats.maxHp)} health.`);
  drawSacks();
  $('next').textContent = `Start wave ${wave + 1}`;
  drawStore();
  setMode('upgrade');
  document.exitPointerLock();
}
// Other sacks to pick from: once for nothing, then for coins.
let rolls = 0;
const rollPrice = () => (rolls ? 100 * wave : 0);
function reroll() {
  if (picked || coins < rollPrice()) return sfx.empty();
  coins -= rollPrice(); rolls++;
  sfx.swap();
  drawSacks(); drawStore();
}
$('reroll').onclick = () => { if (!fresh()) reroll(); };
function drawSacks() {
  offers = spoiled ? [] : sim.offer(stacks).map((p) => (task === 'king' || Math.random() < 1 / 8 ? { ...sim.doubled(p), gold: true } : p));
  $('cards').replaceChildren(...offers.map((p, i) => {
    const b = document.createElement('button'), had = stacks[p.id] ?? 0, now = sim.preview(stats, p);
    b.className = p.gold ? 'sack gold' : 'sack';
    b.innerHTML = `<kbd>${i + 1}</kbd><span class="icon" aria-hidden="true">${p.icon}</span><h3>${p.name}</h3><div>${p.text}</div><p>${now.label}<br><s>${now.from}</s> <b>${now.to}</b></p><footer>${p.gold ? 'Golden, counts twice. ' : ''}${had ? `You have ${had}` : 'New'}</footer>`;
    b.onclick = () => choose(i);
    return b;
  }));
}
const STOCK = [...sim.GUNS.filter((g) => g.cost), ...sim.GOODS];
const shelf = STOCK.map((item) => {
  const b = document.createElement('button');
  b.className = 'good';
  b.onclick = () => buy(item);
  $('shelf').append(b);
  return b;
});
const run = () => ({ coins, wave, guns, bag, hp: P.hp, maxHp: stats.maxHp, vest: P.vest });
function drawStore() {
  show('purse', `${money(coins)} coins`);
  $('reroll').hidden = picked;
  $('reroll').setAttribute('aria-disabled', coins < rollPrice());
  show('reroll', `New sacks (R), ${rollPrice() ? `${rollPrice()} coins` : 'free once'}`);
  $('next').disabled = !picked;
  STOCK.forEach((item, i) => {
    const no = sim.refusal(item, run()), had = bag[item.id];
    shelf[i].setAttribute('aria-disabled', !!no);
    shelf[i].innerHTML = `<img src="${portraits[item.id]}" alt=""><h3>${item.name}${had ? ` <small>${had}</small>` : ''}</h3><p>${item.text}</p><span class="tag">${no || `${sim.priceOf(item, wave)} coins`}</span>`;
  });
}
function buy(item) {
  if (sim.refusal(item, run())) return sfx.empty();
  coins -= sim.priceOf(item, wave);
  count('bought');
  if (item.damage) { guns.push(item.id); hold(item.id); models[held].root.visible = true; } else if (item.max) bag[item.id]++;
  if (item.id === 'feed') P.hp = Math.min(stats.maxHp, P.hp + 50);
  if (item.id === 'vest') P.vest = sim.VEST;
  restock();
  sfx.buy();
  drawStore();
}
$('next').onclick = () => { if (picked) nextWave(); };
// A screen that has just opened takes no clicks, or a shot fired in the last moment would press a button.
const fresh = () => performance.now() - opened < 450;
function choose(i) {
  if (picked || fresh()) return;
  picked = true;
  const p = offers[i], before = stats.maxHp;
  p.apply(stats);
  stacks[p.id] = (stacks[p.id] ?? 0) + (p.gold ? 2 : 1);
  P.hp = Math.min(stats.maxHp, P.hp + stats.maxHp - before);
  restock();
  sfx.pick();
  drawPerks();
  [...$('cards').children].forEach((c, k) => { c.classList.toggle('taken', k === i); c.disabled = true; });
  drawStore();
  $('next').focus();
}
let next = 'quests'; // the part of the farm that has something for you after a run
// Rotgut is down. The run may go on for as long as you last.
function win() {
  gainXp(1000);
  advance((s) => s.wins++);
  $('wonText').textContent = `Rotgut is down after ${wave} waves and ${plural(kills, 'rotten chicken')}. You earned ${runXp} XP. More of them are coming over the hill, if you want to see how long you last.`;
  setMode('won');
  document.exitPointerLock();
}
$('onward').onclick = openUpgrades;
$('retire').onclick = goHome;
function die() {
  sfx.dead();
  if (sim.ENEMIES[killer]) count('by:' + killer); else if (killer === 'bomb') count('falls');
  endRun();
  const spare = sim.eggsLeft(save), alive = enemies.filter((e) => !e.dead);
  endCard({ save, tally, before, found, coins, killer, wave, left: queue.length + alive.length, king: alive.find((e) => e.king) });
  next = spare ? 'nests' : found.length ? 'warehouse' : 'quests';
  $('spend').textContent = spare ? `Place ${plural(spare, 'golden egg')}` : found.length ? 'Look at your new gear' : 'Go home';
  setMode('dead');
  $('again').focus();
  document.exitPointerLock();
}

// ---------- Input ----------
const prefs = { aim: 1, volume: 0.6, music: 0.6, quality: 'auto' };
try { Object.assign(prefs, JSON.parse(localStorage.coopPrefs)); } catch { /* none saved yet, or storage blocked */ }
for (const id of ['aim', 'volume', 'music']) {
  $(id).value = prefs[id];
  const apply = () => { prefs[id] = +$(id).value; setVolume(prefs.volume); setMusic(prefs.music); }; // the slider keeps the value in range
  apply();
  $(id).oninput = () => { apply(); keepPrefs(); };
}
function keepPrefs() { try { localStorage.coopPrefs = JSON.stringify(prefs); } catch { /* storage blocked */ } }
let redraw = false; // another picture quality was picked: everything has to be built again
$('quality').options[0].text = `Automatic (${level})`;
$('quality').value = prefs.quality;
$('quality').onchange = () => { prefs.quality = $('quality').value; delete prefs.most; keepPrefs(); redraw = true; if (mode === 'menu') location.reload(); };
addEventListener('pointerdown', unlock, { once: true }); // browsers allow no sound before the first click
addEventListener('beforeunload', (e) => { if (mode !== 'menu' && mode !== 'dead') e.preventDefault(); }); // a run is not saved
addEventListener('blur', () => keys.clear());
$('start').onclick = startRun;
$('again').onclick = () => { if (!fresh()) startRun(); };
$('resume').onclick = lock;
$('quit').onclick = goHome;
$('spend').onclick = () => { if (!fresh()) { goHome(); home.show(next); } };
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
  if (stats.tricks.double) { // leaves somebody for them to chase
    const bird = makeChicken('hero');
    bird.root.rotation.y = P.yaw + Math.PI;
    scene.add(bird.root);
    thrown.push({ kind: 'decoy', mesh: bird.root, bird, x: P.x, y: P.y, z: P.z, vx: 0, vy: 0, vz: 0, r: 0.3, age: 0 });
  }
}
addEventListener('keydown', (e) => {
  if (e.code === 'F3') { e.preventDefault(); $('speed').hidden = !$('speed').hidden; }
  if (mode === 'upgrade' && !e.repeat && offers[e.key - 1]) return choose(e.key - 1);
  if (e.code === 'KeyR' && !e.repeat && !fresh()) { if (mode === 'dead') return startRun(); if (mode === 'upgrade') return reroll(); }
  if (!e.repeat) keys.add(e.code); // also between waves, so a key you keep holding still works in the next one
  if (mode !== 'play') return;
  if (e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyR') reload();
  if (e.code === 'KeyQ') dash();
  if (e.code === 'KeyE' && prey) pluck(prey);
  if (e.code === 'KeyG') toss('bomb');
  if (e.code === 'KeyF') toss('corn');
  if (/^Digit[1-9]$/.test(e.code)) swap(guns[e.code.at(-1) - 1]);
  if (e.code === 'KeyC') wantSlide = true;
  if (e.code === 'Space') wantJump = 0.13;
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyC') wantSlide = false; });
addEventListener('mousedown', (e) => {
  if (mode !== 'play' || !document.pointerLockElement) return;
  if (e.button === 0) firing = true;
  if (e.button === 2) { if (GUN[held].zoom) aiming = true; else dash(); }
});
addEventListener('wheel', (e) => { if (mode === 'play') swap(guns[(guns.indexOf(held) + (e.deltaY > 0 ? 1 : guns.length - 1)) % guns.length]); }, { passive: true });
addEventListener('contextmenu', (e) => { if (mode === 'play') e.preventDefault(); });
addEventListener('mouseup', (e) => { if (e.button === 0) firing = false; if (e.button === 2) aiming = false; });
addEventListener('mousemove', (e) => {
  lookX = (e.clientX / innerWidth) * 2 - 1; lookY = (e.clientY / innerHeight) * 2 - 1;
  if (mode !== 'play' || !document.pointerLockElement) return;
  const turn = 0.0021 * prefs.aim * (camera.fov / 75); // slower through the scope
  P.yaw -= e.movementX * turn;
  P.pitch = clamp(P.pitch - e.movementY * turn, -1.5, 1.5);
  swayX = clamp(swayX + e.movementX * 0.0004, -0.05, 0.05);
  swayY = clamp(swayY + e.movementY * 0.0004, -0.04, 0.04);
});
// Draws fewer pixels when frames take too long, and tries more again after a while of smooth ones.
let sharp = 1, frames = 0, spent = 0, patience = 8, smooth = 0;
let worst = 0, resting = false; // paused, and the picture is up to date
function adapt(ms) {
  spent += ms; worst = Math.max(worst, ms);
  if (++frames < 30) return;
  const mean = spent / frames;
  frames = spent = 0;
  smooth = mean < 19 ? smooth + mean * 0.03 : 0;
  if (!$('speed').hidden) show('speed', `${Math.round(1000 / mean)} pictures a second, slowest ${Math.round(worst)} ms. ${renderer.info.render.calls} draws, ${Math.round(renderer.info.render.triangles / 1000)}k triangles. ${level}, ${Math.round(sharp * 100)}% sharp`);
  worst = 0;
  if (mean > 26 && sharp <= 0.45 && prefs.quality === 'auto' && level !== 'low') { prefs.most = below(level); keepPrefs(); } // from the next start on
  if (mean > 22 && sharp > 0.45) { patience = Math.min(120, patience * 1.6); sharp *= 0.85; resize(); }
  else if (smooth > patience && sharp < 1) { smooth = 0; sharp = Math.min(1, sharp * 1.15); resize(); }
}
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.sharp, Math.sqrt(Q.pixels / (innerWidth * innerHeight))) * sharp);
  renderer.setSize(innerWidth, innerHeight, false);
  resting = false;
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
function drawHome() {
  if (world.map !== chosen()) loadMap(chosen());
  drawLevel();
  show('best', save.best ? `Best wave: ${save.best}` : 'No runs yet');
  $('tip').hidden = save.best > 0;
  home.draw();
}
function gainXp(n) {
  const before = sim.levelOf(save.xp).level;
  change((s) => (s.xp += n));
  runXp += n;
  drawLevel();
  const { level } = sim.levelOf(save.xp);
  if (level === before) return;
  P.hp = Math.min(stats.maxHp, P.hp + 20);
  sfx.level();
  toast(Object.values(save.ranks).every((r) => r === sim.NEST_SLOTS) ? `Level ${level}!` : `Level ${level}! You earned a golden egg`);
}
function toast(text, ms = 3200) {
  $('toast').textContent = text;
  $('toast').animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none', offset: 0.08 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], ms);
}
const lines = Array.from({ length: 4 }, () => $('feed').appendChild(document.createElement('div')));
function feed(html) {
  const el = lines.shift();
  lines.push(el);
  el.innerHTML = html;
  $('feed').append(el);
  el.animate([{ opacity: 0, transform: 'translateX(-12px)' }, { opacity: 1, transform: 'none', offset: 0.08 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], 2200);
}
const numbers = Array.from({ length: 40 }, () => Object.assign(document.createElement('div'), { className: 'num' }));
document.body.append(...numbers);
function number(at, amount, kind) {
  v.copy(at).project(camera);
  if (!(Math.abs(v.z) <= 1)) return; // behind the camera, or level with it (not finite)
  const el = numbers.shift(), x = (v.x / 2 + 0.5) * innerWidth + rand(-34, 34), y = (0.5 - v.y / 2) * innerHeight - 12;
  numbers.push(el);
  el.innerHTML = `${Math.round(amount)}${['', ' <small>Lucky</small>', ' <small>Head</small>', ' <small>Unseen</small>'][kind]}`;
  el.style.color = ['#fff8e6', '#ffc62e', '#ff5a3c', '#8fe3ff'][kind];
  el.style.fontSize = [19, 26, 30, 30][kind] + 'px';
  el.animate([{ opacity: 1, transform: `translate(${x}px,${y}px) scale(1.5)` }, { opacity: 1, transform: `translate(${x}px,${y - 26}px)`, offset: 0.3 }, { opacity: 0, transform: `translate(${x}px,${y - 62}px)` }], 650);
}
function drawHud() {
  show('hp', Math.ceil(P.hp)); show('maxHp', `/ ${stats.maxHp}`);
  fill('hpBar', P.hp / stats.maxHp); fill('vestBar', P.vest / sim.VEST);
  show('bombs', bag.bomb); show('cobs', bag.corn);
  $('life').classList.toggle('low', P.hp < stats.maxHp * 0.3);
  show('mag', ammo[held]); show('magSize', reloading > 0 ? 'Reloading' : `/ ${gear.mag}`); show('gunName', GUN[held].name); show('coins', coins);
  fill('magBar', reloading > 0 ? 1 - reloading / gear.reload : ammo[held] / gear.mag);
  drawTask();
  const alive = enemies.filter((e) => !e.dead);
  show('waveNo', `Wave ${wave}`); show('left', `${queue.length + alive.length} left`);
  const hunters = alive.filter((e) => e.hunt), wary = Math.max(0, ...alive.map((e) => e.alert));
  const [state, open] = hunters.some((e) => e.lost < 0.9) ? ['Hunted', 1] : hunters.length ? ['They lost you', 0.6] : wary > 0.1 ? ['Noticed', 0.25 + wary * 0.6] : ['Hidden', 0.08];
  show('seen', state);
  $('sight').dataset.state = state;
  $('lids').style.transform = `scaleY(${open})`;
  if (time - swept > 0.066) { swept = time; drawRadar(alive); }
  const kings = alive.filter((e) => e.king), sum = (k) => kings.reduce((a, e) => a + e[k], 0);
  $('boss').hidden = !kings.length;
  if (kings.length) { fill('bossBar', sum('hp') / (sim.kingOf(wave) === 'twin' && kings.length < 2 ? sum('maxHp') * 2 : sum('maxHp'))); show('bossName', kings.length > 1 ? 'Royal Twins' : kings[0].name); }
  fill('dash1', charges); fill('dash2', charges - 1);
  for (const k of ['storm', 'payday']) { $(k).hidden = !(boosts[k] > 0); $(k).style.setProperty('--left', `${Math.max(0, boosts[k] / sim.BOOSTS[k].time) * 360}deg`); }
  $('cross').style.setProperty('--gap', `${5 + heat * 16 + Math.hypot(P.vx, P.vz) * 0.6}px`);
}

const radar = $('radar').getContext('2d');
let swept = 0;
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
  if (world.pond) { g.fillStyle = '#3f86a0'; g.beginPath(); g.arc(world.pond.x, world.pond.z, world.pond.r * 0.9, 0, 7); g.fill(); }
  g.fillStyle = '#a8a13a99'; for (const c of world.corn) g.fillRect(c.x - c.hx, c.z - c.hz, c.hx * 2, c.hz * 2);
  g.fillStyle = '#e0cda4'; for (const b of world.boxes) g.fillRect(b.x - b.hx, b.z - b.hz, b.hx * 2, b.hz * 2);
  g.strokeStyle = '#e0cda4'; g.lineWidth = 0.6; g.strokeRect(-sim.ARENA, -sim.ARENA, sim.ARENA * 2, sim.ARENA * 2);
  const range = sim.sightRange(env.night), half = Math.acos(sim.SIGHT.cone);
  g.strokeStyle = '#ffc62ecc'; g.lineWidth = 0.5;
  for (const e of alive) if (e.flies) { g.beginPath(); g.arc(e.x, e.z, sim.crowRange(env.night), 0, 7); g.stroke(); }
  for (const e of alive) if (!e.hunt && !e.flies && e.rise <= 0 && Math.hypot(e.x - P.x, e.z - P.z) < SPAN + range) { // where they are looking
    const a = Math.PI / 2 - e.yaw - e.glance, cone = g.createRadialGradient(e.x, e.z, 0, e.x, e.z, range);
    cone.addColorStop(0, e.alert > 0.1 ? '#ffc62ecc' : '#f8e9c899'); cone.addColorStop(1, '#f8e9c800');
    g.fillStyle = cone; g.beginPath(); g.moveTo(e.x, e.z); g.arc(e.x, e.z, range, a - half, a + half); g.fill();
  }
  for (const e of alive) {
    const dx = e.x - P.x, dz = e.z - P.z, d = Math.hypot(dx, dz) || 1, k = few ? Math.min(1, (SPAN - 1.5) / d) : 1; // the last few stay on the rim, so you can find them
    const s = 0.9 + e.scale * 0.5;
    g.save(); g.translate(P.x + dx * k, P.z + dz * k); g.beginPath();
    if (e.woozy > 0) { g.arc(0, 0, s, 0, 7); g.fillStyle = '#fff'; g.fill(); }
    else if (e.hunt) { g.rotate(Math.PI - e.yaw); g.moveTo(0, -s * 1.7); g.lineTo(s, s); g.lineTo(-s, s); g.closePath(); g.fillStyle = '#ff4a30'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.45; g.stroke(); }
    else if (e.alert > 0.1) { g.arc(0, 0, s, 0, 7); g.strokeStyle = '#ffc62e'; g.lineWidth = 0.9; g.stroke(); }
    else { g.arc(0, 0, s, 0, 7); g.fillStyle = e.prize ? '#ffb21a' : '#a9e23c'; g.fill(); }
    g.restore();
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

// Something from the ground reached you.
function take(t) {
  if (t.coin) {
    const n = t.coin * (boosts.payday > 0 ? 2 : 1);
    coins += n; count('coins', n);
    chime = time - chimeAt < 1.2 ? Math.min(24, chime + 1) : 0; chimeAt = time;
    sfx.coin(chime);
    if (stats.tricks.feeder && !(reloading > 0)) ammo[held] = Math.min(gear.mag, ammo[held] + 2);
  } else if (t.boost) {
    const b = sim.BOOSTS[t.boost];
    count('boosts');
    if (t.boost === 'feed') P.hp = Math.min(stats.maxHp, P.hp + 20);
    if (t.boost === 'scrap') P.vest = Math.min(sim.VEST, P.vest + 20);
    if (t.boost === 'storm') { reloading = 0; ammo[held] = gear.mag; }
    boosts[t.boost] = b.time ?? 2;
    toast(`${b.name}: ${b.text}`, 2200);
    sfx.pick();
  } else {
    const piece = t.gear, ribbon = loot.RIBBONS[piece.ribbon];
    let sold;
    count('finds');
    change((s) => { sold = loot.add(s, piece); });
    if (piece.on) { const before = stats.maxHp; loot.wear(stats, piece); P.hp += Math.max(0, stats.maxHp - before); }
    found.push(piece);
    const name = document.createElement('b');
    name.textContent = `${loot.nameOf(piece)}`; name.style.color = ribbon.color;
    toast(piece.on ? `${ribbon.name} gear, and you put it on: ` : `${ribbon.name} gear for the warehouse: `, 4200);
    $('toast').append(name);
    if (sold && sold !== piece) feed(`The warehouse was full, so the ${loot.nameOf(sold)} was sold`);
    sfx.find(piece.ribbon);
  }
}

// ---------- Player ----------
// Where a sound comes from: how far left or right of where we look, and how loud that distance leaves it.
const pan = (o) => ({ side: clamp(((o.x - P.x) * Math.cos(P.yaw) - (o.z - P.z) * Math.sin(P.yaw)) / 12, -0.9, 0.9), near: 1 / (1 + Math.hypot(o.x - P.x, o.z - P.z) / 11) });

function reload() {
  if (reloading > 0 || ammo[held] >= gear.mag || boosts.storm > 0) return;
  if (!ammo[held] && stats.tricks.butter) dropBomb();
  reloading = gear.reload; aiming = false;
  sfx.reload(gear.reload);
}
function fire() {
  const g = GUN[held], gun = models[held], last = ammo[held] === 1 && gear.mag > 1, shot = { hit: false };
  if (!(boosts.storm > 0)) ammo[held]--;
  count('shots');
  heat = Math.min(1, heat + 0.13 * g.kick);
  kick = Math.min(1.9, kick + 0.55 * g.kick);
  P.pitch = Math.min(1.5, P.pitch + 0.0045 * g.kick);
  P.yaw += rand(-0.003, 0.003);
  camera.updateMatrixWorld(true);
  const muzzle = gun.root.localToWorld(gun.muzzle.clone());
  const spread = (g.eggs > 1 ? 0.005 : 0.004 + heat * 0.022 + Math.hypot(P.vx, P.vz) * 0.0012) * g.spread * (aiming ? 0.2 : 1) + (stats.eggs - 1) * 0.008;
  for (let i = 0; i < gear.eggs; i++) {
    const a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * spread;
    v.set(Math.cos(a) * r, Math.sin(a) * r, -1).normalize().applyEuler(camera.rotation);
    eggs.push({ x: camera.position.x, y: camera.position.y, z: camera.position.z, dx: v.x, dy: v.y, dz: v.z, vx: v.x, vy: v.y, vz: v.z, lead: muzzle.clone().sub(camera.position).addScaledVector(v, -0.5), gone: 0, pierce: gear.pierce, hit: [], from: { x: P.x, z: P.z }, gun: held, last, shot, damage: gear.damage * (i < g.eggs ? 1 : sim.EXTRA_EGG) * (last && stats.tricks.finale ? 3 : 1), sneak: g.sneak, speed: g.speed, size: g.size * (i < g.eggs ? 1 : 0.7) });
  }
  fx.glow.emit(muzzle, 3, 0xffa040, { speed: 1.2, size: 0.1, life: 0.09, spread: 0.02 });
  fx.flash(muzzle, 9, 0xffb060);
  sfx.shoot(held);
  noise(P, g.noise, 4);
}
// Whoever is on the ground within `r` metres comes to look, give or take `off` metres.
function noise(at, r, off = 0) {
  let heard = false;
  for (const e of enemies) if (!e.dead && !e.flies && Math.hypot(e.x - at.x, e.z - at.z) < r) { heard = true; sim.hear(e, off ? sim.nearby(at, off, reach) : at); }
  if (heard) env.rumor = { x: at.x, z: at.z };
}
function hurtPlayer(amount, from) {
  if (mode !== 'play' || P.dash > 0) return; // a dash dodges everything
  amount *= sim.damageScale(wave);
  const tin = Math.min(P.vest, amount / 2);
  P.vest -= tin;
  count('taken', Math.min(P.hp, amount - tin)); unhurt = false;
  P.hp = Math.max(0, P.hp - amount + tin);
  if (P.hp <= 0 && stats.tricks.lives && livesAt !== wave) { P.hp = 1; livesAt = wave; toast('Nine Lives: that was one of them'); }
  killer = from.type ?? from.kind ?? (from.tick !== undefined ? 'gas' : 'stink');
  if (tin) sfx.clang();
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
  if (P.slide > 0) count('metres', speed * dt);
  if (P.crouched && world.corn.some((q) => Math.abs(P.x - q.x) < q.hx && Math.abs(P.z - q.z) < q.hz)) {
    count('corn', dt);
    if (stats.tricks.nap) P.hp = Math.min(stats.maxHp, P.hp + 3 * dt);
  }
  if (P.crouched) wantSlide = false;
  if (P.slide > 0 && Math.random() < dt * 40) fx.goo.emit(P, 1, 0x7a5535, { speed: 1.6, up: 1.6, size: 0.05, spread: 0.6, life: 0.5 });
  if (P.dash > 0) { P.dash -= dt; P.vy = 0; const e = enemies.find((e) => e.woozy > 0 && sim.canPluck(e, P)); if (e) pluck(e); } else sim.drive(P, wished(), gear.speed * (P.crouched || aiming ? 0.5 : keys.has('KeyS') && !keys.has('KeyW') ? 0.72 : 1), dt); // nobody outruns the flock backwards
  const falling = P.vy;
  sim.moveBody(P, world.boxes, dt);
  if (P.grounded) {
    if (air > 0.25) P.eye -= clamp(-falling * 0.022, 0, 0.3); // knees bend on landing
    jumps = air = 0;
  } else if ((air += dt) > 0.1) jumps = Math.max(jumps, 1); // a jump just after leaving a ledge still counts as the first

  heat = Math.max(0, heat - dt * 1.7);
  gear = sim.armed(stats, GUN[held]);
  if (reloading > 0 && (reloading -= dt) <= 0) ammo[held] = gear.mag;
  cool -= dt; swapping = Math.max(0, swapping - dt);
  while (firing && reloading <= 0 && cool <= 0 && !swapping && !work) {
    if (ammo[held] <= 0) { sfx.empty(); reload(); break; }
    fire();
    cool += 1 / gear.fireRate / (boosts.storm > 0 ? 2 : 1);
  }
  cool = Math.max(cool, -dt);
  if (ammo[held] <= 0) reload();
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
  camera.fov += ((aiming ? 75 / GUN[held].zoom : 75 + (calm ? 0 : Math.min(13, fast * 1.7))) - camera.fov) * ease(aiming ? 20 : 10, dt);
  camera.updateProjectionMatrix();
  camera.position.set(P.x + rand(-j, j) * 0.12, P.y + P.eye + (calm ? 0 : Math.sin(bob * 2) * 0.03 * Math.min(1, moving / 5)) + rand(-j, j) * 0.12, P.z + rand(-j, j) * 0.12);
  camera.rotation.set(P.pitch, P.yaw, mode === 'dead' ? 0.6 : lean + rand(-j, j) * 0.05);
  const gun = models[held], r = reloading > 0 ? Math.sin((1 - reloading / gear.reload) * Math.PI) : 0, up = Math.max((swapping / 0.3) ** 2, work * 0.6);
  gun.root.position.set(0.19 - swayX + Math.sin(bob) * 0.008, -0.215 + swayY - Math.abs(Math.cos(bob)) * 0.01 - r * 0.13 - up * 0.3, -0.46 + kick * 0.045);
  gun.root.rotation.set(kick * 0.075 - swayY + r * (held === 'layer' ? 0.2 : 0.55) - up * 0.7, // the long one would tip into the middle of the picture
     0.05 - swayX * 1.5, r * 0.5 + lean * 2.5);
  const scoped = aiming && camera.fov < 40;
  gun.root.visible = mode === 'play' && !scoped;
  $('scope').hidden = !scoped;
  gun.left.position.y = -0.085 - r * 0.16;
  const full = reloading > 0 ? 1 - reloading / gear.reload : ammo[held] / gear.mag;
  gun.eggs.forEach((m, i) => (m.visible = i < Math.ceil(full * gun.eggs.length)));
}

// ---------- Rotten chickens ----------
function spawn(type) {
  const spec = sim.ENEMIES[type], bird = type === 'crow' ? makeCrow() : makeChicken(type);
  let x, z, tries = 0;
  if (spec.king) bird.charge = sim.newCharge();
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
  enemies.push({ ...bird, ...spec, ...sim.newMind(sim.nearby(env.rumor, 16, reach)), mark, daze: 0, woozy: 0, shout: 0, side: rand(-1, 1), type, x, y: 0, z, vx: 0, vy: 0, vz: 0, r: Math.min(0.45 * spec.scale, 0.8), hp, maxHp: hp, speed: Math.min(9.6, spec.speed * rand(0.9, 1.1) * sim.speedScale(wave)), rise: 1, wait: rand(0.2, 1), windup: 0, step: rand(0, 6), flash: 0, dead: 0, yaw: Math.atan2(P.x - x, P.z - z), talk: rand(1, 8) });
  bird.root.position.set(x, -9, z);
  if (spec.steals) enemies.at(-1).prize = true;
  if (stink && !stink.carrier && stink.state === 'carried' && type === 'rotter') {
    const e = enemies.at(-1), { site } = stink;
    let from;
    do from = sim.nearby(YARD, 60, reach); while (Math.hypot(from.x - site.x, from.z - site.z) < 38 || Math.hypot(from.x - P.x, from.z - P.z) < 14);
    Object.assign(e, { x: from.x, z: from.z, job: site, speed: 3.6, hp: e.hp * 1.5, maxHp: e.maxHp * 1.5 });
    stink.carrier = e; stink.x = e.x; stink.z = e.z;
  } else if (leaders && ['rotter', 'runner', 'spitter'].includes(type)) { leaders--; crown(enemies.at(-1)); }
}
// A flock leader is tougher, and always has gear on it.
function crown(e) {
  const c = makeCrown();
  c.position.set(0, e.headY + 0.2, 0.11);
  e.head.add(c);
  Object.assign(e, { leader: true, prize: true, name: `Crowned ${e.name}`, hp: e.hp * 2.5, maxHp: e.maxHp * 2.5, damage: e.damage * 1.3 });
}
// A king's charge. Returns whether he is busy with it.
function charging(e, seen, dist, dt) {
  const c = e.charge, was = c.state, { root } = e;
  sim.tickCharge(c, e, P, e.hunt && seen && dist > 1.4 * e.scale + 0.5 && dist < 24 && e.windup <= 0, e.stopped, dt);
  e.stopped = false;
  if (c.state !== was) {
    if (c.state === 'aim') sfx.crow(2.6);
    if (c.state === 'dizzy') { shake = Math.max(shake, 0.7); sfx.thud(pan(e)); toast('He is dizzy. Hit him now'); fx.goo.emit(v.set(e.x + c.x * 2, 2, e.z + c.z * 2), 24, 0x7a5535, { speed: 6, up: 3, size: 0.12, life: 0.8 }); }
  }
  if (c.state === 'rest') return false;
  const run = c.state === 'run', x = e.x, z = e.z;
  e.vx = run ? c.x * sim.CHARGE.speed : 0; e.vz = run ? c.z * sim.CHARGE.speed : 0;
  sim.moveBody(e, world.boxes, dt);
  if (run) {
    e.stopped = Math.hypot(e.x - x, e.z - z) < sim.CHARGE.speed * dt * 0.4;
    e.step += dt * 16;
    if (Math.random() < dt * 40) fx.goo.emit(v.set(e.x, 0.1, e.z), 2, 0x7a5535, { speed: 3, up: 3, size: 0.1, spread: 1.5, life: 0.6 });
    if ((e.talk -= dt) < 0) { e.talk = 0.19; sfx.stomp(pan(e)); }
    if (dist < 0.75 * e.scale + 0.4 && P.y < 2 && !e.struck) { e.struck = true; hurtPlayer(e.damage, e); P.vx += c.x * 14; P.vz += c.z * 14; P.vy = 5; }
  } else e.struck = false;
  const face = Math.atan2(c.x, c.z);
  e.yaw += Math.atan2(Math.sin(face - e.yaw), Math.cos(face - e.yaw)) * ease(12, dt);
  root.position.set(e.x + (c.state === 'aim' ? rand(-0.04, 0.04) : 0), e.y + (run ? Math.abs(Math.cos(e.step)) * 0.15 * e.scale : 0), e.z);
  root.rotation.set(run ? 0.35 : c.state === 'aim' ? 0.2 : -0.05, e.yaw, c.state === 'dizzy' ? Math.sin(time * 5) * 0.12 : 0);
  e.head.rotation.set(run || c.state === 'aim' ? 0.75 : Math.sin(time * 6) * 0.35, 0, c.state === 'dizzy' ? Math.cos(time * 6) * 0.5 : 0);
  e.legL.rotation.x = c.state === 'aim' ? Math.sin(time * 18) * 0.7 : run ? Math.sin(e.step) * 1.1 : 0; e.legR.rotation.x = run ? -e.legL.rotation.x : 0; // paws the ground first
  e.wingL.rotation.z = run ? 0.9 : c.state === 'dizzy' ? 0.5 : 0.25; e.wingR.rotation.z = -e.wingL.rotation.z;
  return true;
}
const headOf = (e, out) => e.head.localToWorld(out.set(0, e.headY, 0.14));

function hurtEnemy(e, amount, kind, at, how) {
  if (e.charge?.state === 'dizzy') { amount *= 2; kind ||= 1; }
  const before = e.hp / e.maxHp;
  count('dealt', Math.min(amount, e.hp));
  e.hp -= amount;
  e.flash = 0.07;
  if (!e.hunt && !e.king) e.daze = 0.8; // too surprised to do anything, and still easy to hurt
  sim.provoke(e, P);
  number(at, amount, kind);
  if (e.steals && e.hp > 0) drops.coins(e, 15); // its sack leaks
  if (!e.king && !e.flies && !e.belly && before > 0.3 && e.hp > 0 && e.hp / e.maxHp <= 0.3) { e.woozy = 2.5; e.windup = 0; sfx.woozy(pan(e)); }
  if (e.king) for (const k of [2 / 3, 1 / 3]) if (before > k && e.hp / e.maxHp <= k && e.hp > 0) { // he calls for help twice
    queue.push(...Array({ boss: 4, twin: 2 }[e.type] ?? 6).fill('runner'));
    sfx.crow(2.2);
    toast('He calls for help');
  }
  if (e.hp > 0) return;
  kills++;
  gainXp(e.xp);
  recent = [...recent.filter((t) => time - t < 1), time];
  const how2 = { ...how, air: !P.grounded, slide: P.slide > 0 || P.dash > 0, triple: recent.length > 2 }, pay = sim.pay(e.type, how2), money = Math.round(pay.coins * stats.coins * (e.leader ? 3 : 1)), at0 = { x: e.x, y: e.flies ? 0 : e.y, z: e.z };
  drops.coins(at0, money);
  feed(`+${money} <b>${e.name}</b>${pay.words.length ? ` ${pay.words.join(', ')}` : ''}${pay.times > 1.3 ? ` <b>x${pay.times.toFixed(1)}</b>` : ''}`);
  count('kills'); count('got:' + e.type); top('style', pay.times * 10); top('longest', Math.hypot(e.x - P.x, e.z - P.z));
  if (how?.gun) count('gun:' + how.gun);
  if (how2.sneak) { count('sneaks'); top('stealth', ++unseen); }
  if (how2.slide) { count('slides'); if (stats.tricks.slip) charges = Math.min(sim.DASH.charges, charges + 1); }
  if (e.king) count('kings');
  if (e.king || e.prize || Math.random() < findRate) drops.thing(at0, loot.roll(e.king ? 'king' : e.prize ? 'leader' : 'bird', wave, { items: save.items, dry: save.dry, likes: world.map.likes }));
  else if (Math.random() < sim.boostChance(time - boostAt)) {
    if (!boostBag.length) boostBag = Object.keys(sim.BOOSTS).sort(() => Math.random() - 0.5);
    boostAt = time;
    drops.thing(at0, boostBag.pop());
  }
  sfx.kill();
  e.dead = 0.001;
  e.mark.visible = false;
  e.spin = rand(-1, 1) > 0 ? 1 : -1;
  P.hp = Math.min(stats.maxHp, P.hp + stats.lifesteal);
  v.set(e.x, e.y + 0.9 * e.scale, e.z);
  fx.feathers.emit(v, e.king ? 160 : 26, 0x7d8560, { speed: 5 * Math.sqrt(e.scale), up: 2, size: 0.13 * Math.sqrt(e.scale), life: 1.7, spread: 0.6 * e.scale });
  fx.goo.emit(v, e.king ? 90 : 16, 0x7ea82a, { speed: 5, up: 3, size: 0.07 * e.scale, life: 0.8, spread: 0.4 * e.scale });
  fx.splat(v.set(e.x, 0, e.z), new THREE.Vector3(0, 1, 0), 0.8 * e.scale, 0x8fae3a);
  sfx.squawk(pan(e), Math.sqrt(e.scale));
  if (e.king) { shake = 1; sfx.boom(pan(e)); }
  if (e.belly) burst(e);
  if (e.brood) for (let i = 0; i < e.brood; i++) { // they were under her all the time
    spawn('peeper');
    const p = enemies.at(-1);
    Object.assign(p, { x: e.x + (i - 1) * 0.35, y: e.y, z: e.z + (i % 2) * 0.3, rise: 0, vy: 4, wait: 0.7 });
    sim.provoke(p, P);
  }
}
// A stinker goes off, by itself or because you shot it: the gas hurts everybody, so pop it among its friends.
function burst(e) {
  e.dead = 3; // nothing left to fall over
  scene.remove(e.root);
  v.set(e.x, e.y + 0.8 * e.scale, e.z);
  sfx.burst(pan(e));
  fx.goo.emit(v, 40, 0x9ab02a, { speed: 8, up: 4, size: 0.1, life: 0.9 });
  gas(e, 3.6, 6);
  if (Math.hypot(P.x - e.x, P.z - e.z) < 3.2) hurtPlayer(e.damage, e);
}
let clouds = [];
function gas(at, r, left) {
  clouds.push({ x: at.x, y: at.y, z: at.z, r, left, tick: 0.25 });
  for (let i = 0; i < 16; i++) puff(clouds.at(-1));
}
function puff(c) {
  const a = Math.random() * 6.3, d = Math.sqrt(Math.random()) * c.r * 0.8;
  fx.gas.emit(v.set(c.x + Math.cos(a) * d, c.y + rand(0.3, 1.3), c.z + Math.sin(a) * d), 1, Math.random() < 0.5 ? 0x9ab84a : 0x7f9438, { speed: 0.35, up: 0.15, size: 1.3, life: 2.4 });
}
function updateClouds(dt) {
  const now = clouds;
  clouds = []; // a cloud can pop a stinker, which adds another
  for (const c of now) {
    if ((c.left -= dt) > 0) clouds.push(c);
    if (c.left > 1.2 && Math.random() < dt * 12) puff(c);
    if ((c.tick -= dt) > 0) continue;
    c.tick = 0.5;
    const within = (o) => Math.hypot(o.x - c.x, o.z - c.z) < c.r && Math.abs(o.y - c.y) < 2;
    if (within(P)) hurtPlayer(6, c);
    for (const e of enemies) if (!e.dead && e.rise <= 0 && !e.king && !e.flies && within(e)) hurtEnemy(e, 16 * sim.hpScale(wave), 0, v.set(e.x, e.y + 1.2 * e.scale, e.z).clone());
  }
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
  if (e.under) return tunnel(e, dist, dt);
  if (e.rise > 0) { // claw out of the ground
    e.rise -= dt * 1.3;
    root.position.set(e.x + rand(-0.03, 0.03), -1.7 * e.scale * Math.max(0, e.rise) ** 1.5, e.z);
    root.rotation.y = e.yaw;
    e.wingL.rotation.z = 1.4 + Math.sin(time * 22) * 0.4;
    e.wingR.rotation.z = -e.wingL.rotation.z;
    if (Math.random() < dt * 40) fx.goo.emit(root.position.clone().setY(0.1), 2, 0x5b4025, { speed: 2.6, up: 3, size: 0.09 * e.scale, spread: e.scale, life: 0.6 });
    return;
  }

  if (e.flies) return updateCrow(e, dist, dt);
  if (e.steals && steal(e, dist, dt)) return;
  if (e.digs && !e.job && dig(e, dist, dt)) return;
  const { seen, spotted } = sim.think(e, P, env, dt);
  if (spotted) { // call the others over
    e.shout = 1.3;
    sfx.alarm(pan(e), Math.sqrt(e.scale));
    for (const o of enemies) if (!o.dead && !o.flies && Math.hypot(o.x - e.x, o.z - e.z) < 16) sim.hear(o, P);
  }
  if (e.hunt && e.lost < 0.9) env.rumor = { x: P.x, z: P.z };
  e.shout -= dt;
  e.daze -= dt; e.woozy -= dt;
  const lame = e.daze > 0 || e.woozy > 0;
  e.mark.visible = e.woozy > 0 || e.shout > 0 || (!e.hunt && e.alert > 0.1);
  e.mark.material = e.woozy > 0 ? DIZZY : e.shout > 0 ? ALARM : WONDER;
  const near = e.hunt && !lame && e.lost < 0.5 && dist < e.reach && Math.abs(dy) < 1.5 * e.scale;
  const shoots = e.range && !near && e.hunt && !lame && seen && dist < e.range;

  if (e.charge && charging(e, seen, dist, dt)) return;
  e.wait -= dt;
  if (e.windup > 0) {
    e.windup -= dt;
    if (e.windup <= 0) {
      if (e.belly) return burst(e);
      e.wait = e.cooldown * rand(0.85, 1.2);
      if (e.throwing) {
        sfx.spit(pan(e));
        const from = headOf(e, new THREE.Vector3()), t = clamp(dist / 17, 0.35, 1.6), lead = rand(0.5, 1.1), base = Math.atan2(P.x + P.vx * t * lead - from.x, P.z + P.vz * t * lead - from.z);
        for (let i = 0; i < e.volley; i++) {
          const a = base + (i - (e.volley - 1) / 2) * 0.17;
          rots.push({ x: from.x, y: from.y, z: from.z, vx: (Math.sin(a) * dist) / t, vz: (Math.cos(a) * dist) / t, vy: (P.y + 0.9 - from.y) / t + 0.5 * 14 * t, damage: e.shot, from: e });
        }
      } else if (dist < e.reach * 1.2 && Math.abs(dy) < 1.7 * e.scale) hurtPlayer(e.damage, e);
    }
  } else if (e.wait <= 0 && (near || shoots)) {
    e.windup = e.windupFull = e.belly ? 0.9 : near ? 0.32 : 0.6;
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
  const hold = (e.windup > 0 ? e.throwing || !!e.belly : near) || lame || (e.bait && far < 0.7 + e.r) || (shoots && !e.king && dist < e.range * 0.7) || (!e.hunt && far < 1.5) || (e.job && far < 1);
  if (hold) wx = wz = 0;
  for (const o of enemies) {
    if (o === e || o.dead || o.flies) continue;
    const ox = e.x - o.x, oz = e.z - o.z, gap = (e.r + o.r) * 1.15, d = Math.hypot(ox, oz);
    if (d < gap && d > 1e-3) { const push = ((gap - d) / gap) * 2.2; wx += (ox / d) * push; wz += (oz / d) * push; }
  }
  const k = ease(8, dt);
  const top = e.speed * sim.pace(e) * (e.windup > 0 ? 1.35 : 1); // a peck comes at a run
  e.vx += (wx * top - e.vx) * k;
  e.vz += (wz * top - e.vz) * k;
  if (e.hunt && !lame && e.grounded && dy > 0.9 && dist < 4 + dy * 0.6) { e.vy = Math.sqrt(2 * sim.GRAVITY * (dy + 0.7)); sfx.jump(); } // no safe perch for the player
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
  root.rotation.set(0.1 * stride, e.yaw, Math.sin(e.step) * 0.07 * stride + (e.woozy > 0 ? Math.sin(time * 7) * 0.22 : 0));
  e.legL.rotation.x = swing; e.legR.rotation.x = -swing;
  const w = e.windup > 0 ? 1 - e.windup / e.windupFull : 0;
  const strike = e.wait > e.cooldown * 0.75 ? 1 : 0;
  e.head.rotation.x += ((w ? -0.85 * w : e.bait && hold ? 0.9 + Math.sin(time * 14 + e.side * 9) * 0.5 : strike * 0.95) + (w ? 0 : Math.sin(e.step * 2) * 0.13 * stride) - e.head.rotation.x) * ease(strike ? 30 : 14, dt);
  e.head.position.z = 0.34 + Math.sin(e.step * 2) * 0.05 * stride;
  const flap = e.grounded ? 0.12 + w * 0.9 + Math.sin(e.step) * 0.1 * stride : 0.8 + Math.sin(time * 34) * 0.7;
  e.wingL.rotation.z = flap; e.wingR.rotation.z = -flap;

  if (e.belly) e.belly.scale.setScalar(1 + 0.35 * w + Math.sin(time * 5 + e.side * 9) * 0.03);
  if (Math.random() < dt * 2.2) fx.glow.emit(v.set(e.x, e.y + 1.1 * e.scale, e.z), 1, 0x2f4a0a, { speed: 0.3, up: 0.7, size: 0.3 * e.scale, life: 1.3, spread: 0.6 });
  if ((e.talk -= dt) < 0) { e.talk = rand(4, 11); sfx.cluck(pan(e), Math.sqrt(e.scale)); }
}

// A thief only wants to get away with its sack. After a while it does.
function steal(e, dist, dt) {
  if (!e.told) { e.told = true; toast('A thief! Stop it before it gets away with the gear', 4000); sfx.alarm(pan(e), 0.8); }
  e.hunt = false; e.alert = 0;
  if ((e.steals -= dt) < 0) {
    e.dead = 3;
    scene.remove(e.root);
    fx.goo.emit(v.set(e.x, 0.2, e.z), 30, 0x5b4025, { speed: 4, up: 4, size: 0.12, life: 0.8, spread: 0.6 });
    toast('The thief is gone, and the gear with it');
    return true;
  }
  const at = e.job;
  if (!at || Math.hypot(at.x - e.x, at.z - e.z) < 3 || (dist < 9 && (e.think = (e.think ?? 0) - dt) < 0)) {
    e.think = 1.2;
    const away = (q) => Math.hypot(q.x - P.x, q.z - P.z) - Math.max(0, 14 - Math.hypot(q.x - e.x, q.z - e.z));
    e.job = Array.from({ length: 9 }, () => sim.nearby(e, 32, reach)).sort((a, b) => away(b) - away(a))[0];
  }
  return false;
}
// A digger that hunts you from further off goes below ground. You only see the earth move, until it is next to you.
function dig(e, dist, dt) {
  e.dig = (e.dig ?? 1) - dt;
  if (!e.hunt || e.dig > 0 || dist < 9 || e.y > 0.1 || !e.grounded || e.windup > 0 || e.woozy > 0 || e.daze > 0) return false;
  Object.assign(e, { under: 7, rise: 1, free: { x: e.x, z: e.z }, windup: 0 }); // everybody else treats it as not yet out of the ground
  e.mark.visible = false;
  e.root.position.y = -9;
  sfx.thud(pan(e));
  return true;
}
function tunnel(e, dist, dt) {
  e.under -= dt;
  const k = (e.speed * 1.5 * dt) / dist;
  e.x += (P.x - e.x) * Math.min(1, k); e.z += (P.z - e.z) * Math.min(1, k);
  if (!world.boxes.some((b) => Math.abs(e.x - b.x) < b.hx + e.r && Math.abs(e.z - b.z) < b.hz + e.r)) e.free = { x: e.x, z: e.z };
  if (Math.random() < dt * 45) fx.goo.emit(v.set(e.x, 0.1, e.z), 3, 0x5b4025, { speed: 2.2, up: 3.2, size: 0.11, spread: 0.7, life: 0.6 });
  if ((e.talk -= dt) < 0) { e.talk = 0.28; sfx.stomp(pan(e)); }
  if (dist > 2.3 && e.under > 0) return;
  Object.assign(e, e.free, { under: 0, rise: 0.7, dig: 6, wait: 0.35, y: 0, vx: 0, vz: 0, yaw: Math.atan2(P.x - e.free.x, P.z - e.free.z) });
  sfx.thud(pan(e));
}

// A crow circles near you, high up. When it has looked at you for a moment, everybody knows.
function updateCrow(e, dist, dt) {
  if ((e.trip -= dt) < 0) { e.trip = 7; e.goal = sim.nearby(P, 12, reach); }
  e.last.x += (e.goal.x - e.last.x) * ease(0.35, dt); e.last.z += (e.goal.z - e.last.z) * ease(0.35, dt);
  e.step += (dt * e.speed) / 11;
  const x = e.last.x + Math.cos(e.step) * 11, z = e.last.z + Math.sin(e.step) * 11, dx = x - e.x, dz = z - e.z, l = Math.hypot(dx, dz) || 1, go = Math.min(l, e.speed * 1.5 * dt);
  e.x += (dx / l) * go; e.z += (dz / l) * go;
  e.y += (e.flies + Math.sin(time * 0.8 + e.side * 5) * 0.7 - e.y) * ease(1.2, dt);
  if (l > 0.02) e.yaw = Math.atan2(dx, dz);
  const seen = sim.crowSees(e, P, env);
  e.alert = clamp(e.alert + (seen ? dt / 1.4 : -dt * 0.5), 0, 1);
  e.wait -= dt; e.shout -= dt;
  if (e.alert >= 1 && e.wait <= 0) {
    e.wait = e.cooldown; e.shout = 1.6;
    sfx.caw(pan(e));
    for (const o of enemies) if (!o.dead && !o.flies && Math.hypot(o.x - e.x, o.z - e.z) < 45) sim.hear(o, P);
  }
  e.mark.visible = e.shout > 0 || e.alert > 0.1;
  e.mark.material = e.shout > 0 ? ALARM : WONDER;
  const { root, head, wingL, wingR } = e, glide = Math.sin(time * 0.9 + e.side * 7) > 0.2;
  root.position.set(e.x, e.y, e.z);
  root.rotation.set(0, e.yaw, -0.32);
  wingL.rotation.z = glide ? 0.12 : Math.sin(time * 15) * 0.6; wingR.rotation.z = -wingL.rotation.z;
  head.rotation.set(seen ? 0.7 : 0.25, seen ? 0.5 : Math.sin(time * 1.4) * 0.5, 0);
}

// ---------- What the wave asks for ----------
let task, stink = null, chicks = [], crate = null, trail = [], work = 0, spoiled = false, more = 0, moreIn = 0;
let leaders = 0; // how many of the next birds wear a crown
const YARD = { x: 0, z: 0 };
function endTask() {
  for (const o of [stink?.mesh, crate?.root, plane?.mesh, ...chicks.map((c) => c.bird.root)]) if (o) scene.remove(o);
  stink = crate = plane = null; chicks = []; trail = []; work = 0; spoiled = false;
}
function beginTask() {
  endTask();
  task = sim.taskOf(wave);
  if (task === 'stink') {
    const id = 'ABC'[Math.floor(Math.random() * 3)];
    stink = { ...sim.newStink(id, world.map.sites[id]), mesh: makeProp('stink'), carrier: null, beep: 0 };
    scene.add(stink.mesh);
    queue.unshift('rotter'); // it carries the bomb
  } else if (task === 'chicks') {
    chicks = sim.newChicks(3, world.map.hideouts).map((c) => ({ ...c, bird: makeChick(), step: 0, cheep: rand(1, 4) }));
    for (const c of chicks) scene.add(c.bird.root);
    more = 8 + wave; moreIn = 6; // they keep coming while chicks are out, but not for ever: nobody should farm them
  }
  if (task === 'crate' || bag.flare) { // a plane crosses the yard and drops it on the way
    bag.flare = 0;
    let at;
    do at = sim.nearby(YARD, 44, reach); while (Math.hypot(at.x - P.x, at.z - P.z) < 25);
    crate = { x: at.x, z: at.z, y: 50, open: 0, wait: 4, root: makeProp('crate'), chute: makeProp('chute') };
    crate.chute.position.y = 1.1;
    crate.root.add(crate.chute);
    const turn = rand(0, 6.3), mesh = makeProp('plane');
    mesh.rotation.y = turn; mesh.rotation.z = 0.06;
    plane = { mesh, dx: Math.sin(turn), dz: Math.cos(turn), hum: 0 };
    scene.add(mesh);
  }
}
let plane = null;
const PLANE = 42; // metres a second
function updatePlane(dt) {
  crate.wait -= dt; // it is over the spot at zero
  const { mesh } = plane, far = -crate.wait * PLANE;
  mesh.position.set(crate.x + plane.dx * far, 54 + Math.sin(time * 1.3) * 0.6, crate.z + plane.dz * far);
  if ((plane.hum -= dt) < 0) { plane.hum = 0.26; sfx.engine({ ...pan(mesh.position), near: clamp(1.15 - Math.hypot(mesh.position.x - P.x, mesh.position.z - P.z) / 170, 0, 1) }); }
  if (crate.wait <= 0 && !crate.root.parent) scene.add(crate.root);
  if (crate.wait < -5) { scene.remove(mesh); plane = null; }
}
const SMOKE = { feed: 0x9ae04a, vest: 0xc4d2dc, bomb: 0xe0503a, corn: 0xffc62e };
// The ones who come for the crate, and stay with it.
function guard(at) {
  for (let i = 0; i < 2 + Math.floor(wave / 4); i++) {
    if (i === 0 && wave > 5) leaders++;
    spawn(wave > 5 && i % 2 ? 'spitter' : 'rotter');
    Object.assign(enemies.at(-1), sim.newMind(at), sim.nearby(at, 8, reach), { post: at });
  }
}
const taskDone = () => (!stink || stink.state === 'safe' || stink.state === 'blown') && chicks.every((c) => c.state === 'home');
function earn(n, why) { coins += n; count('coins', n); toast(`${why}  +${n} coins`); sfx.level(); }
const alive = () => enemies.filter((e) => !e.dead);

function updateTask(dt) {
  if (!trail.length || Math.hypot(P.x - trail[0].x, P.z - trail[0].z) > 0.3) { trail.unshift({ x: P.x, y: P.y, z: P.z }); trail.length = Math.min(trail.length, 60); }
  const at = (o, r) => Math.hypot(P.x - o.x, P.z - o.z) < r && Math.abs(P.y - (o.y ?? 0)) < 2, held = keys.has('KeyE');
  let using = null; // what the E key would do here, as [text, how far along]
  if (stink) using = updateStink(dt, at(stink, 2.4), held) ?? using;
  if (crate) using = updateCrate(dt, at(crate, 2.4), held) ?? using;
  if (chicks.length) updateChicks(dt);
  work = using && held ? 1 : 0; // busy hands cannot shoot
  prey = using ? null : enemies.find((e) => sim.canPluck(e, P));
  if (prey) using = [prey.woozy > 0 ? 'Press E to pluck it, or dash through it' : 'Press E to pluck it, quietly', 1];
  $('use').hidden = !using;
  if (using) { show('useText', using[0]); $('use').style.setProperty('--done', `${using[1] * 360}deg`); }
}
// Makes no noise, and wakes your legs up. A stinker is a bad idea.
function pluck(e) {
  count('plucks');
  prey = null;
  swapping = 0.3;
  charges = Math.min(sim.DASH.charges, charges + 1);
  if (e.woozy > 0) P.hp = Math.min(stats.maxHp, P.hp + 15); // the only healing in the middle of a fight
  sfx.pluck(pan(e));
  const at = new THREE.Vector3(e.x, e.y + 1.1 * e.scale, e.z);
  fx.feathers.emit(at, 24, 0x7d8560, { speed: 3, up: 2, size: 0.12, life: 1.3, spread: 0.5 });
  hurtEnemy(e, e.king ? e.maxHp * 0.05 : e.type === 'tank' ? e.maxHp / 2 : e.hp, 3, at, { head: true, sneak: !e.hunt });
}
function updateStink(dt, near, held) {
  const b = stink, was = b.state;
  if (was === 'safe' || was === 'blown') return null;
  if (b.carrier || was !== 'carried') sim.tickStink(b, b.carrier?.dead ? null : b.carrier, near && held, dt);
  if (b.state === 'dropped') { // the nearest one fetches it
    if (was !== 'dropped') toast('The bomb is loose. Hold E next to it');
    if (!b.fetcher || b.fetcher.dead) {
      b.carrier = null;
      b.fetcher = alive().filter((e) => e.rise <= 0 && !e.king && !e.flies && !e.steals && !e.brood).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
      if (b.fetcher) b.fetcher.job = b;
    } else if (Math.hypot(b.fetcher.x - b.x, b.fetcher.z - b.z) < 1.2) { b.carrier = b.fetcher; b.fetcher = null; b.carrier.job = b.site; b.state = 'carried'; b.work = 0; }
  }
  const { mesh } = b, up = b.carrier && !b.carrier.dead && b.state !== 'ticking';
  if (up) { mesh.position.set(b.x - Math.sin(b.carrier.yaw) * 0.35, b.carrier.y + 1.15 * b.carrier.scale, b.z - Math.cos(b.carrier.yaw) * 0.35); mesh.rotation.y = b.carrier.yaw; mesh.scale.setScalar(0.6); }
  else { mesh.position.set(b.x, 0, b.z); mesh.scale.setScalar(1); }
  if (b.state === 'ticking') {
    if (was !== 'ticking') { b.carrier.job = null; b.carrier = null; banner('Bomb planted'); sfx.alarm(undefined, 1.4); }
    b.beep -= dt;
    if (b.beep < 0) { b.beep = 0.12 + 0.9 * (b.left / sim.STINK.fuse); sfx.beep(pan(b)); }
    if (mesh.hand) mesh.hand.rotation.z = (b.left / sim.STINK.fuse) * Math.PI * 2;
  }
  mesh.lamp?.material.color.setHex(b.beep > 0.1 && b.state === 'ticking' ? 0x3a0a06 : 0xff3a20);
  if (b.state === 'safe') { count('defused'); if (was === 'ticking' && b.left < 10) count('tight'); for (const e of enemies) e.job = null; mesh.scale.setScalar(1); earn(300, was === 'ticking' ? 'Defused' : 'Bomb made safe'); }
  if (b.state === 'blown') {
    scene.remove(mesh);
    explode({ x: b.x, y: 0.6, z: b.z }, sim.STINK.blast, 500);
    fx.glow.emit(mesh.position, 60, 0x6fae1a, { speed: 13, up: 3, size: 2.4, life: 1.6, spread: 5 });
    fx.goo.emit(mesh.position, 90, 0x86c02a, { speed: 14, up: 8, size: 0.16, life: 1.4 });
    shake = 1; spoiled = true;
    const near = Math.hypot(P.x - b.x, P.z - b.z);
    banner('The feed is spoiled');
    if (near < sim.STINK.blast) hurtPlayer((85 * (1 - near / sim.STINK.blast)) / sim.damageScale(wave), b);
  }
  return near && (was === 'dropped' || was === 'ticking') ? [was === 'ticking' ? 'Hold E to defuse' : 'Hold E to make it safe', b.work / (was === 'ticking' ? sim.STINK.defuse : sim.STINK.grab)] : null;
}
function updateCrate(dt, near, held) {
  if (plane) updatePlane(dt);
  const c = crate, falling = c.y > 0;
  if (c.wait > 0) return null;
  if (falling) {
    c.y = Math.max(0, c.y - dt * (c.torn ? 24 : 6.5));
    if (!c.y) {
      sfx.thud(pan(c));
      c.root.remove(c.chute);
      noise(c, 30); // you are not the only one who saw it
      c.gift = P.hp < stats.maxHp / 2 ? 'feed' : ['bomb', 'corn', 'vest'][Math.floor(Math.random() * 3)];
      guard(c);
    }
  }
  c.root.position.set(c.x + (falling ? Math.sin(time * 0.9) * Math.min(1, c.y / 10) : 0), c.y, c.z);
  c.root.rotation.z = falling ? Math.sin(time * 1.4) * 0.07 : 0;
  if (falling || c.open >= 1.2) return null;
  if (Math.random() < dt * 9) fx.gas.emit(v.set(c.x, 1.3, c.z), 1, SMOKE[c.gift], { speed: 0.5, up: 5.5, size: 0.9, life: 4, spread: 0.4 }); // its colour tells what is inside
  c.open = near && held ? c.open + dt : 0;
  if (c.root.lid) c.root.lid.rotation.x = -Math.min(1, c.open / 1.2) * 1.9;
  if (c.open >= 1.2) {
    const { gift } = c;
    for (const e of enemies) e.post = null;
    if (gift === 'feed') P.hp = Math.min(stats.maxHp, P.hp + 60);
    if (gift === 'vest') P.vest = sim.VEST;
    if (gift === 'bomb' || gift === 'corn') bag[gift] = Math.max(bag[gift], 3);
    count('crates');
    drops.thing(c, loot.roll('crate', wave, { items: save.items, dry: save.dry, likes: world.map.likes }));
    drops.coins(c, 150 * Math.ceil(wave / 5));
    toast(`${{ feed: 'Good feed', vest: 'A tin vest', bomb: 'Egg bombs', corn: 'Corn cobs' }[gift]}, coins and a piece of gear`); sfx.level();
    return null;
  }
  return near ? ['Hold E to open', c.open / 1.2] : null;
}
// A chick that ran off takes the path round walls, like everybody else.
function flee(c, dt) {
  const far = Math.hypot(c.goal.x - c.x, c.goal.z - c.z), way = far < 1 ? null : sim.steer(pathTo(c.goal), c.x, c.z);
  if (way) { c.x += way.x * 6 * dt; c.z += way.z * 6 * dt; }
  return !way;
}
function updateChicks(dt) {
  const before = chicks.map((c) => ({ x: c.x, z: c.z, state: c.state }));
  sim.tickChicks(chicks, P, trail, enemies, flee, reach, world.map.coop, dt);
  chicks.forEach((c, i) => {
    const was = before[i], dx = c.x - was.x, dz = c.z - was.z, fast = Math.hypot(dx, dz) / dt, { root, wingL, wingR, legL, legR, head } = c.bird;
    if (c.state === 'home') { root.visible = false; if (was.state !== 'home') { count('chicks'); P.hp = Math.min(stats.maxHp, P.hp + 15); earn(150, chicks.every((o) => o.state === 'home') ? 'Every chick is home' : 'One chick is home'); } return; }
    if (c.state !== was.state) sfx.cheep(pan(c), c.state === 'scared' ? 1.5 : 1, 0.3);
    if (fast > 0.3) c.yaw = Math.atan2(dx, dz); else if (c.state === 'lost') c.yaw = Math.atan2(P.x - c.x, P.z - c.z);
    c.step += fast * dt * 9;
    root.position.set(c.x, c.y + Math.abs(Math.sin(c.step)) * 0.09, c.z);
    root.rotation.y = c.yaw ?? 0;
    legL.rotation.x = Math.sin(c.step) * 0.8; legR.rotation.x = -legL.rotation.x;
    wingL.rotation.z = c.state === 'scared' ? 0.9 + Math.sin(time * 40) * 0.5 : 0.15; wingR.rotation.z = -wingL.rotation.z;
    head.rotation.x = Math.sin(time * 3 + i * 2) * 0.15;
    if ((c.cheep -= dt) < 0) { c.cheep = rand(1.6, 4); sfx.cheep(pan(c), 1, 0.26); }
  });
  if (chicks.some((c) => c.state !== 'home') && more > 0 && !queue.length && (moreIn -= dt) < 0 && alive().length < 9) { more--; moreIn = 4.5; queue.push(Math.random() < 0.6 ? 'rotter' : 'runner'); }
}
// Where to go, as pins on the screen and a line under the wave number.
function drawTask() {
  const pins = [], site = stink?.site, id = stink?.id;
  let text = '';
  if (stink) {
    const clock = `${Math.floor(stink.left / 60)}:${String(Math.ceil(stink.left) % 60).padStart(2, '0')}`;
    text = { carried: `They are taking a stink bomb to ${id}, ${site.name}`, planting: `They are planting it at ${id}`, dropped: 'Make the bomb safe before one picks it up', ticking: `Defuse it at ${id}, ${site.name}: ${clock}`, safe: 'The bomb is safe. Clear the yard', blown: 'No powerup this time. Clear the yard' }[stink.state];
    if (stink.state === 'carried' && !stink.carrier) text = `They want to bomb ${site.name}`;
    if (stink.state === 'carried' || stink.state === 'planting') { pins.push([site, 3, id]); if (stink.carrier) pins.push([stink, 2.6, '💣']); }
    if (stink.state === 'dropped') pins.push([stink, 1.3, '💣']);
    if (stink.state === 'ticking') pins.push([stink, 1.6, `${id} ${clock}`, true]);
  }
  if (chicks.length) {
    const out = chicks.filter((c) => c.state !== 'home');
    text = out.length ? `Bring ${out.length === 1 ? 'the last chick' : `${out.length} chicks`} to the hen house` : 'Every chick is home. Clear the yard';
    for (const c of out) if (c.state !== 'follow') pins.push([c, 0.9, '🐥']);
    if (out.some((c) => c.state === 'follow')) pins.push([world.map.coop, 2.5, '🏠']);
  }
  if (crate && crate.open < 1.2) { text ||= crate.wait > 0 ? 'A supply plane is coming' : crate.y > 0 ? 'Shoot the parachute, or wait for the crate' : 'Get to the crate. They guard it'; pins.push([crate, crate.y + 1.8, '📦']); }
  show('goal', text);
  marks.forEach((el, i) => {
    el.hidden = !pins[i];
    if (!pins[i]) return;
    const [o, y, label, urgent] = pins[i];
    v.set(o.x, y, o.z).project(camera);
    let { x, y: h } = v;
    if (v.z > 1) { x = -x; h = -1; } // behind you: slide along the bottom edge
    const k = Math.max(1, Math.abs(x) / 0.94, h > 0 ? h / (1 - 330 / innerHeight) : -h / 0.8); // below the wave text, above the bottom edge
    el.style.transform = `translate(-50%, -50%) translate(${(x / k / 2 + 0.5) * innerWidth}px, ${(0.5 - h / k / 2) * innerHeight}px)`;
    el.classList.toggle('urgent', !!urgent);
    el.innerHTML = `<b>${label}</b>${Math.round(Math.hypot(o.x - P.x, o.z - P.z))} m`;
  });
}
const marks = Array.from({ length: 5 }, () => { const d = document.createElement('div'); d.className = 'pin'; $('hud').prepend(d); return d; });

// ---------- Thrown things ----------
function toss(kind) {
  if (!bag[kind]) return sfx.empty();
  bag[kind]--;
  const mesh = makeProp(kind);
  v.set(0, 0.16, -1).normalize().applyEuler(camera.rotation).multiplyScalar(17);
  scene.add(mesh);
  thrown.push({ kind, mesh, x: camera.position.x, y: camera.position.y - 0.1, z: camera.position.z, vx: v.x + P.vx, vy: v.y, vz: v.z + P.vz, r: 0.1, age: 0 });
  sfx.toss();
}
// Butterfingers: a bomb at your own feet that knows whose side it is on.
function dropBomb() {
  const mesh = makeProp('bomb');
  scene.add(mesh);
  thrown.push({ kind: 'bomb', tame: true, mesh, x: P.x, y: P.y + 0.6, z: P.z, vx: 0, vy: 2, vz: 0, r: 0.1, age: 1 });
}
function updateThrown(dt) {
  thrown = thrown.filter((t) => {
    t.age += dt;
    const before = t.vy;
    sim.bounce(t, world.boxes, dt);
    if (before < -2 && t.vy > before / 2) sfx.tap(pan(t));
    t.mesh.position.set(t.x, t.y, t.z);
    const fast = Math.hypot(t.vx, t.vz);
    if (t.kind !== 'decoy') { t.mesh.rotation.x += fast * dt * 1.6; t.mesh.rotation.z += fast * dt * 0.7; }
    if (t.kind === 'decoy') {
      t.bird.wingL.rotation.z = 0.7 + Math.sin(time * 40) * 0.5; t.bird.wingR.rotation.z = -t.bird.wingL.rotation.z;
      for (const e of enemies) if (!e.dead && e.rise <= 0 && !e.king && !e.flies && Math.hypot(e.x - t.x, e.z - t.z) < 22) { e.hunt = false; sim.tempt(e, t); }
      t.gone = t.age > 2;
      if (t.gone) fx.feathers.emit(t, 20, 0xfff6e6, { speed: 3, up: 2, size: 0.1, life: 1, spread: 0.6 });
    } else if (t.kind === 'corn') {
      if (t.age > 0.6) for (const e of enemies) if (!e.dead && e.rise <= 0 && !e.king && !e.flies && Math.hypot(e.x - t.x, e.z - t.z) < 26) sim.tempt(e, t);
      t.gone = t.age > 9;
    } else if (t.age > 1.7) {
      const before = kills;
      explode(t, 5, stats.damage * 7);
      top('blastBest', kills - before);
      fx.glow.emit(t, 10, 0xffc060, { speed: 7, size: 0.7, life: 0.4, spread: 1.5 });
      fx.goo.emit(t, 30, 0xffb21a, { speed: 9, up: 4, size: 0.12, life: 0.9 });
      fx.goo.emit(t, 16, 0xfff6e0, { speed: 8, up: 4, size: 0.09, life: 0.9 });
      const near = Math.hypot(t.x - P.x, t.y - P.y - 0.8, t.z - P.z);
      if (near < 5 && !t.tame) { shake = 1; hurtPlayer(26 * (1 - near / 5) / sim.damageScale(wave), t); }
      noise(t, 40);
      t.gone = true;
    }
    if (t.gone) scene.remove(t.mesh);
    return !t.gone;
  });
}

// ---------- Projectiles ----------
const centre = new THREE.Vector3();
let told = false; // that buckets are hard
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
function explode(at, r, damage, skip) {
  fx.glow.emit(at, 7, 0xff8a24, { speed: 2.5, size: r * 0.3, life: 0.28, spread: r * 0.4 });
  fx.goo.emit(at, 8, 0xffb21a, { speed: 6, up: 2, size: 0.07, life: 0.6 });
  fx.flash(at, 30, 0xff9a3a);
  sfx.boom(pan(at));
  for (const e of enemies) {
    if (e.dead || e === skip || e.rise > 0.6) continue;
    centre.set(e.x, e.y + 0.8 * e.scale, e.z);
    if (centre.distanceTo(at) < r + 0.5 * e.scale) hurtEnemy(e, damage, 0, centre.clone());
  }
}
function updateEggs(dt) {
  const o = new THREE.Vector3(), d = new THREE.Vector3(), at = new THREE.Vector3(), normal = new THREE.Vector3();
  eggs = eggs.filter((g) => {
    const len = g.speed * dt;
    o.set(g.x, g.y, g.z); d.set(g.dx, g.dy, g.dz);
    const wall = sim.hitWorld(o, d, len, world.boxes);
    if (crate?.y > 1 && !crate.torn && centre.set(crate.x, crate.y + 3, crate.z).sub(o).addScaledVector(d, -clamp(centre.dot(d), 0, len)).length() < 1.7) { crate.torn = true; sfx.pluck(pan(crate)); toast('You shot the parachute. Down it comes'); }
    for (let hit; (hit = hitEnemy(o, d, wall ? wall.t : len, g.hit)); ) {
      const { e, t, head } = hit, crit = Math.random() < stats.crit, sneak = !e.hunt || e.daze > 0; // it had not spotted you
      at.copy(o).addScaledVector(d, t);
      g.hit.push(e);
      if (!g.shot.hit) { g.shot.hit = true; count('hits'); }
      const clank = head && e.hard; // eggs glance off a bucket
      if (head && !clank) count('heads');
      if (clank) { sfx.clank(pan(e)); if (!told) { told = true; toast('Eggs bounce off the bucket. Aim lower'); } }
      hurtEnemy(e, g.damage * (clank ? 0.2 : head ? 2 : 1) * (crit ? 2 : 1) * (sneak ? g.sneak : 1), sneak ? 3 : head && !clank ? 2 : crit ? 1 : 0, at, { head: head && !clank, sneak, last: g.last, gun: g.gun, far: Math.hypot(e.x - g.from.x, e.z - g.from.z) > 30 });
      if (head && !clank && e.windup > 0 && !e.king && !e.throwing) { e.windup = 0; e.wait = e.cooldown / 2; } // knocks the peck out of it
      $('marker').style.color = e.dead ? '#ff4a30' : '#fff';
      $('marker').animate([{ opacity: 1, transform: `scale(${e.dead ? 1.5 : 1.15})` }, { opacity: 0, transform: 'none' }], e.dead ? 320 : 170);
      sfx.hit(head);
      fx.goo.emit(at, 6, 0xffb21a, { speed: 3.5, up: 1, size: 0.045, life: 0.45 });
      fx.goo.emit(at, 3, 0xfff6e0, { speed: 3, size: 0.035, life: 0.4 });
      fx.feathers.emit(at, 2, 0x7d8560, { speed: 2.5, up: 1, size: 0.09, life: 1 });
      e.vx += g.dx * (3 / e.scale); e.vz += g.dz * (3 / e.scale);
      if (stats.blast) explode(at, stats.blast, g.damage * 0.5, e);
      if (g.pierce-- <= 0) return false;
    }
    if (wall) {
      at.copy(o).addScaledVector(d, wall.t);
      normal.set(0, 0, 0)[wall.axis] = wall.sign;
      fx.splat(at, normal, rand(0.13, 0.22));
      fx.goo.emit(at, 4, 0xfff3d8, { speed: 2.4, up: 1, size: 0.035, life: 0.4 });
      if (stats.blast) explode(at, stats.blast, g.damage * 0.5); else sfx.splat(pan(at));
      if (!stats.tricks.rubber || g.bounced) return false;
      const turn = { x: 'dx', y: 'dy', z: 'dz' }[wall.axis];
      g.bounced = true; g[turn] = g['v' + wall.axis] = -g[turn];
      Object.assign(g, { x: at.x + normal.x * 0.05, y: at.y + normal.y * 0.05, z: at.z + normal.z * 0.05 });
      return (g.gone += len) < 90;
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
      if (g.from.type === 'rotgut' && wall.axis === 'y') gas(v, 2, 3.5);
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
  const [from, to] = sim.hoursOf(wave);
  day = Math.min(to, day + ((to - from) * dt) / 70);
  env.night = sim.nightAt(day);
  if (dark !== env.night > 0.5) {
    dark = !dark;
    if (dark) sfx.hoot(); else sfx.crow();
    toast(dark ? 'Night falls. They cannot see as far' : 'Sunrise. They can see further again');
  }
  count('time', dt);
  for (const k in boosts) boosts[k] -= dt;
  updatePlayer(dt);
  updateCamera(dt);
  for (const t of drops.update(dt, P, stats.magnet, clearIn !== null, boosts.magnet > 0)) take(t);
  if (queue.length && (spawnIn -= dt) <= 0 && enemies.filter((e) => !e.dead).length < MAX_ALIVE) {
    spawn(queue.shift());
    spawnIn = Math.max(0.22, 1.1 - wave * 0.06);
  }
  for (const e of enemies) { updateEnemy(e, dt); if (mode !== 'play') return; }
  // Nobody has found you for a while: one of them thinks it heard something, so a wave cannot stall.
  const idle = enemies.filter((e) => !e.dead && !e.flies && e.rise <= 0 && !e.job);
  quiet = idle.some((e) => e.hunt) ? 0 : quiet + dt;
  if (quiet > 20 && idle.length) { quiet = 0; sim.hear(idle[Math.floor(Math.random() * idle.length)], sim.nearby(P, 9, reach)); }
  if (P.hp < stats.maxHp * 0.3 && (beat -= dt) < 0) { beat = 0.85; sfx.beat(); }
  enemies = enemies.filter((e) => e.dead < 3);
  updateEggs(dt);
  updateRots(dt);
  if (mode === 'play') updateThrown(dt);
  if (mode === 'play') updateClouds(dt);
  if (mode === 'play') updateTask(dt);
  if (mode !== 'play') return;
  if (!queue.length && enemies.every((e) => e.dead) && taskDone()) {
    if (clearIn === null) {
      clearIn = 1.7; advance((s) => { const at = world.map.id; s.best = Math.max(s.best, wave); s.waves[at] = Math.max(s.waves[at], wave); });
      top('wave', wave); if (unhurt && wave > 3) count('clean'); if (guns.length === 1) top('plain', wave);
      keepBook();
      rots = []; P.hp = Math.min(stats.maxHp, P.hp + 25); sfx.clear(); banner('Wave cleared'); }
    else if ((clearIn -= dt) <= 0) { if (wave === sim.LAST_WAVE) win(); else openUpgrades(); }
  }
}
const timer = new THREE.Timer();
timer.connect(document);
function frame(now) {
  timer.update(now); // the browser's own time for this picture, or movement judders
  const dt = Math.min(timer.getDelta(), 0.05);
  if (timer.getDelta() < 0.3) adapt(timer.getDelta() * 1000);
  if (mode === 'play') {
    time += dt;
    // Slow motion on the last kill. A slow computer gets several short steps, or a dash would pass through walls.
    const all = clearIn !== null && clearIn > 1.1 ? dt * 0.3 : dt, n = Math.max(1, Math.ceil(all * 45 - 0.1));
    for (let i = 0; i < n && mode === 'play'; i++) step(all / n);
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
  else if (mode === 'upgrade') { // the hours until the next wave fly by behind the store
    const next = sim.hoursOf(wave + 1)[0];
    day = Math.min(next < day - 0.01 ? next + 1 : next, day + dt * 0.05);
  }
  const hunted = mode === 'play' && enemies.some((e) => !e.dead && e.hunt && e.lost < 3), king = enemies.some((e) => !e.dead && e.king);
  score({ scene: { menu: 'home', pause: 'quiet', upgrade: 'shop', dead: 'lost', won: 'won' }[mode] ?? (king ? 'boss' : hunted ? 'hunted' : 'calm'), night: mode === 'menu' ? 0.3 : env.night });
  if (mode !== 'pause') { resting = false; world.update(dt, mode === 'menu' ? 0.44 : day % 1, camera); fx.update(dt, camera, eggs, rots); }
  if (resting) return;
  resting = mode === 'pause';
  renderer.shadowMap.needsUpdate = shot++ % Q.often === 0;
  renderer.info.reset();
  renderer.render(scene, camera);
}
// Small pictures of guns, goods and birds, taken from the real models. A group is taken when one of them is first shown: at the start they would cost a weak computer a second.
const GROUPS = [sim.GUNS.map((g) => g.id), sim.GOODS.map((g) => g.id), Object.keys(sim.ENEMIES)];
const portraits = new Proxy({}, { get(done, id) { if (!done[id]) takePictures(GROUPS.find((g) => g.includes(id)), done); return done[id]; } });
function takePictures(ids, done) {
  const studio = new THREE.Scene(), lens = new THREE.PerspectiveCamera(24, 1.6, 0.01, 50), key = new THREE.DirectionalLight(0xffe2b8, 3.4), box = new THREE.Box3(), size = new THREE.Vector3();
  studio.background = new THREE.Color(0x2a160c);
  key.position.set(-2, 3, 2);
  studio.add(key, new THREE.HemisphereLight(0xdfe8ff, 0x8a5a34, 2.4));
  renderer.setPixelRatio(1);
  renderer.setSize(320, 200, false);
  const sitters = [], drawSitters = makeFlock(studio);
  studio.onBeforeRender = () => drawSitters(sitters, lens);
  for (const id of ids) {
    const gun = GUN[id], bird = sim.ENEMIES[id] && id !== 'crow' && makeChicken(id), o = bird ? bird.root : id === 'crow' ? makeCrow().root : gun ? makeGuns()[id].root : makeProp(id === 'flare' ? 'chute' : id), c = document.createElement('canvas');
    sitters.length = 0;
    if (bird) sitters.push(bird);
    if (gun) o.remove(...o.children.filter((m) => m.material === SKIN)); // just the gun, without the wings holding it
    studio.add(o);
    o.rotation.y = gun ? 1.25 : 0.5;
    box.setFromObject(o).getCenter(lens.position);
    const middle = lens.position.clone(), far = Math.max(box.getSize(size).x / 1.6, size.y) / 2 / Math.tan(0.21) + size.z / 2;
    lens.position.add(new THREE.Vector3(0, 0.18, 1).setLength(far * 1.12));
    lens.lookAt(middle);
    renderer.render(studio, lens);
    c.width = 320; c.height = 200;
    c.getContext('2d').drawImage(canvas, 0, 0);
    done[id] = c.toDataURL('image/webp', 0.9);
    studio.remove(o);
  }
  resize();
}
const home = makeHome({ read: () => save, change, portraits, sfx, travel: drawHome, cheer: () => { cheer = 0.8; } });
goHome();
$('start').textContent = 'Play';
$('start').disabled = false;
// Draw everything that can turn up once, behind the home page, so that meeting it does not freeze a fight.
const warm = new THREE.Group(), crowd = [];
warm.add(new THREE.Sprite(ALARM), makeCrow().root, makeChick().root, ...['bomb', 'corn', 'crate', 'chute', 'stink', 'plane'].map((id) => makeProp(id)), makeCrown());
for (const type in sim.ENEMIES) if (type !== 'crow') for (const [, reach] of Q.birds) {
  const bird = makeChicken(type), s = sim.ENEMIES[type].scale;
  bird.root.position.set(0, 0, -Math.min(reach * 0.9, 60) * s);
  bird.root.scale.setScalar(s);
  if (type === 'rotter') for (const m of bird.skins) m.material = FLASH;
  crowd.push(bird); warm.add(bird.root);
}
drops.coins({ x: 4.5, z: 3 }, 10);
for (const slot in loot.SLOTS) drops.thing({ x: 4.5, z: 3 }, { slot, ribbon: 2, tier: 0 });
for (const id in sim.BOOSTS) drops.thing({ x: 4.5, z: 3 }, id);
drops.update(0, P, 0);
warm.traverse((o) => { o.frustumCulled = false; });
camera.add(warm);
for (const { root } of Object.values(models)) root.visible = true;
enemies = crowd; mode = 'play';
renderer.shadowMap.needsUpdate = true;
scene.updateMatrixWorld();
renderer.render(scene, camera);
enemies = []; mode = 'menu';
drops.clear();
for (const { root } of Object.values(models)) root.visible = false;
camera.remove(warm);
renderer.setAnimationLoop(frame);

if (import.meta.env.DEV) window.coop = { P, sim, loot, book, home, take, hurtPlayer, change, step, level, MAPS, loadMap, renderer, camera, scene, get s() { return { mode, wave, kills, ammo: ammo?.[held], held, guns, coins, bag, thrown, gear, stats, stacks, enemies, eggs, rots, queue, charges, jumps, save, env, day, sharp, world, drops, tally, boosts, found, running, task, stink, chicks, crate, plane, spoiled, clouds }; }, set day(t) { day = t; }, set firing(f) { firing = f; }, set stats(o) { Object.assign(stats, o); }, set wave(n) { wave = n; }, set findRate(n) { findRate = n; }, set coins(n) { coins = n; }, give(id) { if (!guns.includes(id)) guns.push(id); restock(); }, swap, spawn };
