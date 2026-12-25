// Gear: random finds that you wear, keep in the warehouse, upgrade and sell. Pure rules, like sim.js.
export const ROOM = 24; // places in the warehouse, worn pieces included
export const MAX_LEVEL = 5;

const share = (key, sign = 1) => (s, v) => (s[key] *= 1 + sign * v), plus = (key) => (s, v) => (s[key] += v);
// What a piece can do. The three ranges are for finds from waves 1 to 5, 6 to 10, and later. A `whole` line is always +1.
export const LINES = {
  damage: { word: 'Spicy', text: 'damage', range: [[0.05, 0.08], [0.08, 0.12], [0.12, 0.18]], apply: share('damage') },
  rate: { word: 'Twitchy', text: 'fire rate', range: [[0.04, 0.07], [0.07, 0.1], [0.1, 0.14]], apply: share('fireRate') },
  crit: { word: 'Lucky', text: 'chance of double damage', range: [[0.02, 0.04], [0.04, 0.06], [0.06, 0.09]], apply: plus('crit') },
  pierce: { word: 'Pointy', text: 'chicken pierced', whole: true, apply: plus('pierce') },
  eggs: { word: 'Twin', text: 'egg per shot', whole: true, apply: plus('eggs') },
  mag: { word: 'Deep', text: 'magazine', range: [[0.1, 0.15], [0.15, 0.22], [0.22, 0.3]], apply: (s, v) => (s.mag = Math.round(s.mag * (1 + v))) },
  reload: { word: 'Buttered', text: 'faster reload', range: [[0.06, 0.09], [0.09, 0.13], [0.13, 0.18]], apply: share('reload', -1) },
  coins: { word: 'Greedy', text: 'coins', range: [[0.08, 0.12], [0.12, 0.18], [0.18, 0.25]], apply: share('coins') },
  magnet: { word: 'Sticky', text: 'pickup range', range: [[0.2, 0.3], [0.3, 0.45], [0.45, 0.6]], apply: share('magnet') },
  hp: { word: 'Fluffy', text: 'max health', flat: true, range: [[8, 12], [12, 18], [18, 26]], apply: (s, v) => (s.maxHp += Math.round(v)) },
  heal: { word: 'Hungry', text: 'health per kill', flat: true, range: [[0.4, 0.8], [0.8, 1.2], [1.2, 1.8]], apply: plus('lifesteal') },
  dash: { word: 'Springy', text: 'faster dash recharge', range: [[0.06, 0.09], [0.09, 0.13], [0.13, 0.18]], apply: share('dashEvery', -1) },
  speed: { word: 'Zippy', text: 'move speed', range: [[0.02, 0.03], [0.03, 0.05], [0.05, 0.07]], apply: share('speed') },
  jump: { word: 'Flappy', text: 'jump in mid-air', whole: true, apply: plus('jumps') },
};
export const SLOTS = {
  // `art` is two shapes on a 48 by 48 sheet: the thing itself, and its dark details.
  barrel: { name: 'Barrel', art: ['M3 19H29L43 11V37L29 29H3Z', 'M8 17H12V31H8ZM20 17H24V31H20ZM39 13.3L43 11V37L39 34.7Z'], kinds: [['Tin Spout', '#b9c6cf'], ['Copper Barrel', '#d27b3f'], ['Brass Cannon', '#ecb63c']], lines: ['damage', 'rate', 'crit', 'pierce', 'eggs'] },
  basket: { name: 'Basket', art: ['M5 21H11C11 1 37 1 37 21H43L38 40Q37 43 34 43H14Q11 43 10 40ZM15 21H33C33 7 15 7 15 21Z', 'M7 27H41L40.2 30H7.8ZM9 35H39L38.2 38H9.8Z'], kinds: [['Straw Basket', '#e0b45c'], ['Wire Basket', '#a9b6bf'], ['Picnic Hamper', '#c94f42']], lines: ['mag', 'reload', 'coins', 'magnet'] },
  coat: { name: 'Coat', art: ['M17 5L24 10L31 5L43 13L38 23L34 21V43H14V21L10 23L5 13Z', 'M23 11H25V43H23ZM16.5 29H21V35H16.5ZM27 29H31.5V35H27Z'], kinds: [['Feed Sack', '#d6bd8e'], ['Quilted Coat', '#6d92c9'], ['Barn Door', '#c23a2c']], lines: ['hp', 'heal', 'reload', 'dash', 'coins'] },
  boots: { name: 'Boots', art: ['M12 5H27V25L38 29Q43 31 43 38V43H12Z', 'M12 38H43V43H12ZM12 5H27V10H12Z'], kinds: [['Rubber Boots', '#6fa64e'], ['Garden Clogs', '#c98a49'], ['Steel Toes', '#a3afb8']], lines: ['speed', 'dash', 'magnet', 'hp', 'jump'] },
};
// Rarities, named like prizes at a county fair.
export const RIBBONS = [
  { name: 'Plain', color: '#efe6d2', lines: 1, cost: 0.5, worth: 30 },
  { name: 'Fresh', color: '#8fd14a', lines: 2, cost: 0.75, worth: 80 },
  { name: 'Prize', color: '#58aef0', lines: 3, cost: 1, worth: 200 },
  { name: 'Champion', color: '#ff9a2e', lines: 3, cost: 1.5, worth: 600 },
];
// What only a Champion can do.
export const TRICKS = {
  finale: { slot: 'barrel', name: 'Grand Finale', text: 'The last egg in the magazine deals triple damage' },
  rubber: { slot: 'barrel', name: 'Rubber Yolk', text: 'Eggs bounce once off walls and ground' },
  butter: { slot: 'basket', name: 'Butterfingers', text: 'Reloading an empty gun drops an egg bomb that cannot hurt you' },
  feeder: { slot: 'basket', name: 'Finders Feeders', text: 'Every coin you pick up puts 2 eggs back in the gun' },
  lives: { slot: 'coat', name: 'Nine Lives', text: 'Once a wave, a deadly hit leaves you 1 health' },
  nap: { slot: 'coat', name: 'Corn Nap', text: 'Crouching in tall plants heals 3 health a second' },
  slip: { slot: 'boots', name: 'Slip and Slaughter', text: 'A kill during a slide or dash gives a dash back' },
  double: { slot: 'boots', name: 'Stunt Double', text: 'A dash leaves a decoy that they run to' },
};
// Chances in percent for Plain, Fresh, Prize and Champion. The game prints them.
export const ODDS = { bird: [60, 30, 9, 1], leader: [40, 40, 17, 3], crate: [0, 60, 35, 5], king: [0, 0, 85, 15] };
export const SURE = 20; // so many finds without a Champion, and the last one is one

const pick = (list, rand) => list[Math.floor(rand() * list.length)];
// A new piece. `dry` counts the finds since the last Champion; each one makes the next a little likelier.
export function roll(source, wave, { items = [], dry = 0, likes, rand = Math.random } = {}) {
  const odds = [...ODDS[source]], sure = dry >= SURE - 1;
  odds[3] += dry * 0.5;
  let at = rand() * odds.reduce((a, b) => a + b), ribbon = 0;
  while (ribbon < 3 && (at -= odds[ribbon]) >= 0) ribbon++;
  if (sure) ribbon = 3;
  // The first finds fill the slots you have nothing for. Later, a map gives twice as much of what it likes.
  const slots = Object.keys(SLOTS), empty = slots.filter((s) => !items.some((p) => p.slot === s));
  const slot = pick(empty.length ? empty : [...slots, ...(likes ? [likes] : [])], rand), tier = wave > 10 ? 2 : wave > 5 ? 1 : 0;
  const pool = SLOTS[slot].lines.filter((id) => !LINES[id].whole || (ribbon > 1 && (id !== 'jump' || ribbon === 3))), lines = [];
  while (lines.length < RIBBONS[ribbon].lines) {
    const id = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    lines.push([id, source === 'king' ? 0.5 + rand() / 2 : rand()]); // a king drops the better half
    if (LINES[id].whole) for (let i = pool.length; i--; ) if (LINES[pool[i]].whole) pool.splice(i, 1);
  }
  const piece = { slot, ribbon, tier, lines, level: 0 };
  if (ribbon === 3) piece.trick = pick(Object.keys(TRICKS).filter((t) => TRICKS[t].slot === slot), rand);
  return piece;
}

export function valueOf(piece, [id, k]) {
  const line = LINES[id];
  if (line.whole) return 1;
  const [from, to] = line.range[piece.tier];
  return (from + (to - from) * k) * (1 + 0.08 * piece.level);
}
export const showLine = (piece, l) => `+${LINES[l[0]].whole ? 1 : LINES[l[0]].flat ? +valueOf(piece, l).toFixed(l[0] === 'hp' ? 0 : 1) : Math.round(valueOf(piece, l) * 1000) / 10 + '%'} ${LINES[l[0]].text}`;
// Named after its strongest line, or its trick.
export function nameOf(piece) {
  if (piece.trick) return TRICKS[piece.trick].name;
  const best = [...piece.lines].sort((a, b) => (LINES[b[0]].whole ? 2 : b[1]) - (LINES[a[0]].whole ? 2 : a[1]))[0];
  return `${LINES[best[0]].word} ${SLOTS[piece.slot].kinds[piece.tier][0]}`;
}
export function dress(stats, items) {
  for (const p of items) if (p.on) wear(stats, p);
  return stats;
}
export function wear(stats, piece) {
  for (const l of piece.lines) LINES[l[0]].apply(stats, valueOf(piece, l));
  if (piece.trick) stats.tricks[piece.trick] = true;
}

const STEPS = [400, 900, 1800, 3500, 7000];
export const upgradeCost = (p) => (p.level < MAX_LEVEL ? STEPS[p.level] * RIBBONS[p.ribbon].cost : Infinity);
export const sellPrice = (p) => RIBBONS[p.ribbon].worth * (p.tier + 1) + Math.round(STEPS.slice(0, p.level).reduce((a, b) => a + b, 0) * RIBBONS[p.ribbon].cost * 0.7);
const rank = (p) => p.ribbon * 100 + p.tier * 20 + p.level * 30 + p.lines.reduce((a, l) => a + l[1], 0);

// These change a save. Wearing and selling go by place in the list.
export function put(items, i) {
  for (const p of items) if (p.slot === items[i].slot && p !== items[i]) delete p.on;
  if (items[i].on) delete items[i].on; else items[i].on = true;
}
export function sell(save, i) {
  if (!save.items[i] || save.items[i].on || save.items[i].kept) return;
  save.coins += sellPrice(save.items[i]);
  save.items.splice(i, 1);
}
export function upgrade(save, i) {
  const p = save.items[i], cost = p ? upgradeCost(p) : Infinity;
  if (save.coins < cost) return;
  save.coins -= cost;
  p.level++;
}
// A find goes straight into the save. A full warehouse sells its worst piece, never one you wear or keep.
export function add(save, piece) {
  save.dry = piece.ribbon === 3 ? 0 : save.dry + 1;
  if (!save.items.some((p) => p.slot === piece.slot && p.on)) piece.on = true;
  save.items.push(piece);
  if (save.items.length <= ROOM) return null;
  const spare = save.items.filter((p) => !p.on && !p.kept).sort((a, b) => rank(a) - rank(b))[0] ?? piece;
  delete spare.on;
  save.coins += sellPrice(spare);
  save.items.splice(save.items.indexOf(spare), 1);
  return spare;
}

// From the browser, so anything can be in it. Whatever is not exactly a piece of gear is dropped.
export function readItems(raw) {
  const worn = new Set(), whole = (n, max) => (Number.isInteger(n) && n >= 0 && n <= max ? n : null), items = [];
  for (const p of Array.isArray(raw) ? raw.slice(0, ROOM) : []) {
    const slot = Object.hasOwn(SLOTS, p?.slot) && SLOTS[p.slot], ribbon = whole(p?.ribbon, 3), tier = whole(p?.tier, 2), level = whole(p?.level, MAX_LEVEL);
    if (!slot || ribbon === null || tier === null || level === null || !Array.isArray(p.lines) || p.lines.length !== RIBBONS[ribbon].lines) continue;
    const ids = p.lines.map((l) => l?.[0]), wholes = ids.filter((id) => LINES[id]?.whole).length;
    if (new Set(ids).size !== ids.length || !ids.every((id) => slot.lines.includes(id)) || wholes > (ribbon > 1 ? 1 : 0) || !p.lines.every((l) => l[1] >= 0 && l[1] <= 1)) continue;
    if (ribbon === 3 ? !(Object.hasOwn(TRICKS, p.trick) && TRICKS[p.trick].slot === p.slot) : p.trick !== undefined) continue;
    const piece = { slot: p.slot, ribbon, tier, lines: p.lines.map(([id, k]) => [id, +k]), level };
    if (ribbon === 3) piece.trick = p.trick;
    if (p.kept === true) piece.kept = true;
    if (p.on === true && !worn.has(p.slot)) { piece.on = true; worn.add(p.slot); }
    items.push(piece);
  }
  return items;
}
