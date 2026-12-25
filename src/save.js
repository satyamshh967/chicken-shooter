// Saved progress comes from the browser, so it can be missing, damaged or edited: never trust its numbers.
import { NESTS, NEST_SLOTS, GUNS, eggsLeft } from './sim.js';
import { readItems, SURE } from './loot.js';
import { MAPS, isOpen } from './maps/index.js';
import { readCounts, readQuests, refill, QUESTS } from './book.js';

export function readSave(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { /* damaged: start fresh */ }
  const whole = (n, max = 1e9) => Math.min(max, Math.max(0, Math.floor(n) || 0)), list = (x) => (Array.isArray(x) ? x : []);
  const save = { xp: whole(raw?.xp), best: whole(raw?.best), wins: whole(raw?.wins), ranks: {} };
  for (const n of NESTS) save.ranks[n.id] = whole(raw?.ranks?.[n.id], Math.min(NEST_SLOTS, eggsLeft(save)));
  save.waves = Object.fromEntries(MAPS.map((m) => [m.id, whole(raw?.waves?.[m.id])])); // the best wave on each map
  save.map = MAPS.find((m) => m.id === raw?.map && isOpen(m, save))?.id ?? MAPS[0].id;
  save.coins = whole(raw?.coins);
  save.items = readItems(raw?.items);
  save.dry = whole(raw?.dry, SURE - 1);
  save.guns = GUNS.filter((g) => !g.cost || list(raw?.guns).includes(g.id)).map((g) => g.id);
  save.gun = save.guns.includes(raw?.gun) ? raw.gun : 'blaster';
  for (const k of ['total', 'record', 'last']) save[k] = readCounts(raw?.[k]);
  save.done = whole(raw?.done);
  save.beaten = QUESTS.filter((q) => list(raw?.beaten).includes(q.id)).map((q) => q.id);
  save.lastQuest = QUESTS.some((q) => q.id === raw?.lastQuest) ? raw.lastQuest : null;
  save.quests = readQuests(raw?.quests);
  refill(save);
  return save;
}
