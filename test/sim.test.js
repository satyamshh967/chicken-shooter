import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';

const wall = [{ x: 0, z: 0, hx: 10, hz: 1, top: 3 }];

test('offers are three distinct powerups and never one that is maxed out', () => {
  const stacks = Object.fromEntries(S.POWERUPS.map((p) => [p.id, p.max ?? 50]));
  for (let i = 0; i < 200; i++) {
    const got = S.offer(stacks);
    assert.equal(new Set(got.map((p) => p.id)).size, 3);
    assert.ok(got.every((p) => !p.max));
  }
});

test('every powerup changes the stats, and stacks', () => {
  for (const p of [...S.POWERUPS, ...S.NESTS]) {
    const s = S.baseStats(), seen = S.preview(s, p);
    assert.ok(seen.label && seen.from !== seen.to, `${p.id} shows its effect`);
    p.apply(s);
    const once = JSON.stringify(s);
    p.apply(s);
    assert.notEqual(once, JSON.stringify(S.baseStats()), p.id);
    assert.notEqual(once, JSON.stringify(s), p.id);
  }
});

test('waves grow, cap at 60, and bring a boss every fifth', () => {
  assert.equal(S.waveEnemies(1).length, 7);
  assert.equal(S.waveEnemies(100).length, 60);
  for (let w = 1; w <= 40; w++) {
    assert.equal(S.waveEnemies(w).filter((t) => t === 'boss').length, w % 5 ? 0 : 1);
    assert.ok(S.waveEnemies(w).every((t) => S.ENEMIES[t]));
  }
});

test('bodies are stopped by walls and can land on top of them', () => {
  const b = { x: 0, y: 0, z: 4, vx: 0, vy: 0, vz: -5, r: 0.5 };
  for (let i = 0; i < 120; i++) S.moveBody(b, wall, 1 / 60);
  assert.ok(Math.abs(b.z - 1.5) < 1e-6);
  Object.assign(b, { y: 6, z: 0, vz: 0 });
  for (let i = 0; i < 120; i++) S.moveBody(b, wall, 1 / 60);
  assert.equal(b.y, 3);
  assert.ok(b.grounded);
});

test('shots hit the near face of a box, or the ground', () => {
  const hit = S.hitWorld({ x: 0, y: 1, z: 5 }, { x: 0, y: 0, z: -1 }, 20, wall);
  assert.deepEqual(hit, { t: 4, axis: 'z', sign: 1 });
  assert.equal(S.hitWorld({ x: 0, y: 1, z: 5 }, { x: 0, y: 0, z: 1 }, 20, wall), null);
  assert.equal(S.hitWorld({ x: 0, y: 2, z: 9 }, { x: 0, y: -1, z: 0 }, 5, wall).axis, 'y');
});

test('a chicken behind a wall walks around it to the player', () => {
  const dist = S.flowField(S.blockedCells(wall), 0, 8);
  const b = { x: 0.3, y: 0, z: -8, vx: 0, vy: 0, vz: 0, r: 0.5 };
  for (let i = 0; i < 1200 && Math.hypot(b.x, b.z - 8) > 1.5; i++) {
    const d = S.steer(dist, b.x, b.z);
    b.vx = d.x * 4;
    b.vz = d.z * 4;
    S.moveBody(b, wall, 1 / 60);
  }
  assert.ok(Math.hypot(b.x, b.z - 8) <= 1.5, `stuck at ${b.x}, ${b.z}`);
});

test('the field still reaches everyone when the player stands on cover', () => {
  const dist = S.flowField(S.blockedCells(wall), 0, 0);
  assert.ok(S.distanceAt(dist, 20, 20) < 65535);
});

test('xp turns into levels, and each level is worth one golden egg', () => {
  assert.deepEqual(S.levelOf(0), { level: 1, into: 0, need: 100 });
  assert.deepEqual(S.levelOf(99).level, 1);
  assert.deepEqual(S.levelOf(100), { level: 2, into: 0, need: 160 });
  assert.deepEqual(S.levelOf(270), { level: 3, into: 10, need: 220 });
  assert.equal(S.eggsLeft({ xp: 270, ranks: { shells: 1 } }), 1);
});

test('a save survives a round trip, and a damaged or edited one is made safe', () => {
  const save = { xp: 5000, best: 9, ranks: { shells: 2, talons: 0, breakfast: 1, pockets: 0, spurs: 5, bones: 0 } };
  assert.deepEqual(S.readSave(JSON.stringify(save)), save);
  for (const bad of [undefined, null, '', '{', 'null', '7', '{"xp":"lots","best":-4,"ranks":null}']) {
    const s = S.readSave(bad);
    assert.deepEqual([s.xp, s.best, S.eggsLeft(s)], [0, 0, 0], String(bad));
  }
  const cheat = S.readSave('{"xp":100,"ranks":{"shells":99,"talons":99}}');
  assert.deepEqual([cheat.ranks.shells, cheat.ranks.talons, S.eggsLeft(cheat)], [1, 0, 0]);
});

const run = (b, wish, seconds, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) S.drive(b, wish, 7, dt); return Math.hypot(b.vx, b.vz); };
const ahead = { x: 1, z: 0 }, still = { x: 0, z: 0 };

test('running reaches full speed quickly and stops quickly, at any frame rate', () => {
  for (const dt of [1 / 20, 1 / 60, 1 / 240]) {
    const b = { vx: 0, vz: 0, grounded: true };
    assert.ok(Math.abs(run(b, ahead, 0.5, dt) - 7) < 0.01, `top speed at ${dt}`);
    assert.ok(run(b, still, 0.6, dt) < 0.2, `stops at ${dt}`);
  }
});

test('slides and jumps keep their speed, but nothing passes the limit', () => {
  assert.ok(run({ vx: 11, vz: 0, grounded: true, slide: 1 }, ahead, 0.4) > 7);
  assert.ok(Math.abs(run({ vx: 11, vz: 0, grounded: false }, ahead, 1) - 11) < 1e-9);
  assert.ok(run({ vx: 26, vz: 0, grounded: false }, { x: 0, z: 1 }, 2) <= 7 * 1.7 + 1e-9);
});

const bale = { x: 0, z: 0, hx: 3, hz: 0.6, top: 1.2 };
const yard = (extra = {}) => ({ night: 0, boxes: [], corn: [], reach: S.flowField(S.blockedCells(extra.boxes ?? []), 0, 20), ...extra });
const chicken = (o = {}) => ({ x: 0, y: 0, z: -8, yaw: 0, scale: 1, ...S.newMind({ x: 0, z: 0 }), ...o });
const player = (o = {}) => ({ x: 0, y: 0, z: 1.5, eye: 1.45, crouched: false, ...o });
const low = { eye: 0.75, crouched: true };

test('chickens see what is in front of them, not what is behind', () => {
  assert.ok(S.visibility(chicken(), player(), yard()) > 0.5);
  assert.equal(S.visibility(chicken({ yaw: Math.PI }), player(), yard()), 0);
  assert.ok(S.visibility(chicken({ yaw: Math.PI, z: -1 }), player(), yard()) > 0, 'but notices you right behind it');
});

test('crouching behind a bale hides you, standing up does not', () => {
  const env = yard({ boxes: [bale] });
  assert.ok(S.visibility(chicken(), player(), env) > 0);
  assert.equal(S.visibility(chicken(), player(low), env), 0);
});

test('corn hides you, and night shortens their sight', () => {
  const corn = [{ x: 0, z: 0, hx: 5, hz: 3 }];
  assert.equal(S.cornBetween({ x: 0, z: -8 }, { x: 0, z: 8 }, corn), 6);
  assert.equal(S.cornBetween({ x: 9, z: -8 }, { x: 9, z: 8 }, corn), 0);
  assert.equal(S.visibility(chicken(), player(), yard({ corn })), 0);
  assert.ok(S.visibility(chicken({ z: 0 }), player(low), yard({ corn })) > 0, 'but not from one that bumps into you');
  assert.ok(S.visibility(chicken({ z: -20 }), player(), yard()) > 0);
  assert.equal(S.visibility(chicken({ z: -20 }), player(), yard({ night: 1 })), 0);
});

test('a chase: spots you, loses you behind cover, checks where you were, then searches', () => {
  const env = yard(), e = chicken(), p = player();
  let spotted = 0;
  for (let i = 0; i < 60; i++) spotted += S.think(e, p, env, 1 / 60).spotted;
  assert.equal(spotted, 1);
  assert.ok(e.hunt);
  const gone = player({ x: 30, z: 30 }), blind = { ...env, night: 1 };
  e.goal = e.last = { x: 0, z: 1.5 }; e.lost = 1;
  S.think(e, gone, blind, 1 / 60);
  assert.deepEqual(e.goal, { x: 0, z: 1.5 }, 'heads for the last place it saw you, not where you are');
  assert.ok(e.hunt);
  Object.assign(e, { x: 0, z: 1 });
  S.think(e, gone, blind, 1 / 60);
  assert.equal(e.hunt, false);
  for (let i = 0; i < 180; i++) S.think(e, gone, blind, 1 / 60);
  assert.ok(Math.hypot(e.goal.x, e.goal.z - 1.5) <= 8.01, 'searches close to that spot');
});

test('noise draws them over without telling them where you are for good', () => {
  const e = chicken();
  S.hear(e, { x: 5, z: 5 });
  assert.deepEqual([e.hunt, e.goal], [false, { x: 5, z: 5 }]);
  assert.ok(S.pace(e) < 1);
});

test('day turns to night and back', () => {
  assert.deepEqual([S.nightAt(0.25), S.nightAt(0.75)], [0, 1]);
  let t = 0.2, days = 0, seconds = 0;
  while (days < 1) { const next = S.passTime(t, 0.1); days += (next - t + 1) % 1; t = next; seconds += 0.1; }
  assert.ok(seconds > 200 && seconds < 300, `one full day takes ${seconds}s`);
});

test('a wide body does not take a line that clips a corner', () => {
  const crate = [{ x: 0, z: 0, hx: 0.7, hz: 0.7, top: 1.4 }], b = { x: -5, y: 0, z: 0.9 };
  assert.ok(S.clearWalk({ ...b, r: 0.1 }, 10, 0, crate));
  assert.ok(!S.clearWalk({ ...b, r: 0.8 }, 10, 0, crate));
});
