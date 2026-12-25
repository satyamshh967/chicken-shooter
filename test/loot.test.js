import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/loot.js';
import { baseStats } from '../src/sim.js';
import { readSave } from '../src/save.js';

// The same "random" numbers every time.
const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('finds follow the printed odds, and the twentieth without a Champion is one', () => {
  const rand = dice(7), n = 40000, got = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) got[L.roll('bird', 1, { rand }).ribbon]++;
  L.ODDS.bird.forEach((p, i) => assert.ok(Math.abs((got[i] / n) * 100 - p) < 1, `${got[i]} of ${n}`));
  assert.equal(L.roll('bird', 1, { rand, dry: L.SURE - 1 }).ribbon, 3);
});

test('every roll is a valid piece that survives saving, and says what it does', () => {
  const rand = dice(3);
  for (let i = 0; i < 3000; i++) {
    const p = L.roll(['bird', 'crate', 'king', 'leader'][i % 4], (i % 15) + 1, { rand, dry: i % 20 });
    assert.deepEqual(L.readItems(JSON.parse(JSON.stringify([p]))), [p]);
    assert.ok(L.nameOf(p) && p.lines.every((l) => !/NaN|undefined/.test(L.showLine(p, l))));
  }
});

test('the first four finds fill the four slots', () => {
  const save = { items: [], coins: 0, dry: 0 }, rand = dice(11);
  for (let i = 0; i < 4; i++) L.add(save, L.roll('bird', 1, { items: save.items, rand }));
  assert.equal(new Set(save.items.map((p) => p.slot)).size, 4);
  assert.ok(save.items.every((p) => p.on));
});

test('worn gear counts, upgrades make it stronger and cost coins, and selling gives some back', () => {
  const coat = { slot: 'coat', ribbon: 1, tier: 0, lines: [['hp', 0], ['coins', 1]], level: 0, on: true }, save = { items: [coat], coins: 700, dry: 0 };
  assert.equal(L.dress(baseStats(), save.items).maxHp, 108);
  L.upgrade(save, 0); // 400 at three quarters
  assert.deepEqual([save.coins, coat.level, L.dress(baseStats(), save.items).maxHp], [400, 1, 109]);
  L.upgrade(save, 0);
  assert.equal(coat.level, 1, 'too dear');
  L.sell(save, 0);
  assert.equal(save.items.length, 1, 'worn pieces are not sold');
  L.put(save.items, 0);
  L.sell(save, 0);
  assert.deepEqual([save.items.length, save.coins], [0, 400 + 80 + 210]);
});

test('only one piece a slot is worn', () => {
  const boots = () => ({ slot: 'boots', ribbon: 0, tier: 0, lines: [['speed', 0.5]], level: 0 }), items = [boots(), boots()];
  L.put(items, 0); L.put(items, 1);
  assert.deepEqual(items.map((p) => !!p.on), [false, true]);
});

test('a full warehouse sells the worst piece, but nothing worn or kept', () => {
  const piece = (ribbon, more) => ({ ...L.roll('bird', 1, { rand: dice(5) }), slot: 'boots', ribbon, lines: [['speed', 0.5]], level: 0, ...more });
  const save = { items: [piece(0, { on: true }), piece(0, { kept: true }), ...Array.from({ length: L.ROOM - 2 }, () => piece(1))], coins: 0, dry: 0 };
  const sold = L.add(save, piece(2));
  assert.deepEqual([sold.ribbon, save.items.length, save.coins, !!save.items[0].on, !!save.items[1].kept], [1, L.ROOM, 80, true, true]);
});

test('a damaged or edited save cannot smuggle in gear', () => {
  const good = { slot: 'barrel', ribbon: 0, tier: 0, lines: [['damage', 0.5]], level: 0 };
  const bad = [null, 7, {}, { ...good, slot: 'constructor' }, { ...good, ribbon: 9 }, { ...good, level: 99 }, { ...good, lines: [['damage', 50]] }, { ...good, lines: [['hp', 0.5]] }, { ...good, lines: [['eggs', 0.5]] },
    { ...good, ribbon: 1, lines: [['damage', 0.5], ['damage', 0.5]] }, { ...good, trick: 'finale' }, { ...good, ribbon: 3, lines: [['damage', 1], ['rate', 1], ['crit', 1]], trick: 'nap' }];
  assert.deepEqual(L.readItems([...bad, good]), [good]);
  assert.deepEqual(L.readItems('no'), []);
  const save = readSave(JSON.stringify({ coins: -5, dry: 900, items: [good], gun: 'hush', guns: ['hush', 'cannon'] }));
  assert.deepEqual([save.coins, save.dry, save.items.length, save.gun, save.guns], [0, L.SURE - 1, 1, 'hush', ['blaster', 'hush']]);
  assert.equal(readSave('{"gun":"layer"}').gun, 'blaster', 'a gun you do not own');
});
