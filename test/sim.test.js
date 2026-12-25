import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/sim.js';
import { readSave } from '../src/save.js';
import { MAPS } from '../src/maps/index.js';
import { makeKit } from '../src/kit.js';
import { levelFor, choose, below } from '../src/quality.js';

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
    assert.equal(S.waveEnemies(w).filter((t) => S.ENEMIES[t].king).length, w % 5 ? 0 : w % 15 === 10 ? 2 : 1);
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
  const save = { xp: 5000, best: 9, wins: 1, ranks: { shells: 2, talons: 0, breakfast: 1, pockets: 0, spurs: 5, bones: 0 } };
  const whole = readSave(JSON.stringify(save));
  for (const k in save) assert.deepEqual(whole[k], save[k]);
  assert.deepEqual(readSave(JSON.stringify(whole)), whole);
  for (const bad of [undefined, null, '', '{', 'null', '7', '{"xp":"lots","best":-4,"ranks":null}']) {
    const s = readSave(bad);
    assert.deepEqual([s.xp, s.best, S.eggsLeft(s)], [0, 0, 0], String(bad));
  }
  const cheat = readSave('{"xp":100,"ranks":{"shells":99,"talons":99}}');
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
  assert.ok(!S.clearWalk({ x: 0, y: 0, z: 0, r: 1.1 }, 10, 0, [{ x: 5, z: 0.1, hx: 0.15, hz: 0.15, top: 3 }]), 'a thin post in the middle');
});

test('every powerup works with every gun, and no gun is simply better', () => {
  const s = S.baseStats();
  // Damage per second of steady fire, reloads included, when everything hits one chicken.
  const steady = (g) => { const a = S.armed(s, g); return (a.damage * a.eggs * a.mag) / (a.mag / a.fireRate + a.reload); };
  const rate = Object.fromEntries(S.GUNS.map((g) => [g.id, steady(g)]));
  assert.ok(rate.scatter > rate.blaster && rate.blaster > rate.layer && rate.layer > rate.hush, JSON.stringify(rate));
  assert.ok(rate.scatter < rate.blaster * 1.6);
  for (const g of S.GUNS) for (const p of S.POWERUPS) {
    const more = S.baseStats();
    for (let i = 0; i < 5; i++) p.apply(more);
    assert.notDeepEqual(S.armed(more, g), S.armed(s, g), `${p.name} does nothing for ${g.name}`);
  }
});

test('coins pays more for a clean kill', () => {
  assert.deepEqual([S.pay('rotter').coins, S.pay('rotter', { head: true }).coins, S.pay('rotter', { head: true, sneak: true }).coins], [40, 50, 75]);
  const all = S.pay('tank', { head: true, sneak: true, air: true, slide: true, far: true, last: true, triple: true });
  assert.deepEqual([all.times.toFixed(2), all.words.length], ['5.00', 7]);
});

test('a thrown egg bounces off a wall, never sinks into one, and comes to rest', () => {
  const wall = [{ x: 0, z: 0, hx: 0.5, hz: 5, top: 3 }], b = { x: -4, y: 1.4, z: 0, vx: 14, vy: 3, vz: 1, r: 0.1 };
  let back = false;
  for (let i = 0; i < 300; i++) {
    S.bounce(b, wall, 1 / 60);
    assert.ok(b.x < -0.5 && b.y > 0, `inside the wall or the ground at ${b.x}, ${b.y}`);
    back ||= b.vx < 0;
  }
  assert.ok(back);
  assert.ok(Math.hypot(b.vx, b.vz) < 0.1 && b.y < 0.2, JSON.stringify(b));
});

test('the store says why it will not sell', () => {
  const run = { coins: 100, wave: 1, guns: ['blaster', 'hush'], bag: { bomb: 3, corn: 0 }, hp: 100, maxHp: 100, vest: 0 };
  const why = Object.fromEntries([...S.GUNS, ...S.GOODS].map((g) => [g.id, S.refusal(g, run)]));
  assert.deepEqual(why, { blaster: 'Yours', hush: 'Yours', scatter: '800 coins short', layer: '1400 coins short', bomb: 'Bag is full', corn: '', flare: 'One comes anyway', feed: 'You are not hurt', vest: '250 coins short' });
});

test('corn draws away a chicken that is searching, not one that is on your tail', () => {
  const bait = { x: 4, z: -8 }, idle = chicken({ yaw: -1.5 }), busy = chicken();
  S.provoke(busy, player());
  S.tempt(idle, bait); S.tempt(busy, bait);
  assert.deepEqual([idle.bait === bait, busy.bait], [true, null]);
  assert.equal(S.visibility({ ...idle, yaw: 0 }, player(), yard()), 0, 'blind while eating');
  S.think(idle, player(), yard(), 1 / 60);
  assert.equal(idle.goal, bait);
  S.provoke(idle, player());
  assert.ok(idle.hunt && !idle.bait, 'until you shoot it');
});

test('stink bomb: carried, dropped, carried again, planted, defused', () => {
  const site = { x: 0, z: -16 }, b = S.newStink('A', site), carrier = { x: 20, z: 0 };
  const run = (who, working, s) => { for (let i = 0; i < s * 60 - 0.5; i++) S.tickStink(b, who, working, 1 / 60); return b.state; };
  assert.equal(run(carrier, false, 1), 'carried');
  assert.equal(run(null, false, 1), 'dropped', 'killing the carrier drops it');
  assert.equal(run(null, true, 1), 'dropped', 'needs a moment to make safe');
  b.state = 'carried'; b.work = 0;
  assert.equal(run({ x: site.x, z: site.z }, false, S.STINK.plant - 0.1), 'planting');
  assert.equal(run({ x: site.x, z: site.z }, false, 0.2), 'ticking');
  run(null, true, S.STINK.defuse - 0.5); run(null, false, 0.1);
  assert.equal(b.work, 0, 'letting go starts over');
  assert.equal(run(null, true, S.STINK.defuse + 0.1), 'safe');
  const late = { ...S.newStink('B', site), state: 'ticking' };
  for (let i = 0; i < S.STINK.fuse * 60 + 5; i++) S.tickStink(late, null, false, 1 / 60);
  assert.equal(late.state, 'blown');
});

test('chicks follow in your footsteps, run from rotten chickens, and are safe at the hen house', () => {
  const coop = { x: 13.6, z: 9 }, [c, d] = S.newChicks(2, [{ x: -41, z: -4 }, { x: 40, z: 27 }], () => 0), p = { x: c.x, y: 0, z: c.z }, trail = [], reach = S.flowField(S.blockedCells([]), 0, 0);
  const walk = (to, enemies, s) => { for (let i = 0; i < s * 60; i++) { const l = Math.hypot(to.x - p.x, to.z - p.z) || 1; p.x += ((to.x - p.x) / l) * Math.min(l, 7 / 60); p.z += ((to.z - p.z) / l) * Math.min(l, 7 / 60); trail.unshift({ ...p }); S.tickChicks([c, d], p, trail, enemies, () => true, reach, coop, 1 / 60); } };
  walk({ x: 0, z: 0 }, [], 6);
  assert.deepEqual([c.state, d.state], ['follow', 'lost']);
  assert.ok(Math.hypot(c.x - p.x, c.z - p.z) < 2.5);
  walk({ x: 0, z: 0 }, [{ x: c.x, z: c.z, r: 0.45, rise: 0, dead: 0 }], 0.01);
  assert.equal(c.state, 'scared');
  Object.assign(c, { x: p.x, z: p.z });
  walk({ x: coop.x - 4, z: coop.z }, [], 4); // stopping short of the ramp is close enough
  assert.equal(c.state, 'home');
});

test('the days line up', () => {
  for (const w of [1, 6, 11]) assert.deepEqual([S.taskOf(w), S.taskOf(w + 4)], ['yard', 'king']);
  for (let w = 2; w <= 5; w++) assert.ok(S.hoursOf(w)[0] >= S.hoursOf(w - 1)[1]);
  assert.ok(S.nightAt(S.hoursOf(5)[0]) === 1 && S.nightAt(S.hoursOf(2)[1]) === 0, 'the king comes at night');
});

for (const map of MAPS) test(`${map.name}: every place a wave sends you to can be reached`, () => {
  const k = makeKit();
  map.build(k);
  const grid = S.blockedCells(k.boxes), reach = S.flowField(grid, map.start.x, map.start.z);
  assert.deepEqual([Object.keys(map.sites).join(''), map.hideouts.length >= 5], ['ABC', true]);
  for (const o of [map.start, map.coop, ...Object.values(map.sites), ...map.hideouts]) assert.ok(!grid[S.cellAt(o.x, o.z)] && S.distanceAt(reach, o.x, o.z) < 65535, `${o.x}, ${o.z}`);
  for (const b of k.boxes) assert.ok(b.hx > 0 && b.hz > 0 && b.top > 0 && Math.max(Math.abs(b.x), Math.abs(b.z)) <= S.ARENA);
  const open = reach.reduce((n, d) => n + (d < 65535), 0);
  assert.ok(open > 7000, `${open} of 10000 square metres to move in`);
});

test('each of the first waves brings something new, and Rotgut ends the run', () => {
  const seen = new Set(), fresh = (w) => S.waveEnemies(w).filter((t) => !seen.has(t) && seen.add(t));
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => fresh(w).join()), ['rotter', 'runner', 'spitter', 'stinker', 'boss', 'tank,crow', 'bucket', 'digger', 'broody', 'twin']);
  assert.ok(S.waveEnemies(S.LAST_WAVE).includes('rotgut'));
});

test('a king charges in a straight line: step aside, and a wall leaves him dizzy', () => {
  const run = (p, wall) => {
    const c = S.newCharge(), e = { x: 0, z: 0 }, log = [];
    let stopped = false, closest = 99;
    for (let i = 0; i < 60 * 12; i++) {
      S.tickCharge(c, e, c.state === 'aim' && c.left < 0.25 ? p.after : p.before, true, stopped, 1 / 60);
      if (c.state === 'run') { const x = e.x + (c.x * S.CHARGE.speed) / 60; stopped = x > wall; if (!stopped) e.x = x; e.z += (c.z * S.CHARGE.speed) / 60; }
      closest = Math.min(closest, Math.hypot(e.x - p.after.x, e.z - p.after.z));
      if (log.at(-1) !== c.state) log.push(c.state);
      if (c.state === 'rest' && log.length > 1) break;
    }
    return { log, closest };
  };
  const aside = { before: { x: 12, z: 0 }, after: { x: 12, z: 5 } };
  const open = run(aside, 99), blocked = run(aside, 15);
  assert.deepEqual(open.log, ['rest', 'aim', 'run', 'rest']);
  assert.ok(open.closest > 4, 'he runs past');
  assert.deepEqual(blocked.log, ['rest', 'aim', 'run', 'dizzy', 'rest']);
});

test('a crow sees over walls, and only crouching in corn hides you from it', () => {
  const env = { night: 0, corn: [{ x: 0, z: 0, hx: 3, hz: 3 }] }, crow = { x: 8, z: 0 };
  assert.deepEqual([S.crowSees(crow, player(), env), S.crowSees(crow, player({ crouched: true }), env), S.crowSees(crow, player({ x: 9, crouched: true }), env)], [true, false, true]);
  assert.ok(!S.crowSees({ x: 12, z: 0 }, player(), { ...env, night: 1 }) && S.crowSees({ x: 12, z: 0 }, player(), env), 'sees less far at night');
});

test('a slow computer gets less to draw', () => {
  assert.deepEqual([levelFor(3), levelFor(3, 4), levelFor(20), levelFor(80), levelFor(Infinity)], ['high', 'medium', 'medium', 'low', 'low']);
  const fast = () => 'high', slow = () => 'low';
  assert.deepEqual([choose('medium', 'low', fast), choose('auto', undefined, fast), choose('auto', below('high'), fast), choose('auto', 'medium', slow), choose('junk', 'junk', slow), below('low')], ['medium', 'high', 'medium', 'low', 'low', 'low'], 'your own choice wins, then what a fight has shown');
});

test('a chicken that has not noticed you is never told where you are', () => {
  const p = player({ x: 40, z: 40, crouched: true }), env = { ...yard(), rumor: { x: -30, z: -30 } };
  for (let run = 0; run < 20; run++) {
    const e = chicken({ x: -30, z: -30, search: 0 });
    for (let i = 0; i < 60 * 30; i++) { S.think(e, p, env, 1 / 60); e.x = e.goal.x; e.z = e.goal.z; }
    assert.ok(Math.hypot(e.goal.x + 30, e.goal.z + 30) < 19, 'roams around the rumour');
  }
});

test('plucking works from behind, on a chicken that has no idea', () => {
  const e = chicken({ rise: 0, dead: 0 }), behind = player({ z: -10 }), front = player({ z: -6 });
  assert.deepEqual([S.canPluck(e, behind), S.canPluck(e, front), S.canPluck({ ...e, hunt: true }, behind), S.canPluck(e, player({ z: -12 })), S.canPluck({ ...e, hunt: true, woozy: 1 }, front)], [true, false, false, false, true]);
});

test('supplies get dearer, guns do not, and a golden sack counts twice', () => {
  const [bomb, hush] = [S.GOODS[0], S.GUNS[1]];
  assert.deepEqual([S.priceOf(bomb, 1), S.priceOf(bomb, 11), S.priceOf(hush, 11)], [150, 330, 500]);
  assert.equal(S.refusal(bomb, { coins: 200, wave: 11, guns: [], bag: {} }), '130 coins short');
  assert.equal(S.preview(S.baseStats(), S.doubled(S.POWERUPS.find((p) => p.id === 'nest'))).to, '44');
});
