/* Evolution Run: the rules and nothing else. No DOM, no timers, no global random.
 * Everything that needs chance takes a function rng() returning [0,1), and everything
 * that needs the time takes `now` in milliseconds, so the rules run in Node and are
 * easy to test. The screens live in app.js.
 *
 * A "piece" is an integer 1..35 (a creature), 'meteor' or 'mutation'.
 * The board is an array of 49 integers, 0 = empty, row by row from the top left.
 */
(function (root) {
  'use strict';

  var LEVELS = 35, SIZE = 7, CELLS = 49, VERSION = 2;
  var START_OPEN = 14;
  var MAX_BUILDERS = 2;
  var ERA_SPLIT = [[4, 'deep-sea'], [11, 'reef'], [15, 'shore'], [21, 'jungle'], [28, 'savanna'], [30, 'town'], [35, 'space']];

  // Economy (see docs/DESIGN.md)
  var FOOD_DIV = 10;            // one food for every 10 points at the end of a game
  var KNOW_FROM = 3;            // merges of this creature or higher give knowledge
  var BEST_DNA = 2;             // DNA for beating your best score
  var CHAIN_DNA_FROM = 3;       // a combo this long in one move gives DNA: 1 for three steps, 2 for four
  var START_FOOD = 0, START_DNA = 0;
  var MUTATION_BASE = 40;       // per mille, the draw chance of a mutation piece
  var METEOR_CHANCE = 50;       // per mille

  // Perks: every grown habitat gives one, the kind cycles with its number. Each kind stacks
  // `each` per habitat up to `cap` (pocket works differently: one stage per two habitats).
  var PERK_KINDS = ['pocket', 'food', 'shop', 'mutation', 'knowledge'];
  var PERK = {
    pocket: { cap: 4 },                 // stage of the creature waiting in the pocket at the start
    food: { each: 5, cap: 30 },         // percent more food at the end of a game
    shop: { each: 4, cap: 20 },         // percent off in the shop
    mutation: { each: 5, cap: 30 },     // per mille more chance of a mutation piece
    knowledge: { each: 1, cap: 3 }      // extra knowledge on a merge of four or more
  };

  // Squares open from the bottom row upwards, each row from the middle outwards.
  var OPEN_ORDER = [];
  (function () {
    var cols = [3, 2, 4, 1, 5, 0, 6];
    for (var r = SIZE - 1; r >= 0; r--) for (var i = 0; i < cols.length; i++) OPEN_ORDER.push(r * SIZE + cols[i]);
  })();

  function clampInt(v, lo, hi) { return Math.max(lo, Math.min(hi, Math.floor(v))); }
  function isPiece(p) { return (Number.isInteger(p) && p >= 1 && p <= LEVELS) || p === 'meteor' || p === 'mutation'; }

  // ---------- habitat numbers ----------
  function habitatFood(id) { return Math.round(30 * Math.pow(1.16, id - 1)); }
  function habitatKnowledge(id) { return id <= 2 ? 0 : Math.round(2 * Math.pow(1.15, id - 3)); }
  function growSeconds(id) { return Math.round(15 * Math.pow(id, 1.35)); }
  function dnaToFinish(remainMs) { return Math.max(1, Math.ceil(remainMs / 1000 / 300)); }
  function eraBoard(level) {
    for (var i = 0; i < ERA_SPLIT.length; i++) if (level <= ERA_SPLIT[i][0]) return ERA_SPLIT[i][1];
    return 'space';
  }

  // ---------- state ----------
  function defaults() {
    return {
      v: VERSION,
      board: new Array(CELLS).fill(0), next: 1, pocket: null,
      score: 0, best: 0, placed: 0, over: true, last: null, run: { know: 0, dna: 0 },
      res: { food: START_FOOD, knowledge: 0, dna: START_DNA },
      maxLevel: 1, hab: {},
      tutorialDone: false,
      settings: { sound: true, music: true, lang: '' }
    };
  }

  // A whole row opens when the best creature ever reached gets to each of these.
  var ROW_AT = [6, 12, 18, 24, 30];
  function openCount(s) {
    var rows = ROW_AT.filter(function (l) { return s.maxLevel >= l; }).length;
    return Math.min(CELLS, START_OPEN + rows * SIZE);
  }
  function openSet(s) {
    var n = openCount(s), o = {};
    for (var i = 0; i < n; i++) o[OPEN_ORDER[i]] = true;
    return o;
  }
  function isOpen(s, idx) { return OPEN_ORDER.indexOf(idx) < openCount(s) && idx >= 0; }

  // ---------- perks ----------
  function perkKind(id) { return PERK_KINDS[(id - 1) % PERK_KINDS.length]; }
  function perkPoints(s, kind) {
    var n = 0;
    for (var k in s.hab) if (s.hab[k].s === 'grown' && perkKind(+k) === kind) n++;
    return n;
  }
  // What the grown habitats give right now.
  function perks(s) {
    var p = function (k) { return perkPoints(s, k); };
    return {
      pocket: p('pocket') ? Math.min(PERK.pocket.cap, 1 + Math.floor(p('pocket') / 2)) : 0,
      food: Math.min(PERK.food.cap, PERK.food.each * p('food')),
      shop: Math.min(PERK.shop.cap, PERK.shop.each * p('shop')),
      mutation: Math.min(PERK.mutation.cap, PERK.mutation.each * p('mutation')),
      knowledge: Math.min(PERK.knowledge.cap, PERK.knowledge.each * p('knowledge'))
    };
  }
  function knowledgeFor(level, n, bonus) {
    if (level < KNOW_FROM) return 0;
    return Math.floor(level / KNOW_FROM) + (n >= 4 ? bonus : 0);
  }
  function foodFor(score, pct) { return Math.floor(Math.floor(score / FOOD_DIV) * (100 + pct) / 100); }

  function hasFree(s) {
    var o = openSet(s);
    for (var i = 0; i < CELLS; i++) if (o[i] && !s.board[i]) return true;
    return false;
  }
  function anyCreature(s, below) {
    for (var i = 0; i < CELLS; i++) if (s.board[i] > 0 && s.board[i] < (below || LEVELS + 1)) return true;
    return false;
  }
  function bestOnBoard(s) { return Math.max(1, Math.max.apply(null, s.board)); }
  function usable(s, p) {
    if (p === 'meteor') return anyCreature(s);
    if (p === 'mutation') return anyCreature(s, LEVELS);
    return false;
  }

  // The next piece: mostly low creatures (more variety as the player climbs),
  // now and then a special one once the board is not empty.
  function draw(s, rng) {
    if (s.placed >= 6 && anyCreature(s)) {
      var r = rng() * 1000;
      if (r < METEOR_CHANCE) return 'meteor';
      if (r < METEOR_CHANCE + MUTATION_BASE + perks(s).mutation && anyCreature(s, LEVELS)) return 'mutation';
    }
    var r = drawRange(s.maxLevel), total = 0, w = [], l;
    for (l = r[0]; l <= r[1]; l++) { w[l] = (r[1] - l + 1) * (r[1] - l + 1); total += w[l]; }
    var x = rng() * total;
    for (l = r[0]; l <= r[1]; l++) { x -= w[l]; if (x < 0) return l; }
    return r[0];
  }

  // A sliding window: the top creature on offer stays DRAW_GAP below the best ever reached and the
  // window is at most seven wide, so as the player moves on the lowest creatures stop coming.
  var DRAW_GAP = 3;
  function drawRange(best) {
    var top = Math.max(1, best - DRAW_GAP);
    return [Math.max(1, top - 6), top];
  }

  function newGame(s, rng, opts) {
    s.board = new Array(CELLS).fill(0);
    s.score = 0; s.placed = 0; s.over = false; s.last = null; s.pocket = null;
    s.run = { know: 0, dna: 0 };
    if (opts && opts.tutorial) {
      // Two 1s side by side and two 2s waiting: placing a 1 at square 45 merges and chains.
      s.board[43] = 1; s.board[44] = 1; s.board[46] = 2; s.board[38] = 2;
      s.next = 1;
    } else {
      var pk = perks(s).pocket;
      if (pk) s.pocket = Math.min(pk, s.maxLevel);
      s.next = draw(s, rng);
    }
    return s;
  }

  function flood(board, idx) {
    var L = board[idx], seen = {}, stack = [idx], out = [];
    seen[idx] = true;
    while (stack.length) {
      var c = stack.pop(); out.push(c);
      var r = Math.floor(c / SIZE), col = c % SIZE, nb = [];
      if (r > 0) nb.push(c - SIZE);
      if (r < SIZE - 1) nb.push(c + SIZE);
      if (col > 0) nb.push(c - 1);
      if (col < SIZE - 1) nb.push(c + 1);
      for (var i = 0; i < nb.length; i++) if (!seen[nb[i]] && board[nb[i]] === L) { seen[nb[i]] = true; stack.push(nb[i]); }
    }
    return out;
  }

  function reach(s, level, ev) {
    if (level <= s.maxLevel) return;
    s.maxLevel = level;
    ev.push({ type: 'era', level: level });
  }

  // Returns the length of the combo (1 = a single merge, 0 = nothing merged).
  function resolve(s, idx, ev) {
    var chain = 0, bonus = perks(s).knowledge;
    while (s.board[idx] > 0) {
      var L = s.board[idx], group = flood(s.board, idx);
      if (group.length < 3) break;
      chain++;
      for (var i = 0; i < group.length; i++) s.board[group[i]] = 0;
      var pts = (group.length + 2) * L * 6 * chain * (L === LEVELS ? 2 : 1);
      s.score += pts;
      var k = knowledgeFor(L, group.length, bonus);
      if (k) { s.res.knowledge += k; s.run.know += k; }
      ev.push({ type: 'merge', idx: idx, cells: group, from: L, to: L < LEVELS ? L + 1 : 0, n: group.length, chain: chain, points: pts, knowledge: k });
      if (chain > 1) ev.push({ type: 'combo', chain: chain, idx: idx });
      if (L === LEVELS) break;
      s.board[idx] = L + 1;
      reach(s, L + 1, ev);
    }
    return chain;
  }
  function chainDna(s, chain, ev) {
    if (chain < CHAIN_DNA_FROM) return;
    var n = chain - CHAIN_DNA_FROM + 1; // a square has four sides, so a combo cannot be longer than four
    s.res.dna += n; s.run.dna += n;
    ev.push({ type: 'dna', n: n, why: 'chain' });
  }

  function checkOver(s, ev) {
    if (s.over) return;
    if (hasFree(s) || usable(s, s.next) || usable(s, s.pocket)) return;
    s.over = true;
    var food = foodFor(s.score, perks(s).food);
    var isBest = s.score > s.best, dna = isBest && s.best > 0 ? BEST_DNA : 0;
    s.res.food += food; s.res.dna += dna;
    if (isBest) s.best = s.score;
    s.last = { score: s.score, best: s.best, newBest: isBest, food: food, knowledge: s.run.know, dna: s.run.dna + dna };
    ev.push({ type: 'over', last: s.last });
  }

  // Tap square idx with whatever is in the next spot.
  function play(s, idx, rng) {
    var ev = [];
    if (s.over) return { ok: false, reason: 'over', events: ev };
    if (!Number.isInteger(idx) || idx < 0 || idx >= CELLS || !isOpen(s, idx)) return { ok: false, reason: 'closed', events: ev };
    var p = s.next;
    if (p === 'meteor') {
      if (!s.board[idx]) return { ok: false, reason: 'target', events: ev };
      s.board[idx] = 0;
      ev.push({ type: 'meteor', idx: idx });
    } else if (p === 'mutation') {
      if (!s.board[idx] || s.board[idx] >= LEVELS) return { ok: false, reason: 'target', events: ev };
      s.board[idx]++;
      ev.push({ type: 'mutation', idx: idx });
      reach(s, s.board[idx], ev);
      chainDna(s, resolve(s, idx, ev), ev);
    } else {
      if (s.board[idx]) return { ok: false, reason: 'taken', events: ev };
      s.board[idx] = p;
      s.score += p;
      s.placed++;
      ev.push({ type: 'place', idx: idx, level: p });
      chainDna(s, resolve(s, idx, ev), ev);
    }
    s.next = draw(s, rng);
    checkOver(s, ev);
    return { ok: true, events: ev };
  }

  // Put the next piece aside, or swap it with the one already there.
  function pocket(s, rng) {
    var ev = [];
    if (s.over) return { ok: false, reason: 'over', events: ev };
    if (s.pocket === null) { s.pocket = s.next; s.next = draw(s, rng); }
    else { var t = s.pocket; s.pocket = s.next; s.next = t; }
    ev.push({ type: 'pocket' });
    checkOver(s, ev);
    return { ok: true, events: ev };
  }

  // ---------- habitats ----------
  function growingCount(s) {
    var n = 0;
    for (var k in s.hab) if (s.hab[k].s === 'growing') n++;
    return n;
  }
  function canGrow(s, id) {
    if (!Number.isInteger(id) || id < 1 || id > LEVELS || id > s.maxLevel) return 'locked';
    if (s.hab[id]) return 'exists';
    if (growingCount(s) >= MAX_BUILDERS) return 'busy';
    if (s.res.food < habitatFood(id) || s.res.knowledge < habitatKnowledge(id)) return 'poor';
    return '';
  }
  function startGrow(s, id, now) {
    var why = canGrow(s, id);
    if (why) return { ok: false, reason: why };
    s.res.food -= habitatFood(id); s.res.knowledge -= habitatKnowledge(id);
    s.hab[id] = { s: 'growing', start: now, end: now + growSeconds(id) * 1000 };
    return { ok: true };
  }
  function finish(s, id) { s.hab[id] = { s: 'grown' }; }
  function tick(s, now) {
    var ev = [];
    for (var k in s.hab) {
      var h = s.hab[k];
      if (h.s === 'growing' && now >= h.end) { finish(s, +k); ev.push({ type: 'grown', id: +k }); }
    }
    return ev;
  }
  function finishNow(s, id, now) {
    var h = s.hab[id];
    if (!h || h.s !== 'growing') return { ok: false, reason: 'none' };
    var cost = dnaToFinish(Math.max(0, h.end - now));
    if (s.res.dna < cost) return { ok: false, reason: 'poor', cost: cost };
    s.res.dna -= cost;
    finish(s, id);
    return { ok: true, cost: cost };
  }

  // ---------- shop ----------
  function creatureCost(l) { return Math.round(8 * Math.pow(1.5, l - 1)); }
  var SHOP_METEOR = 40, SHOP_MUTATION = 80;
  function shopItems(s) {
    var out = [], top = Math.min(12, s.maxLevel), off = perks(s).shop;
    var price = function (c) { return Math.max(1, Math.round(c * (100 - off) / 100)); };
    for (var l = 1; l <= top; l++) out.push({ piece: l, cost: price(creatureCost(l)) });
    out.push({ piece: 'meteor', cost: price(SHOP_METEOR) }, { piece: 'mutation', cost: price(SHOP_MUTATION) });
    return out;
  }
  function buy(s, piece) {
    var item = shopItems(s).filter(function (i) { return i.piece === piece; })[0];
    if (!item) return { ok: false, reason: 'none' };
    if (s.pocket !== null) return { ok: false, reason: 'full' };
    if (s.res.food < item.cost) return { ok: false, reason: 'poor' };
    s.res.food -= item.cost;
    s.pocket = piece;
    return { ok: true };
  }

  // ---------- saving and loading ----------
  function serialize(s) { return JSON.stringify(s); }

  function num(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi; }
  function int(v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi; }
  var BIG = 1e9, TIME_MAX = 8.64e15;

  // Returns a fresh, clean state, or null if anything is wrong. Imported files are untrusted.
  function load(text, now) {
    var d;
    try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return null; }
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== VERSION) return null;
    var s = defaults();
    if (!Array.isArray(d.board) || d.board.length !== CELLS) return null;
    for (var i = 0; i < CELLS; i++) { if (!int(d.board[i], 0, LEVELS)) return null; }
    if (!isPiece(d.next)) return null;
    if (d.pocket !== null && !isPiece(d.pocket)) return null;
    if (!int(d.score, 0, BIG) || !int(d.best, 0, BIG) || !int(d.placed, 0, BIG)) return null;
    if (typeof d.over !== 'boolean' || typeof d.tutorialDone !== 'boolean') return null;
    if (!d.run || !int(d.run.know, 0, BIG) || !int(d.run.dna, 0, BIG)) return null;
    if (!d.res || !int(d.res.food, 0, BIG) || !int(d.res.knowledge, 0, BIG) || !int(d.res.dna, 0, BIG)) return null;
    if (!int(d.maxLevel, 1, LEVELS)) return null;
    if (!d.settings || typeof d.settings.sound !== 'boolean' || typeof d.settings.music !== 'boolean' ||
        ['', 'en', 'es'].indexOf(d.settings.lang) < 0) return null;
    if (!d.hab || typeof d.hab !== 'object' || Array.isArray(d.hab)) return null;
    var hab = {}, keys = Object.keys(d.hab);
    for (var k = 0; k < keys.length; k++) {
      var id = Number(keys[k]), h = d.hab[keys[k]];
      if (!int(id, 1, LEVELS) || String(id) !== keys[k] || id > d.maxLevel || !h || typeof h !== 'object') return null;
      if (h.s === 'growing') {
        if (!num(h.start, 0, TIME_MAX) || !num(h.end, 0, TIME_MAX)) return null;
        hab[id] = { s: 'growing', start: h.start, end: Math.min(h.end, now + growSeconds(id) * 1000) };
      } else if (h.s === 'grown') {
        hab[id] = { s: 'grown' };
      } else return null;
    }
    s.hab = hab;
    var open = openSet({ hab: hab });
    for (i = 0; i < CELLS; i++) if (d.board[i] && !open[i]) return null;
    s.board = d.board.slice(); s.next = d.next; s.pocket = d.pocket;
    s.score = d.score; s.best = d.best; s.placed = d.placed; s.over = d.over; s.tutorialDone = d.tutorialDone;
    s.res = { food: d.res.food, knowledge: d.res.knowledge, dna: d.res.dna };
    s.maxLevel = d.maxLevel; s.run = { know: d.run.know, dna: d.run.dna };
    s.settings = { sound: d.settings.sound, music: d.settings.music, lang: d.settings.lang };
    if (d.last && typeof d.last === 'object' && int(d.last.score, 0, BIG) && int(d.last.best, 0, BIG) &&
        int(d.last.food, 0, BIG) && int(d.last.knowledge, 0, BIG) && int(d.last.dna, 0, BIG) && typeof d.last.newBest === 'boolean') {
      s.last = { score: d.last.score, best: d.last.best, newBest: d.last.newBest, food: d.last.food, knowledge: d.last.knowledge, dna: d.last.dna };
    }
    return s;
  }

  var Core = {
    LEVELS: LEVELS, SIZE: SIZE, CELLS: CELLS, OPEN_ORDER: OPEN_ORDER, MAX_BUILDERS: MAX_BUILDERS, START_OPEN: START_OPEN, ROW_AT: ROW_AT,
    FOOD_DIV: FOOD_DIV, KNOW_FROM: KNOW_FROM, BEST_DNA: BEST_DNA, PERK_KINDS: PERK_KINDS, PERK: PERK,
    defaults: defaults, newGame: newGame, draw: draw, play: play, pocket: pocket,
    openCount: openCount, drawRange: drawRange, isOpen: isOpen, hasFree: hasFree, bestOnBoard: bestOnBoard, eraBoard: eraBoard, usable: usable,
    habitatFood: habitatFood, habitatKnowledge: habitatKnowledge, growSeconds: growSeconds, dnaToFinish: dnaToFinish,
    perkKind: perkKind, perks: perks, knowledgeFor: knowledgeFor, foodFor: foodFor,
    canGrow: canGrow, startGrow: startGrow, tick: tick, finishNow: finishNow,
    shopItems: shopItems, buy: buy, serialize: serialize, load: load
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof self !== 'undefined' ? self : this);
