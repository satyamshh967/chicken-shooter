import test from 'node:test';
import assert from 'node:assert/strict';
import { bank, refill, QUESTS, REWARD, questOf, COUNTS } from '../src/book.js';
import { readSave } from '../src/save.js';

test('a run adds to the totals once, however often it is written down', () => {
  const save = readSave(null), banked = {};
  save.quests = [];
  bank(save, { kills: 5, wave: 2 }, banked);
  bank(save, { kills: 9, wave: 3, time: 10.7 }, banked);
  bank(save, { kills: 9, wave: 3, time: 11.2 }, banked);
  assert.deepEqual([save.total.kills, save.total.wave, save.total.time, save.record.kills, save.last.kills], [9, 3, 11, 9, 9]);
  bank(save, { kills: 4, wave: 1 }, {});
  assert.deepEqual([save.total.kills, save.total.wave, save.record.kills, save.last.kills], [13, 3, 9, 4]);
});

test('quests pay once, count from the moment you got them, and are replaced', () => {
  const save = readSave(null);
  Object.assign(save, { total: { kills: 100 }, quests: [{ id: 'kills', from: 100, got: 0 }], coins: 0 });
  const banked = {};
  assert.deepEqual(bank(save, { kills: 14 }, banked), []);
  assert.equal(save.quests.find((q) => q.id === 'kills').got, 14);
  const done = bank(save, { kills: 15 }, banked);
  assert.ok(done.some((q) => q.id === 'kills'));
  assert.equal(save.coins, done.length * REWARD[0]);
  assert.ok(save.quests.length === 3 && !save.quests.some((q) => q.id === 'kills'));
});

test('there are always three different quests, easy ones first', () => {
  const save = readSave(null);
  assert.ok(save.quests.every((q) => questOf(q).hard === 0));
  for (let i = 0; i < 300; i++) {
    const q = questOf(save.quests[i % 3]);
    save.quests.splice(i % 3, 1); save.done++; save.beaten.push(q.id); save.lastQuest = q.id;
    if (QUESTS.every((o) => save.beaten.includes(o.id))) save.beaten = [];
    refill(save);
    assert.equal(new Set(save.quests.map((o) => questOf(o).key)).size, 3);
  }
  assert.ok(QUESTS.every((q) => COUNTS[q.key]), 'every quest asks for something that is counted');
});

test('damaged numbers and quests in a save are dropped', () => {
  const save = readSave(JSON.stringify({ total: { kills: 'x', heads: -4, plucks: 3.9, junk: 5 }, quests: [{ id: 'toString', from: 0, got: 0 }, { id: 'pluck', from: 'a', got: 0 }, { id: 'heads', from: 1, got: 2 }], beaten: ['nope', 'kills'], done: 'x' }));
  assert.deepEqual([save.total, save.quests[0], save.quests.length, save.beaten, save.done], [{ plucks: 3 }, { id: 'heads', from: 1, got: 2 }, 3, ['kills'], 0]);
});
