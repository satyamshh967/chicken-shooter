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
  for (const p of S.POWERUPS) {
    const s = S.baseStats();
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
