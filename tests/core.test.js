const test = require('node:test');
const assert = require('node:assert');
const C = require('../core.js');

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const fresh = (rng = () => 0) => { const s = C.defaults(); C.newGame(s, rng); return s; };
const T0 = 1_000_000;

const grown = (...ids) => Object.fromEntries(ids.map(i => [i, { s: 'grown' }]));
const all = () => grown(...Array.from({ length: 35 }, (_, i) => i + 1));

test('the board is 7 x 7 with 35 creatures, opening at 14 squares in the bottom two rows', () => {
  assert.equal(C.SIZE, 7); assert.equal(C.CELLS, 49); assert.equal(C.LEVELS, 35); assert.equal(C.START_OPEN, 14);
  const s = fresh();
  assert.equal(C.openCount(s), 14);
  assert.ok(C.isOpen(s, 48) && C.isOpen(s, 35) && !C.isOpen(s, 34));
  assert.deepEqual(C.OPEN_ORDER.slice(0, 3), [45, 44, 46]);   // the middle of the bottom row first
  s.hab[1] = { s: 'grown' }; s.maxLevel = 5;
  assert.equal(C.openCount(s), 14);                            // habitats don't open squares
  s.maxLevel = 6;
  assert.equal(C.openCount(s), 21);                            // creature 6 opens the whole fifth row
  assert.ok(C.isOpen(s, 28) && C.isOpen(s, 34) && !C.isOpen(s, 27));
  s.maxLevel = 29; assert.equal(C.openCount(s), 42);
});

test('reaching creature 30 opens all 49 squares, each order index exactly once', () => {
  const s = fresh(); s.maxLevel = 30;
  assert.equal(C.openCount(s), 49);
  assert.deepEqual([...C.OPEN_ORDER].sort((a, b) => a - b), Array.from({ length: 49 }, (_, i) => i));
  for (let i = 0; i < 49; i++) assert.ok(C.isOpen(s, i));
});

test('placing on an empty open square works, closed or taken squares are refused', () => {
  const s = fresh();
  s.next = 1;
  assert.equal(C.play(s, 0, () => 0).reason, 'closed');
  assert.equal(C.play(s, 40, () => 0).ok, true);
  assert.equal(s.board[40], 1);
  s.next = 1;
  assert.equal(C.play(s, 40, () => 0).reason, 'taken');
});

test('three touching merge into the next creature on the placed square', () => {
  const s = fresh();
  s.board[43] = 1; s.board[44] = 1; s.next = 1;
  const r = C.play(s, 45, () => 0);
  assert.equal(s.board[45], 2);
  assert.equal(s.board[43] + s.board[44], 0);
  assert.equal(r.events.find(e => e.type === 'merge').n, 3);
  assert.ok(r.events.some(e => e.type === 'era' && e.level === 2));
  assert.equal(s.maxLevel, 2);
});

test('two touching do not merge, diagonals do not count', () => {
  const s = fresh();
  s.board[43] = 1; s.board[38] = 1; s.next = 1; // 38 is diagonal to 44
  C.play(s, 44, () => 0);
  assert.equal(s.board[44], 1);
  assert.equal(s.board[43], 1);
});

test('chains: the tutorial board merges twice, and a combo of two gives no DNA', () => {
  const s = C.defaults(); C.newGame(s, () => 0, { tutorial: true });
  const r = C.play(s, 45, () => 0);
  assert.equal(s.board[45], 3);
  assert.equal(r.events.filter(e => e.type === 'merge').length, 2);
  assert.ok(r.events.some(e => e.type === 'combo' && e.chain === 2));
  assert.equal(s.maxLevel, 3);
  assert.equal(s.res.dna, 0);
  assert.equal(s.pocket, null);
});

test('a bigger group still makes only one next creature', () => {
  const s = fresh();
  [43, 44, 46, 38].forEach(i => { s.board[i] = 1; });
  s.next = 1;
  const r = C.play(s, 45, () => 0);
  assert.equal(s.board[45], 2);
  assert.equal(r.events[1].n, 5);
});

test('score formula: placing gives the level, merges (size + 2) x level x 6 x chain', () => {
  const s = fresh();
  s.board[43] = 1; s.board[44] = 1; s.next = 1;
  C.play(s, 45, () => 0);
  assert.equal(s.score, 1 + (3 + 2) * 1 * 6);
});

test('the pocket stores, then swaps; specials survive it', () => {
  const s = fresh(); s.next = 3;
  const rng = () => 0;
  C.pocket(s, rng);
  assert.equal(s.pocket, 3);
  assert.equal(s.next, 1);
  s.next = 5;
  C.pocket(s, rng);
  assert.equal(s.pocket, 5); assert.equal(s.next, 3);
  s.pocket = 'meteor'; C.pocket(s, rng);
  assert.equal(s.next, 'meteor');
});

test('meteor clears one square and refuses an empty one', () => {
  const s = fresh();
  s.board[40] = 4; s.next = 'meteor';
  assert.equal(C.play(s, 41, () => 0).reason, 'target');
  assert.equal(s.next, 'meteor');
  C.play(s, 40, () => 0);
  assert.equal(s.board[40], 0);
  assert.equal(typeof s.next, 'number');
});

test('mutation turns a creature into the next one, can merge, refuses the last level', () => {
  const s = fresh();
  s.board[42] = 1; s.board[43] = 2; s.board[44] = 2; s.next = 'mutation';
  C.play(s, 42, () => 0);
  assert.equal(s.board[42], 3); // the mutated 1 became a 2 and joined the two 2s
  assert.equal(s.board[43], 0);
  s.board[45] = 35; s.next = 'mutation';
  assert.equal(C.play(s, 45, () => 0).reason, 'target');
});

// 14 open squares filled with alternating 1s and 2s so nothing merges, one left empty
const nearlyFull = () => {
  const s = fresh();
  const open = C.OPEN_ORDER.slice(0, 14);
  open.forEach(i => { s.board[i] = ((Math.floor(i / 7) + i) % 2) + 1; });
  s.board[open[0]] = 0; s.next = 3;
  return { s, last: open[0] };
};

test('game over: the score becomes food, a new best beating an old one gives DNA', () => {
  const { s, last } = nearlyFull();
  s.score = 260; s.best = 100;
  const r = C.play(s, last, () => 0);
  assert.ok(s.over);
  const o = r.events.find(e => e.type === 'over');
  assert.equal(o.last.newBest, true);
  assert.equal(s.best, s.score);
  assert.equal(o.last.food, Math.floor(s.score / C.FOOD_DIV));
  assert.equal(s.res.food, o.last.food);
  assert.equal(o.last.dna, C.BEST_DNA); assert.equal(s.res.dna, C.BEST_DNA);
  assert.equal(C.play(s, 40, () => 0).reason, 'over');
});

test('game over: a first game, or a lower score, gives no best-score DNA', () => {
  let { s, last } = nearlyFull();
  s.score = 260; s.best = 0;
  C.play(s, last, () => 0);
  assert.equal(s.res.dna, 0); assert.equal(s.last.newBest, true);
  ({ s, last } = nearlyFull());
  s.score = 10; s.best = 5000;
  C.play(s, last, () => 0);
  assert.equal(s.res.dna, 0); assert.equal(s.last.newBest, false); assert.equal(s.best, 5000);
});

test('food from a score follows the formula and the food perk', () => {
  assert.equal(C.foodFor(1000, 0), 100);
  assert.equal(C.foodFor(1000, 30), 130);
  assert.equal(C.foodFor(9, 30), 0);
  const s = fresh(); s.hab = grown(2, 7);                  // two food habitats: +10%
  assert.equal(C.perks(s).food, 10);
  s.board.fill(0); const open = C.OPEN_ORDER.slice(0, C.openCount(s));
  open.forEach(i => { s.board[i] = ((Math.floor(i / 7) + i) % 2) + 1; });
  const hole = open[0]; s.board[hole] = 0; s.next = 3; s.score = 1000; s.best = 99999;
  C.play(s, hole, () => 0);
  assert.equal(s.last.food, C.foodFor(s.score, 10));
});

test('a full board is not over while a usable special waits in the pocket', () => {
  const s = fresh();
  C.OPEN_ORDER.slice(0, 14).forEach(i => { s.board[i] = ((Math.floor(i / 7) + i) % 2) + 1; });
  s.board[42] = 0; s.next = 3; s.pocket = 'meteor';
  C.play(s, 42, () => 0.99); // fills the board; next becomes a creature again
  assert.equal(s.over, false);
  C.pocket(s, () => 0);
  assert.equal(s.next, 'meteor');
  C.play(s, 43, () => 0);
  assert.equal(s.over, false);
});

test('next piece draw: only 1s at first, specials need creatures and six placements', () => {
  const s = fresh();
  for (let i = 0; i < 20; i++) assert.equal(C.draw(s, Math.random), 1);
  s.placed = 10; s.board[40] = 3;
  assert.equal(C.draw(s, seq(0.01)), 'meteor');
  assert.equal(C.draw(s, seq(0.07, 0)), 'mutation');
  assert.equal(C.draw(s, seq(0.095, 0)), 1);                 // 9.5 in a hundred: no mutation without the perk
  s.hab = grown(4, 9);                                       // two mutation habitats: +1%
  assert.equal(C.draw(s, seq(0.095, 0)), 'mutation');
  s.hab = {};
  s.board.fill(0);
  assert.equal(C.draw(s, seq(0.01, 0)), 1);
  s.maxLevel = 20;
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(C.draw(s, Math.random));
  const lv = [...seen].filter(Number.isInteger);
  assert.ok(Math.min(...lv) >= 11 && Math.max(...lv) <= 17);
});

test('era board names follow the best creature', () => {
  const names = [1, 4, 5, 11, 12, 15, 16, 21, 22, 28, 29, 30, 31, 35].map(C.eraBoard);
  assert.deepEqual(names, ['deep-sea', 'deep-sea', 'reef', 'reef', 'shore', 'shore', 'jungle', 'jungle', 'savanna', 'savanna', 'town', 'town', 'space', 'space']);
});

test('habitats: grow costs, takes time, DNA finishes at once', () => {
  const s = fresh(); s.res.food = 40;
  assert.equal(C.startGrow(s, 2, T0).reason, 'locked');
  assert.equal(C.startGrow(s, 1, T0).ok, true);
  assert.equal(s.res.food, 40 - C.habitatFood(1));
  assert.equal(C.startGrow(s, 1, T0).reason, 'exists');
  assert.deepEqual(C.tick(s, T0 + 1000), []);
  const ev = C.tick(s, T0 + C.growSeconds(1) * 1000);
  assert.deepEqual(ev, [{ type: 'grown', id: 1 }]);
  assert.deepEqual(s.hab[1], { s: 'grown' });
  s.maxLevel = 5; s.res.food = 1000; s.res.knowledge = 1000;
  C.startGrow(s, 5, T0);
  assert.equal(C.startGrow(s, 3, T0).ok, true);
  assert.equal(C.startGrow(s, 4, T0).reason, 'busy');
  const before = s.res.dna = 10;
  const r = C.finishNow(s, 5, T0 + 1000);
  assert.ok(r.ok && s.res.dna === before - r.cost);
  assert.equal(s.hab[5].s, 'grown');
  s.res.dna = 0;
  assert.equal(C.finishNow(s, 3, T0).reason, 'poor');
  assert.equal(C.dnaToFinish(1000), 1); assert.equal(C.dnaToFinish(600000), 2);
});

test('there is no collecting or boosting any more', () => {
  for (const k of ['collect', 'boost', 'pending', 'capacity', 'ratePerMinute', 'habitatKind', 'BOOST_DNA']) assert.equal(C[k], undefined, k);
});

test('a new player can grow the first habitat after one or two games, and costs rise smoothly to 35', () => {
  assert.ok(C.habitatFood(1) <= 40 && C.habitatKnowledge(1) === 0 && C.habitatKnowledge(2) === 0);
  for (let id = 2; id <= 35; id++) {
    assert.ok(C.habitatFood(id) > C.habitatFood(id - 1), 'food ' + id);
    assert.ok(C.habitatFood(id) / C.habitatFood(id - 1) < 1.2);
    assert.ok(C.habitatKnowledge(id) >= C.habitatKnowledge(id - 1), 'knowledge ' + id);
    assert.ok(C.growSeconds(id) > C.growSeconds(id - 1));
  }
  assert.ok(C.habitatFood(35) < 6000 && C.habitatKnowledge(35) < 250 && C.growSeconds(35) <= 1900);
  // the tutorial game scores about 70 and a first real game a few hundred
  assert.ok(C.foodFor(300, 0) >= C.habitatFood(1));
});

test('each grown habitat gives one perk, five kinds cycling by number', () => {
  assert.deepEqual(C.PERK_KINDS, ['pocket', 'food', 'shop', 'mutation', 'knowledge']);
  const kinds = Array.from({ length: 10 }, (_, i) => C.perkKind(i + 1));
  assert.deepEqual(kinds.slice(0, 5), C.PERK_KINDS); assert.deepEqual(kinds.slice(5), C.PERK_KINDS);
  const s = fresh();
  assert.deepEqual(C.perks(s), { pocket: 0, food: 0, shop: 0, mutation: 0, knowledge: 0 });
  s.hab[2] = { s: 'growing', start: T0, end: T0 + 1 };           // a growing habitat gives nothing yet
  assert.equal(C.perks(s).food, 0);
  s.hab[2] = { s: 'grown' };
  assert.equal(C.perks(s).food, 5);
});

test('perks stack but stay inside their caps, even with every habitat grown', () => {
  const s = fresh(); s.hab = all();
  const p = C.perks(s);                                   // seven of each kind
  assert.deepEqual(p, { pocket: C.PERK.pocket.cap, food: C.PERK.food.cap, shop: C.PERK.shop.cap, mutation: C.PERK.mutation.cap, knowledge: C.PERK.knowledge.cap });
  assert.ok(p.food <= 30 && p.shop <= 20 && p.mutation <= 30 && p.knowledge <= 3 && p.pocket <= 4);
  s.hab = grown(1); assert.equal(C.perks(s).pocket, 1);
  s.hab = grown(1, 6); assert.equal(C.perks(s).pocket, 2);
  s.hab = grown(3, 8); assert.equal(C.perks(s).shop, 8);
});

test('pocket perk: a new game starts with a creature in the pocket, but not the lesson', () => {
  const s = C.defaults(); s.hab = grown(1, 6, 11, 16); s.maxLevel = 20;      // four pocket habitats: stage 3
  C.newGame(s, () => 0);
  assert.equal(s.pocket, 3);
  C.newGame(s, () => 0, { tutorial: true });
  assert.equal(s.pocket, null);
  s.maxLevel = 2; C.newGame(s, () => 0);
  assert.equal(s.pocket, 2);                              // never above what the player has reached
  const none = C.defaults(); C.newGame(none, () => 0);
  assert.equal(none.pocket, null);
});

test('shop perk: prices drop by the discount, never below 1', () => {
  const s = fresh(); s.maxLevel = 4;
  const base = C.shopItems(s).map(i => i.cost);
  s.hab = grown(3, 8, 13);                                // 12% off
  const cheap = C.shopItems(s).map(i => i.cost);
  assert.equal(cheap[cheap.length - 2], Math.round(40 * 0.88));
  assert.ok(cheap.every((c, i) => c < base[i] && c >= 1));
  assert.deepEqual(C.shopItems(s).map(i => i.piece), [1, 2, 3, 4, 'meteor', 'mutation']);
});

test('knowledge comes from merges of higher creatures, more from big merges with the perk', () => {
  assert.equal(C.knowledgeFor(2, 3, 0), 0);
  assert.equal(C.knowledgeFor(C.KNOW_FROM, 3, 0), 1);
  assert.equal(C.knowledgeFor(9, 3, 0), 3);
  assert.equal(C.knowledgeFor(9, 4, 0), 3);
  assert.equal(C.knowledgeFor(9, 4, 2), 5); assert.equal(C.knowledgeFor(9, 3, 2), 3);
  const s = fresh(); s.board[43] = 6; s.board[44] = 6; s.next = 6;
  const r = C.play(s, 45, () => 0);
  assert.equal(r.events.find(e => e.type === 'merge').knowledge, 2);
  assert.equal(s.res.knowledge, 2); assert.equal(s.run.know, 2);
  // a low merge gives nothing, and food is no longer paid per merge
  const t = fresh(); t.board[43] = 1; t.board[44] = 1; t.next = 1;
  C.play(t, 45, () => 0);
  assert.equal(t.res.knowledge, 0); assert.equal(t.res.food, 0);
  // the perk applies to a group of four
  const u = fresh(); u.hab = grown(5, 10); u.maxLevel = 9;
  [43, 44, 46, 38].forEach(i => { u.board[i] = 6; }); u.next = 6;
  C.play(u, 45, () => 0);
  assert.equal(u.res.knowledge, 2 + 2);   // level 6 gives 2, the perk adds 2
});

// Placing a 1 on square 38 chains `steps` times (1 to 4): each level waits on one side of it with a tail behind.
const comboBoard = (steps) => {
  const s = fresh(); s.maxLevel = 12;
  const sides = [[37, 36], [31, 24], [45, 44], [39, 40]];
  for (let k = 0; k < steps; k++) sides[k].forEach(i => { s.board[i] = k + 1; });
  s.next = 1;
  return s;
};

test('DNA comes from combos of three or more steps, not from reaching a creature', () => {
  for (const [steps, dna] of [[1, 0], [2, 0], [3, 1], [4, 2]]) {
    const s = comboBoard(steps);
    const r = C.play(s, 38, () => 0);
    assert.equal(r.events.filter(e => e.type === 'merge').length, steps);
    assert.equal(s.board[38], steps + 1);
    assert.equal(s.res.dna, dna, 'steps ' + steps); assert.equal(s.run.dna, dna);
    const ev = r.events.find(e => e.type === 'dna');
    if (dna) assert.deepEqual(ev, { type: 'dna', n: dna, why: 'chain' }); else assert.equal(ev, undefined);
  }
});

test('reaching a new creature gives no DNA but still unlocks its habitat', () => {
  const t = fresh(); t.board[43] = 1; t.board[44] = 1; t.next = 1;
  const q = C.play(t, 45, () => 0);
  assert.deepEqual(q.events.find(e => e.type === 'era'), { type: 'era', level: 2 });
  assert.equal(t.maxLevel, 2); assert.equal(t.res.dna, 0);
  assert.equal(C.startGrow(Object.assign(t, { res: { food: 99, knowledge: 0, dna: 0 } }), 2, T0).ok, true);
});

test('the run totals reset with every new game and show in the results', () => {
  const s = fresh(); s.run = { know: 5, dna: 2 };
  C.newGame(s, () => 0);
  assert.deepEqual(s.run, { know: 0, dna: 0 });
});

test('shop: buys into an empty pocket only, with enough food', () => {
  const s = fresh(); s.res.food = 100;
  assert.equal(C.buy(s, 5).reason, 'none');
  assert.equal(C.buy(s, 'meteor').ok, true);
  assert.equal(s.pocket, 'meteor'); assert.equal(s.res.food, 60);
  assert.equal(C.buy(s, 'mutation').reason, 'full');
  s.pocket = null;
  assert.equal(C.buy(s, 'mutation').reason, 'poor');
});

test('saving and loading round-trips', () => {
  const s = fresh(); s.maxLevel = 3; s.score = 5; s.best = 9; s.run = { know: 2, dna: 1 };
  s.hab[1] = { s: 'grown' };
  s.hab[2] = { s: 'growing', start: T0, end: T0 + 5000 };
  s.board[40] = 2;
  s.last = { score: 5, best: 9, newBest: false, food: 1, knowledge: 2, dna: 1 };
  const t = C.load(C.serialize(s), T0 + 1);
  assert.deepEqual(t, s);
});

test('an old save (version 1) is refused, so the game starts fresh', () => {
  const s = fresh(); const d = JSON.parse(C.serialize(s));
  d.v = 1; d.board = d.board.slice(0, 36);
  assert.equal(C.load(JSON.stringify(d), T0), null);
  assert.equal(JSON.parse(C.serialize(C.defaults())).v, 2);
});

test('hostile saves are refused', () => {
  const good = () => { const s = fresh(); return JSON.parse(C.serialize(s)); };
  const bad = [
    'not json', '[]', 'null', '{"v":2}', '{"v":1}',
    (d) => { d.board[0] = 99; }, (d) => { d.board[0] = 36; }, (d) => { d.board.pop(); }, (d) => { d.board[0] = 1; }, // locked square holds a creature
    (d) => { d.board[34] = 1; },                                // the first closed square on 7 x 7
    (d) => { d.res.food = -1; }, (d) => { d.res.dna = 1e12; }, (d) => { d.res.food = '9'; },
    (d) => { d.next = 'bomb'; }, (d) => { d.next = 36; }, (d) => { d.settings.lang = '<img src=x>'; },
    (d) => { d.hab = { '3': { s: 'grown' } }; },
    (d) => { d.maxLevel = 36; }, (d) => { d.maxLevel = 5; d.hab = { '36': { s: 'grown' } }; },
    (d) => { d.maxLevel = 5; d.hab = { '1': { s: 'weird' } }; },
    (d) => { d.maxLevel = 5; d.hab = { __proto__x: {} }; },
    (d) => { d.maxLevel = 5; d.hab = { '1': { s: 'growing', start: 'x', end: 1 } }; },
    (d) => { d.score = 1.5; },
    (d) => { delete d.run; }, (d) => { d.run = { know: -1, dna: 0 }; }, (d) => { d.run.dna = '1'; }
  ];
  for (const b of bad) {
    const d = good();
    const text = typeof b === 'string' ? b : (b(d), JSON.stringify(d));
    assert.equal(C.load(text, T0), null, String(b));
  }
  // extra keys are dropped, far-future end times are clamped, a bad `last` is ignored
  const d = good(); d.junk = '<script>'; d.maxLevel = 3;
  d.hab = { '1': { s: 'grown', bank: 1e8, boostUntil: 9e12 }, '2': { s: 'growing', start: 0, end: 9e12 } };
  d.last = { score: 1, best: 1, newBest: true, food: 1, knowledge: 1, dna: 'x' };
  const s = C.load(JSON.stringify(d), T0);
  assert.equal(s.junk, undefined);
  assert.deepEqual(s.hab[1], { s: 'grown' });
  assert.ok(s.hab[2].end <= T0 + C.growSeconds(2) * 1000);
  assert.equal(s.last, null);
});

test('a random game always ends and keeps the board consistent', () => {
  let seed = 7; const rng = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const s = C.defaults(); C.newGame(s, rng);
  let moves = 0;
  while (!s.over && moves++ < 5000) {
    const free = C.OPEN_ORDER.slice(0, C.openCount(s)).filter(i => !s.board[i]);
    const target = typeof s.next === 'number' ? free[Math.floor(rng() * free.length)]
      : C.OPEN_ORDER.slice(0, 14).find(i => s.board[i]);
    if (target === undefined) { C.pocket(s, rng); continue; }
    C.play(s, target, rng);
  }
  assert.ok(s.over);
  assert.ok(s.board.every((v, i) => v >= 0 && v <= 35 && (!v || C.OPEN_ORDER.indexOf(i) < 14)));
  assert.ok(s.last.food >= 0 && s.res.food === s.last.food);
});

test('with all 35 habitats grown a random game on 49 squares ends', () => {
  let seed = 3; const rng = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const s = C.defaults(); s.hab = all(); s.maxLevel = 35; C.newGame(s, rng);
  let moves = 0, top = 0;
  while (!s.over && moves++ < 5000) {
    const free = C.OPEN_ORDER.slice(0, 49).filter(i => !s.board[i]);
    const target = typeof s.next === 'number' ? free[Math.floor(rng() * free.length)] : C.OPEN_ORDER.find(i => s.board[i]);
    if (target === undefined) { C.pocket(s, rng); continue; }
    C.play(s, target, rng); top = Math.max(top, ...s.board);
  }
  assert.ok(s.over && s.placed > 14);
});

test('the draw table slides with the best creature reached', () => {
  assert.deepEqual(C.drawRange(1), [1, 1]);
  assert.deepEqual(C.drawRange(10), [1, 7]);
  assert.deepEqual(C.drawRange(20), [11, 17]);
  assert.deepEqual(C.drawRange(35), [26, 32]);
  const s = C.defaults(); s.maxLevel = 20; s.placed = 0;
  for (let i = 0; i < 300; i++) { const p = C.draw(s, Math.random); assert.ok(p >= 11 && p <= 17, String(p)); }
});
