/* Evolution Run: screens, sound, tutorial and saving. The rules are in core.js. */
(function () {
  'use strict';
  var C = window.Core, TEXTS = window.TEXTS;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var params = new URLSearchParams(location.search);
  var SAVE_KEY = 'evorun.save';

  // ?seed=N makes the pieces predictable (used by the tests)
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var rng = params.get('seed') ? mulberry(Number(params.get('seed')) || 1) : Math.random;
  var now = function () { return Date.now(); };

  // ---------- state ----------
  var S;
  function loadSave() {
    var text = null;
    try { text = localStorage.getItem(SAVE_KEY); } catch (e) { /* private mode */ }
    return (text && C.load(text, now())) || C.defaults();
  }
  function save() { try { localStorage.setItem(SAVE_KEY, C.serialize(S)); } catch (e) { /* full or blocked */ } }
  S = loadSave();

  // ---------- small helpers ----------
  function h(tag, p) {
    var e = document.createElement(tag);
    for (var k in (p || {})) {
      var v = p[k];
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (var i = 2; i < arguments.length; i++) {
      [].concat(arguments[i]).forEach(function (c) { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    }
    return e;
  }
  var IMG = function (k) { return 'assets/img/' + k + '.webp'; };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  function pieceKey(p) { return p === 'meteor' ? 'board/meteor' : p === 'mutation' ? 'board/mutation' : 'creatures/' + pad(p); }
  function pieceImg(p, cls) { return h('img', { class: cls || 'pc', src: IMG(pieceKey(p)), alt: '', draggable: 'false' }); }
  function pieceName(p) { return typeof p === 'number' ? T('cr.' + p + '.name') : T('piece.' + p + '.name'); }
  function fmtTime(sec) {
    sec = Math.max(0, Math.ceil(sec));
    var hh = Math.floor(sec / 3600), mm = Math.floor(sec % 3600 / 60), ss = sec % 60;
    return hh ? hh + ':' + pad(mm) + ':' + pad(ss) : mm + ':' + pad(ss);
  }
  function pill(icon, text, extra) {
    return h('span', { class: 'pill' + (extra ? ' ' + extra : '') }, h('img', { src: IMG('ui/icon-' + icon), alt: '' }), h('span', { text: String(text) }));
  }
  var wideMQ = window.matchMedia('(min-width: 860px) and (min-aspect-ratio: 5/4)');

  // ---------- language ----------
  function lang() {
    var l = S.settings.lang;
    return l || ((navigator.language || 'en').toLowerCase().indexOf('es') === 0 ? 'es' : 'en');
  }
  function T(k, v) {
    var s = TEXTS[lang()][k];
    if (s === undefined) s = TEXTS.en[k];
    if (s === undefined) s = k;
    if (v) s = s.replace(/\{(\w+)\}/g, function (m, n) { return n in v ? v[n] : m; });
    return s;
  }
  function applyI18n() {
    $$('[data-i18n]').forEach(function (e) { e.textContent = T(e.dataset.i18n); });
    $$('[data-i18n-title]').forEach(function (e) { e.title = T(e.dataset.i18nTitle); });
    document.documentElement.lang = lang();
    $$('#grid .cell').forEach(function (c) { c.title = T('board.cell', { n: Number(c.dataset.idx) + 1 }); });
    $$('#spots .spot').forEach(function (c) { c.title = T('hb.' + c.dataset.id + '.name'); });
    $('#tutNext').textContent = T(tutStepNow() && tutStepNow().btn || 'tut.next.btn');
    $('#tutNext').title = $('#tutNext').textContent;
  }

  // ---------- sound (Web Audio; missing files are simply skipped) ----------
  var Snd = (function () {
    var ctx, gMusic, gSfx, buffers = {}, names = [], wanted = null, playing = null, src = null, loading = false;
    function init() {
      if (ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      gMusic = ctx.createGain(); gSfx = ctx.createGain();
      gMusic.connect(ctx.destination); gSfx.connect(ctx.destination);
      apply();
      load();
    }
    function load() {
      if (loading) return;
      loading = true;
      var chain = Promise.resolve();
      names.forEach(function (n) {
        chain = chain.then(function () {
          return fetch('assets/audio/' + n + '.ogg').then(function (r) { return r.ok ? r.arrayBuffer() : null; })
            .then(function (ab) { return ab && new Promise(function (ok, no) { ctx.decodeAudioData(ab, ok, no); }); })
            .then(function (b) { if (b) { buffers[n] = b; if (n === wanted) music(wanted); } })
            .catch(function () { /* missing or undecodable: stay silent */ });
        });
      });
    }
    function apply() {
      if (!ctx) return;
      gMusic.gain.value = S.settings.music ? 0.55 : 0;
      gSfx.gain.value = S.settings.sound ? 1 : 0;
    }
    function sfx(n) {
      if (!ctx || !buffers[n] || !S.settings.sound) return;
      var s = ctx.createBufferSource(); s.buffer = buffers[n]; s.connect(gSfx); s.start();
    }
    function music(n) {
      wanted = n;
      if (!ctx || playing === n) return;
      if (!buffers[n]) { if (src) { try { src.stop(); } catch (e) { /* already stopped */ } } playing = null; return; }
      if (src) { try { src.stop(); } catch (e) { /* already stopped */ } }
      src = ctx.createBufferSource(); src.buffer = buffers[n]; src.loop = true; src.connect(gMusic); src.start();
      playing = n;
    }
    function unlock() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); }
    document.addEventListener('visibilitychange', function () {
      if (!ctx) return;
      if (document.hidden) ctx.suspend(); else ctx.resume();
    });
    return { sfx: sfx, music: music, apply: apply, unlock: unlock, setNames: function (l) { names = l; if (ctx) load(); } };
  })();
  document.addEventListener('pointerdown', function () { Snd.unlock(); }, { passive: true });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (b && !b.classList.contains('cell') && !b.classList.contains('spot')) Snd.sfx('sfx-button');
  });
  fetch('assets/manifest.json').then(function (r) { return r.json(); }).then(function (m) {
    if (Array.isArray(m.audio)) Snd.setNames(m.audio.filter(function (n) { return /^[a-z0-9-]+$/.test(n); }));
  }).catch(function () { /* no manifest, no sound */ });

  // ---------- toasts and windows ----------
  function toast(text, big) {
    var t = h('div', { class: 'toast' + (big ? ' big' : ''), text: text });
    $('#toasts').append(t);
    setTimeout(function () { t.remove(); }, 3000);
  }
  var wins = [], live = null;
  function openWin(title, build, cls, onclose) {
    var bd = h('div', { class: 'backdrop' }), win = h('div', { class: 'win ' + (cls || '') });
    var api = { el: win, bd: bd };
    api.close = function () {
      if (!bd.isConnected) return;
      bd.remove(); wins.splice(wins.indexOf(api), 1);
      if (live && live.owner === api) live = null;
      if (onclose) onclose();
    };
    win.append(h('div', { class: 'head', text: title }),
      h('button', { class: 'ibtn x', title: T('common.close'), onclick: api.close }, h('img', { src: IMG('ui/btn-close'), alt: '' })));
    var body = h('div', { class: 'body' });
    win.append(body);
    bd.addEventListener('click', function (e) { if (e.target === bd && !(cls || '').match(/modal/)) api.close(); });
    build(body, api);
    bd.append(win); document.body.append(bd); wins.push(api);
    Snd.sfx('sfx-window');
    return api;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && wins.length) wins[wins.length - 1].close(); });
  function actions() { return h('div', { class: 'actions' }, [].slice.call(arguments)); }
  function pillBtn(color, text, fn, extra) {
    return h('button', { class: 'pillbtn ' + color + (extra ? ' ' + extra : ''), title: text, onclick: fn, text: text });
  }
  var queue = Promise.resolve();
  function enqueue(fn) { queue = queue.then(function () { return new Promise(function (res) { fn(res); }); }); }

  // ---------- screens ----------
  var screen = 'menu';
  function show(name) {
    if (screen === 'board' && name !== 'board' && tut.on) tutEnd();
    screen = name;
    $$('.screen').forEach(function (s) { s.classList.toggle('on', s.id === name); });
    if (name === 'board') { renderBoard(); setBg(C.bestOnBoard(S)); Snd.music('music-board'); noticeOpening(); }
    else Snd.music('music-map');
    if (name === 'map') { buildClouds(); updateMap(); centerMap(); }
    if (name === 'menu') setMenuBg();
    updateRes();
  }
  function setMenuBg() { $('#menuBg').src = IMG('menu/' + (wideMQ.matches ? 'menu-wide' : 'menu')); }

  // ---------- resources ----------
  function updateRes() {
    var r = S.res;
    [['#pFood', r.food], ['#pKnow', r.knowledge], ['#pDna', r.dna], ['#mFood', r.food], ['#mKnow', r.knowledge], ['#mDna', r.dna],
      ['#pScore', S.score], ['#pBest', S.best]].forEach(function (p) { $('span', $(p[0])).textContent = p[1]; });
    $('#pFood').title = T('kind.food'); $('#mFood').title = T('kind.food');
    $('#pKnow').title = T('kind.knowledge'); $('#mKnow').title = T('kind.knowledge');
    $('#pDna').title = T('kind.dna'); $('#mDna').title = T('kind.dna');
    $('#pScore').title = T('board.score'); $('#pBest').title = T('board.best');
  }

  // ---------- board ----------
  var HUE = { 'deep-sea': 0, reef: 0, shore: 190, jungle: 290, savanna: 215, town: 330, space: 60 };
  var bgKey = '', bgFront = 'A';
  function setBg(level) {
    var name = C.eraBoard(level), key = name + (wideMQ.matches ? '-wide' : '');
    $('#board').style.setProperty('--hue', (HUE[name] || 0) + 'deg');
    $('#bubbles').hidden = !(name === 'deep-sea' || name === 'reef');
    if (key === bgKey) return;
    bgKey = key;
    var back = bgFront === 'A' ? $('#bgB') : $('#bgA'), front = bgFront === 'A' ? $('#bgA') : $('#bgB');
    var first = !front.getAttribute('src');
    var fired = false;
    var go = function () {
      if (fired) return;
      fired = true;
      back.classList.add('on');
      if (!first) front.classList.remove('on');
      bgFront = bgFront === 'A' ? 'B' : 'A';
    };
    back.onload = go; back.onerror = go;
    back.src = IMG('board/' + key);
    if (back.complete && back.naturalWidth) go();
  }
  (function makeBubbles() {
    var b = $('#bubbles');
    for (var i = 0; i < 7; i++) b.append(h('img', { src: IMG('fx/bubbles'), alt: '', style: 'left:' + (i * 14 + 3) + '%;width:' + (30 + i * 9 % 40) + 'px;animation-delay:-' + (i * 1.7) + 's;animation-duration:' + (8 + i % 4 * 2) + 's' }));
  })();

  var grid = $('#grid');
  grid.style.setProperty('--n', C.SIZE);
  for (var gi = 0; gi < C.CELLS; gi++) grid.append(h('button', { class: 'cell', 'data-idx': gi, title: '' }));
  var lastOpen = null;

  function renderBoard(anim) {
    anim = anim || {};
    $$('.cell', grid).forEach(function (cell, i) {
      var open = C.isOpen(S, i), v = S.board[i], img = $('img.pc', cell);
      cell.classList.toggle('locked', !open);
      cell.classList.toggle('free', open && !v);
      if (!v) { if (img) img.remove(); return; }
      if (!img || Number(img.dataset.l) !== v) {
        if (img) img.remove();
        img = pieceImg(v); img.dataset.l = v; cell.append(img);
        if (anim.born === i) { img.classList.add('born'); }
        if (anim.grew && anim.grew[i] !== undefined) { img.classList.add('grew'); img.style.animationDelay = anim.grew[i] + 's'; img.style.animationFillMode = 'backwards'; }
      }
    });
    slot('#nextSlot', S.next); slot('#pocketSlot', S.pocket);
    $('#nextSlot').dataset.piece = String(S.next);
    $('#pocketSlot').dataset.piece = S.pocket === null ? '' : String(S.pocket);
    updateRes();
  }
  function slot(sel, p) {
    var el = $(sel), img = $('img.pc', el);
    if (img) img.remove();
    if (p !== null) el.append(pieceImg(p));
  }
  function noticeOpening() {
    var n = C.openCount(S);
    if (lastOpen !== null && n > lastOpen) { Snd.sfx('sfx-unlock'); toast(T('board.squares', { n: n - lastOpen })); }
    lastOpen = n;
  }

  grid.addEventListener('click', function (e) {
    var b = e.target.closest('.cell');
    if (b) tapCell(Number(b.dataset.idx));
  });
  function tapCell(i) {
    if (S.over) return;
    var p = S.next, before = S.board.slice();
    var r = C.play(S, i, rng);
    if (!r.ok) {
      Snd.sfx('sfx-error');
      toast(r.reason === 'closed' ? T('board.locked') : r.reason === 'taken' ? T('board.taken') : T('board.target.' + p));
      return;
    }
    handle(r.events, before);
  }
  $('#pocketSlot').addEventListener('click', function () { var r = C.pocket(S, rng); if (r.ok) handle(r.events, S.board.slice()); });
  $('#pocketSlot').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#pocketSlot').click(); } });

  function cellCenter(i, fxr) {
    var r = grid.children[i].getBoundingClientRect();
    return { x: r.left - fxr.left + r.width / 2, y: r.top - fxr.top + r.height / 2, w: r.width };
  }
  function burst(i, delay) {
    var fx = $('#fx'), fr = fx.getBoundingClientRect(), c = cellCenter(i, fr);
    var b = h('img', { class: 'burst', src: IMG('fx/pop'), alt: '', style: 'left:' + c.x + 'px;top:' + c.y + 'px;width:' + c.w * 1.7 + 'px;margin:' + (-c.w * 0.85) + 'px 0 0 ' + (-c.w * 0.85) + 'px;animation-delay:' + (delay || 0) + 's;animation-fill-mode:both' });
    fx.append(b); setTimeout(function () { b.remove(); }, 1200 + (delay || 0) * 1000);
  }
  function floatText(i, text, delay) {
    var fx = $('#fx'), fr = fx.getBoundingClientRect(), c = cellCenter(i, fr);
    var f = h('div', { class: 'float', text: text, style: 'left:' + c.x + 'px;top:' + (c.y - 20) + 'px;animation-delay:' + (delay || 0) + 's;animation-fill-mode:both' });
    fx.append(f); setTimeout(function () { f.remove(); }, 1600 + (delay || 0) * 1000);
  }
  function flyGhosts(m, delay) {
    var fx = $('#fx'), fr = fx.getBoundingClientRect(), to = cellCenter(m.idx, fr);
    m.cells.forEach(function (c) {
      if (c === m.idx) return;
      var from = cellCenter(c, fr), size = from.w * 0.92;
      var g = pieceImg(m.from, 'ghost');
      g.style.cssText = 'left:' + (from.x - size / 2) + 'px;top:' + (from.y - size / 2) + 'px;width:' + size + 'px;height:' + size + 'px;transition-delay:' + delay + 's';
      fx.append(g);
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        g.style.transform = 'translate(' + (to.x - from.x) + 'px,' + (to.y - from.y) + 'px) scale(.6)'; g.style.opacity = '0.2';
      }); });
      setTimeout(function () { g.remove(); }, 900 + delay * 1000);
    });
  }

  function handle(events, before) {
    var eras = [], over = null, merges = [], born, grewMap = {}, i;
    events.forEach(function (e) {
      if (e.type === 'place') { born = e.idx; Snd.sfx('sfx-place'); }
      else if (e.type === 'merge') merges.push(e);
      else if (e.type === 'era') eras.push(e);
      else if (e.type === 'over') over = e;
      else if (e.type === 'pocket') Snd.sfx('sfx-pocket');
      else if (e.type === 'meteor') { Snd.sfx('sfx-meteor'); burst(e.idx); }
      else if (e.type === 'mutation') { Snd.sfx('sfx-mutation'); burst(e.idx); }
      else if (e.type === 'dna') setTimeout(function () { toast(T('game.dna', { n: e.n }), true); }, 500);
    });
    var delay = 0.08;
    merges.forEach(function (m, k) {
      var d = delay + k * 0.34;
      Snd.sfx(m.chain > 1 ? 'sfx-combo' : 'sfx-merge');
      flyGhosts(m, d - 0.05);
      burst(m.idx, d + 0.2);
      floatText(m.idx, '+' + m.points, d + 0.2);
      if (m.knowledge) floatText(m.idx, '+' + m.knowledge + ' ' + T('kind.knowledge'), d + 0.55);
      if (m.to) grewMap[m.idx] = d + 0.25;
      if (m.chain > 1) setTimeout(function () { toast(T('board.combo', { n: m.chain }), true); }, d * 1000);
    });
    renderBoard({ born: born, grew: grewMap });
    setBg(C.bestOnBoard(S));
    save();
    if (merges.length) tutEvent('merge');
    if (born !== undefined) tutEvent('place');
    if (events.some(function (e) { return e.type === 'pocket'; })) tutEvent('pocket');
    var wait = merges.length ? 700 + merges.length * 340 : 250;
    eras.forEach(function (e) { setTimeout(function () { enqueue(function (done) { eraWin(e, done); }); }, wait); });
    if (over) { if (tut.on) tutEnd(); setTimeout(function () { enqueue(function (done) { resultsWin(over.last, done); }); }, wait + 400); }
  }

  function eraWin(e, done) {
    Snd.sfx('jingle-new-era');
    var w = openWin(T('era.title'), function (b) {
      b.append(h('img', { class: 'rays', src: IMG('fx/rays'), alt: '' }),
        h('div', { class: 'center' },
          h('img', { class: 'art hero', src: IMG('creatures/' + pad(e.level)), alt: '' }),
          h('h2', { text: T('cr.' + e.level + '.name') }),
          h('p', { text: T('cr.' + e.level + '.desc') }),
          h('p', { text: T('hb.' + e.level + '.name') + ' - ' + T('map.reached') })),
        h('img', { class: 'guideh', src: IMG('ui/guide-happy'), alt: '' }),
        actions(pillBtn('green', T('era.ok'), function () { w.close(); })));
    }, 'era modal', done);
  }
  function resultsWin(last, done) {
    Snd.sfx('jingle-results');
    var w = openWin(T('results.title'), function (b) {
      b.append(
        h('div', { class: 'stats' }, h('div', {}, T('results.score'), h('b', { text: String(last.score) })), h('div', {}, T('results.best'), h('b', { text: String(last.best) }))),
        last.newBest ? h('div', { class: 'newbest', text: T('results.newbest') }) : null,
        h('div', { class: 'costs' }, pill('food', T('results.food', { n: last.food })), pill('knowledge', T('results.knowledge', { n: last.knowledge })), last.dna ? pill('dna', T('results.dna', { n: last.dna })) : null),
        actions(pillBtn('green', T('results.ok'), function () { w.close(); })));
    }, 'modal', function () { save(); show('map'); done(); });
  }

  // ---------- shop ----------
  function shopWin() {
    var w = openWin(T('shop.title'), function (b) {
      function draw() {
        b.textContent = '';
        b.append(h('div', { class: 'res-line' }, pill('food', S.res.food)), h('p', { class: 'center', text: T('shop.hint') }));
        var g = h('div', { class: 'shopgrid' });
        C.shopItems(S).forEach(function (it) {
          var nm = pieceName(it.piece);
          g.append(h('button', { class: 'shopitem' + (S.res.food < it.cost ? ' no' : ''), title: nm + ': ' + it.cost, 'data-piece': String(it.piece), onclick: function () {
            var r = C.buy(S, it.piece);
            if (!r.ok) { Snd.sfx('sfx-error'); toast(r.reason === 'full' ? T('shop.full') : T('shop.poor')); return; }
            Snd.sfx('sfx-buy'); toast(T('shop.bought')); save(); renderBoard(); updateRes(); draw();
          } }, pieceImg(it.piece, 'pic'), h('span', { text: nm }), pill('food', it.cost)));
        });
        b.append(g);
      }
      draw();
    });
    return w;
  }
  $('#bShop').addEventListener('click', shopWin);
  $('#mShop').addEventListener('click', shopWin);

  // ---------- map ----------
  // The panorama has 28 painted clearings. The 35 plots are spaced evenly along the path through them, in order.
  var PATH = [[106, 699], [201, 656], [298, 638], [397, 643], [493, 668], [588, 704], [690, 729], [878, 702], [974, 662], [1069, 636], [1165, 633], [1261, 655], [1353, 693], [1447, 734],
    [1624, 702], [1715, 658], [1808, 631], [1904, 631], [1998, 654], [2093, 692], [2190, 727], [2401, 703], [2507, 665], [2603, 637], [2701, 631], [2799, 644], [2895, 675], [2985, 718]];
  var POS = (function () {
    var len = [0], i, total = 0;
    for (i = 1; i < PATH.length; i++) { total += Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1]); len.push(total); }
    var out = [];
    for (var k = 0; k < C.LEVELS; k++) {
      var d = total * k / (C.LEVELS - 1), j = 1;
      while (j < PATH.length - 1 && len[j] < d) j++;
      var f = (d - len[j - 1]) / (len[j] - len[j - 1]);
      out.push([Math.round(PATH[j - 1][0] + (PATH[j][0] - PATH[j - 1][0]) * f), Math.round(PATH[j - 1][1] + (PATH[j][1] - PATH[j - 1][1]) * f)]);
    }
    return out;
  })();
  var PW = 3072, PH = 1024, SEA_X = 1020; // plots left of this are under the sea
  var spotsEl = $('#spots'), spotEls = {};
  POS.forEach(function (p, k) {
    var id = k + 1;
    var el = h('button', { class: 'spot', 'data-id': id, title: '', style: 'left:' + p[0] / PW * 100 + '%;top:' + p[1] / PH * 100 + '%', onclick: function () { tapSpot(id); } },
      h('img', { class: 'hab', alt: '', src: IMG('habitats/' + pad(id)) }),
      h('span', { class: 'plus' }, h('img', { src: IMG('ui/btn-plus'), alt: '' })),
      h('span', { class: 'clk' }, h('img', { src: IMG('ui/icon-clock'), alt: '' }), h('span', { class: 't' })),
      null);
    spotEls[id] = el; spotsEl.append(el);
  });
  var cloudLevel = 0;
  function buildClouds() {
    if (cloudLevel === S.maxLevel && $('#clouds').children.length) return;
    cloudLevel = S.maxLevel;
    var box = $('#clouds'); box.textContent = '';
    for (var id = S.maxLevel + 1; id <= C.LEVELS; id++) {
      var p = POS[id - 1], sea = p[0] < SEA_X;
      for (var j = 0; j < 2; j++) {
        var x = p[0] + 20 + (j ? 40 : 0), y = p[1] - (j ? 100 : 50);
        var img = h('img', { src: IMG(sea ? 'map/mist' : 'map/cloud-' + ((id + j) % 3 + 1)), alt: '',
          style: 'left:' + x / PW * 100 + '%;top:' + y / PH * 100 + '%;width:' + (sea ? 10 : 9) + '%;opacity:' + (sea ? .95 : 1) });
        box.append(img);
      }
    }
  }
  function centerMap() {
    var sc = $('#mapScroll'), inner = $('#mapInner');
    var p = POS[Math.min(S.maxLevel, C.LEVELS) - 1];
    sc.scrollLeft = p[0] / PW * inner.offsetWidth - sc.clientWidth / 2;
  }
  function updateMap() {
    var t = now();
    for (var id = 1; id <= C.LEVELS; id++) {
      var el = spotEls[id], hb = S.hab[id], hide = id > S.maxLevel;
      el.hidden = hide;
      if (hide) continue;
      el.classList.toggle('ghost-hab', !hb);
      $('.plus', el).style.display = hb ? 'none' : '';
      $('img.hab', el).src = IMG(hb && hb.s === 'growing' ? 'map/habitat-growing' : 'habitats/' + pad(id));
      var clk = $('.clk', el);
      clk.style.display = hb && hb.s === 'growing' ? '' : 'none';
      if (hb && hb.s === 'growing') $('.t', clk).textContent = fmtTime((hb.end - t) / 1000);
      el.title = T('hb.' + id + '.name');
    }
  }
  function tapSpot(id) { habWin(id); }
  function perkSentence(id) {
    var kind = C.perkKind(id), p = C.PERK[kind];
    return T('perk.' + kind, { each: kind === 'mutation' ? p.each / 10 : p.each, cap: kind === 'mutation' ? p.cap / 10 : p.cap });
  }
  function perkNow(id) {
    var kind = C.perkKind(id), v = C.perks(S)[kind];
    return v ? T('perk.now.' + kind, { n: kind === 'mutation' ? v / 10 : v }) : '';
  }
  function habWin(id) {
    if (id > S.maxLevel) { toast(T('map.locked')); return; }
    openWin(T('hb.' + id + '.name'), function (b, api) {
      var drawn = '', refs = {};
      function draw() {
        var hb = S.hab[id];
        drawn = hb ? hb.s : 'none'; refs = {};
        b.textContent = '';
        b.append(h('img', { class: 'art', src: IMG(hb && hb.s === 'growing' ? 'map/habitat-growing' : 'habitats/' + pad(id)), alt: '' }),
          h('p', { class: 'center', text: T('hb.' + id + '.desc') }),
          h('p', { class: 'center', text: T('cr.' + id + '.name') + ': ' + T('cr.' + id + '.desc') }),
          h('p', { class: 'center perk', text: perkSentence(id) }));
        if (!hb) {
          var why = C.canGrow(S, id), cost = h('div', { class: 'costs' }, pill('food', C.habitatFood(id)));
          if (C.habitatKnowledge(id)) cost.append(pill('knowledge', C.habitatKnowledge(id)));
          b.append(h('p', { class: 'center', text: T('map.cost') + ':' }), cost,
            h('p', { class: 'center', text: T('map.time', { t: fmtTime(C.growSeconds(id)) }) }),
            actions(actBtn('btn-grow', T('map.grow'), why === 'exists' || why === 'locked', function () {
              var r = C.startGrow(S, id, now());
              if (!r.ok) { Snd.sfx('sfx-error'); toast(r.reason === 'busy' ? T('err.busy') : T('err.poor')); return; }
              Snd.sfx('sfx-grow'); toast(T('map.started')); save(); updateMap(); updateRes(); draw();
            })));
        } else if (hb.s === 'growing') {
          refs.grow = h('p', { class: 'center' }); refs.fill = h('i');
          var pl = pill('dna', ''); refs.dna = $('span', pl);
          b.append(refs.grow, h('div', { class: 'bar' }, refs.fill),
            actions(actBtn('btn-ok', T('map.finish'), false, function () {
              var r = C.finishNow(S, id, now());
              if (!r.ok) { Snd.sfx('sfx-error'); toast(T('err.dna')); return; }
              afterGrown(id); save(); updateMap(); updateRes(); draw();
            }, pl)));
        } else {
          b.append(h('p', { class: 'center', text: T('map.ready') }), h('p', { class: 'center perknow', text: perkNow(id) }));
        }
        refresh();
      }
      // the one-second update only rewrites text, so a tap is never lost to a redraw
      function refresh() {
        var hb = S.hab[id], t = now();
        if (hb && hb.s === 'growing') {
          var left = Math.max(0, hb.end - t);
          refs.grow.textContent = T('map.growing', { t: fmtTime(left / 1000) });
          refs.fill.style.width = Math.round(100 * (1 - left / Math.max(1, hb.end - hb.start))) + '%';
          refs.dna.textContent = String(C.dnaToFinish(left));
        }
      }
      draw();
      live = { owner: api, fn: function () {
        if ((S.hab[id] ? S.hab[id].s : 'none') !== drawn) draw(); else refresh();
      } };
    });
  }
  function actBtn(icon, label, disabled, fn, extra) {
    var b = h('button', { class: 'ibtn big', title: label, onclick: fn }, h('img', { src: IMG('ui/' + icon), alt: '' }));
    if (disabled) b.setAttribute('disabled', '');
    return h('div', { class: 'stack', style: 'margin:0;gap:4px' }, b, h('span', { class: 'fred', text: label, style: 'font-size:16px' }), extra);
  }
  function afterGrown(id) {
    Snd.sfx('sfx-grown'); Snd.sfx('sfx-unlock');
    toast(T('map.grown', { name: T('hb.' + id + '.name') }));
    lastOpen = C.openCount(S);
  }

  // one-second clock: habitats finishing, countdowns, production
  setInterval(function () {
    var ev = C.tick(S, now());
    ev.forEach(function (e) { afterGrown(e.id); });
    if (ev.length) save();
    if (screen === 'map') updateMap();
    if (live) live.fn();
  }, 1000);

  // ---------- settings, how to play, export, import, reset ----------
  function settingsWin() {
    var w = openWin(T('settings.title'), function (b) {
      function sw(key, label) {
        var on = S.settings[key];
        return h('div', { class: 'rowsw' }, h('span', { text: label }),
          h('button', { class: 'sw', title: label, 'data-switch': key, 'aria-pressed': String(on), onclick: function () {
            S.settings[key] = !S.settings[key]; Snd.apply(); save(); w.close(); settingsWin();
          } }, h('img', { src: IMG('ui/switch-' + (on ? 'on' : 'off')), alt: '' })));
      }
      function lg(code, label) {
        var cur = lang() === code;
        return h('button', { class: 'pillbtn sm ' + (cur ? 'green' : 'blue'), 'data-lang': code, title: label, onclick: function () {
          S.settings.lang = code; save(); applyI18n(); renderAll(); w.close(); settingsWin();
        }, text: label });
      }
      b.append(sw('sound', T('settings.sound')), sw('music', T('settings.music')),
        h('div', { class: 'rowsw col' }, h('span', { text: T('settings.language') }), h('div', { class: 'langs' }, lg('en', 'English'), lg('es', 'Español'))),
        h('div', { class: 'stack' },
          pillBtn('blue', T('settings.howto'), function () { w.close(); howWin(); }, 'sm'),
          pillBtn('yellow', T('settings.export'), function () { w.close(); exportWin(); }, 'sm'),
          pillBtn('yellow', T('settings.import'), function () { w.close(); importWin(); }, 'sm'),
          pillBtn('red', T('settings.reset'), function () { w.close(); resetWin(); }, 'sm')));
    });
  }
  function howWin() {
    var w = openWin(T('howto.title'), function (b) {
      for (var i = 1; i <= 7; i++) b.append(h('p', { text: T('howto.' + i) }));
      b.append(actions(pillBtn('green', T('howto.replay'), function () { w.close(); replay(); }, 'sm')));
    });
  }
  function exportWin() {
    var text = C.serialize(S);
    var w = openWin(T('export.title'), function (b) {
      var ta = h('textarea', { readonly: 'readonly', 'data-role': 'export', title: T('export.title') }); ta.value = text;
      b.append(h('p', { text: T('export.text') }), ta, actions(
        pillBtn('blue', T('export.copy'), function () {
          ta.select();
          var ok = function () { toast(T('export.copied')); };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { document.execCommand('copy'); ok(); });
          else { document.execCommand('copy'); ok(); }
        }, 'sm'),
        pillBtn('green', T('export.download'), function () {
          var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: 'evolution-run-progress.json' });
          document.body.append(a); a.click(); a.remove();
        }, 'sm')));
    });
  }
  function importWin() {
    var w = openWin(T('import.title'), function (b) {
      var ta = h('textarea', { 'data-role': 'import', title: T('import.title'), maxlength: '200000' });
      var file = h('input', { type: 'file', accept: '.json,application/json', hidden: 'hidden', title: T('import.file') });
      file.addEventListener('change', function () {
        var f = file.files[0];
        if (!f) return;
        if (f.size > 200000) { toast(T('import.bad')); return; }
        var rd = new FileReader();
        rd.onload = function () { ta.value = String(rd.result); };
        rd.readAsText(f);
      });
      b.append(h('p', { text: T('import.text') }), ta, file, actions(
        pillBtn('blue', T('import.file'), function () { file.click(); }, 'sm'),
        pillBtn('green', T('import.apply'), function () {
          var s = ta.value.length <= 200000 ? C.load(ta.value, now()) : null;
          if (!s) { Snd.sfx('sfx-error'); toast(T('import.bad')); return; }
          S = s; save(); lastOpen = null; applyI18n(); Snd.apply(); renderAll(); cloudLevel = 0; toast(T('import.ok')); w.close(); show('menu');
        }, 'sm')));
    });
  }
  function resetWin() {
    var w = openWin(T('reset.title'), function (b) {
      b.append(h('p', { text: T('reset.text') }), actions(
        pillBtn('red', T('reset.yes'), function () {
          var s = C.defaults(); s.settings = S.settings; S = s; save(); lastOpen = null; cloudLevel = 0; renderAll(); w.close(); toast(T('reset.done')); show('menu');
        }, 'sm'),
        pillBtn('green', T('reset.no'), function () { w.close(); }, 'sm')));
    }, 'modal');
  }
  function renderAll() { renderBoard(); updateRes(); updateMap(); setMenuBg(); }

  // ---------- tutorial (a list of steps; every step can be skipped, so it never traps the player) ----------
  var TUT = [
    { text: 'tut.hello', btn: 'tut.next.btn', where: 'bottom' },
    { text: 'tut.next', target: '#nextSlot', btn: 'tut.next.btn' },
    { text: 'tut.place', target: '#grid .cell[data-idx="45"]', until: 'place', btn: 'tut.next.btn' },
    { text: function () { return tut.merged ? 'tut.merged' : 'tut.nomerge'; }, btn: 'tut.next.btn', happy: true },
    { text: 'tut.pocket', target: '#pocketSlot', until: 'pocket', btn: 'tut.next.btn' },
    { text: 'tut.map', target: '#bMap', btn: 'tut.done.btn', happy: true }
  ];
  var tut = { on: false, i: 0, merged: false };
  function tutStepNow() { return tut.on ? TUT[tut.i] : null; }
  function tutStart() { tut.on = true; tut.i = 0; tut.merged = false; tutShow(); }
  function tutShow() {
    var st = TUT[tut.i];
    if (!st) { tutEnd(); return; }
    var box = $('#tut');
    box.classList.add('on');
    box.classList.toggle('top', st.where !== 'bottom');
    $('#tutText').textContent = T(typeof st.text === 'function' ? st.text() : st.text);
    $('#tutNext').textContent = T(st.btn); $('#tutNext').title = T(st.btn);
    $('#tutGuide').src = IMG('ui/' + (st.happy ? 'guide-happy' : 'guide'));
    tutPlace();
  }
  function tutPlace() {
    var st = tutStepNow(), ptr = $('#tutPointer'), ring = $('#tutRing');
    var el = st && st.target && $(st.target);
    if (!el) { ptr.style.display = 'none'; ring.style.display = 'none'; return; }
    var r = el.getBoundingClientRect();
    ring.style.cssText = 'display:block;left:' + (r.left - 4) + 'px;top:' + (r.top - 4) + 'px;width:' + (r.width + 8) + 'px;height:' + (r.height + 8) + 'px';
    ptr.style.display = 'block'; ptr.style.left = (r.left + r.width / 2 - 62) + 'px'; ptr.style.top = (r.top + r.height / 2 - 4) + 'px';
  }
  function tutAdvance() { tut.i++; if (tut.i >= TUT.length) tutEnd(); else tutShow(); }
  function tutEvent(name) {
    if (!tut.on) return;
    if (name === 'merge') tut.merged = true;
    if (TUT[tut.i].until === name) setTimeout(function () { if (tut.on) tutAdvance(); }, 900);
  }
  function tutEnd() {
    tut.on = false;
    $('#tut').classList.remove('on'); $('#tutPointer').style.display = 'none'; $('#tutRing').style.display = 'none';
    if (!S.tutorialDone) { S.tutorialDone = true; save(); }
  }
  $('#tutNext').addEventListener('click', tutAdvance);
  $('#tutSkip').addEventListener('click', tutEnd);
  setInterval(function () { if (tut.on) tutPlace(); }, 300);
  window.addEventListener('resize', function () { if (tut.on) tutPlace(); setBg(C.bestOnBoard(S)); setMenuBg(); });

  // ---------- starting a game ----------
  function startGame(forceTutorial) {
    if (S.over || forceTutorial) {
      var useTut = forceTutorial || !S.tutorialDone;
      C.newGame(S, rng, { tutorial: useTut });
      save();
      show('board');
      if (useTut) tutStart();
    } else show('board');
  }
  function replay() { C.newGame(S, rng, { tutorial: true }); save(); show('board'); tutStart(); }

  // ---------- wiring ----------
  $('#mPlay').addEventListener('click', function () { startGame(false); });
  $('#mMap').addEventListener('click', function () { show('map'); });
  $('#mSet').addEventListener('click', settingsWin);
  $('#bMenu').addEventListener('click', function () { show('menu'); });
  $('#bMap').addEventListener('click', function () { show('map'); });
  $('#mMenu').addEventListener('click', function () { show('menu'); });
  $('#mGo').addEventListener('click', function () { startGame(false); });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* offline use just will not work */ }); });
  }

  applyI18n();
  C.tick(S, now());
  lastOpen = C.openCount(S);
  show('menu');
})();
