// The book of numbers: everything a run counts, for the stats page, the quests and the card at the end. Pure rules.
import { GUNS, ENEMIES } from './sim.js';

// `best` keeps the highest value instead of adding up.
export const COUNTS = {
  wave: { name: 'Waves cleared', best: true }, kills: { name: 'Chickens dropped' }, coins: { name: 'Coins earned' }, time: { name: 'Time in the yard' },
  heads: { name: 'Hits in the head' }, shots: { name: 'Shots' }, hits: { name: 'Shots that hit' }, sneaks: { name: 'Dropped unseen' }, plucks: { name: 'Plucked' },
  style: { name: 'Best style kill', best: true }, longest: { name: 'Longest kill', best: true }, dealt: { name: 'Damage dealt' }, taken: { name: 'Damage taken' },
  kings: { name: 'Kings beaten' }, crates: { name: 'Crates opened' }, chicks: { name: 'Chicks brought home' }, defused: { name: 'Bombs made safe' }, finds: { name: 'Gear found' }, boosts: { name: 'Boosts picked up' },
  metres: { name: 'Metres slid' }, corn: { name: 'Seconds in the corn' }, falls: { name: 'Beaten by your own bomb' },
  // Only quests ask for these.
  runs: { name: 'Runs' }, bought: {}, slides: {}, clean: {}, tight: {}, stealth: { best: true }, blastBest: { best: true }, plain: { best: true },
};
for (const g of GUNS) COUNTS['gun:' + g.id] = { name: g.name };
for (const id in ENEMIES) { COUNTS['got:' + id] = { name: ENEMIES[id].name }; COUNTS['by:' + id] = { name: ENEMIES[id].name }; }

export const readCounts = (raw) => Object.fromEntries(Object.keys(COUNTS).filter((k) => Number.isFinite(raw?.[k]) && raw[k] > 0).map((k) => [k, Math.min(1e9, Math.floor(raw[k]))]));

export const QUESTS = [
  { id: 'kills', hard: 0, text: 'Drop 15 chickens', key: 'kills', goal: 15 },
  { id: 'heads', hard: 0, text: 'Hit 5 in the head', key: 'heads', goal: 5 },
  { id: 'pluck', hard: 0, text: 'Pluck a chicken with E', key: 'plucks', goal: 1 },
  { id: 'three', hard: 0, text: 'Clear wave 3', key: 'wave', goal: 3 },
  { id: 'crate', hard: 0, text: 'Open a supply crate', key: 'crates', goal: 1 },
  { id: 'chick', hard: 0, text: 'Bring a lost chick home', key: 'chicks', goal: 1 },
  { id: 'buy', hard: 0, text: 'Buy something in the feed store', key: 'bought', goal: 1 },
  { id: 'slide', hard: 0, text: 'Drop one while you slide or dash', key: 'slides', goal: 1 },
  { id: 'ghost', hard: 1, text: 'Drop 4 unseen in one wave', key: 'stealth', goal: 4 },
  { id: 'tight', hard: 1, text: 'Defuse a bomb with under 10 seconds left', key: 'tight', goal: 1 },
  { id: 'king', hard: 1, text: 'Beat the Rooster King', key: 'got:boss', goal: 1 },
  { id: 'boom', hard: 1, text: 'Drop 3 with one egg bomb', key: 'blastBest', goal: 3 },
  { id: 'style', hard: 1, text: 'Make a kill worth 3 times the coins', key: 'style', goal: 30 },
  { id: 'clean', hard: 1, text: 'Clear a wave without a scratch, from wave 4 on', key: 'clean', goal: 1 },
  { id: 'plucks', hard: 1, text: 'Pluck 8 chickens', key: 'plucks', goal: 8 },
  { id: 'far', hard: 1, text: 'Drop one from 35 metres', key: 'longest', goal: 35 },
  { id: 'star', hard: 2, text: 'Make a kill worth 4 times the coins', key: 'style', goal: 40 },
  { id: 'ten', hard: 2, text: 'Clear wave 10', key: 'wave', goal: 10 },
  { id: 'rotgut', hard: 2, text: 'Beat Rotgut', key: 'got:rotgut', goal: 1 },
  { id: 'plain', hard: 2, text: 'Clear wave 7 without buying a gun', key: 'plain', goal: 7 },
  { id: 'ghosts', hard: 2, text: 'Drop 60 unseen', key: 'sneaks', goal: 60 },
  { id: 'spotless', hard: 2, text: 'Clear 5 waves without a scratch, from wave 4 on', key: 'clean', goal: 5 },
];
export const REWARD = [300, 800, 2000];
const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
export const questOf = (state) => QUEST[state.id];

// Keeps three quests going: easy ones first, never two of the same kind, and never one you just had.
export function refill(save, rand = Math.random) {
  while (save.quests.length < 3) {
    const most = save.done < 5 ? 0 : save.done < 15 ? 1 : 2, keys = save.quests.map((q) => QUEST[q.id].key), free = (q) => q.hard <= most && !keys.includes(q.key) && q.id !== save.lastQuest;
    const pool = QUESTS.filter((q) => free(q) && !save.beaten.includes(q.id)), from = pool.length ? pool : QUESTS.filter(free);
    const q = from[Math.floor(rand() * from.length)];
    save.quests.push({ id: q.id, from: COUNTS[q.key].best ? 0 : save.total[q.key] ?? 0, got: 0 });
  }
}
export function readQuests(raw) {
  const out = [];
  for (const q of Array.isArray(raw) ? raw : []) if (Object.hasOwn(QUEST, q?.id) && out.length < 3 && !out.some((o) => o.id === q.id) && q.from >= 0 && q.got >= 0) out.push({ id: q.id, from: Math.floor(q.from), got: Math.floor(q.got) });
  return out;
}

// Adds what a run has counted since the last time, and returns the quests that this finished. `banked` is what was added before.
export function bank(save, tally, banked) {
  for (const k in tally) {
    if (!COUNTS[k] || !tally[k]) continue;
    save.total[k] = Math.floor(COUNTS[k].best ? Math.max(save.total[k] ?? 0, tally[k]) : (save.total[k] ?? 0) + Math.floor(tally[k]) - Math.floor(banked[k] ?? 0));
    save.record[k] = Math.floor(Math.max(save.record[k] ?? 0, tally[k]));
  }
  save.last = readCounts(tally);
  Object.assign(banked, tally);
  for (const q of save.quests) { const { key } = QUEST[q.id]; q.got = COUNTS[key].best ? Math.max(q.got, Math.floor(tally[key] ?? 0)) : (save.total[key] ?? 0) - q.from; }
  const done = save.quests.filter((q) => q.got >= QUEST[q.id].goal).map((q) => QUEST[q.id]);
  for (const q of done) { save.coins += REWARD[q.hard]; save.done++; save.beaten.push(q.id); save.lastQuest = q.id; }
  save.quests = save.quests.filter((q) => !done.includes(QUEST[q.id]));
  if (QUESTS.every((q) => save.beaten.includes(q.id))) save.beaten = []; // all of them once: start over
  refill(save);
  return done;
}
