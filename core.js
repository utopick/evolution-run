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

  var LEVELS = 35, SIZE = 7, CELLS = 49, VERSION = 3;
  var START_OPEN = 9;           // the middle 3 x 3, in both modes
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

  // Squares open ring by ring from the middle (the same order in both modes). Inside a ring they open from the
  // middle of each side outwards, taking the four sides in turn, and the corners come last.
  var OPEN_ORDER = [];
  (function () {
    var seen = {}, mid = (SIZE - 1) / 2;
    function add(r, c) { var i = r * SIZE + c; if (!seen[i]) { seen[i] = true; OPEN_ORDER.push(i); } }
    add(mid, mid);
    for (var ring = 1; ring <= mid; ring++) {
      for (var d = 0; d <= ring; d++) {
        for (var o = 0; o < 2; o++) {
          var off = o ? d : -d;
          add(mid - ring, mid + off); add(mid + off, mid + ring); add(mid + ring, mid + off); add(mid + off, mid - ring);
        }
      }
    }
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
  function slideDefaults() {
    return { board: new Array(CELLS).fill(0), eggs: [], eggLv: [], pocket: null, score: 0, best: 0, placed: 0, over: true, last: null, run: { know: 0, dna: 0 } };
  }
  function defaults() {
    return {
      v: VERSION,
      mode: 'slide',
      board: new Array(CELLS).fill(0), next: 1, pocket: null,
      score: 0, best: 0, placed: 0, over: true, last: null, run: { know: 0, dna: 0 },
      slide: slideDefaults(),
      res: { food: START_FOOD, knowledge: 0, dna: START_DNA },
      maxLevel: 1, hab: {},
      tutorialDone: false, dropIntroDone: false,
      settings: { sound: true, music: true, lang: '' }
    };
  }

  // Drop: a whole ring (16 squares, then 24) opens when the best creature ever reached gets to each of these.
  var RING_AT = [6, 18], RING_SIZE = [16, 24];
  // Slide: one square opens for every grown habitat, and the last five when the best creature reaches 31 to 35.
  var SLIDE_EXTRA_AT = [31, 32, 33, 34, 35];
  function grownCount(s) {
    var n = 0;
    for (var k in s.hab) if (s.hab[k].s === 'grown') n++;
    return n;
  }
  function openCount(s, mode) {
    var n = START_OPEN;
    if (mode === 'slide') {
      n += grownCount(s) + SLIDE_EXTRA_AT.filter(function (l) { return s.maxLevel >= l; }).length;
    } else {
      for (var i = 0; i < RING_AT.length; i++) if (s.maxLevel >= RING_AT[i]) n += RING_SIZE[i];
    }
    return Math.min(CELLS, n);
  }
  function openSet(s, mode) {
    var n = openCount(s, mode), o = {};
    for (var i = 0; i < n; i++) o[OPEN_ORDER[i]] = true;
    return o;
  }
  function isOpen(s, idx, mode) { return idx >= 0 && OPEN_ORDER.indexOf(idx) < openCount(s, mode); }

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
    var o = openSet(s, 'drop');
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
    return drawCreature(s, rng);
  }

  // The next creature: the draw scans down from the top of the table with Human Age's odds, one in
  // ten g plus one for each creature g, so the floor comes most of the time and each creature
  // above it is rarer than the one below.
  function drawCreature(s, rng) {
    var r = drawRange(s.maxLevel), l;
    for (l = r[1]; l > r[0]; l--) if (rng() < 1 / (10 * l + 1)) return l;
    return r[0];
  }

  // The table on offer: Human Age's spawn table (TokensSpawnConfig) as a formula. Its min column
  // rises one step every five ages and its max column runs one below the age, so here the floor
  // rises one step every five creatures and the top stays two below the best ever reached. As the
  // player climbs, the floor rises past the lowest creatures and they stop coming.
  function drawRange(best) {
    var floor = Math.max(1, Math.floor((best - 1) / 5));
    return [floor, Math.max(floor, best - 2)];
  }

  function newGame(s, rng, opts) {
    s.board = new Array(CELLS).fill(0);
    s.score = 0; s.placed = 0; s.over = false; s.last = null; s.pocket = null;
    s.run = { know: 0, dna: 0 };
    if (opts && opts.tutorial) {
      // Inside the middle 3 x 3: 1s above and below the centre, 2s left and right of it. A 1 on the centre
      // (square 24) merges the three 1s into a 2, which joins the two 2s: a combo.
      s.board[17] = 1; s.board[31] = 1; s.board[23] = 2; s.board[25] = 2;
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

  // Clears a group, scores it and puts the next creature on `idx` (g is the game: the state itself in Drop, s.slide in Slide).
  function doMerge(s, g, ev, group, idx, L, chain, bonus) {
    for (var i = 0; i < group.length; i++) g.board[group[i]] = 0;
    var pts = (group.length + 2) * L * 6 * chain * (L === LEVELS ? 2 : 1);
    g.score += pts;
    var k = knowledgeFor(L, group.length, bonus);
    if (k) { s.res.knowledge += k; g.run.know += k; }
    ev.push({ type: 'merge', idx: idx, cells: group, from: L, to: L < LEVELS ? L + 1 : 0, n: group.length, chain: chain, points: pts, knowledge: k });
    if (chain > 1) ev.push({ type: 'combo', chain: chain, idx: idx });
    if (L < LEVELS) { g.board[idx] = L + 1; reach(s, L + 1, ev); }
  }

  // Drop: returns the length of the combo (1 = a single merge, 0 = nothing merged).
  function resolve(s, idx, ev) {
    var chain = 0, bonus = perks(s).knowledge;
    while (s.board[idx] > 0) {
      var L = s.board[idx], group = flood(s.board, idx);
      if (group.length < 3) break;
      chain++;
      doMerge(s, s, ev, group, idx, L, chain, bonus);
      if (L === LEVELS) break;
    }
    return chain;
  }
  function chainDna(s, g, chain, ev) {
    if (chain < CHAIN_DNA_FROM) return;
    var n = chain - CHAIN_DNA_FROM + 1; // three merges give 1, four give 2 (a Slide combo can run longer)
    s.res.dna += n; g.run.dna += n;
    ev.push({ type: 'dna', n: n, why: 'chain' });
  }

  function endGame(s, g, ev) {
    g.over = true;
    var food = foodFor(g.score, perks(s).food);
    var isBest = g.score > g.best, dna = isBest && g.best > 0 ? BEST_DNA : 0;
    s.res.food += food; s.res.dna += dna;
    if (isBest) g.best = g.score;
    g.last = { score: g.score, best: g.best, newBest: isBest, food: food, knowledge: g.run.know, dna: g.run.dna + dna };
    ev.push({ type: 'over', last: g.last });
  }
  function checkOver(s, ev) {
    if (s.over) return;
    if (hasFree(s) || usable(s, s.next) || usable(s, s.pocket)) return;
    endGame(s, s, ev);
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
      chainDna(s, s, resolve(s, idx, ev), ev);
    } else {
      if (s.board[idx]) return { ok: false, reason: 'taken', events: ev };
      s.board[idx] = p;
      s.score += p;
      s.placed++;
      ev.push({ type: 'place', idx: idx, level: p });
      chainDna(s, s, resolve(s, idx, ev), ev);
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

  // ---------- Slide mode (the game lives in s.slide) ----------
  var DIRS = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
  var EGGS_BASE = 2, EGGS_MORE = 3, EGGS_MORE_AT = 25;  // eggs per move, and the open squares from which there are three
  var MUTATION_COMBO2 = 4;                               // a combo of 2 gives a mutation with this many times the perk's per mille

  function game(s, mode) { return mode === 'slide' ? s.slide : s; }
  function slideFree(s) {
    var o = openSet(s, 'slide'), out = [];
    for (var i = 0; i < CELLS; i++) if (o[i] && !s.slide.board[i]) out.push(i);
    return out;
  }
  function pickSome(list, n, rng) {
    var a = list.slice(), out = [];
    while (out.length < n && a.length) out.push(a.splice(Math.floor(rng() * a.length), 1)[0]);
    return out;
  }
  function planEggs(s, rng, ev) {
    var g = s.slide, n = openCount(s, 'slide') >= EGGS_MORE_AT ? EGGS_MORE : EGGS_BASE;
    g.eggs = pickSome(slideFree(s), n, rng);
    g.eggLv = g.eggs.map(function () { return drawCreature(s, rng); });   // what will hatch is known (and shown) in advance
    ev.push({ type: 'eggs', eggs: g.eggs.slice(), levels: g.eggLv.slice() });
  }
  // An egg whose square got taken moves to another empty square that has no egg, before anything hatches.
  function moveEggs(s, rng, ev) {
    var g = s.slide, o = openSet(s, 'slide');
    g.eggs.forEach(function (e, i) {
      if (o[e] && !g.board[e]) return;
      var f = slideFree(s).filter(function (c) { return g.eggs.indexOf(c) < 0; });
      if (!f.length) { g.eggs[i] = -1; return; }
      var to = f[Math.floor(rng() * f.length)];
      ev.push({ type: 'eggmove', from: e, to: to, level: g.eggLv[i] });
      g.eggs[i] = to;
    });
    g.eggLv = g.eggLv.filter(function (l, i) { return g.eggs[i] >= 0; });
    g.eggs = g.eggs.filter(function (e) { return e >= 0; });
  }
  // Returns the squares that hatched. A missing level (an egg set by hand) is drawn now.
  function hatch(s, rng, ev) {
    var g = s.slide, hot = {};
    g.eggs.forEach(function (e, i) {
      var l = g.eggLv && g.eggLv[i] > 0 ? g.eggLv[i] : drawCreature(s, rng);
      g.board[e] = l; hot[e] = true; ev.push({ type: 'hatch', idx: e, level: l });
    });
    g.eggs = []; g.eggLv = [];
    return hot;
  }

  function newSlide(s, rng, opts) {
    var g = s.slide = slideDefaults(), ev = [];
    g.over = false;
    if (opts && opts.tutorial) {
      // The middle 3 x 3 (found by a search, see tests): dragging the 1 on square 18 down lands it by the pair on
      // 30 and 31 and they merge; the eggs hatch on 23 and 25, and the second drag, picked by hint(), is a combo.
      [[16, 2], [17, 1], [18, 1], [24, 2], [30, 1], [31, 1]].forEach(function (p) { g.board[p[0]] = p[1]; });
      g.eggs = [23, 25]; g.eggLv = [1, 1];
    } else {
      var pk = perks(s).pocket;
      if (pk) g.pocket = Math.min(pk, s.maxLevel);
      var r = drawRange(s.maxLevel), n = rng() < 0.5 ? 2 : 3, o = openSet(s, 'slide'), tries = 0, picked;
      var cand = Object.keys(o).map(Number);
      do {
        picked = [];
        pickSome(cand, cand.length, rng).forEach(function (i) {
          if (picked.length >= n) return;
          var rr = Math.floor(i / SIZE), cc = i % SIZE;
          if (!picked.some(function (j) { return Math.abs(Math.floor(j / SIZE) - rr) + Math.abs(j % SIZE - cc) === 1; })) picked.push(i);
        });
      } while (picked.length < n && ++tries < 100);
      picked.forEach(function (i) { g.board[i] = Math.min(r[1], r[0] + (rng() < 0.5 ? 0 : 1)); });
      planEggs(s, rng, ev);
    }
    return s;
  }

  // The line that moves when the creature on idx is dragged: itself and the creatures right in front of it,
  // and how many squares it can go (k). Eggs do not block; closed squares, the edge and creatures do.
  function slideLine(s, idx, dir) {
    var g = s.slide, d = DIRS[dir], o = openSet(s, 'slide');
    var step = function (i) {
      var r = Math.floor(i / SIZE) + d[0], c = i % SIZE + d[1];
      if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return -1;
      return o[r * SIZE + c] ? r * SIZE + c : -1;
    };
    var line = [idx], cur = idx, nx, k = 0;
    while ((nx = step(cur)) >= 0 && g.board[nx]) { line.push(nx); cur = nx; }
    while ((nx = step(cur)) >= 0 && !g.board[nx]) { k++; cur = nx; }
    return { line: line, k: k };
  }

  // Where a merged group puts its new creature: on a square that just moved or was just made (`hot`), the furthest
  // along the drag; for a group made by hatching (no drag) the hatched square nearest the middle of the group;
  // with no hot square at all, the square nearest the middle.
  function mergeSpot(group, hot, dd) {
    var best = -1, bv = 0, i, mr = 0, mc = 0, drag = dd[0] || dd[1];
    group.forEach(function (c) { mr += Math.floor(c / SIZE); mc += c % SIZE; });
    mr /= group.length; mc /= group.length;
    for (i = 0; i < group.length; i++) {
      var c = group[i];
      if (!hot[c]) continue;
      var v = drag ? Math.floor(c / SIZE) * dd[0] + c % SIZE * dd[1] : -(Math.pow(Math.floor(c / SIZE) - mr, 2) + Math.pow(c % SIZE - mc, 2));
      if (best < 0 || v > bv || (v === bv && c < best)) { best = c; bv = v; }
    }
    if (best >= 0) return best;
    group.forEach(function (c) {
      var d2 = Math.pow(Math.floor(c / SIZE) - mr, 2) + Math.pow(c % SIZE - mc, 2);
      if (best < 0 || d2 < bv) { best = c; bv = d2; }
    });
    return best;
  }
  // Merge every group of three or more, then look again with the results, until nothing joins. Returns the combo length.
  function slideMerges(s, ev, hot, dd) {
    var g = s.slide, bonus = perks(s).knowledge, chain = 0;
    for (;;) {
      var seen = {}, groups = [];
      for (var i = 0; i < CELLS; i++) {
        if (!(g.board[i] > 0) || seen[i]) continue;
        var grp = flood(g.board, i);
        grp.forEach(function (c) { seen[c] = true; });
        if (grp.length >= 3) groups.push(grp);
      }
      if (!groups.length) return chain;
      chain++;
      var next = {};
      groups.forEach(function (grp) {
        var L = g.board[grp[0]], at = mergeSpot(grp, hot, dd);
        doMerge(s, g, ev, grp, at, L, chain, bonus);
        if (L < LEVELS) next[at] = true;
      });
      hot = next;
    }
  }
  function anySlide(s) {
    var g = s.slide;
    for (var i = 0; i < CELLS; i++) {
      if (!(g.board[i] > 0)) continue;
      for (var d in DIRS) if (slideLine(s, i, d).k > 0) return true;
    }
    return false;
  }
  function slideUsable(s, p) {
    var g = s.slide;
    if (p === null) return false;
    if (p === 'meteor') return anyCreature(g);
    if (p === 'mutation') return anyCreature(g, LEVELS);
    return slideFree(s).length > 0;
  }
  // Merges (and their combos), then DNA and a mutation for a big combo.
  function settle(s, rng, ev, hot, dir) {
    var g = s.slide, chain = slideMerges(s, ev, hot, DIRS[dir] || [0, 0]);
    chainDna(s, g, chain, ev);
    if (g.pocket === null && (chain >= 3 || (chain === 2 && perks(s).mutation && rng() * 1000 < MUTATION_COMBO2 * perks(s).mutation))) {
      g.pocket = 'mutation'; ev.push({ type: 'gift' });
    }
  }
  // After a slide or a placement: merges, then the eggs move off taken squares and hatch, then what the hatchlings
  // make merges too (a group made by hatching puts its creature on the hatched square nearest its middle), new eggs, the end.
  function afterMove(s, rng, ev, hot, dir) {
    var g = s.slide;
    settle(s, rng, ev, hot, dir);
    moveEggs(s, rng, ev);
    settle(s, rng, ev, hatch(s, rng, ev), '');
    planEggs(s, rng, ev);
    if (!anySlide(s) && !slideUsable(s, g.pocket)) endGame(s, g, ev);
  }

  // Drag the creature on idx in direction 'up' | 'down' | 'left' | 'right'.
  function slide(s, idx, dir, rng) {
    var ev = [], g = s.slide;
    if (g.over) return { ok: false, reason: 'over', events: ev };
    if (!DIRS[dir] || !Number.isInteger(idx) || idx < 0 || idx >= CELLS || !(g.board[idx] > 0)) return { ok: false, reason: 'empty', events: ev };
    var L = slideLine(s, idx, dir);
    if (!L.k) return { ok: false, reason: 'still', events: ev };   // nothing moves: free
    var delta = DIRS[dir][0] * SIZE + DIRS[dir][1], hot = {};
    for (var i = L.line.length - 1; i >= 0; i--) {                  // the front one first, so nobody lands on anybody
      var from = L.line[i], to = from + delta * L.k;
      g.board[to] = g.board[from]; g.board[from] = 0; hot[to] = true;
      ev.push({ type: 'move', from: from, to: to, level: g.board[to] });
    }
    afterMove(s, rng, ev, hot, dir);
    return { ok: true, events: ev };
  }

  // Drag what is in the pocket onto square idx.
  function slidePlace(s, idx, rng) {
    var ev = [], g = s.slide, p = g.pocket, hot = {};
    if (g.over) return { ok: false, reason: 'over', events: ev };
    if (p === null) return { ok: false, reason: 'none', events: ev };
    if (!Number.isInteger(idx) || idx < 0 || idx >= CELLS || !isOpen(s, idx, 'slide')) return { ok: false, reason: 'closed', events: ev };
    if (p === 'meteor') {
      if (!g.board[idx]) return { ok: false, reason: 'target', events: ev };
      g.board[idx] = 0; ev.push({ type: 'meteor', idx: idx });
    } else if (p === 'mutation') {
      if (!g.board[idx] || g.board[idx] >= LEVELS) return { ok: false, reason: 'target', events: ev };
      g.board[idx]++; hot[idx] = true; ev.push({ type: 'mutation', idx: idx });
      reach(s, g.board[idx], ev);
    } else {
      if (g.board[idx]) return { ok: false, reason: 'taken', events: ev };
      g.board[idx] = p; hot[idx] = true; g.score += p; g.placed++;
      ev.push({ type: 'place', idx: idx, level: p });
    }
    g.pocket = null;
    afterMove(s, rng, ev, hot, '');
    return { ok: true, events: ev };
  }

  // The best drag to point at in the lesson: the one with the longest combo (then the first found).
  function hint(s) {
    var best = null, g = s.slide;
    for (var i = 0; i < CELLS; i++) {
      if (!(g.board[i] > 0)) continue;
      for (var d in DIRS) {
        if (!slideLine(s, i, d).k) continue;
        var copy = JSON.parse(JSON.stringify(s)), r = slide(copy, i, d, function () { return 0.99; });
        var chain = 0;   // only the combo the drag itself makes: what the eggs will do is not for the player to plan
        for (var k = 0; k < r.events.length && r.events[k].type !== 'eggmove' && r.events[k].type !== 'hatch'; k++) if (r.events[k].type === 'merge') chain = Math.max(chain, r.events[k].chain);
        if (!best || chain > best.chain) best = { idx: i, dir: d, chain: chain };
      }
    }
    return best;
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

  // The parts of a game both modes have. Returns a clean game object, or null if anything is wrong.
  // `open` is the set of open squares of that mode, `slideMode` says which extra field to expect.
  function loadGame(d, open, slideMode) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.board) || d.board.length !== CELLS) return null;
    for (var i = 0; i < CELLS; i++) if (!int(d.board[i], 0, LEVELS) || (d.board[i] && !open[i])) return null;
    if (d.pocket !== null && !isPiece(d.pocket)) return null;
    if (!int(d.score, 0, BIG) || !int(d.best, 0, BIG) || !int(d.placed, 0, BIG) || typeof d.over !== 'boolean') return null;
    if (!d.run || !int(d.run.know, 0, BIG) || !int(d.run.dna, 0, BIG)) return null;
    var g = { board: d.board.slice(), pocket: d.pocket, score: d.score, best: d.best, placed: d.placed, over: d.over, last: null, run: { know: d.run.know, dna: d.run.dna } };
    if (slideMode) {
      if (!Array.isArray(d.eggs) || d.eggs.length > EGGS_MORE) return null;
      for (i = 0; i < d.eggs.length; i++) if (!int(d.eggs[i], 0, CELLS - 1) || !open[d.eggs[i]] || d.board[d.eggs[i]] || d.eggs.indexOf(d.eggs[i]) !== i) return null;
      g.eggs = d.eggs.slice();
      var lv = Array.isArray(d.eggLv) && d.eggLv.length === d.eggs.length && d.eggLv.every(function (l) { return int(l, 1, LEVELS); });
      g.eggLv = lv ? d.eggLv.slice() : d.eggs.map(function () { return 1; });   // an older save did not know yet
    } else {
      if (!isPiece(d.next)) return null;
      g.next = d.next;
    }
    if (d.last && typeof d.last === 'object' && int(d.last.score, 0, BIG) && int(d.last.best, 0, BIG) &&
        int(d.last.food, 0, BIG) && int(d.last.knowledge, 0, BIG) && int(d.last.dna, 0, BIG) && typeof d.last.newBest === 'boolean') {
      g.last = { score: d.last.score, best: d.last.best, newBest: d.last.newBest, food: d.last.food, knowledge: d.last.knowledge, dna: d.last.dna };
    }
    return g;
  }

  // Returns a fresh, clean state, or null if anything is wrong. Imported files are untrusted.
  // A version 2 save (before Slide) keeps its resources, habitats, best creature, settings and best score
  // (as Drop's best); the game that was running is dropped.
  function load(text, now) {
    var d;
    try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return null; }
    if (!d || typeof d !== 'object' || Array.isArray(d) || (d.v !== VERSION && d.v !== 2)) return null;
    var s = defaults(), i;
    if (typeof d.tutorialDone !== 'boolean') return null;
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
    s.hab = hab; s.maxLevel = d.maxLevel;
    s.res = { food: d.res.food, knowledge: d.res.knowledge, dna: d.res.dna };
    s.settings = { sound: d.settings.sound, music: d.settings.music, lang: d.settings.lang };
    if (d.v === 2) {
      if (!int(d.best, 0, BIG)) return null;
      s.best = d.best;
      s.dropIntroDone = d.tutorialDone;   // they know Drop; the Slide lesson is still new to them
      return s;
    }
    if (typeof d.dropIntroDone !== 'boolean' || ['slide', 'drop'].indexOf(d.mode) < 0) return null;
    var gd = loadGame(d, openSet(s, 'drop'), false), gs = loadGame(d.slide, openSet(s, 'slide'), true);
    if (!gd || !gs) return null;
    s.mode = d.mode; s.tutorialDone = d.tutorialDone; s.dropIntroDone = d.dropIntroDone;
    for (i in gd) s[i] = gd[i];
    s.slide = gs;
    return s;
  }

  var Core = {
    LEVELS: LEVELS, SIZE: SIZE, CELLS: CELLS, OPEN_ORDER: OPEN_ORDER, MAX_BUILDERS: MAX_BUILDERS, START_OPEN: START_OPEN, RING_AT: RING_AT, DIRS: DIRS,
    FOOD_DIV: FOOD_DIV, KNOW_FROM: KNOW_FROM, BEST_DNA: BEST_DNA, PERK_KINDS: PERK_KINDS, PERK: PERK,
    defaults: defaults, newGame: newGame, draw: draw, play: play, pocket: pocket,
    game: game, newSlide: newSlide, slide: slide, slidePlace: slidePlace, hint: hint, slideFree: slideFree, grownCount: grownCount,
    openCount: openCount, drawRange: drawRange, isOpen: isOpen, hasFree: hasFree, bestOnBoard: bestOnBoard, eraBoard: eraBoard, usable: usable,
    habitatFood: habitatFood, habitatKnowledge: habitatKnowledge, growSeconds: growSeconds, dnaToFinish: dnaToFinish,
    perkKind: perkKind, perks: perks, knowledgeFor: knowledgeFor, foodFor: foodFor,
    canGrow: canGrow, startGrow: startGrow, tick: tick, finishNow: finishNow,
    shopItems: shopItems, buy: buy, serialize: serialize, load: load
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof self !== 'undefined' ? self : this);
