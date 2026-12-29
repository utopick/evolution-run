/* Evolution Run: screens, sound, tutorial and saving. The rules are in core.js. */
(function () {
  'use strict';
  var C = window.Core, TEXTS = window.TEXTS;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var params = new URLSearchParams(location.search);
  var SAVE_KEY = 'evorun.save';
  var APP_VERSION = '1.0.0';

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
    var ctx, gMusic, gSfx, buffers = {}, names = [], wanted = null, playing = null, src = null, loading = false, duckUntil = 0;
    var MUSIC = 0.55, DUCKED = 0.1;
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
      gMusic.gain.cancelScheduledValues(0); duckUntil = 0;
      gMusic.gain.value = S.settings.music ? MUSIC : 0;
      gSfx.gain.value = S.settings.sound ? 1 : 0;
    }
    // A jingle is played over the looping music, which is on other chords, so the music ducks: down to DUCKED in
    // 0.15 s, held for the jingle's length, back up over 0.8 s. A second jingle extends the hold. Music off stays off.
    function duck(len) {
      if (!ctx || !S.settings.music) return;
      var g = gMusic.gain, t = ctx.currentTime;
      duckUntil = Math.max(duckUntil, t + 0.15 + len);
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(DUCKED, t + 0.15); g.setValueAtTime(DUCKED, duckUntil); g.linearRampToValueAtTime(MUSIC, duckUntil + 0.8);
    }
    function whoosh() {   // the slide sound: a short falling note
      var t = ctx.currentTime, o = ctx.createOscillator(), e = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(560, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.16);
      e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.3, t + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(e); e.connect(gSfx); o.start(t); o.stop(t + 0.22);
    }
    function sfx(n) {
      if (!ctx || !S.settings.sound) return;
      if (n === 'sfx-slide' && !buffers[n]) { whoosh(); return; }
      if (!buffers[n]) return;
      if (n.indexOf('jingle-') === 0) duck(buffers[n].duration);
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
    return { sfx: sfx, music: music, apply: apply, unlock: unlock, musicGain: function () { return gMusic ? gMusic.gain.value : null; }, setNames: function (l) { names = l; if (ctx) load(); } };
  })();
  document.addEventListener('pointerdown', function () { Snd.unlock(); }, { passive: true });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (b && !b.classList.contains('cell') && !b.classList.contains('spot')) Snd.sfx('sfx-button');
  });
  fetch('assets/manifest.json').then(function (r) { return r.json(); }).then(function (m) {
    if (m.clearings === false) $('#spots').classList.add('noclear'); // the panorama paints its own clearings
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

  // The game being played: Drop lives in the state itself, Slide in S.slide.
  function G() { return C.game(S, S.mode); }
  var bestOn = function () { return C.bestOnBoard(G()); };
  var busy = false, animTok = 0;   // busy while a move is being shown

  // ---------- screens ----------
  var screen = 'menu';
  function show(name) {
    if (screen === 'board' && name !== 'board' && tut.on) tutEnd();
    animTok++; busy = false;
    screen = name;
    $$('.screen').forEach(function (s) { s.classList.toggle('on', s.id === name); });
    if (name === 'board') { renderBoard(); setBg(bestOn()); Snd.music('music-board'); noticeOpening(); }
    else Snd.music('music-map');
    if (name === 'map') { buildClouds(); updateMap(); enterMap(); }
    if (name === 'menu') setMenuBg();
    updateRes();
  }
  function setMenuBg() { $('#menuBg').src = IMG('menu/' + (wideMQ.matches ? 'menu-wide' : 'menu')); }

  // ---------- resources ----------
  function updateRes() {
    var r = S.res;
    [['#pFood', r.food], ['#pKnow', r.knowledge], ['#pDna', r.dna], ['#mFood', r.food], ['#mKnow', r.knowledge], ['#mDna', r.dna],
      ['#pScore', G().score], ['#pBest', G().best]].forEach(function (p) { $('span', $(p[0])).textContent = p[1]; });
    $('#pFood').title = T('kind.food'); $('#mFood').title = T('kind.food');
    $('#pKnow').title = T('kind.knowledge'); $('#mKnow').title = T('kind.knowledge');
    $('#pDna').title = T('kind.dna'); $('#mDna').title = T('kind.dna');
    $('#pScore').title = T('board.score'); $('#pBest').title = T('board.best') + ' (' + T('mode.' + S.mode) + ')';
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
  for (var gi = 0; gi < C.CELLS; gi++) grid.append(h('button', { class: 'cell', 'data-idx': gi, title: '' }));

  function renderBoard(anim) {
    anim = anim || {};
    var g = G(), slideMode = S.mode === 'slide', board = anim.board || g.board;
    $('#board').classList.toggle('slide', slideMode);
    // keep only the rows and columns that hold an open square, so a small board fills the screen
    var rows = {}, cols = {};
    for (var oi = 0; oi < C.CELLS; oi++) if (C.isOpen(S, oi, S.mode)) { rows[Math.floor(oi / C.SIZE)] = 1; cols[oi % C.SIZE] = 1; }
    grid.style.setProperty('--rows', Object.keys(rows).length || C.SIZE);
    grid.style.setProperty('--cols', Object.keys(cols).length || C.SIZE);
    $$('.cell', grid).forEach(function (cell, i) {
      var open = C.isOpen(S, i, S.mode), v = board[i], img = $('img.pc', cell), egg = $('.egg', cell);
      cell.classList.toggle('locked', !open);
      cell.classList.toggle('out', !rows[Math.floor(i / C.SIZE)] || !cols[i % C.SIZE]);
      cell.classList.toggle('free', open && !v);
      var eggs = anim.eggs || (anim.noEggs || !slideMode ? [] : g.eggs.map(function (e, k) { return { idx: e, level: g.eggLv[k] }; }));
      var want = 0; eggs.forEach(function (e) { if (e.idx === i && !v && open) want = e.level; });   // never on a closed square
      if (egg && Number(egg.dataset.l) !== want) { egg.remove(); egg = null; }
      if (want && !egg) { egg = pieceImg(want, 'egg'); egg.dataset.l = want; cell.append(egg); }
      if (!v) { if (img) img.remove(); return; }
      var arr = anim.arrive && anim.arrive[i];
      if (!img || Number(img.dataset.l) !== v || arr) {
        if (img) img.remove();
        img = pieceImg(v); img.dataset.l = v; cell.append(img);
        if (arr) { img.classList.add('arrive'); img.style.setProperty('--dx', arr.dx + 'px'); img.style.setProperty('--dy', arr.dy + 'px'); }
        if (anim.born === i || (anim.hatch && anim.hatch[i])) { img.classList.add('born'); }
        if (anim.grew && anim.grew[i] !== undefined) { img.classList.add('grew'); img.style.animationDelay = anim.grew[i] + 's'; img.style.animationFillMode = 'backwards'; }
      }
    });
    if (!slideMode) { slot('#nextSlot', S.next); $('#nextSlot').dataset.piece = String(S.next); }
    slot('#pocketSlot', g.pocket);
    $('#pocketSlot').dataset.piece = g.pocket === null ? '' : String(g.pocket);
    $('#pocketSlot').title = T(slideMode ? 'board.pocketing.slide' : 'board.pocketing');
    updateRes();
  }
  function slot(sel, p) {
    var el = $(sel), img = $('img.pc', el);
    if (img) img.remove();
    if (p !== null) el.append(pieceImg(p));
  }
  var lastOpen = { slide: null, drop: null };
  function noticeOpening() {
    var m = S.mode, n = C.openCount(S, m);
    if (lastOpen[m] !== null && n > lastOpen[m]) { Snd.sfx('sfx-unlock'); toast(n - lastOpen[m] === 1 ? T('board.square1') : T('board.squares', { n: n - lastOpen[m] })); }
    lastOpen[m] = n;
  }
  function resetOpen() { lastOpen = { slide: C.openCount(S, 'slide'), drop: C.openCount(S, 'drop') }; }

  grid.addEventListener('click', function (e) {
    var b = e.target.closest('.cell');
    if (!b) return;
    if (S.mode === 'slide') { if (b.classList.contains('locked')) toast(T('board.locked.slide')); return; }
    tapCell(Number(b.dataset.idx));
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
  $('#pocketSlot').addEventListener('click', function () {
    if (S.mode === 'slide') return;                       // Slide: the pocket is dragged, see below
    var r = C.pocket(S, rng); if (r.ok) handle(r.events, S.board.slice());
  });
  $('#pocketSlot').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (S.mode === 'slide') toast(T('board.pocketing.slide')); else $('#pocketSlot').click(); } });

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

  // Sounds, flying ghosts, bursts and numbers for the merges of one move. Returns when each new creature grows.
  function mergeFx(merges) {
    var delay = 0.08, grewMap = {};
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
    return grewMap;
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
    grewMap = mergeFx(merges);
    renderBoard({ born: born, grew: grewMap });
    setBg(bestOn());
    noticeOpening();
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
      h('span', { class: 'clear' }),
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
  // Two zoom levels. The map is one wide picture, PW by PH map units, drawn at `s` pixels per unit.
  // Overview: the whole width fits the screen. Close: a habitat (76 units wide, less than the 79 between
  // the two closest plots) is about 110 to 150 pixels wide, so no habitat touches its neighbours.
  // Everything on the map is placed in percent of the picture, so it follows `s` by itself.
  var PATH_Y = 680, HAB_W = 76, mapView = { level: 'overview', s: 0, cx: PW / 2, tok: 0 };
  var mapSc = $('#mapScroll'), mapIn = $('#mapInner');
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function levelScale(level) {
    var vw = mapSc.clientWidth, over = vw / PW;
    return level === 'overview' ? over : Math.max(over * 1.5, Math.min(150, Math.max(110, vw * 0.3)) / HAB_W);
  }
  function setView(s, cx) {
    var vw = mapSc.clientWidth, vh = mapSc.clientHeight, H = PH * s;
    mapView.s = s; mapView.cx = cx;
    mapIn.style.width = PW * s + 'px'; mapIn.style.height = H + 'px';
    mapIn.style.marginTop = Math.max(0, (vh - H) / 2) + 'px';
    mapIn.style.setProperty('--bs', Math.max(0.4, Math.min(1, s / levelScale('close') * 1.6)));
    mapSc.scrollLeft = cx * s - vw / 2;
    mapSc.scrollTop = H > vh ? PATH_Y * s - vh / 2 : 0;
  }
  function mapTarget() { // the newest habitat that can be grown, else one that is growing, else the last one grown
    var id, g = 0;
    for (id = S.maxLevel; id >= 1; id--) if (!S.hab[id]) return id;
    for (id = S.maxLevel; id >= 1; id--) if (S.hab[id] && S.hab[id].s === 'growing') return id;
    for (id = 1; id <= S.maxLevel; id++) if (S.hab[id]) g = id;
    return g || 1;
  }
  function zoomBtn(level) {
    var b = $('#mZoom');
    b.dataset.i18nTitle = level === 'close' ? 'map.zoomOut' : 'map.zoomIn';
    b.title = T(b.dataset.i18nTitle);
    $('#mZoomPlus').style.display = level === 'close' ? 'none' : '';
  }
  // Move to a level, keeping `cx` (a map x) in the middle. instant skips the animation (reduced motion, resize).
  function zoomTo(level, cx, instant) {
    var tok = ++mapView.tok, s0 = mapView.s, c0 = mapView.cx, s1 = levelScale(level), t0 = null, DUR = 900;
    mapView.level = level; zoomBtn(level);
    function end() { setView(s1, cx); mapIn.dataset.zoom = level; }
    if (instant || reduceMotion.matches || !s0) { end(); return; }
    mapIn.dataset.zoom = 'moving';
    requestAnimationFrame(function frame(t) {
      if (tok !== mapView.tok || screen !== 'map') return;
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / DUR), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      if (k >= 1) { end(); return; }
      setView(s0 * Math.pow(s1 / s0, e), c0 + (cx - c0) * e);
      requestAnimationFrame(frame);
    });
  }
  function enterMap() { // show the whole map for a moment, then zoom into the most relevant plot
    var cx = POS[mapTarget() - 1][0], tok;
    mapView.s = 0; zoomTo('overview', PW / 2, true);
    tok = mapView.tok;
    if (reduceMotion.matches) { zoomTo('close', cx, true); return; }
    setTimeout(function () { if (tok === mapView.tok && screen === 'map') zoomTo('close', cx); }, 400);
  }
  function toggleZoom() {
    if (mapIn.dataset.zoom === 'moving') return;
    if (mapView.level === 'close') zoomTo('overview', PW / 2);
    else zoomTo('close', POS[mapTarget() - 1][0]);
  }
  $('#mZoom').addEventListener('click', toggleZoom);
  // In the overview the plots are tiny, so a tap goes to the nearest plot (within 24 px) and zooms into it.
  mapSc.addEventListener('click', function (e) {
    if (mapView.level !== 'overview' || mapIn.dataset.zoom === 'moving') return;
    var best = 0, bd = 24;
    for (var id = 1; id <= S.maxLevel; id++) {
      var r = spotEls[id].getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
      if (d < bd) { bd = d; best = id; }
    }
    e.stopPropagation(); e.preventDefault();
    if (best) zoomTo('close', POS[best - 1][0]);
  }, true);
  // ctrl + wheel (and the trackpad pinch, which sends it) and a two-finger pinch pick the nearer level; a plain wheel pans
  mapSc.addEventListener('wheel', function (e) {
    if (mapIn.dataset.zoom === 'moving') { e.preventDefault(); return; }
    if (e.ctrlKey) {
      e.preventDefault();
      var want = e.deltaY < 0 ? 'close' : 'overview';
      if (want !== mapView.level) zoomTo(want, want === 'close' ? (e.clientX + mapSc.scrollLeft) / mapView.s : PW / 2);
    } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) mapSc.scrollLeft += e.deltaY;
  }, { passive: false });
  var pinch0 = 0, pinchNow = 0;
  function touchGap(e) { return Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }
  mapSc.addEventListener('touchstart', function (e) { if (e.touches.length === 2) pinch0 = pinchNow = touchGap(e); });
  mapSc.addEventListener('touchmove', function (e) { if (pinch0 && e.touches.length === 2) pinchNow = touchGap(e); });
  mapSc.addEventListener('touchend', function (e) {
    if (!pinch0 || e.touches.length > 1 || mapIn.dataset.zoom === 'moving') return;
    var r = pinchNow / pinch0; pinch0 = 0;
    if ((r > 1.25 && mapView.level === 'overview') || (r < 0.8 && mapView.level === 'close')) toggleZoom();
  });
  addEventListener('resize', function () {
    if (screen === 'map' && mapView.s) zoomTo(mapView.level, mapView.level === 'close' ? (mapSc.scrollLeft + mapSc.clientWidth / 2) / mapView.s : PW / 2, true);
  });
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
  }

  // one-second clock: habitats finishing, countdowns, production
  setInterval(function () {
    var ev = C.tick(S, now());
    ev.forEach(function (e) { afterGrown(e.id); });
    if (ev.length) { save(); if (screen === 'board') { renderBoard(); noticeOpening(); } }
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
      var w = openWin(T('howto.title') + ' · v' + APP_VERSION, function (b) {
      for (var i = 1; i <= 10; i++) b.append(h('p', { text: T('howto.' + i) }));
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
          S = s; save(); resetOpen(); applyI18n(); Snd.apply(); renderAll(); cloudLevel = 0; toast(T('import.ok')); w.close(); show('menu');
        }, 'sm')));
    });
  }
  function resetWin() {
    var w = openWin(T('reset.title'), function (b) {
      b.append(h('p', { text: T('reset.text') }), actions(
        pillBtn('red', T('reset.yes'), function () {
          var s = C.defaults(); s.settings = S.settings; S = s; save(); resetOpen(); cloudLevel = 0; renderAll(); w.close(); toast(T('reset.done')); show('menu');
        }, 'sm'),
        pillBtn('green', T('reset.no'), function () { w.close(); }, 'sm')));
    }, 'modal');
  }
  function renderAll() { renderBoard(); updateRes(); updateMap(); setMenuBg(); }

  // ---------- tutorial (Slide: a list of steps; every step can be skipped, so it never traps the player) ----------
  var TUT = [
    { text: 'tut.hello', btn: 'tut.next.btn', where: 'bottom' },
    { text: 'tut.eggs', target: '#grid .egg', btn: 'tut.next.btn' },
    { text: 'tut.drag', drag: true, until: 'move', btn: 'tut.next.btn' },
    { text: function () { return tut.merged ? 'tut.merged' : 'tut.nomerge'; }, btn: 'tut.next.btn', happy: true },
    { text: function () { return tut.hint && tut.hint.chain >= 2 ? 'tut.drag2' : 'tut.drag.any'; }, drag: true, until: 'move', btn: 'tut.next.btn' },
    { text: function () { return tut.combo ? 'tut.combo' : 'tut.nocombo'; }, btn: 'tut.next.btn', happy: true },
    { text: 'tut.pocket', target: '#pocketSlot', btn: 'tut.next.btn' },
    { text: 'tut.map', target: '#bMap', btn: 'tut.done.btn', happy: true }
  ];
  var tut = { on: false, i: 0, merged: false, combo: false, hint: null };
  function tutStepNow() { return tut.on ? TUT[tut.i] : null; }
  function tutStart() { tut.on = true; tut.i = 0; tut.merged = false; tut.combo = false; tutShow(); }
  function tutShow() {
    var st = TUT[tut.i];
    if (!st) { tutEnd(); return; }
    if (st.drag) { tut.hint = S.mode === 'slide' ? C.hint(S) : null; if (!tut.hint) { tutAdvance(); return; } }
    var box = $('#tut');
    box.classList.add('on');
    box.classList.toggle('top', st.where !== 'bottom');
    $('#tutText').textContent = T(typeof st.text === 'function' ? st.text() : st.text);
    $('#tutNext').textContent = T(st.btn); $('#tutNext').title = T(st.btn);
    $('#tutGuide').src = IMG('ui/' + (st.happy ? 'guide-happy' : 'guide'));
    tutPlace();
  }
  var ARROW = { up: '↑', down: '↓', left: '←', right: '→' }, VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  function tutPlace() {
    var st = tutStepNow(), ptr = $('#tutPointer'), ring = $('#tutRing'), arrow = $('#tutArrow');
    var el = st && (st.drag ? tut.hint && grid.children[tut.hint.idx] : st.target && $(st.target));
    arrow.style.display = 'none'; ptr.classList.remove('dragging');
    if (!el) { ptr.style.display = 'none'; ring.style.display = 'none'; return; }
    var r = el.getBoundingClientRect();
    ring.style.cssText = 'display:block;left:' + (r.left - 4) + 'px;top:' + (r.top - 4) + 'px;width:' + (r.width + 8) + 'px;height:' + (r.height + 8) + 'px';
    ptr.style.display = 'block'; ptr.style.left = (r.left + r.width / 2 - 62) + 'px'; ptr.style.top = (r.top + r.height / 2 - 4) + 'px';
    if (st.drag) {   // the glove slides one square the way to drag, and an arrow shows the way
      var v = VEC[tut.hint.dir];
      ptr.style.setProperty('--dx', v[0] * r.width + 'px'); ptr.style.setProperty('--dy', v[1] * r.height + 'px'); ptr.classList.add('dragging');
      arrow.textContent = ARROW[tut.hint.dir];
      arrow.style.cssText = 'display:flex;left:' + (r.left + r.width / 2 + v[0] * r.width * 0.9 - 16) + 'px;top:' + (r.top + r.height / 2 + v[1] * r.height * 0.9 - 16) + 'px';
    }
  }
  function tutAdvance() { tut.i++; if (tut.i >= TUT.length) tutEnd(); else tutShow(); }
  function tutEvent(name) {
    if (!tut.on) return;
    if (name === 'merge') tut.merged = true;
    if (name === 'combo') tut.combo = true;
    if (TUT[tut.i].until === name) setTimeout(function () { if (tut.on) tutAdvance(); }, 900);
  }
  function tutEnd() {
    tut.on = false;
    $('#tut').classList.remove('on'); $('#tutPointer').style.display = 'none'; $('#tutRing').style.display = 'none'; $('#tutArrow').style.display = 'none';
    if (!S.tutorialDone) { S.tutorialDone = true; save(); }
  }
  $('#tutNext').addEventListener('click', tutAdvance);
  $('#tutSkip').addEventListener('click', tutEnd);
  setInterval(function () { if (tut.on) tutPlace(); }, 300);
  window.addEventListener('resize', function () { if (tut.on) tutPlace(); setBg(bestOn()); setMenuBg(); });

  // ---------- Slide: dragging on the board ----------
  var drag = null;
  function dragDir(dx, dy, size) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < size * 0.25) return null;   // too short: not a drag
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  }
  function dragReset() { if (drag && drag.img) { drag.img.style.transform = ''; drag.img.style.zIndex = ''; } drag = null; }
  grid.addEventListener('pointerdown', function (e) {
    if (S.mode !== 'slide' || busy || S.slide.over || e.button > 0) return;
    var b = e.target.closest('.cell');
    if (!b || !(S.slide.board[Number(b.dataset.idx)] > 0)) return;
    drag = { id: e.pointerId, i: Number(b.dataset.idx), x: e.clientX, y: e.clientY, size: b.getBoundingClientRect().width, img: $('img.pc', b) };
    try { grid.setPointerCapture(e.pointerId); } catch (err) { /* not capturable: the drag still works over the board */ }
  });
  grid.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id || !drag.img) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y, lim = drag.size * 0.7;
    drag.img.style.zIndex = 6;
    drag.img.style.transform = 'translate(' + Math.max(-lim, Math.min(lim, dx)) + 'px,' + Math.max(-lim, Math.min(lim, dy)) + 'px) scale(1.1)';
  });
  grid.addEventListener('pointerup', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag, dir = dragDir(e.clientX - d.x, e.clientY - d.y, d.size);
    dragReset();
    if (dir) moveSlide(d.i, dir);
  });
  grid.addEventListener('pointercancel', dragReset);
  function moveSlide(i, dir) {
    var before = S.slide.board.slice(), r = C.slide(S, i, dir, rng);
    if (r.ok) handleSlide(r.events, before);    // a drag that moves nothing is silently free
  }

  // The pocket is dragged onto the board in Slide: a ghost follows the finger, and where it lands is the target.
  var pdrag = null;
  $('#pocketSlot').addEventListener('pointerdown', function (e) {
    if (S.mode !== 'slide' || busy || S.slide.over || e.button > 0) return;
    if (S.slide.pocket === null) { toast(T('board.pocket.empty')); return; }
    var ghost = pieceImg(S.slide.pocket, 'dragghost');
    document.body.append(ghost);
    pdrag = { id: e.pointerId, ghost: ghost, x: e.clientX, y: e.clientY, moved: false };
    ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
    try { $('#pocketSlot').setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  $('#pocketSlot').addEventListener('pointermove', function (e) {
    if (!pdrag || e.pointerId !== pdrag.id) return;
    if (Math.hypot(e.clientX - pdrag.x, e.clientY - pdrag.y) > 8) pdrag.moved = true;
    pdrag.ghost.style.left = e.clientX + 'px'; pdrag.ghost.style.top = e.clientY + 'px';
  });
  function pocketDrop(e) {
    if (!pdrag || e.pointerId !== pdrag.id) return;
    var d = pdrag; pdrag = null; d.ghost.remove();
    if (e.type === 'pointercancel') return;
    if (!d.moved) { toast(T('board.pocketing.slide')); return; }
    var c = document.elementFromPoint(e.clientX, e.clientY), cell = c && c.closest && c.closest('#grid .cell');
    if (!cell) return;
    var p = S.slide.pocket, before = S.slide.board.slice(), r = C.slidePlace(S, Number(cell.dataset.idx), rng);
    if (!r.ok) { Snd.sfx('sfx-error'); toast(r.reason === 'closed' ? T('board.locked.slide') : r.reason === 'taken' ? T('board.taken') : T('board.target.' + p)); return; }
    handleSlide(r.events, before);
  }
  $('#pocketSlot').addEventListener('pointerup', pocketDrop);
  $('#pocketSlot').addEventListener('pointercancel', pocketDrop);

  // Show a Slide move in steps: the creatures slide (springy), the merges, the eggs that had to move show where
  // they are now, they hatch, and what the hatchlings make merges. The rules have already run; this only replays
  // the events on a copy of the board, so a reload in the middle loses nothing.
  function handleSlide(events, before) {
    var tok = ++animTok, A = before.slice(), arrive = {}, eras = [], over = null, moved = false, born, combo = false;
    var fxr = $('#fx').getBoundingClientRect(), steps = [], cur = null;
    busy = true;
    function step(kind) { if (!cur || cur.kind !== kind) steps.push(cur = { kind: kind, merges: [], hatch: {}, eggs: [] }); return cur; }
    events.forEach(function (e) {
      if (e.type === 'move') {
        A[e.to] = A[e.from]; A[e.from] = 0; moved = true;
        var a = cellCenter(e.from, fxr), z = cellCenter(e.to, fxr);
        arrive[e.to] = { dx: a.x - z.x, dy: a.y - z.y };
      }
      else if (e.type === 'place') { A[e.idx] = e.level; born = e.idx; Snd.sfx('sfx-place'); }
      else if (e.type === 'meteor') { A[e.idx] = 0; Snd.sfx('sfx-meteor'); burst(e.idx); }
      else if (e.type === 'mutation') { A[e.idx]++; Snd.sfx('sfx-mutation'); burst(e.idx); }
      else if (e.type === 'merge') { step('merge').merges.push(e); }
      else if (e.type === 'eggmove') { step('hatch').eggs.push({ idx: e.to, level: e.level }); }
      else if (e.type === 'hatch') { step('hatch').hatch[e.idx] = e.level; }
      else if (e.type === 'combo') combo = true;
      else if (e.type === 'era') eras.push(e);
      else if (e.type === 'over') over = e;
      else if (e.type === 'dna') setTimeout(function () { toast(T('game.dna', { n: e.n }), true); }, 500);
      else if (e.type === 'gift') setTimeout(function () { toast(T('game.gift'), true); }, 900);
    });
    if (moved) Snd.sfx('sfx-slide');
    var B = A.slice(), t = moved ? 360 : 90, hadMerge = false;
    renderBoard({ board: B, arrive: arrive, born: born, noEggs: true });
    steps.forEach(function (st) {
      var at = t;
      if (st.kind === 'merge') {
        hadMerge = true;
        st.merges.forEach(function (m) { m.cells.forEach(function (c) { B[c] = 0; }); if (m.to) B[m.idx] = m.to; });
        var snap = B.slice();
        setTimeout(function () { if (tok !== animTok) return; renderBoard({ board: snap, grew: mergeFx(st.merges), noEggs: true }); }, at);
        t += 420 + st.merges.length * 340;
      } else {
        // moved eggs are shown on their new squares for a beat, then everything hatches
        var pre = B.slice(), hatchAt = at;
        if (st.eggs.length) {
          var shown = st.eggs.concat(Object.keys(st.hatch).filter(function (k) { return !st.eggs.some(function (e) { return e.idx === Number(k); }); }).map(function (k) { return { idx: Number(k), level: st.hatch[k] }; }));
          setTimeout(function () { if (tok !== animTok) return; renderBoard({ board: pre, eggs: shown }); }, at);
          hatchAt += 380; t += 380;
        }
        for (var k in st.hatch) B[k] = st.hatch[k];
        var snap2 = B.slice(), hs = {};
        for (var k2 in st.hatch) hs[k2] = true;
        setTimeout(function () { if (tok !== animTok) return; Snd.sfx('sfx-place'); renderBoard({ board: snap2, hatch: hs, noEggs: true }); }, hatchAt);
        t += 450;
      }
    });
    setTimeout(function () {
      if (tok !== animTok) return;
      renderBoard();
      setBg(bestOn()); noticeOpening(); save();
      busy = false;
      if (moved) tutEvent('move');
      if (born !== undefined || events.some(function (e) { return e.type === 'meteor' || e.type === 'mutation'; })) tutEvent('move');
      if (hadMerge) tutEvent('merge');
      if (combo) tutEvent('combo');
      eras.forEach(function (e) { enqueue(function (done) { eraWin(e, done); }); });
      if (over) { if (tut.on) tutEnd(); setTimeout(function () { enqueue(function (done) { resultsWin(over.last, done); }); }, 400); }
    }, t);
    save();
  }

  // ---------- choosing a mode, the Drop introduction, starting a game ----------
  function modeWin() {
    openWin(T('mode.title'), function (b, api) {
      ['slide', 'drop'].forEach(function (m) {
        var g = C.game(S, m);
        b.append(h('button', { class: 'modecard ' + m + (S.mode === m ? ' last' : ''), 'data-mode': m, title: T('mode.' + m), onclick: function () {
          api.close(); S.mode = m; save(); startGame(false);
        } }, h('b', { class: 'fred', text: T('mode.' + m) }), h('span', { text: T('mode.' + m + '.desc') }),
        h('i', { text: g.over ? T('mode.best', { n: g.best }) : T('mode.running', { n: g.score }) })));
      });
    }, 'modes');
  }
  function dropIntro() {
    S.dropIntroDone = true; save();
    var step = 1;
    var w = openWin(T('drop.title'), function (b) {
      function draw() {
        b.textContent = '';
        b.append(h('p', { class: 'center step', text: T('drop.step', { n: step }) }), h('p', { class: 'center', text: T('drop.' + step) }),
          actions(pillBtn('green', T(step < 3 ? 'tut.next.btn' : 'drop.go'), function () { if (step < 3) { step++; draw(); } else w.close(); }, 'sm')));
      }
      draw();
    }, 'modal');
  }
  function startGame(forceTut) {
    var g = G();
    if (S.mode === 'slide') {
      if (g.over || forceTut) {
        var useTut = forceTut || !S.tutorialDone;
        C.newSlide(S, rng, { tutorial: useTut });
        save(); show('board');
        if (useTut) tutStart();
      } else show('board');
    } else {
      if (g.over) { C.newGame(S, rng); save(); }
      show('board');
      if (!S.dropIntroDone) dropIntro();
    }
  }
  function replay() { S.mode = 'slide'; startGame(true); }

  // ---------- wiring ----------
  $('#mPlay').addEventListener('click', modeWin);
  $('#mMap').addEventListener('click', function () { show('map'); });
  $('#mSet').addEventListener('click', settingsWin);
  $('#bMenu').addEventListener('click', function () { show('menu'); });
  $('#bMap').addEventListener('click', function () { show('map'); });
  $('#mMenu').addEventListener('click', function () { show('menu'); });
  $('#mGo').addEventListener('click', modeWin);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* offline use just will not work */ }); });
  }

  applyI18n();
  C.tick(S, now());
  resetOpen();
  show('menu');
})();
