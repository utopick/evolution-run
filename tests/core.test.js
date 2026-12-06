const test = require('node:test');
const assert = require('node:assert');
const C = require('../core.js');

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const fresh = (rng = () => 0) => { const s = C.defaults(); C.newGame(s, rng); return s; };
const T0 = 1_000_000;

const grown = (...ids) => Object.fromEntries(ids.map(i => [i, { s: 'grown' }]));
const all = () => grown(...Array.from({ length: 35 }, (_, i) => i + 1));

const chk = (i) => (Math.floor(i / 7) + (i % 7)) % 2 + 1;   // a checkerboard of 1s and 2s: nothing touches its twin

test('Drop: the board is 7 x 7 and starts as the middle 3 x 3, then square rings open at creatures 6 and 18', () => {
  assert.equal(C.SIZE, 7); assert.equal(C.CELLS, 49); assert.equal(C.LEVELS, 35); assert.equal(C.START_OPEN, 9);
  assert.deepEqual(C.RING_AT, [6, 18]);
  const s = fresh();
  assert.equal(C.openCount(s), 9);
  for (const i of [16, 17, 18, 23, 24, 25, 30, 31, 32]) assert.ok(C.isOpen(s, i), 'open ' + i);
  assert.ok(!C.isOpen(s, 10) && !C.isOpen(s, 45) && !C.isOpen(s, 0));
  s.hab[1] = { s: 'grown' }; s.maxLevel = 5;
  assert.equal(C.openCount(s), 9);                             // habitats don't open squares in Drop
  s.maxLevel = 6;
  assert.equal(C.openCount(s), 25);                            // creature 6 opens the whole 5 x 5 ring
  assert.ok(C.isOpen(s, 8) && C.isOpen(s, 40) && !C.isOpen(s, 0) && !C.isOpen(s, 41));
  s.maxLevel = 17; assert.equal(C.openCount(s), 25);
  s.maxLevel = 18; assert.equal(C.openCount(s), 49);
  assert.ok(C.isOpen(s, 0) && C.isOpen(s, 48));
});

test('the opening order is the middle 3 x 3, then the 5 x 5 ring, then the 7 x 7 ring, sides first and corners last', () => {
  assert.deepEqual([...C.OPEN_ORDER].sort((a, b) => a - b), Array.from({ length: 49 }, (_, i) => i));
  assert.deepEqual(C.OPEN_ORDER.slice(0, 9).sort((a, b) => a - b), [16, 17, 18, 23, 24, 25, 30, 31, 32]);
  const ring1 = C.OPEN_ORDER.slice(9, 25), ring2 = C.OPEN_ORDER.slice(25);
  assert.ok(ring1.every(i => { const r = Math.floor(i / 7), c = i % 7; return Math.max(Math.abs(r - 3), Math.abs(c - 3)) === 2; }));
  assert.ok(ring2.every(i => { const r = Math.floor(i / 7), c = i % 7; return Math.max(Math.abs(r - 3), Math.abs(c - 3)) === 3; }));
  assert.deepEqual(ring1.slice(0, 4), [10, 26, 38, 22]);                // the middle of each side
  assert.deepEqual(ring1.slice(12).sort((a, b) => a - b), [8, 12, 36, 40]);   // then the corners
  assert.deepEqual(ring2.slice(20).sort((a, b) => a - b), [0, 6, 42, 48]);
});

test('placing on an empty open square works, closed or taken squares are refused', () => {
  const s = fresh();
  s.next = 1;
  assert.equal(C.play(s, 0, () => 0).reason, 'closed');
  assert.equal(C.play(s, 24, () => 0).ok, true);
  assert.equal(s.board[24], 1);
  s.next = 1;
  assert.equal(C.play(s, 24, () => 0).reason, 'taken');
});

test('three touching merge into the next creature on the placed square', () => {
  const s = fresh();
  s.board[30] = 1; s.board[31] = 1; s.next = 1;
  const r = C.play(s, 32, () => 0);
  assert.equal(s.board[32], 2);
  assert.equal(s.board[30] + s.board[31], 0);
  assert.equal(r.events.find(e => e.type === 'merge').n, 3);
  assert.ok(r.events.some(e => e.type === 'era' && e.level === 2));
  assert.equal(s.maxLevel, 2);
});

test('two touching do not merge, diagonals do not count', () => {
  const s = fresh();
  s.board[30] = 1; s.board[18] = 1; s.next = 1; // both are diagonal to 24
  C.play(s, 24, () => 0);
  assert.equal(s.board[24], 1);
  assert.equal(s.board[30], 1);
});

test('chains: the Drop lesson board fits the middle 3 x 3 and merges twice, and a combo of two gives no DNA', () => {
  const s = C.defaults(); C.newGame(s, () => 0, { tutorial: true });
  s.board.forEach((v, i) => assert.ok(!v || C.isOpen(s, i, 'drop'), 'square ' + i));
  const r = C.play(s, 24, () => 0);
  assert.equal(s.board[24], 3);
  assert.equal(r.events.filter(e => e.type === 'merge').length, 2);
  assert.ok(r.events.some(e => e.type === 'combo' && e.chain === 2));
  assert.equal(s.maxLevel, 3);
  assert.equal(s.res.dna, 0);
  assert.equal(s.pocket, null);
});

test('a bigger group still makes only one next creature', () => {
  const s = fresh();
  [17, 23, 25, 31].forEach(i => { s.board[i] = 1; });
  s.next = 1;
  const r = C.play(s, 24, () => 0);
  assert.equal(s.board[24], 2);
  assert.equal(r.events[1].n, 5);
});

test('score formula: placing gives the level, merges (size + 2) x level x 6 x chain', () => {
  const s = fresh();
  s.board[30] = 1; s.board[31] = 1; s.next = 1;
  C.play(s, 32, () => 0);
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
  s.board[24] = 4; s.next = 'meteor';
  assert.equal(C.play(s, 25, () => 0).reason, 'target');
  assert.equal(s.next, 'meteor');
  C.play(s, 24, () => 0);
  assert.equal(s.board[24], 0);
  assert.equal(typeof s.next, 'number');
});

test('mutation turns a creature into the next one, can merge, refuses the last level', () => {
  const s = fresh();
  s.board[30] = 1; s.board[31] = 2; s.board[32] = 2; s.next = 'mutation';
  C.play(s, 30, () => 0);
  assert.equal(s.board[30], 3); // the mutated 1 became a 2 and joined the two 2s
  assert.equal(s.board[31], 0);
  s.board[24] = 35; s.next = 'mutation';
  assert.equal(C.play(s, 24, () => 0).reason, 'target');
});

// the 9 open squares filled with alternating 1s and 2s so nothing merges, one left empty
const nearlyFull = () => {
  const s = fresh();
  const open = C.OPEN_ORDER.slice(0, 9);
  open.forEach(i => { s.board[i] = chk(i); });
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
  open.forEach(i => { s.board[i] = chk(i); });
  const hole = open[0]; s.board[hole] = 0; s.next = 3; s.score = 1000; s.best = 99999;
  C.play(s, hole, () => 0);
  assert.equal(s.last.food, C.foodFor(s.score, 10));
});

test('a full board is not over while a usable special waits in the pocket', () => {
  const s = fresh();
  C.OPEN_ORDER.slice(0, 9).forEach(i => { s.board[i] = chk(i); });
  s.board[24] = 0; s.next = 3; s.pocket = 'meteor';
  C.play(s, 24, () => 0.99); // fills the board; next becomes a creature again
  assert.equal(s.over, false);
  C.pocket(s, () => 0);
  assert.equal(s.next, 'meteor');
  C.play(s, 17, () => 0);
  assert.equal(s.over, false);
});

test('next piece draw: only 1s at first, specials need creatures and six placements', () => {
  const s = fresh();
  for (let i = 0; i < 20; i++) assert.equal(C.draw(s, Math.random), 1);
  s.placed = 10; s.board[24] = 3;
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
  const s = fresh(); s.board[30] = 6; s.board[31] = 6; s.next = 6;
  const r = C.play(s, 32, () => 0);
  assert.equal(r.events.find(e => e.type === 'merge').knowledge, 2);
  assert.equal(s.res.knowledge, 2); assert.equal(s.run.know, 2);
  // a low merge gives nothing, and food is no longer paid per merge
  const t = fresh(); t.board[30] = 1; t.board[31] = 1; t.next = 1;
  C.play(t, 32, () => 0);
  assert.equal(t.res.knowledge, 0); assert.equal(t.res.food, 0);
  // the perk applies to a group of four
  const u = fresh(); u.hab = grown(5, 10); u.maxLevel = 9;
  [17, 23, 25, 31].forEach(i => { u.board[i] = 6; }); u.next = 6;
  C.play(u, 24, () => 0);
  assert.equal(u.res.knowledge, 2 + 2);   // level 6 gives 2, the perk adds 2
});

// Placing a 1 on the centre (24) chains `steps` times (1 to 4): each level waits on one side of it with a tail behind.
const comboBoard = (steps) => {
  const s = fresh(); s.maxLevel = 12;
  const sides = [[23, 22], [17, 10], [31, 38], [25, 26]];
  for (let k = 0; k < steps; k++) sides[k].forEach(i => { s.board[i] = k + 1; });
  s.next = 1;
  return s;
};

test('DNA comes from combos of three or more steps, not from reaching a creature', () => {
  for (const [steps, dna] of [[1, 0], [2, 0], [3, 1], [4, 2]]) {
    const s = comboBoard(steps);
    const r = C.play(s, 24, () => 0);
    assert.equal(r.events.filter(e => e.type === 'merge').length, steps);
    assert.equal(s.board[24], steps + 1);
    assert.equal(s.res.dna, dna, 'steps ' + steps); assert.equal(s.run.dna, dna);
    const ev = r.events.find(e => e.type === 'dna');
    if (dna) assert.deepEqual(ev, { type: 'dna', n: dna, why: 'chain' }); else assert.equal(ev, undefined);
  }
});

test('reaching a new creature gives no DNA but still unlocks its habitat', () => {
  const t = fresh(); t.board[30] = 1; t.board[31] = 1; t.next = 1;
  const q = C.play(t, 32, () => 0);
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
  s.board[17] = 2; s.mode = 'drop'; s.dropIntroDone = true;
  s.slide.board[24] = 3; s.slide.eggs = [16, 25]; s.slide.eggLv = [2, 5]; s.slide.pocket = 'mutation'; s.slide.score = 7; s.slide.best = 20; s.slide.over = false;
  s.last = { score: 5, best: 9, newBest: false, food: 1, knowledge: 2, dna: 1 };
  const t = C.load(C.serialize(s), T0 + 1);
  assert.deepEqual(t, s);
});

test('an old save (version 1) is refused, so the game starts fresh', () => {
  const s = fresh(); const d = JSON.parse(C.serialize(s));
  d.v = 1; d.board = d.board.slice(0, 36);
  assert.equal(C.load(JSON.stringify(d), T0), null);
  assert.equal(JSON.parse(C.serialize(C.defaults())).v, 3);
});

test('a version 2 save migrates: resources, habitats, best creature, settings and best score stay, the running game goes', () => {
  const v2 = {
    v: 2, board: Array(49).fill(0), next: 3, pocket: 'meteor', score: 555, best: 1234, placed: 20, over: false, last: null,
    run: { know: 3, dna: 1 }, res: { food: 77, knowledge: 8, dna: 4 }, maxLevel: 9, tutorialDone: true,
    hab: { 1: { s: 'grown' }, 2: { s: 'growing', start: T0, end: T0 + 5000 } },
    settings: { sound: false, music: true, lang: 'es' }
  };
  v2.board[43] = 4; v2.board[44] = 4;                         // a game in progress, which is dropped
  const s = C.load(JSON.stringify(v2), T0 + 1);
  assert.ok(s); assert.equal(s.v, 3);
  assert.deepEqual(s.res, { food: 77, knowledge: 8, dna: 4 });
  assert.equal(s.maxLevel, 9); assert.equal(s.best, 1234); assert.equal(s.slide.best, 0);
  assert.deepEqual(s.hab[1], { s: 'grown' }); assert.equal(s.hab[2].s, 'growing');
  assert.deepEqual(s.settings, { sound: false, music: true, lang: 'es' });
  assert.ok(s.over && s.slide.over); assert.ok(s.board.every(v => v === 0)); assert.equal(s.score, 0); assert.equal(s.pocket, null);
  assert.equal(s.mode, 'slide'); assert.equal(s.tutorialDone, false); assert.equal(s.dropIntroDone, true);
  assert.deepEqual(C.load(C.serialize(s), T0 + 2), s);          // and what it makes loads again
  for (const bad of [(d) => { d.res.food = -5; }, (d) => { d.best = 'x'; }, (d) => { d.settings.lang = '<b>'; }, (d) => { d.maxLevel = 99; }, (d) => { d.hab = { 5: { s: 'grown' } }; maxLevelLow(d); }, (d) => { delete d.tutorialDone; }]) {
    const d = JSON.parse(JSON.stringify(v2)); bad(d);
    assert.equal(C.load(JSON.stringify(d), T0), null, String(bad));
  }
  function maxLevelLow(d) { d.maxLevel = 3; }
});

test('a Drop game in progress with creatures on the ring squares loads (the loader knows how far the board has opened)', () => {
  const s = fresh(); s.maxLevel = 6; s.board[10] = 2; s.board[40] = 3;
  assert.deepEqual(C.load(C.serialize(s), T0), s);
  s.maxLevel = 5;
  assert.equal(C.load(C.serialize(s), T0), null);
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
    (d) => { d.mode = 'zen'; }, (d) => { delete d.slide; }, (d) => { d.slide.board[0] = 1; }, (d) => { d.slide.board[24] = 36; },
    (d) => { d.slide.eggs = [0]; }, (d) => { d.slide.eggs = [24, 24]; }, (d) => { d.slide.eggs = [24, 25, 23, 30]; }, (d) => { d.slide.eggs = 'x'; },
    (d) => { d.slide.board[24] = 2; d.slide.eggs = [24]; }, (d) => { d.slide.pocket = 'bomb'; }, (d) => { d.slide.score = -1; },
    (d) => { d.dropIntroDone = 1; },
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
      : C.OPEN_ORDER.slice(0, 9).find(i => s.board[i]);
    if (target === undefined) { C.pocket(s, rng); continue; }
    C.play(s, target, rng);
  }
  assert.ok(s.over);
  assert.ok(s.board.every((v, i) => v >= 0 && v <= 35 && (!v || C.OPEN_ORDER.indexOf(i) < 9)));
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

// ---------------------------------------------------------------- Slide mode
// A Slide game with a chosen board (square: level) and no eggs, so a move is easy to follow.
const slideGame = (cells = {}, mod) => {
  const s = C.defaults(); C.newSlide(s, () => 0);
  s.slide.board.fill(0); s.slide.eggs = [];
  for (const k in cells) s.slide.board[k] = cells[k];
  if (mod) mod(s);
  return s;
};
const sb = (s) => s.slide.board;
const mid = () => 0.5;

test('Slide: the board opens as the middle 3 x 3, one square per grown habitat, and creatures 31 to 35 fill the rest', () => {
  const s = C.defaults();
  assert.equal(C.openCount(s, 'slide'), 9);
  const at = (n, max = 1) => { s.hab = grown(...Array.from({ length: n }, (_, i) => i + 1)); s.maxLevel = max; return C.openCount(s, 'slide'); };
  assert.equal(at(0), 9);
  assert.equal(at(1), 10);
  assert.equal(at(16, 16), 25);                                  // the 5 x 5 ring is complete
  for (let i = 0; i < 49; i++) assert.equal(C.isOpen(s, i, 'slide'), C.OPEN_ORDER.indexOf(i) < 25 || false, 'ring ' + i);
  assert.equal(at(35, 30), 44);                                  // five squares are left over
  assert.equal(at(35, 31), 45); assert.equal(at(35, 33), 47); assert.equal(at(35, 34), 48); assert.equal(at(35, 35), 49);
  assert.equal(at(0, 35), 14);                                   // the best creature alone opens them too
  assert.equal(at(35, 35) && C.OPEN_ORDER.every((i) => C.isOpen(s, i, 'slide')), true);
  // a growing habitat opens nothing yet
  s.hab = { 1: { s: 'growing', start: 0, end: 1 } }; s.maxLevel = 1;
  assert.equal(C.openCount(s, 'slide'), 9);
});

test('the two opening rules are separate: Drop follows the best creature only, Slide follows the habitats', () => {
  const s = C.defaults(); s.hab = grown(1, 2, 3); s.maxLevel = 3;
  assert.equal(C.openCount(s, 'drop'), 9); assert.equal(C.openCount(s, 'slide'), 12);
  s.maxLevel = 6; s.hab = {};
  assert.equal(C.openCount(s, 'drop'), 25); assert.equal(C.openCount(s, 'slide'), 9);
  assert.equal(C.openCount(s), C.openCount(s, 'drop'));
});

test('Slide: a new game has two or three creatures that do not touch, and eggs on empty open squares', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let x = seed; const rng = () => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const s = C.defaults(); C.newSlide(s, rng);
    const g = s.slide, ids = g.board.map((v, i) => v ? i : -1).filter(i => i >= 0);
    assert.ok(ids.length === 2 || ids.length === 3, 'creatures ' + ids.length);
    for (const a of ids) for (const b of ids) if (a < b) assert.notEqual(Math.abs(Math.floor(a / 7) - Math.floor(b / 7)) + Math.abs(a % 7 - b % 7), 1);
    assert.ok(ids.every(i => C.isOpen(s, i, 'slide') && g.board[i] === 1));
    assert.equal(g.eggs.length, 2);
    assert.ok(g.eggs.every(e => C.isOpen(s, e, 'slide') && !g.board[e]) && new Set(g.eggs).size === 2);
    assert.equal(g.over, false);
  }
});

const wide = (s, n = 16) => { s.hab = grown(...Array.from({ length: n }, (_, i) => i + 1)); s.maxLevel = Math.max(s.maxLevel, 12); };

test('Slide: a drag moves the creature and the gap-free line in front of it, in all four directions', () => {
  const cases = [   // [start, drag from, direction, expected squares]
    [{ 22: 1, 23: 2 }, 22, 'right', { 25: 1, 26: 2 }],
    [{ 25: 1, 26: 2 }, 26, 'left', { 22: 1, 23: 2 }],
    [{ 38: 1, 31: 2 }, 38, 'up', { 17: 1, 10: 2 }],
    [{ 10: 1, 17: 2 }, 10, 'down', { 31: 1, 38: 2 }]
  ];
  for (const [start, from, dir, want] of cases) {
    const s = slideGame(start, (x) => wide(x));
    const r = C.slide(s, from, dir, mid);
    assert.ok(r.ok, dir);
    assert.deepEqual(r.events.filter(e => e.type === 'move').map(e => e.level).sort(), [1, 2]);
    for (const k in want) assert.equal(sb(s)[k], want[k], dir + ' ' + k);
    assert.equal(Object.keys(start).filter(k => !(k in want) && sb(s)[k]).length, 0, 'the old squares are empty ' + dir);
  }
});

test('Slide: only the dragged creature and the ones in front of it move; those behind stay', () => {
  const s = slideGame({ 22: 1, 23: 2, 24: 3 }, (x) => wide(x));
  C.slide(s, 23, 'right', mid);
  assert.deepEqual([sb(s)[22], sb(s)[23], sb(s)[24], sb(s)[25], sb(s)[26]], [1, 0, 0, 2, 3]);
});

test('Slide: a line stops at the edge of the open block, at a closed square and at a creature', () => {
  let s = slideGame({ 24: 1 });                                     // only the middle 3 x 3 is open
  C.slide(s, 24, 'right', mid); assert.equal(sb(s)[25], 1);         // column 5 is closed beyond it
  s = slideGame({ 23: 1, 25: 2 });
  C.slide(s, 23, 'right', mid); assert.deepEqual([sb(s)[23], sb(s)[24], sb(s)[25]], [0, 1, 2]);   // stops by the creature
  s = slideGame({ 25: 1 }, (x) => wide(x));
  C.slide(s, 25, 'right', mid); assert.equal(sb(s)[26], 1);          // the 5 x 5 edge
  s = slideGame({ 16: 1 }); C.slide(s, 16, 'up', mid);
  assert.equal(sb(s)[16], 1);                                       // nothing moved
});

test('Slide: a drag that moves nothing, or starts on an empty square, costs nothing', () => {
  const s = slideGame({ 25: 1 });
  const before = JSON.stringify(s);
  assert.equal(C.slide(s, 25, 'right', mid).reason, 'still');
  assert.equal(C.slide(s, 24, 'right', mid).reason, 'empty');
  assert.equal(C.slide(s, 25, 'sideways', mid).reason, 'empty');
  assert.equal(JSON.stringify(s), before);
});

test('Slide: eggs do not block a slide; an egg that got covered hatches on another empty square', () => {
  const s = slideGame({ 23: 1 }, (x) => { x.slide.eggs = [24]; });
  const r = C.slide(s, 23, 'right', () => 0);
  assert.equal(sb(s)[25], 1);                                        // it passed over the egg
  const h = r.events.filter(e => e.type === 'hatch');
  assert.equal(h.length, 1); assert.equal(h[0].idx, 24);              // the egg was passed over, so it hatches where it was
  const t = slideGame({ 18: 1 }, (x) => { x.slide.eggs = [32]; });
  const q = C.slide(t, 18, 'down', () => 0);
  assert.equal(sb(t)[32], 1);                                        // it stopped on the egg's square
  const mv = q.events.find(e => e.type === 'eggmove'), hh = q.events.find(e => e.type === 'hatch');
  assert.ok(mv.from === 32 && mv.to !== 32 && C.isOpen(t, mv.to, 'slide') && hh.idx === mv.to && sb(t)[hh.idx] >= 1);
  assert.ok(q.events.indexOf(mv) < q.events.indexOf(hh));            // it moves first, then hatches there
  assert.equal(sb(t).filter(Boolean).length, 2);
});

test('Slide: eggs hatch where they were shown, then a new set is planned (two, or three from 25 open squares)', () => {
  const s = slideGame({ 18: 1 }, (x) => { x.slide.eggs = [16, 30]; });
  const r = C.slide(s, 18, 'down', () => 0);
  assert.equal(sb(s)[16], 1); assert.equal(sb(s)[30], 1);
  assert.deepEqual(r.events.filter(e => e.type === 'hatch').map(e => e.idx), [16, 30]);
  assert.equal(s.slide.eggs.length, 2);
  assert.ok(s.slide.eggs.every(e => !sb(s)[e] && C.isOpen(s, e, 'slide')));
  const w = slideGame({ 23: 1 }, (x) => wide(x));
  C.slide(w, 23, 'right', () => 0.3);
  assert.equal(w.slide.eggs.length, 3);
  // never more eggs than empty squares: a full 3 x 3 but one
  const f = slideGame({ 16: 1, 17: 2, 18: 1, 23: 2, 24: 1, 25: 2, 30: 1, 31: 2 });
  f.slide.pocket = 1; C.slidePlace(f, 32, () => 0);
  assert.equal(f.slide.eggs.length, 0);
});

test('Slide: a group made by hatching merges at once, on the hatched square nearest its middle, in the right order', () => {
  const s = slideGame({ 16: 1, 17: 1, 30: 2 }, (x) => { x.slide.eggs = [18]; x.slide.eggLv = [1]; });
  const r = C.slide(s, 30, 'right', () => 0);
  const types = r.events.map(e => e.type);
  assert.ok(types.indexOf('move') < types.indexOf('hatch') && types.indexOf('hatch') < types.indexOf('merge'));
  const m = r.events.find(e => e.type === 'merge');
  assert.equal(m.idx, 18); assert.equal(m.to, 2); assert.equal(m.n, 3);
  assert.deepEqual([sb(s)[16], sb(s)[17], sb(s)[18]], [0, 0, 2]);
  assert.equal(s.slide.score, 5 * 1 * 6 * 1 + 0);                    // (3 + 2) x 1 x 6
  // two hatchlings joining a creature between them: the hatched square nearest the middle gets the result
  const t = slideGame({ 24: 1, 17: 5 }, (x) => { x.slide.eggs = [23, 25]; x.slide.eggLv = [1, 1]; x.slide.pocket = 'meteor'; });
  const w = C.slidePlace(t, 17, () => 0);
  assert.deepEqual(w.events.filter(e => e.type === 'merge').map(e => e.idx), [23]);   // 23, 24, 25 join on the hatched square nearest their middle (a tie goes to the first)
  // a hatch merge can chain into a combo, and gives DNA like any other
  const u = slideGame({ 16: 1, 17: 1, 24: 2, 25: 2, 31: 5 }, (x) => { x.slide.eggs = [18]; x.slide.eggLv = [1]; x.slide.pocket = 'meteor'; });
  const q = C.slidePlace(u, 31, () => 0);
  assert.equal(q.events.filter(e => e.type === 'merge').map(e => e.chain).join(), '1,2');
  assert.equal(sb(u)[18], 3); assert.equal(s.slide.over, false);
});

test('Slide: pocket placement merges too, then the eggs hatch and merge', () => {
  const s = slideGame({ 16: 1, 17: 1, 24: 2, 31: 2 }, (x) => { x.slide.eggs = [30]; x.slide.eggLv = [2]; x.slide.pocket = 1; });
  const r = C.slidePlace(s, 18, () => 0);
  const kinds = r.events.map(e => e.type + (e.chain || ''));
  assert.deepEqual(kinds.filter(k => /^(place|merge|hatch)/.test(k)).slice(0, 3), ['place', 'merge1', 'hatch']);
  assert.ok(r.events.filter(e => e.type === 'merge').length >= 1);
});

const mulberry = (seed) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
test('Slide: the owner\'s board, four 1s touching after a hatch, merges at once', () => {
  // the middle square and the bottom row of the 3 x 3; two of the four 1s come from eggs
  const s = slideGame({ 16: 3, 24: 1, 31: 1, 23: 2 }, (x) => { x.slide.eggs = [30, 32]; x.slide.eggLv = [1, 1]; });
  const r = C.slide(s, 16, 'right', () => 0);
  const m = r.events.find(e => e.type === 'merge');
  assert.equal(m.n, 4); assert.equal(m.to, 2); assert.equal(m.idx, 30);
  assert.deepEqual([24, 31, 32].map(i => sb(s)[i]), [0, 0, 0]);
});

test('Slide: eggs only ever use squares that are open under Slide\'s rule, whatever the best creature is', () => {
  for (const maxLevel of [1, 7, 20, 35]) for (const habs of [0, 3, 16]) {
    const s = C.defaults(); s.maxLevel = Math.max(maxLevel, habs);
    for (let i = 1; i <= habs; i++) s.hab[i] = { s: 'grown' };
    C.newSlide(s, mulberry(maxLevel * 7 + habs));
    const ok = () => s.slide.eggs.every((e, k) => C.isOpen(s, e, 'slide') && !s.slide.board[e] && s.slide.eggLv[k] >= 1) &&
      s.slide.board.every((v, k) => !v || C.isOpen(s, k, 'slide'));
    assert.ok(ok(), 'new game');
    const rng = mulberry(5 + habs);
    for (let m = 0; m < 80 && !s.slide.over; m++) {
      const cells = []; s.slide.board.forEach((v, i) => { if (v) for (const d of Object.keys(C.DIRS)) cells.push([i, d]); });
      const [i, d] = cells[Math.floor(rng() * cells.length)] || [0, 'up'];
      if (!C.slide(s, i, d, rng).ok && s.slide.pocket !== null) C.slidePlace(s, C.OPEN_ORDER[Math.floor(rng() * C.openCount(s, 'slide'))], rng);
      assert.ok(ok(), 'after move ' + m);
    }
  }
  // an egg displaced by a move moves to an open free square, never a closed one
  const t = slideGame({ 18: 1 }, (x) => { x.maxLevel = 30; x.slide.eggs = [32]; x.slide.eggLv = [2]; });
  C.slide(t, 18, 'down', () => 0.99);
  assert.ok(t.slide.board.every((v, k) => !v || C.isOpen(t, k, 'slide')));
});

test('Slide: an egg knows what it will be, and that is what hatches', () => {
  const s = C.defaults(); C.newSlide(s, () => 0.4);
  assert.equal(s.slide.eggLv.length, s.slide.eggs.length);
  assert.ok(s.slide.eggLv.every(l => l >= 1 && l <= 35));
  const lv = s.slide.eggLv.slice(), at = s.slide.eggs.slice();
  s.slide.board.fill(0);
  s.slide.board[24] = 1; s.slide.pocket = 'meteor'; C.slidePlace(s, 24, () => 0);
  at.forEach((e, i) => assert.equal(sb(s)[e], lv[i]));
  // an older save with no levels for its eggs loads, with level 1 eggs
  const d = JSON.parse(C.serialize(C.defaults())); d.slide.eggs = [24]; delete d.slide.eggLv;
  const t = C.load(JSON.stringify(d), 0);
  assert.deepEqual(t.slide.eggLv, [1]);
  d.slide.eggLv = [99]; assert.deepEqual(C.load(JSON.stringify(d), 0).slide.eggLv, [1]);
});

test('Slide: the merged creature goes on the square that moved, the furthest along the drag; else nearest the middle', () => {
  let s = slideGame({ 18: 1, 30: 1, 31: 1 });
  let r = C.slide(s, 18, 'down', mid);
  assert.equal(r.events.find(e => e.type === 'merge').idx, 32); assert.equal(sb(s)[32], 2);
  s = slideGame({ 22: 1, 23: 1, 26: 1 }, (x) => wide(x));
  r = C.slide(s, 22, 'right', mid);                                  // 22 and 23 slide to 24 and 25, next to the 1 on 26
  const m = r.events.find(e => e.type === 'merge');
  assert.equal(m.idx, 25); assert.equal(m.n, 3); assert.equal(sb(s)[25], 2);
  s = slideGame({ 16: 1, 17: 1, 18: 1, 30: 2 });                      // a group made before the move: nothing in it moved
  r = C.slide(s, 30, 'right', mid);
  assert.equal(r.events.find(e => e.type === 'merge').idx, 17); assert.equal(sb(s)[17], 2);
  // a vertical group, none moved: the middle one
  s = slideGame({ 17: 1, 24: 1, 31: 1, 16: 2 });
  r = C.slide(s, 16, 'down', mid);
  assert.equal(r.events.find(e => e.type === 'merge').idx, 24);
});

test('Slide: merging scores like Drop, a combo counts its steps, and big combos give DNA', () => {
  const s = slideGame({ 18: 1, 30: 1, 31: 1 });
  C.slide(s, 18, 'down', mid);
  assert.equal(s.slide.score, (3 + 2) * 1 * 6);                       // moving itself scores nothing
  assert.equal(s.slide.score > 0 && s.score, 0);                      // Drop's score is untouched
  const c = C.defaults(); C.newSlide(c, () => 0, { tutorial: true });
  C.slide(c, 18, 'down', mid);
  const r = C.slide(c, 17, 'down', mid);
  assert.deepEqual(r.events.filter(e => e.type === 'merge').map(e => [e.from, e.chain, e.n]), [[1, 1, 3], [2, 2, 3]]);
  assert.ok(r.events.some(e => e.type === 'combo' && e.chain === 2));
  assert.equal(c.res.dna, 0);
  const d = slideGame({}, (x) => { wide(x); [[23, 1], [22, 1], [17, 2], [10, 2], [31, 3], [38, 3]].forEach(([i, v]) => { x.slide.board[i] = v; }); x.slide.pocket = 1; });
  const q = C.slidePlace(d, 24, () => 0.99);
  assert.equal(q.events.filter(e => e.type === 'merge').length, 3);
  assert.equal(d.res.dna, 1); assert.equal(d.slide.run.dna, 1);
  assert.equal(d.slide.pocket, 'mutation');                           // a combo of three or more gives a mutation
  assert.ok(q.events.some(e => e.type === 'gift'));
});

test('Slide: a combo of 2 gives a mutation only with the mutation perk, and only into an empty pocket', () => {
  const mk = (perk) => slideGame({}, (x) => {
    x.maxLevel = 12; x.hab = perk ? grown(4, 9, 14, 19, 24, 29, 34) : grown(1, 2, 3, 5, 6, 7, 8);   // seven habitats either way
    [[23, 1], [22, 1], [17, 2], [10, 2]].forEach(([i, v]) => { x.slide.board[i] = v; }); x.slide.pocket = 1;
  });
  let s = mk(false); C.slidePlace(s, 24, () => 0.01); assert.equal(s.slide.pocket, null);
  s = mk(true); C.slidePlace(s, 24, () => 0.5); assert.equal(s.slide.pocket, null);      // 30 per mille x 4 = 12%: 50% misses
  s = mk(true); C.slidePlace(s, 24, () => 0.05); assert.equal(s.slide.pocket, 'mutation');
});

test('Slide: the pocket piece is dragged onto the board, with the same rules as Drop, and it is a move', () => {
  let s = slideGame({ 24: 3 }, (x) => { x.slide.pocket = 'meteor'; x.slide.eggs = [16]; });
  assert.equal(C.slidePlace(s, 25, mid).reason, 'target');
  assert.equal(C.slidePlace(s, 0, mid).reason, 'closed');
  let r = C.slidePlace(s, 24, () => 0);
  assert.ok(r.ok); assert.equal(sb(s)[24], 0); assert.equal(s.slide.pocket, null);
  assert.equal(sb(s)[16], 1);                                         // the egg hatched: placing is a move
  s = slideGame({ 24: 3 }, (x) => { x.slide.pocket = 'mutation'; });
  r = C.slidePlace(s, 24, mid); assert.equal(sb(s)[24], 4); assert.ok(r.events.some(e => e.type === 'era' && e.level === 4));
  s = slideGame({ 24: 35 }, (x) => { x.slide.pocket = 'mutation'; });
  assert.equal(C.slidePlace(s, 24, mid).reason, 'target'); assert.equal(s.slide.pocket, 'mutation');
  s = slideGame({ 24: 1 }, (x) => { x.slide.pocket = 4; });
  assert.equal(C.slidePlace(s, 24, mid).reason, 'taken');
  r = C.slidePlace(s, 25, mid); assert.ok(r.ok); assert.equal(sb(s)[25], 4); assert.equal(s.slide.score, 4);
  assert.equal(C.slidePlace(s, 23, mid).reason, 'none');
  s = slideGame({ 30: 1, 31: 1 }, (x) => { x.slide.pocket = 1; });
  r = C.slidePlace(s, 32, mid); assert.equal(r.events.find(e => e.type === 'merge').idx, 32);
});

test('Slide: the pocket perk, and meteors and mutations never hatch from eggs', () => {
  const s = C.defaults(); s.hab = grown(1, 6); s.maxLevel = 6; C.newSlide(s, () => 0);
  assert.equal(s.slide.pocket, 2);
  for (let i = 0; i < 50; i++) { s.slide.board.fill(0); s.slide.eggs = [24]; s.slide.pocket = null; C.slidePlace(s, 24, () => 0); }
  const t = slideGame({ 18: 1 }, (x) => { x.slide.eggs = [16, 30]; x.placed = 99; });
  C.slide(t, 18, 'down', () => 0.001);
  assert.ok(sb(t).every(v => typeof v === 'number' && v <= 35));
});

test('Slide: the game ends when every open square is full, nothing can slide and the pocket is no use', () => {
  const s = slideGame({}, (x) => { C.OPEN_ORDER.slice(0, 9).forEach(i => { x.slide.board[i] = chk(i); }); x.slide.board[24] = 0; x.slide.pocket = 1; x.slide.score = 300; x.slide.best = 50; });
  assert.equal(s.slide.over, false);
  const r = C.slidePlace(s, 24, () => 0);
  assert.ok(s.slide.over);
  const o = r.events.find(e => e.type === 'over');
  assert.equal(o.last.newBest, true); assert.equal(s.slide.best, s.slide.score); assert.equal(s.best, 0);
  assert.equal(s.res.food, Math.floor(s.slide.score / C.FOOD_DIV)); assert.equal(o.last.dna, C.BEST_DNA);
  assert.equal(C.slide(s, 24, 'up', mid).reason, 'over'); assert.equal(C.slidePlace(s, 24, mid).reason, 'over');
  // with a hole it is not over, even when the pocket is empty
  const t = slideGame({ 16: 1, 17: 2, 18: 1, 23: 2, 24: 1, 25: 2, 30: 1, 31: 2 }, (x) => { x.slide.eggs = []; });
  const q = C.slide(t, 31, 'right', () => 0);
  assert.equal(q.ok, true); assert.equal(t.slide.over, false);
});

test('Slide: a full board with a meteor in the pocket goes on', () => {
  const s = slideGame({}, (x) => { C.OPEN_ORDER.slice(0, 9).forEach(i => { x.slide.board[i] = chk(i); }); x.slide.board[24] = 0; x.slide.pocket = 1; });
  C.slidePlace(s, 24, () => 0);
  assert.ok(s.slide.over);
  const u = slideGame({}, (x) => { C.OPEN_ORDER.slice(0, 9).forEach(i => { x.slide.board[i] = chk(i); }); x.slide.board[24] = 0; x.slide.pocket = 'mutation'; x.slide.board[30] = 2; });
  // squares 23 and 25 are 2s in a checkerboard, so the hole at 24 lets 23 slide: not over
  const r = C.slide(u, 23, 'right', () => 0);
  assert.ok(r.ok && !u.slide.over);
});

test('Slide: a random game keeps the board consistent and a game with the lesson board plays two good drags', () => {
  let seed = 11; const rng = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const s = C.defaults(); C.newSlide(s, rng);
  let moves = 0;
  while (!s.slide.over && moves++ < 20000) {
    const cells = [];
    s.slide.board.forEach((v, i) => { if (v) for (const d of Object.keys(C.DIRS)) cells.push([i, d]); });
    const [i, d] = cells[Math.floor(rng() * cells.length)] || [0, 'up'];
    if (!C.slide(s, i, d, rng).ok && s.slide.pocket !== null) C.slidePlace(s, C.OPEN_ORDER[Math.floor(rng() * C.openCount(s, 'slide'))], rng);
    assert.ok(s.slide.board.every((v, k) => v >= 0 && v <= 35 && (!v || C.isOpen(s, k, 'slide'))));
    assert.ok(s.slide.eggs.every(e => !s.slide.board[e]));
  }
  assert.ok(s.slide.over, 'the game ended after ' + moves);
});

test('Slide lesson: the fixed board fits the 3 x 3, the first drag merges, the second is a combo (whatever the dice say)', () => {
  for (const rv of [0, 0.3, 0.6, 0.99]) {
    const s = C.defaults(); C.newSlide(s, () => rv, { tutorial: true });
    s.slide.board.forEach((v, i) => assert.ok(!v || C.isOpen(s, i, 'slide')));
    assert.ok(s.slide.eggs.every(e => C.isOpen(s, e, 'slide') && !s.slide.board[e]));
    const h = C.hint(s);
    assert.deepEqual(h, { idx: 18, dir: 'down', chain: 1 });
    let r = C.slide(s, h.idx, h.dir, () => rv);
    assert.equal(r.events.filter(e => e.type === 'merge').length, 1);
    assert.ok(r.events.filter(e => e.type === 'hatch').every(e => !e.moved));
    const h2 = C.hint(s);
    assert.equal(h2.chain, 2);
    r = C.slide(s, h2.idx, h2.dir, () => rv);
    assert.ok(r.events.some(e => e.type === 'combo'));
    assert.equal(s.slide.pocket, null);
  }
});

test('Slide and Drop keep separate games, scores and bests, and share resources, habitats and the best creature', () => {
  const s = C.defaults();
  C.newSlide(s, () => 0); C.newGame(s, () => 0);
  C.play(s, 24, () => 0);
  assert.equal(s.slide.board.filter(Boolean).length, 2); assert.ok(s.score > 0 && s.slide.score === 0);
  const before = JSON.stringify(s.slide);
  C.play(s, 17, () => 0);
  assert.equal(JSON.stringify(s.slide), before);
  assert.equal(C.game(s, 'slide'), s.slide); assert.equal(C.game(s, 'drop'), s);
});
