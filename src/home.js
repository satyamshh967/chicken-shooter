// The farm between runs: quests, warehouse, nest boxes, records, settings. One signpost, one panel at a time.
import * as sim from './sim.js';
import * as loot from './loot.js';
import * as book from './book.js';
import { MAPS, isOpen } from './maps/index.js';

const $ = (id) => document.getElementById(id);
export const money = (n) => Math.floor(n).toLocaleString('en');
const clock = (s) => (s < 3600 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`);
const HOW = { time: clock, corn: clock, style: (v) => `x${(v / 10).toFixed(1)}`, longest: (v) => `${money(v)} m`, metres: (v) => `${money(v)} m` };
export const count = (key, v) => (HOW[key] ?? money)(v);
const SWAP = 100; // coins for another quest

export function picture({ slot, tier }) {
  const { art, kinds } = loot.SLOTS[slot];
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="${kinds[tier][1]}" d="${art[0]}"/><path fill="#0007" d="${art[1]}"/></svg>`;
}
// The ribbon is a colour and one to four dots, so nobody needs to tell the colours apart.
export const tile = (p) => `${picture(p)}<i class="ribbon" style="--c:${loot.RIBBONS[p.ribbon].color}">${'<b></b>'.repeat(p.ribbon + 1)}</i>${p.level ? `<small>+${p.level}</small>` : ''}`;
export const title = (p) => `${loot.nameOf(p)}, ${loot.RIBBONS[p.ribbon].name}`;
const lines = (p) => `<ul>${p.lines.map((l) => `<li>${loot.showLine(p, l)}</li>`).join('')}${p.trick ? `<li><b>${loot.TRICKS[p.trick].text}</b></li>` : ''}</ul>`;

export function makeHome({ read, change, portraits, sfx, cheer, travel }) {
  let open = 'quests', chosen = null, news = 0, sure = false;
  const signs = [...document.querySelectorAll('#post button')];
  for (const s of signs) s.onclick = () => { sfx.pick(); show(s.value); };
  // Any press inside a panel: every button there says what it does in data-do.
  const deeds = {
    travel(id) {
      if (!isOpen(MAPS.find((m) => m.id === id), read())) return sfx.empty();
      change((s) => { s.map = id; });
      sfx.swap();
      travel();
    },
    pick: (i) => { chosen = +i; },
    wear: () => { change((s) => loot.put(s.items, chosen)); sfx.swap(); },
    keep: () => change((s) => { const p = s.items[chosen]; if (p.kept) delete p.kept; else p.kept = true; }),
    upgrade() {
      const before = read().items[chosen].level;
      change((s) => loot.upgrade(s, chosen));
      if (read().items[chosen].level > before) { sfx.buy(); cheer(); } else sfx.empty();
    },
    sell() {
      if (read().items[chosen].ribbon > 1 && !sure) return (sure = true); // better pieces ask once more
      change((s) => loot.sell(s, chosen));
      chosen = null;
      sfx.buy();
    },
    gun(id) {
      const g = sim.GUNS.find((o) => o.id === id), save = read();
      if (!save.guns.includes(id) && save.coins < g.home) return sfx.empty();
      change((s) => { if (!s.guns.includes(id)) { s.coins -= g.home; s.guns.push(id); } s.gun = id; });
      sfx.swap();
    },
    swap(i) {
      if (read().coins < SWAP) return sfx.empty();
      change((s) => { s.coins -= SWAP; s.lastQuest = s.quests.splice(+i, 1)[0].id; book.refill(s); });
      sfx.buy();
    },
    place(i, box) {
      const nest = sim.NESTS[i], save = read();
      if (!sim.eggsLeft(save) || save.ranks[nest.id] >= sim.NEST_SLOTS) return;
      change((s) => s.ranks[nest.id]++);
      sfx.pick();
      cheer();
    },
  };
  $('panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const { do: deed, id } = b.dataset;
    if (deed !== 'sell') sure = false;
    deeds[deed](id);
    draw();
    // The panel was drawn anew: put the keyboard back where it was.
    ($('panel').querySelector(`[data-do="${deed}"]${id === undefined ? '' : `[data-id="${id}"]`}`) ?? $('panel').querySelector('.tile'))?.focus({ preventScroll: true });
  });

  const views = {
    maps(save) {
      $('places').innerHTML = MAPS.map((m) => {
        const open = isOpen(m, save), best = save.waves[m.id];
        return `<button class="place" data-do="travel" data-id="${m.id}" aria-pressed="${save.map === m.id}" aria-disabled="${!open}"><img src="maps/${m.id}.webp" alt=""><h3>${m.name}</h3><p>${m.text}</p>
          <span class="tag">${!open ? (m.wins ? 'Beat Rotgut to open it' : `Reach wave ${m.best} to open it`) : best ? `Best wave: ${best}` : 'Not cleared a wave here yet'}</span></button>`;
      }).join('');
    },
    quests(save) {
      $('notes').innerHTML = save.quests.map((state, i) => {
        const q = book.questOf(state);
        return `<article class="note"><h3>${q.text}</h3><div class="bar"><b class="xp" style="transform:scaleX(${Math.min(1, state.got / q.goal)})"></b></div>
          <p>${count(q.key, state.got)} of ${count(q.key, q.goal)}</p><span class="tag">${money(book.REWARD[q.hard])} coins</span>
          <button class="plain" data-do="swap" data-id="${i}" aria-disabled="${save.coins < SWAP}">Swap for ${SWAP} coins</button></article>`;
      }).join('');
      const more = loot.SURE - save.dry;
      $('promise').textContent = more === 1 ? 'Your next find is Champion gear for certain.' : `Champion gear is certain within your next ${more} finds.`;
    },
    warehouse(save) {
      const worn = (slot) => save.items.findIndex((p) => p.slot === slot && p.on), stored = save.items.map((p, i) => [p, i]).filter(([p]) => !p.on).sort(([a], [b]) => b.ribbon - a.ribbon || b.tier - a.tier);
      if (!save.items[chosen]) chosen = save.items.length ? save.items.findIndex((p) => p.on) : null;
      if (chosen === -1) chosen = 0;
      const button = (p, i, more = '') => `<button class="tile" data-do="pick" data-id="${i}" aria-pressed="${i === chosen}" aria-label="${title(p)}" title="${title(p)}">${tile(p)}${p.kept ? '<em>kept</em>' : ''}${more}</button>`;
      $('guns').innerHTML = sim.GUNS.map((g) => {
        const mine = save.guns.includes(g.id);
        return `<button class="good" data-do="gun" data-id="${g.id}" aria-pressed="${save.gun === g.id}" aria-disabled="${!mine && save.coins < g.home}" title="${g.text}"><img src="${portraits[g.id]}" alt=""><h3>${g.name}</h3><span class="tag">${save.gun === g.id ? 'You start with it' : mine ? 'Start with it' : `${money(g.home)} coins`}</span></button>`;
      }).join('');
      $('worn').innerHTML = Object.keys(loot.SLOTS).map((slot) => {
        const i = worn(slot), name = `<span>${loot.SLOTS[slot].name}</span>`;
        return i < 0 ? `<div class="tile none">${name}</div>` : button(save.items[i], i, name);
      }).join('');
      $('stock').textContent = `${save.items.length} of ${loot.ROOM} places taken`;
      $('racks').innerHTML = stored.map(([p, i]) => button(p, i)).join('') + '<div class="tile none"></div>'.repeat(Math.max(0, 14 - stored.length));
      const p = save.items[chosen], cost = p && loot.upgradeCost(p), other = p && !p.on && save.items[worn(p.slot)];
      $('ticket').innerHTML = !p ? '<p>No gear yet. Chickens drop some now and then, supply crates always hold a piece, and kings carry the best.</p>' : `
        <div class="about"><h3>${loot.nameOf(p)}</h3><p>${loot.RIBBONS[p.ribbon].name} ${loot.SLOTS[p.slot].name.toLowerCase()}, level ${p.level} of ${loot.MAX_LEVEL}</p>${lines(p)}</div>
        ${other ? `<div class="about"><h3>You wear</h3><p>${title(other)}, level ${other.level}</p>${lines(other)}</div>` : ''}
        <div class="deeds"><button data-do="wear">${p.on ? 'Take off' : 'Wear'}</button>
        <button data-do="upgrade" aria-disabled="${save.coins < cost}" title="Makes every number on it 8% stronger">${cost === Infinity ? 'Fully upgraded' : `Upgrade, ${money(cost)} coins`}</button>
        <button data-do="keep" title="A kept piece is never sold">${p.kept ? 'Stop keeping' : 'Keep'}</button>
        ${p.on || p.kept ? '' : `<button data-do="sell">${sure ? 'Really sell?' : `Sell, ${money(loot.sellPrice(p))} coins`}</button>`}</div>`;
    },
    nests(save) {
      const spare = sim.eggsLeft(save), stats = sim.baseStats(), full = sim.NESTS.every((n) => save.ranks[n.id] === sim.NEST_SLOTS);
      for (const n of sim.NESTS) for (let i = 0; i < save.ranks[n.id]; i++) n.apply(stats);
      $('eggsLeft').textContent = full ? 'Every nest is full. Nothing left to upgrade.' : spare ? `You have ${spare} golden egg${spare === 1 ? '' : 's'}. Pick a nest to place one.` : 'Each level earns a golden egg. Place it in a nest for a permanent upgrade.';
      $('boxes').innerHTML = sim.NESTS.map((n, i) => {
        const rank = save.ranks[n.id], done = rank === sim.NEST_SLOTS, now = sim.preview(stats, n);
        return `<button class="nest" data-do="place" data-id="${i}" aria-disabled="${done || !spare}"><h3>${n.name}</h3><p>${now.label}<br>${done ? `<b>${now.from}</b>, full` : `<s>${now.from}</s> <b>${now.to}</b>`}</p>
          <span class="eggs" role="img" aria-label="${rank} of ${sim.NEST_SLOTS} eggs placed">${Array.from({ length: sim.NEST_SLOTS }, (_, k) => `<i class="${k < rank ? 'laid' : k === rank && spare ? 'next' : ''}"></i>`).join('')}</span></button>`;
      }).join('');
    },
    records(save) {
      const rows = Object.keys(book.COUNTS).filter((k) => book.COUNTS[k].name && !k.includes(':') && k !== 'shots' && k !== 'hits' && save.total[k]);
      const cells = (k) => [save.last, save.record, save.total].map((from, i) => `<td>${from[k] && !(i === 1 && k === 'runs') ? count(k, from[k]) : '<span>none</span>'}</td>`).join('');
      const aim = [save.last, null, save.total].map((from) => `<td>${from?.shots ? `${Math.round((100 * (from.hits ?? 0)) / from.shots)}%` : '<span>none</span>'}</td>`).join('');
      $('ledger').innerHTML = !rows.length ? '<caption>The pages are still empty. Your first run fills them.</caption>' : `<thead><tr><th></th><th scope="col">Last run</th><th scope="col">Best run</th><th scope="col">All runs</th></tr></thead><tbody>${rows.map((k) => `<tr><th scope="row">${book.COUNTS[k].name}</th>${cells(k)}</tr>${k === 'heads' ? `<tr><th scope="row">Shots that hit</th>${aim}</tr>` : ''}`).join('')}
        ${sim.GUNS.filter((g) => save.total['gun:' + g.id]).map((g) => `<tr><th scope="row">Dropped with the ${g.name}</th>${cells('gun:' + g.id)}</tr>`).join('')}</tbody>`;
      $('mobs').innerHTML = Object.entries(sim.ENEMIES).map(([id, e]) => {
        const got = save.total['got:' + id] ?? 0, by = save.total['by:' + id] ?? 0;
        return `<figure class="${got ? '' : 'unknown'}"><img src="${portraits[id]}" alt=""><figcaption><b>${got ? e.name : 'Not dropped yet'}</b>${got ? `You got ${money(got)}` : ''}${by ? `${got ? '. ' : ''}It got you ${by === 1 ? 'once' : `${money(by)} times`}` : ''}</figcaption></figure>`;
      }).join('');
    },
    settings() {},
  };
  function draw() {
    const save = read(), badge = { maps: MAPS.filter((m) => m !== MAPS[0] && isOpen(m, save) && !save.waves[m.id]).length, nests: sim.eggsLeft(save), warehouse: news };
    $('wallet').textContent = `${money(save.coins)} coins`;
    for (const s of signs) {
      s.toggleAttribute('aria-current', s.value === open);
      s.querySelector('i').textContent = badge[s.value] || '';
    }
    for (const id in views) $(id).hidden = id !== open;
    views[open](save);
  }
  function show(id) {
    open = id;
    if (id === 'warehouse') news = 0;
    sure = false;
    draw();
    $('panel').scrollTop = 0;
  }
  const odds = { bird: 'Any chicken', crate: 'A supply crate', leader: 'A flock leader', king: 'A king' };
  $('odds').innerHTML = `<thead><tr><th></th>${loot.RIBBONS.map((r) => `<th scope="col">${r.name}</th>`).join('')}</tr></thead><tbody>${Object.keys(odds).map((k) => `<tr><th scope="row">${odds[k]}</th>${loot.ODDS[k].map((p) => `<td>${p}%</td>`).join('')}</tr>`).join('')}</tbody>`;
  // `finds`: how many pieces the last run brought home.
  return { draw, show, bring(finds) { news += finds; if (finds) chosen = read().items.length - 1; } };
}

// The card after a run: what got you, how close it was, and what you take home.
export function endCard({ save, tally, before, found, coins, killer, left, king, wave }) {
  const by = sim.ENEMIES[killer]?.name, close = king ? `The ${king.name} had ${Math.max(1, Math.round((100 * king.hp) / king.maxHp))}% of its health left.` : left && left <= 6 ? `Only ${left} ${left === 1 ? 'was' : 'were'} left.` : '';
  const goal = [...save.quests].sort((a, b) => b.got / book.questOf(b).goal - a.got / book.questOf(a).goal)[0], q = book.questOf(goal);
  $('result').textContent = `${by ? `A ${by} got you` : killer === 'bomb' ? 'Your own egg bomb got you' : 'The stink got you'} in wave ${wave}. ${close}`;
  $('tally').innerHTML = ['wave', 'kills', 'time', 'heads', 'style', 'coins'].map((k) => {
    const now = Math.floor(tally[k] ?? 0), record = before[k] && now > before[k];
    return `<div class="${record ? 'record' : ''}"><dt>${book.COUNTS[k].name}</dt><dd>${count(k, now)}</dd><small>${record ? 'New record' : before[k] ? `Best ${count(k, before[k])}` : 'First time'}</small></div>`;
  }).join('');
  $('haul').innerHTML = `<h3>${money(coins)} coins come home with you</h3>${found.length ? `<div class="row">${found.slice(-8).map((p) => `<div class="tile" title="${title(p)}">${tile(p)}</div>`).join('')}</div><p>${found.length === 1 ? title(found[0]) : `${found.length} pieces of gear for the warehouse`}</p>` : ''}<p>Closest quest: ${q.text}, ${count(q.key, goal.got)} of ${count(q.key, q.goal)}</p>`;
}
