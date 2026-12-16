/* 민트 던전 — UI, input, sound, save. v2.1.0
   Rules live in core.js (window.MDCore); this file only shows them.
   Storage: localStorage only (monomint.dungeon.v1). No server, no login. */
(function () {
  'use strict';

  var C = window.MDCore;
  var I = window.MonoMintI18n;
  var STORE = 'monomint.dungeon.v1';
  var URL_HOME = 'https://monomint-lab.github.io/Monomint.MintDungeon/';
  /* v2.1.0: which web-game portal we run on (portal.js). 'web' is our own site. */
  var P = window.MDPortal || { id: 'web', onPortal: false, pageUrl: null };
  /* Ad slots exist in the markup but stay empty until AdSense approval.
     Never during battle, never rewarded. See docs/GDD.md §9. */
  var ADS_ENABLED = false;

  function t(k, v) { return I ? I.t(k, v) : k; }
  function $(id) { return document.getElementById(id); }
  function track(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) { /* ignore */ }
  }
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* v2.0.2: reduced motion (Android "Remove animations") shortens the combat
     beats instead of skipping them, so hits, numbers and the enemy's attack
     still show; see the v2.0.2 block in style.css */
  function beat(ms) { return reduceMotion ? Math.round(ms * 0.7) : ms; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, beat(ms)); }); }

  /* ---------- save ----------
     v2 (Phase 2) keeps the same key and adds: drun (today's daily run), bank
     (gold kept between runs), meta (permanent upgrade levels), codex
     ({enemyId: {seen, kills}}), daily ({day, tries, best, won}). A v1 save
     is upgraded in place. */

  var DAILY_TRIES = 3;
  var save = { v: 3, run: null, drun: null, best: null, sound: true, bank: 0, meta: {}, codex: {},
               daily: { day: '', tries: 0, best: 0, won: false }, diff: 'normal', tut: false,
               stats: {}, ach: {}, tree: {}, streak: { n: 0, last: '' }, relics: {}, bgm: true, hand: 'right',
               hero: 'knight', heroBest: {} };   // v2.0.0: picked hero, best stage per hero
  /* v1.6.0: skill tree levels (save.tree = {strike: 0-3, ...}) and the daily
     streak (save.streak = {n: days in a row, last: 'YYYY-MM-DD' of the last
     daily clear}). Same save key and version. */
  /* v1.5.0: lifetime stats for the 20 achievements (save.stats) and the day
     each badge was earned (save.ach = {id: 'YYYY-MM-DD'}). Same save key and
     version; older saves simply start with empty stats, seeded from what the
     save already knows (codex kills, best run, permanent upgrades). */
  var STAT_KEYS = ['runs'];
  C.ACHIEVEMENTS.forEach(function (a) { if (STAT_KEYS.indexOf(a.stat) < 0) STAT_KEYS.push(a.stat); });
  function okRun(r) {
    r = C.upgradeRun(r);
    return r && Array.isArray(r.board) && r.board.length === C.N && r.enemy &&
      (r.phase === 'battle' || r.phase === 'shop' || r.phase === 'relic') ? r : null;
  }
  function int(x, lo, hi) { x = Math.floor(+x); return isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo; }
  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || (d.v !== 1 && d.v !== 2 && d.v !== 3)) return;
      save.best = d.best && typeof d.best.score === 'number' ? d.best : null;
      save.diff = C.DIFFS.indexOf(d.diff) >= 0 ? d.diff : 'normal';
      save.sound = d.sound !== false;
      save.bgm = d.bgm !== false;                       // v1.8.0
      save.hand = d.hand === 'left' ? 'left' : 'right'; // v1.8.0: one-hand layout
      save.hero = C.HERO_IDS.indexOf(d.hero) >= 0 ? d.hero : 'knight';   // v2.0.0
      C.HERO_IDS.forEach(function (id) { var n = int(d.heroBest && d.heroBest[id], 0, C.LAST_STAGE); if (n) save.heroBest[id] = n; });
      /* v1.4.0: first-run guide done. Players from before v1.4.0 who already
         have a record skip it. */
      save.tut = d.tut === true || (d.tut === undefined && !!save.best);
      save.run = okRun(d.run);
      if (save.run && save.run.mode === 'daily') save.run = null;
      save.drun = okRun(d.drun);
      if (save.drun && save.drun.mode !== 'daily') save.drun = null;
      save.bank = int(d.bank, 0, 1e9);
      C.META.forEach(function (id) { save.meta[id] = int(d.meta && d.meta[id], 0, C.META_MAX); });
      C.ENEMIES.forEach(function (e) {
        var c = e && d.codex && d.codex[e.id];
        if (c) save.codex[e.id] = { seen: c.seen ? 1 : 0, kills: int(c.kills, 0, 1e6) };
      });
      STAT_KEYS.forEach(function (k) { save.stats[k] = int(d.stats && d.stats[k], 0, 1e9); });
      C.ACHIEVEMENTS.forEach(function (a) {
        var v = d.ach && d.ach[a.id];
        if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) save.ach[a.id] = v;
      });
      /* v1.7.1: relic codex, how many times each relic was picked */
      C.RELICS.forEach(function (id) { var n = int(d.relics && d.relics[id], 0, 1e6); if (n) save.relics[id] = n; });
      [save.run, save.drun].forEach(function (r) {
        (r && r.relics || []).forEach(function (id) { if (C.RELICS.indexOf(id) >= 0 && !save.relics[id]) save.relics[id] = 1; });
      });
      Object.keys(C.TREE).forEach(function (id) { var lv = int(d.tree && d.tree[id], 0, 3); if (lv) save.tree[id] = lv; });
      var sk = d.streak || {};
      save.streak = { n: int(sk.n, 0, 1e5), last: typeof sk.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sk.last) ? sk.last : '' };
      if (!save.streak.last) save.streak.n = 0;
      var dl = d.daily || {};
      save.daily = { day: typeof dl.day === 'string' ? dl.day : '', tries: int(dl.tries, 0, DAILY_TRIES),
                     best: int(dl.best, 0, 1e7), won: !!dl.won };
    } catch (e) { /* private mode or broken JSON: start clean */ }
  }
  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* storage full or blocked */ }
  }

  /* ---------- sound (Web Audio synth, no files) ---------- */

  var actx = null;
  /* v1.4.0: short vibrations on phones that support them (Android Chrome;
     iOS Safari ignores it). The sound button turns sound and vibration off
     together. */
  function buzz(p) {
    if (!save.sound) return;
    try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* not allowed here */ }
  }
  function audio() {
    if (!save.sound) return null;
    if (!actx) {
      var A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      try { actx = new A(); } catch (e) { return null; }
    }
    /* v2.0.1: iOS can also report 'interrupted' (a call, another app);
       resume from any state but closed, and never leave a rejected promise */
    if (actx.state !== 'running' && actx.state !== 'closed') {
      try { var p = actx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* stays silent */ }
    }
    return actx;
  }
  /* v1.5.0: the chiptune engine in sfx.js (window.MDSfx) makes every sound.
     A sound can never stop the game: a missing engine or a blocked audio
     context just means silence. */
  var chip = null, held = [];
  /* v2.0.2: a sound asked for while the context is still waking (the first
     touch on Android/iOS) waits for resume() and then plays, instead of being
     sent into a suspended context and lost. Delays run on the audio clock, not
     on a timer outside the touch. At most a few sounds wait, so a long wait
     never ends in a pile-up. */
  function snd(name, arg, delay) {
    var a = audio();
    if (!a || !window.MDSfx) return;
    var at = delay ? beat(delay) / 1000 : 0;
    if (a.state !== 'running') {
      var now = Date.now();
      held = held.filter(function (h) { return now - h[3] <= 1500; });
      if (held.length < 4) held.push([name, arg, at, now]);
      if (a.resume) {
        try {
          var p = a.resume();
          if (p && p.then) p.then(flushHeld, function () { held = []; });
        } catch (e) { held = []; }
      }
      return;
    }
    try { if (!chip) chip = window.MDSfx.create(a); chip.play(name, arg, at); } catch (e) { /* silence */ }
  }
  function flushHeld() {
    if (!actx || actx.state !== 'running') return;   // still asleep: the unlock tries again
    var list = held, now = Date.now(); held = [];
    list.forEach(function (h) {
      if (now - h[3] > 1500) return;   // too late to still belong to the touch
      var at = Math.max(0, h[2] - (now - h[3]) / 1000);
      try { if (!chip) chip = window.MDSfx.create(actx); chip.play(h[0], h[1], at); } catch (e) { /* silence */ }
    });
  }
  var sfx = {
    link: function (n) { buzz(6); snd('link', n); },
    unlink: function () { snd('unlink'); },
    fire: function (n) { buzz(14); snd('fire', n); },
    hit: function (dmg) { snd('hit', dmg); },
    hurt: function () { buzz([22, 40, 22]); snd('hurt'); },
    block: function () { snd('block'); },
    skill: function (id) { buzz(18); snd(id); },
    clear: function () { buzz([10, 50, 10, 50, 24]); snd('clear'); },
    win: function () { buzz([10, 50, 10, 50, 10, 50, 40]); snd('win'); },
    lose: function () { snd('lose'); },
    buy: function () { snd('buy'); },
    bad: function () { buzz(28); snd('bad'); }
  };
  /* v2.0.0: iOS keeps Web Audio locked until a sound starts inside a touch.
     The first touch or key anywhere makes the context and plays one silent
     sample; music starts after that. If it fails the game stays silent.
     v2.0.1: mobile browsers count only touchend/pointerup/click (not
     pointerdown) as the gesture that may start audio, so listen to all of
     them and stay armed until the context really runs. Coming back to the
     tab with a suspended context arms it again. */
  /* v2.0.2: touchstart too (iOS takes it as the gesture; Android Chrome waits
     for touchend/click, which stay armed) */
  var unlocked = false, UNLOCK_EVENTS = ['touchstart', 'pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  function armUnlock() {
    unlocked = false;
    UNLOCK_EVENTS.forEach(function (e) { document.addEventListener(e, unlockAudio, { capture: true, passive: true }); });
  }
  function unlockAudio() {
    if (unlocked || !save.sound) return;
    var a = audio();
    if (!a) return;
    try {
      var b = a.createBuffer(1, 1, 22050), src = a.createBufferSource();
      src.buffer = b; src.connect(a.destination); src.start(0);
    } catch (e) { /* older engines */ }
    function done() {
      if (unlocked || a.state !== 'running') return;
      unlocked = true;
      UNLOCK_EVENTS.forEach(function (e) { document.removeEventListener(e, unlockAudio, true); });
      flushHeld();
      music();
    }
    if (a.state === 'running') done();
    else if (a.resume) { try { var p = a.resume(); if (p && p.then) p.then(done, function () {}); } catch (e) { /* next gesture */ } }
  }
  function audioBack() {
    if (!document.hidden && actx && actx.state !== 'running' && actx.state !== 'closed') armUnlock();
  }

  /* ---------- v2.0.0: heroes (original inline SVG) ---------- */
  var HERO_ART = {
    knight: '<ellipse cx="32" cy="59" rx="18" ry="3" fill="#000" opacity=".3"/><path d="M18 58V40c0-8 6-12 14-12s14 4 14 12v18Z" fill="#2c6f62"/><path d="M20 30c0-11 5-20 12-20s12 9 12 20Z" fill="#c9e9e1"/><path d="M32 10V4" stroke="#38f2c7" stroke-width="4" stroke-linecap="round"/><rect x="21" y="24" width="22" height="5" rx="2" fill="#0d2a25"/><rect x="24" y="25.4" width="16" height="2.2" rx="1.1" fill="#38f2c7"/><path d="M6 36h16v10c0 7-8 11-8 11s-8-4-8-11Z" fill="#38f2c7"/><path d="M14 39v14M9 45h10" stroke="#0d2a25" stroke-width="2.4" stroke-linecap="round"/><path d="M50 22v26" stroke="#e5f3ef" stroke-width="3.4" stroke-linecap="round"/><path d="M45 46h10" stroke="#ffd76a" stroke-width="3" stroke-linecap="round"/>',
    rogue: '<ellipse cx="32" cy="59" rx="18" ry="3" fill="#000" opacity=".3"/><path d="M16 58l4-22c2-9 7-14 12-14s10 5 12 14l4 22Z" fill="#3b2a66"/><path d="M14 34C14 18 22 8 32 8s18 10 18 26c-5-4-11-6-18-6s-13 2-18 6Z" fill="#6f58c4"/><path d="M20 32c3-3 7-4 12-4s9 1 12 4l-2 6H22Z" fill="#120b24"/><path d="M25 33l5 1.4M39 33l-5 1.4" stroke="#ffd76a" stroke-width="2.4" stroke-linecap="round"/><path d="M6 50 18 38M58 50 46 38" stroke="#dfe7ff" stroke-width="3.4" stroke-linecap="round"/><path d="M15 41l4 4M49 41l-4 4" stroke="#ff7a9a" stroke-width="3" stroke-linecap="round"/><path d="M28 46h8" stroke="#9b84e8" stroke-width="2.4" stroke-linecap="round"/>',
    sage: '<ellipse cx="32" cy="59" rx="18" ry="3" fill="#000" opacity=".3"/><path d="M14 58 20 30c2-10 6-16 12-16s10 6 12 16l6 28Z" fill="#2f6e43"/><path d="M20 30c1-12 6-20 12-20s11 8 12 20c-4-3-8-4-12-4s-8 1-12 4Z" fill="#4c9a5e"/><circle cx="32" cy="32" r="7.5" fill="#f2e6c9"/><circle cx="29" cy="31" r="1.5" fill="#1d2a1d"/><circle cx="35" cy="31" r="1.5" fill="#1d2a1d"/><path d="M27 37c3 4 7 4 10 0v6c-3 3-7 3-10 0Z" fill="#e9eef2"/><path d="M52 12v46" stroke="#a5784a" stroke-width="3.4" stroke-linecap="round"/><circle cx="52" cy="10" r="5.5" fill="#7cf0c8"/><circle cx="52" cy="10" r="9" fill="#7cf0c8" opacity=".25"/><path d="M24 50h16" stroke="#9be27a" stroke-width="2.4" stroke-linecap="round"/>'
  };
  function heroArt(id) { return '<svg viewBox="0 0 64 64" role="presentation">' + (HERO_ART[id] || HERO_ART.knight) + '</svg>'; }
  /* v2.0.0: how each enemy attacks on screen (rules don't change) */
  var CHARGE = ['slime', 'golem', 'beetle', 'hydra', 'mire'], SHOT = ['vine', 'shade', 'ember', 'wisp', 'storm'];
  function attackStyle(id) { return CHARGE.indexOf(id) >= 0 ? 'charge' : SHOT.indexOf(id) >= 0 ? 'shot' : 'slash'; }

  /* ---------- enemy art (original inline SVG) ---------- */

  var ART = {
    slime: '<ellipse cx="32" cy="58" rx="22" ry="3" fill="#000" opacity=".35"/><path d="M10 54c0-17 9-32 22-32s22 15 22 32Z" fill="#5fe0b5"/><path d="M18 40c2-7 6-12 11-14" stroke="#c8fff0" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/><circle cx="25" cy="42" r="3.4" fill="#06110e"/><circle cx="39" cy="42" r="3.4" fill="#06110e"/>',
    bat: '<path d="M32 26c-6 0-8 6-8 11s3 9 8 9 8-4 8-9-2-11-8-11Z" fill="#9b84e8"/><path d="M26 32 6 22l4 10-6 6 10-1 4 7 8-6ZM38 32l20-10-4 10 6 6-10-1-4 7-8-6Z" fill="#6f58c4"/><path d="M27 25l-2-6 5 5M37 25l2-6-5 5" fill="#9b84e8"/><circle cx="29" cy="35" r="2" fill="#ffd76a"/><circle cx="35" cy="35" r="2" fill="#ffd76a"/>',
    golem: '<rect x="18" y="12" width="28" height="20" rx="4" fill="#8a948f"/><rect x="12" y="30" width="40" height="22" rx="5" fill="#737d79"/><rect x="6" y="32" width="9" height="18" rx="3" fill="#5f6865"/><rect x="49" y="32" width="9" height="18" rx="3" fill="#5f6865"/><rect x="22" y="20" width="20" height="4" rx="2" fill="#38f2c7"/><path d="M24 38l6 4 8-6" stroke="#5f6865" stroke-width="2" fill="none"/>',
    vine: '<path d="M32 58c-10-6-12-16-4-22s12-14 2-22" stroke="#3fae6a" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M27 44l-7-2M36 33l7-3M27 22l-7-1M33 50l7 1" stroke="#9be27a" stroke-width="3" stroke-linecap="round"/><circle cx="30" cy="12" r="6" fill="#ff7a9a"/><circle cx="30" cy="12" r="2.4" fill="#ffd76a"/>',
    keeper: '<rect x="14" y="10" width="36" height="46" rx="6" fill="#2a3533"/><path d="M20 18h24v8H26v8h18v8H20" stroke="#ffd76a" stroke-width="3" fill="none" stroke-linejoin="round"/><circle cx="26" cy="22" r="0" fill="none"/><rect x="10" y="52" width="44" height="6" rx="3" fill="#1b2322"/><circle cx="38" cy="48" r="3" fill="#ff7a6b"/>',
    skull: '<path d="M32 8c-13 0-20 9-20 20 0 7 3 11 7 13v9h26v-9c4-2 7-6 7-13 0-11-7-20-20-20Z" fill="#cfe6ff" opacity=".9"/><path d="M18 22c3-6 8-9 14-9" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="25" cy="30" r="5" fill="#0b1520"/><circle cx="39" cy="30" r="5" fill="#0b1520"/><path d="M27 44v6M32 44v6M37 44v6" stroke="#0b1520" stroke-width="2"/>',
    shade: '<path d="M12 56V30c0-12 9-20 20-20s20 8 20 20v26l-5-5-5 5-5-5-5 5-5-5-5 5-5-5Z" fill="#4f7fd9" opacity=".85"/><path d="M18 26c3-6 8-9 14-9" stroke="#bcd3ff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/><ellipse cx="25" cy="32" rx="3" ry="5" fill="#e8f2ff"/><ellipse cx="39" cy="32" rx="3" ry="5" fill="#e8f2ff"/>',
    beetle: '<ellipse cx="32" cy="36" rx="20" ry="18" fill="#56606a"/><path d="M32 18v36" stroke="#2b3238" stroke-width="2.4"/><path d="M14 30l-8-4M14 40l-8 2M50 30l8-4M50 40l8 2M20 22l-4-8M44 22l4-8" stroke="#8b96a1" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="16" r="7" fill="#3c444c"/><circle cx="29" cy="15" r="1.6" fill="#ff7a6b"/><circle cx="35" cy="15" r="1.6" fill="#ff7a6b"/>',
    ember: '<path d="M32 6c4 10 16 16 16 30 0 10-7 20-16 20s-16-10-16-20c0-8 5-12 8-18 2 5 4 7 6 8 0-8 0-14 2-20Z" fill="#ff8a4c"/><path d="M32 30c3 5 8 8 8 14 0 5-4 8-8 8s-8-3-8-8c0-5 5-8 8-14Z" fill="#ffd76a"/><circle cx="28" cy="42" r="2" fill="#3a1606"/><circle cx="36" cy="42" r="2" fill="#3a1606"/>',
    wisp: '<ellipse cx="32" cy="58" rx="14" ry="2.6" fill="#000" opacity=".3"/><path d="M32 10c10 0 16 8 16 18 0 9-6 15-10 20l-6 8-6-8c-4-5-10-11-10-20 0-10 6-18 16-18Z" fill="#7cf0c8" opacity=".9"/><circle cx="32" cy="28" r="9" fill="#e9fff7"/><path d="M27 38c3 3 7 3 10 0" stroke="#0b2a22" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="28" cy="27" r="2.2" fill="#0b2a22"/><circle cx="36" cy="27" r="2.2" fill="#0b2a22"/><path d="M30 40v4M34 40v4" stroke="#ff7a9a" stroke-width="2" stroke-linecap="round"/>',
    thorn: '<ellipse cx="32" cy="56" rx="24" ry="3" fill="#000" opacity=".3"/><path d="M8 46c0-14 11-24 24-24s24 10 24 24Z" fill="#4c8f5e"/><path d="M14 40l-4-8 8 3M22 32l-2-9 7 6M32 28V18l5 9M42 32l2-9-7 6M50 40l4-8-8 3" fill="#c9f2a2"/><path d="M14 46h36" stroke="#2f5c3b" stroke-width="2.4"/><ellipse cx="54" cy="48" rx="7" ry="5" fill="#8fbf7a"/><circle cx="56" cy="47" r="1.6" fill="#11240f"/><rect x="14" y="46" width="7" height="8" rx="3" fill="#6f9c5c"/><rect x="40" y="46" width="7" height="8" rx="3" fill="#6f9c5c"/>',
    hydra: '<ellipse cx="32" cy="58" rx="22" ry="3" fill="#000" opacity=".35"/><path d="M14 56c0-10 8-16 18-16s18 6 18 16Z" fill="#2f8f6e"/><path d="M24 44c-6-6-10-14-8-24M32 42V14M40 44c6-6 10-14 8-24" stroke="#3fae8a" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="16" cy="18" r="6" fill="#55c9a0"/><circle cx="32" cy="12" r="7" fill="#55c9a0"/><circle cx="48" cy="18" r="6" fill="#55c9a0"/><circle cx="14.5" cy="17" r="1.6" fill="#ffd76a"/><circle cx="30" cy="11" r="1.8" fill="#ffd76a"/><circle cx="34" cy="11" r="1.8" fill="#ffd76a"/><circle cx="49.5" cy="17" r="1.6" fill="#ffd76a"/><path d="M20 50c3-2 5-2 8 0M36 50c3-2 5-2 8 0" stroke="#9be27a" stroke-width="2" fill="none" stroke-linecap="round"/>',
    monarch: '<ellipse cx="32" cy="59" rx="20" ry="3" fill="#000" opacity=".35"/><path d="M16 58V34c0-9 7-16 16-16s16 7 16 16v24Z" fill="#163d36"/><path d="M14 20 18 6l7 8 7-10 7 10 7-8 4 14Z" fill="#38f2c7"/><rect x="14" y="18" width="36" height="5" rx="2" fill="#1fcfa6"/><circle cx="32" cy="12" r="2.6" fill="#ffd76a"/><circle cx="26" cy="33" r="3.2" fill="#9ff5de"/><circle cx="38" cy="33" r="3.2" fill="#9ff5de"/><path d="M24 44h16" stroke="#38f2c7" stroke-width="2.4" stroke-linecap="round"/><path d="M10 40l6-4v16l-6-4ZM54 40l-6-4v16l6-4Z" fill="#1fcfa6"/>',
    /* v1.5.0 bosses */
    mire: '<ellipse cx="32" cy="58" rx="26" ry="3.4" fill="#000" opacity=".35"/><path d="M6 56c0-14 10-26 26-26s26 12 26 26Z" fill="#5a7a3c"/><path d="M12 50c4-3 8-3 12 0s8 3 12 0 8-3 12 0" stroke="#3d5528" stroke-width="2.4" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="30" rx="6" ry="7.5" fill="#e9f0c8"/><ellipse cx="32" cy="24" rx="6.5" ry="8" fill="#f4f7dc"/><ellipse cx="44" cy="30" rx="6" ry="7.5" fill="#e9f0c8"/><path d="M29 22l3 2 3-2" stroke="#9fb06a" stroke-width="1.6" fill="none"/><circle cx="24" cy="44" r="3.2" fill="#ffd76a"/><circle cx="40" cy="44" r="3.2" fill="#ffd76a"/><circle cx="24" cy="44" r="1.4" fill="#1d2410"/><circle cx="40" cy="44" r="1.4" fill="#1d2410"/><path d="M27 51c3 2 7 2 10 0" stroke="#1d2410" stroke-width="2" fill="none" stroke-linecap="round"/>',
    storm: '<ellipse cx="32" cy="59" rx="18" ry="3" fill="#000" opacity=".35"/><path d="M18 58 22 26c1-9 5-14 10-14s9 5 10 14l4 32Z" fill="#2c3f7a"/><path d="M22 30c2-8 5-12 10-12s8 4 10 12" fill="#1c2a55"/><circle cx="28" cy="30" r="2.2" fill="#9fe8ff"/><circle cx="36" cy="30" r="2.2" fill="#9fe8ff"/><path d="M26 40h12" stroke="#6f8de0" stroke-width="2.4" stroke-linecap="round"/><path d="M52 6v52" stroke="#a88b5c" stroke-width="3" stroke-linecap="round"/><path d="M54 4 46 16h6l-6 12" stroke="#ffe27a" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/><circle cx="52" cy="8" r="3.4" fill="#9fe8ff"/><path d="M10 20l4 6-3 1 4 6" stroke="#9fe8ff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>',
    twin: '<ellipse cx="32" cy="59" rx="20" ry="3" fill="#000" opacity=".35"/><path d="M14 58V36c0-12 8-22 18-22s18 10 18 22v22Z" fill="#4a7fd0"/><path d="M18 34c0-9 6-16 14-16s14 7 14 16v4H18Z" fill="#2f5aa0"/><rect x="20" y="30" width="24" height="5" rx="2.5" fill="#0b1530"/><rect x="22" y="31.4" width="8" height="2.2" rx="1.1" fill="#9fe8ff"/><rect x="34" y="31.4" width="8" height="2.2" rx="1.1" fill="#9fe8ff"/><path d="M32 14V6" stroke="#cfe6ff" stroke-width="3" stroke-linecap="round"/><path d="M8 34l6-4v20l-6-4Z" fill="#7ea8ec"/><path d="M24 46h16M24 51h16" stroke="#2f5aa0" stroke-width="2.4" stroke-linecap="round"/>',
    twin2: '<ellipse cx="32" cy="59" rx="20" ry="3" fill="#000" opacity=".35"/><path d="M14 58V36c0-12 8-22 18-22s18 10 18 22v22Z" fill="#c9473e"/><path d="M18 34c0-9 6-16 14-16s14 7 14 16v4H18Z" fill="#8f2a25"/><rect x="20" y="30" width="24" height="5" rx="2.5" fill="#240707"/><rect x="22" y="31.4" width="8" height="2.2" rx="1.1" fill="#ffd76a"/><rect x="34" y="31.4" width="8" height="2.2" rx="1.1" fill="#ffd76a"/><path d="M32 14 28 4M32 14l4-10" stroke="#ffb199" stroke-width="3" stroke-linecap="round"/><path d="M56 34l-6-4v20l6-4Z" fill="#ff8a6b"/><path d="M24 44l8 4 8-4M24 50l8 4 8-4" stroke="#8f2a25" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    crown: '<path d="M8 50 12 18l12 14 8-20 8 20 12-14 4 32Z" fill="#38f2c7"/><rect x="8" y="48" width="48" height="8" rx="3" fill="#1fcfa6"/><circle cx="32" cy="36" r="5" fill="#ffd76a"/><circle cx="18" cy="40" r="3" fill="#ff7a6b"/><circle cx="46" cy="40" r="3" fill="#8fb5ff"/><path d="M12 18v0M32 12v0M52 18v0" stroke="#fff" stroke-width="5" stroke-linecap="round"/>'
  };
  function enemyArt(id, p2) {
    var a = id === 'twin' && p2 ? ART.twin2 : ART[id];
    return '<svg viewBox="0 0 64 64" role="presentation">' + (a || ART.slime) + '</svg>';
  }

  /* ---------- daily dungeon (local date, no server) ---------- */

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function rollDay() {
    var day = today();
    if (save.daily.day !== day) save.daily = { day: day, tries: 0, best: 0, won: false };
    if (save.drun && save.drun.day !== day) save.drun = null;   // yesterday's daily run expires
  }
  function dailyLeft() { rollDay(); return Math.max(0, DAILY_TRIES - save.daily.tries); }
  /* v1.6.0: the day before a 'YYYY-MM-DD' date (local calendar, no time zone math) */
  function dayBefore(day) {
    var p = day.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2] - 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  /* days in a row with a daily clear; still alive today if the last clear was today or yesterday */
  function streakNow() {
    var day = today(), s = save.streak;
    return s.n > 0 && (s.last === day || s.last === dayBefore(day)) ? s.n : 0;
  }
  function ruleText(rule) { return rule ? t('rule.' + rule) + ' — ' + t('rule.' + rule + '.d') : ''; }

  /* ---------- codex ---------- */

  function noteSeen(id) {
    var c = save.codex[id] || (save.codex[id] = { seen: 0, kills: 0 });
    c.seen = 1;
  }
  function noteKill(id) { noteSeen(id); save.codex[id].kills++; }
  function codexFound() {
    var n = 0;
    C.ENEMIES.forEach(function (e) { if (e && save.codex[e.id] && save.codex[e.id].kills > 0) n++; });
    return n;
  }
  function killsOf(id) { return save.codex[id] ? save.codex[id].kills : 0; }

  /* ---------- achievements (v1.5.0) ----------
     The rules (ids, goals) are in core.js; this keeps the counters. A badge is
     a record only: no gold, no stats, nothing to buy. */

  var NEW_BOSSES = ['mire', 'storm', 'twin'];
  var BOSS_IDS = ['keeper', 'crown', 'hydra', 'monarch'].concat(NEW_BOSSES);
  function bump(k, n) { save.stats[k] = (save.stats[k] || 0) + (n == null ? 1 : n); }
  function top(k, v) { v = Math.floor(+v || 0); if (v > (save.stats[k] || 0)) save.stats[k] = v; }
  function syncStats() {
    save.stats.codex = codexFound();
    save.stats.newBosses = NEW_BOSSES.filter(function (id) { return killsOf(id) > 0; }).length;
    var m = 0;
    C.META.forEach(function (id) { m = Math.max(m, save.meta[id] || 0); });
    save.stats.metaMax = m;
  }
  /* what an older save already shows, so a returning player starts with the
     badges they have earned */
  function seedStats() {
    var kills = 0, bosses = 0;
    C.ENEMIES.forEach(function (e) { if (e) kills += killsOf(e.id); });
    BOSS_IDS.forEach(function (id) { bosses += killsOf(id); });
    top('kills', kills);
    top('bossKills', bosses);
    var b = save.best;
    if (b) {
      top('deepest', b.won ? C.LAST_STAGE : b.stage - 1);
      if (b.won) { top('wins', 1); if (b.diff === 'hard') top('winsHard', 1); }
    }
    if (save.daily.won) top('dailyWins', 1);
    syncStats();
  }
  function achCount() { return C.ACHIEVEMENTS.filter(function (a) { return !!save.ach[a.id]; }).length; }
  var achTimer = 0;
  function checkAch(silent) {
    syncStats();
    var fresh = C.achievementsFor(save.stats).filter(function (id) { return !save.ach[id]; });
    if (!fresh.length) return [];
    var day = today();
    fresh.forEach(function (id) {
      save.ach[id] = day;
      if (!silent) track('achievement_unlock', { id: id, total: achCount() });
    });
    persist();
    if (!silent) {
      var msg = t('ach.toast', { name: t('ach.' + fresh[0]) }) + (fresh.length > 1 ? ' ' + t('ach.more', { n: fresh.length - 1 }) : '');
      clearTimeout(achTimer);
      /* after the turn's own toast, so a badge never hides a warning */
      achTimer = setTimeout(function () { toast(msg); snd('achieve'); }, Math.max(900, toastUntil - Date.now() + 250));
    }
    return fresh;
  }

  /* ---------- state ---------- */

  var run = null;
  var path = [];          // cell indexes in the stroke being built
  var dragging = false;
  var tapMode = false;    // a stroke built by taps: tap the last tile again to fire
  var busy = false;
  var cursor = 14;        // keyboard cursor
  var lastLog = '';       // the turn summary shown under the board
  var armed = { giveUp: 0, newRun: 0 };
  var geo = null;         // tile centres measured once per stroke (v1.4.0)
  var lastPt = null;      // last pointer position, to fill in fast swipes
  var headShown = -1;     // the tile that last got the link bounce
  var powerShown = 0;     // v1.8.1: stroke power tier the trail last showed
  var surges = 0;         // v1.8.1: tier-up pulses shown (QA)
  var coach = 0;          // first-run guide step: 0 off, 1-3 on
  var hint = null;        // tiles the guide suggests

  var el = {};
  function grab() {
    ['diffRow', 'diffLine', 'diffTag', 'dailyBtn', 'dailyLine', 'metaBtn', 'codexBtn', 'codexChip', 'dailyTag', 'relicRow', 'relicSheet', 'relicOffers',
     'metaSheet', 'metaBank', 'metaList', 'metaClose', 'codexSheet', 'codexCount', 'codexList', 'codexClose', 'resultBank',
     'startScreen', 'battleScreen', 'startBest', 'playBtn', 'newRunBtn', 'enemyArt', 'stageTag', 'bossTag',
     'enemyName', 'enemyBar', 'enemyFill', 'enemyHp', 'intent', 'intentDmg', 'intentKind', 'traitLine',
     'board', 'trail', 'trailLine', 'floats', 'preview', 'meBar', 'meFill', 'meHp', 'blockVal', 'blockChip',
     'mpVal', 'goldVal', 'statusChip', 'hintStrike', 'hintBarrier', 'giveUpBtn', 'clearSheet', 'clearTitle',
     'clearGold', 'offers', 'restBtn', 'resultSheet', 'resultTitle', 'resultScore', 'newBest', 'resultDetail',
     'resultBest', 'againBtn', 'copyBtn', 'homeBtn', 'toast', 'soundBtn', 'resultGoals', 'goalsList', 'goalBtn',
     'coach', 'coachStep', 'coachText', 'coachSkip', 'hintLine', 'firstLine',
     'achBtn', 'achSheet', 'achList', 'achCount', 'achClose',
     'dailyRule', 'hintCleanse', 'metaHint',
     'codexBar', 'tutBtn', 'bgmBtn', 'handBtn', 'tutSheet', 'tutTitle', 'tutLine', 'tutPlay', 'tutHome',
     'seedBtn', 'seedSheet', 'seedInput', 'seedInfo', 'seedGo', 'seedCur', 'seedClose', 'shareCard', 'shareBtn', 'cardBtn',
     'heroRow', 'heroLine', 'heroAva', 'comboChip', 'vignette', 'shotFx', 'slashFx', 'mePops', 'boardWrap'].forEach(function (id) { el[id] = $(id); });
    el.metaTabs = Array.prototype.slice.call(document.querySelectorAll('[data-tab]'));
    el.codexTabs = Array.prototype.slice.call(document.querySelectorAll('[data-ctab]'));
    el.enemy = document.querySelector('.enemy');
    el.me = document.querySelector('.me');
    el.skills = Array.prototype.slice.call(document.querySelectorAll('.skill'));
  }

  var toastTimer = 0, toastUntil = 0;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastUntil = Date.now() + 2200;
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2200);
  }

  /* ---------- screens ---------- */

  function showStart() {
    el.startScreen.hidden = false;
    el.battleScreen.hidden = true;
    el.clearSheet.hidden = true;
    el.resultSheet.hidden = true;
    el.relicSheet.hidden = true;
    renderStart();
    music();
  }
  function renderStart() {
    var b = save.best;
    el.startBest.textContent = !b ? t('start.bestNone')
      : b.diff && b.diff !== 'normal' ? t('start.bestDiff', { diff: t('diff.' + b.diff), stage: b.stage, score: b.score })
      : t('start.best', { stage: b.stage, score: b.score });
    renderDiff();
    renderHeroes();
    el.firstLine.hidden = save.tut || !!save.run;
    if (save.run) {
      el.playBtn.textContent = t('start.resume', { stage: save.run.stage });
      el.newRunBtn.hidden = false;
    } else {
      el.playBtn.textContent = t('start.play');
      el.newRunBtn.hidden = true;
    }
    var left = dailyLeft();
    if (save.drun) el.dailyBtn.textContent = t('daily.resume', { stage: save.drun.stage });
    else el.dailyBtn.textContent = t('daily.play', { n: left, max: DAILY_TRIES });
    el.dailyBtn.disabled = !save.drun && left <= 0;
    el.dailyLine.textContent = save.daily.best ? t('daily.best', { score: save.daily.best }) + (save.daily.won ? ' · ' + t('daily.won') : '') : t('daily.lead');
    el.dailyRule.textContent = t('daily.rule', { rule: ruleText(C.dailyRule(save.daily.day || today())) }) +
      (streakNow() ? ' · ' + t('daily.streak', { n: streakNow() }) : '');
    el.metaBtn.textContent = t('meta.open', { n: save.bank });
    var can = canBuy();
    el.metaBtn.setAttribute('data-can', can ? String(can) : '');
    if (can) el.metaBtn.setAttribute('aria-label', t('meta.open', { n: save.bank }) + ' · ' + t('meta.can', { n: can }));
    else el.metaBtn.removeAttribute('aria-label');
    var found = codexFound();
    el.codexBtn.textContent = t('codex.open', { n: found, max: C.ENEMIES.length - 1 });
    el.codexChip.hidden = found < C.ENEMIES.length - 1;
    el.achBtn.textContent = t('ach.open', { n: achCount(), max: C.ACHIEVEMENTS.length });
  }
  /* Phase 2b: difficulty picker. The pick is kept in the save and applies to
     the next new normal run; a run in progress keeps its own. */
  function renderDiff() {
    Array.prototype.forEach.call(el.diffRow.querySelectorAll('[data-diff]'), function (b) {
      var on = b.getAttribute('data-diff') === save.diff;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    var cur = save.run && save.run.diff;
    el.diffLine.textContent = cur && cur !== save.diff
      ? t('diff.nextRun', { name: t('diff.' + cur) })
      : t('diff.' + save.diff + 'Line');
  }
  function setDiff(id, focus) {
    if (C.DIFFS.indexOf(id) < 0 || id === save.diff) return;
    save.diff = id;
    persist();
    renderDiff();
    track('diff_pick', { diff: id });
    if (focus) { var b = el.diffRow.querySelector('[data-diff="' + id + '"]'); if (b) b.focus(); }
  }
  /* v2.0.0: hero picker. The pick is kept in the save and applies to the next
     new run (adventure or today's dungeon); a run in progress keeps its hero. */
  function renderHeroes() {
    el.heroRow.innerHTML = C.HERO_IDS.map(function (id) {
      var on = id === save.hero, best = save.heroBest[id];
      return '<button class="hero-opt" type="button" role="radio" data-hero="' + id + '" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '">' +
        '<span class="hero-pic">' + heroArt(id) + '</span><b>' + esc(t('hero.' + id)) + '</b>' +
        '<span class="hero-best">' + esc(best ? t('hero.best', { n: best }) : t('hero.new')) + '</span></button>';
    }).join('');
    var cur = save.run && save.run.hero;
    el.heroLine.textContent = t('hero.' + save.hero + '.d') + (cur && cur !== save.hero ? ' · ' + t('hero.nextRun', { name: t('hero.' + cur) }) : '');
  }
  function setHero(id, focus) {
    if (C.HERO_IDS.indexOf(id) < 0 || id === save.hero) return;
    save.hero = id;
    persist();
    renderHeroes();
    snd('pick', C.HERO_IDS.indexOf(id));
    track('hero_pick', { hero: id });
    if (focus) { var b = el.heroRow.querySelector('[data-hero="' + id + '"]'); if (b) b.focus(); }
  }
  function enemyName(e) {
    var n = t('enemy.' + (e.id === 'twin' && e.p2 ? 'twin2' : e.id));
    return e.elite ? t('enemy.elite', { name: n }) : n;
  }

  function showBattle() {
    el.startScreen.hidden = true;
    el.battleScreen.hidden = false;
    noteSeen(run.enemy.id);
    renderBattle();
    if (run.phase === 'relic') openRelic();
    else if (run.phase === 'shop') openClear(run._lastGain || 0);
    else {
      el.clearSheet.hidden = true; el.relicSheet.hidden = true; el.board.focus({ preventScroll: true });
      if (run.enemy.boss && run.stageTurns === 0) bossIntro();
    }
    if ((run.tutorial || !save.tut) && run.mode !== 'daily' && run.stage === 1 && run.turns === 0 && run.phase === 'battle') coachShow(1);
    else coachHide();
  }

  function startRun(fresh) {
    if (fresh || !save.run) {
      run = C.newRun(0, { meta: save.meta, diff: save.diff, tree: save.tree, hero: save.hero });
      save.run = run;
      persist();
      track('stage_start', { stage: 1, boss: false, mode: 'normal', diff: run.diff, hero: run.hero });
    } else {
      run = save.run;
    }
    clearPath();
    lastLog = '';
    showBattle();
  }

  /* Today's dungeon: stages 1-5 on a seed from the local date, base stats,
     3 tries a day. Every player gets the same boards on the same date. */
  function startDaily() {
    rollDay();
    if (save.drun) run = save.drun;
    else {
      if (dailyLeft() <= 0) { toast(t('daily.none')); renderStart(); return; }
      var day = save.daily.day;
      save.daily.tries++;
      run = C.newRun(C.dailySeed(day), { mode: 'daily', day: day, hero: save.hero });
      save.drun = run;
      track('daily_start', { try_no: save.daily.tries, rule: run.rule });
      track('stage_start', { stage: 1, boss: false, mode: 'daily' });
    }
    persist();
    clearPath();
    lastLog = '';
    showBattle();
  }

  /* ---------- battle render ---------- */

  function symName(s) { return t('sym.' + s); }

  function renderBoard(dropFrom) {
    var html = '';
    for (var i = 0; i < C.N; i++) {
      var s = run.board[i], locked = run.locks[i] > 0;
      var egg = locked && run.enemy && run.enemy.trait === 'brood';
      var cls = 'cell t-' + s + (locked ? ' is-locked' : '') + (egg ? ' is-egg' : '');
      var drop = dropFrom && dropFrom[i] !== s;
      if (drop) cls += ' is-drop';
      var label = t('a11y.cell', { sym: symName(s), r: Math.floor(i / C.W) + 1, c: (i % C.W) + 1 }) + (locked ? ' · ' + t(egg ? 'a11y.egg' : 'a11y.locked') : '');
      html += '<div class="' + cls + '" id="cell' + i + '" data-i="' + i + '" role="img" aria-label="' + label + '"' +
        (drop ? ' style="animation-delay:' + ((C.H - 1 - Math.floor(i / C.W)) * 18) + 'ms"' : '') + '>' +
        '<svg aria-hidden="true"><use href="#sym-' + s + '"/></svg>' +
        (locked ? '<svg class="lock" aria-hidden="true"><use href="#' + (egg ? 'ico-egg' : 'ico-lock') + '"/></svg>' : '') + '</div>';
    }
    el.board.innerHTML = html;
    paintPath();
  }

  function renderBattle() {
    music();
    var e = run.enemy, it = C.intent(run);
    el.enemy.classList.toggle('is-boss', !!e.boss);
    el.enemy.classList.toggle('is-elite', !!e.elite);
    el.enemy.classList.toggle('is-p2', !!e.p2);
    el.enemy.classList.toggle('is-bolt', it.kind === 'bolt');
    el.enemy.classList.toggle('is-threat', it.kind !== 'hit');   // v2.0.0: big attack telegraph
    el.enemyArt.innerHTML = enemyArt(e.id, e.p2);
    el.stageTag.textContent = t('hud.stage', { n: run.stage, last: run.lastStage });
    el.bossTag.hidden = !e.boss;
    el.dailyTag.hidden = run.mode !== 'daily';
    el.dailyTag.textContent = (run.practice ? t('daily.practiceTag', { day: run.day }) : t('daily.tag')) + (run.rule ? ' · ' + t('rule.' + run.rule) : '');
    el.diffTag.hidden = !run.diff || run.diff === 'normal';
    el.diffTag.textContent = t('diff.' + (run.diff || 'normal'));
    el.diffTag.classList.toggle('is-hard', run.diff === 'hard');
    el.enemyName.textContent = enemyName(e);
    el.enemyFill.style.width = (100 * e.hp / e.maxHp) + '%';
    el.enemyHp.textContent = e.hp + '/' + e.maxHp;
    el.enemyBar.setAttribute('aria-valuemax', e.maxHp);
    el.enemyBar.setAttribute('aria-valuenow', e.hp);
    el.enemyBar.setAttribute('aria-label', enemyName(e) + ' HP');
    el.intentDmg.textContent = it.dmg;
    el.intentKind.textContent = t('intent.' + it.kind);
    el.intent.classList.toggle('is-big', it.kind !== 'hit');
    el.traitLine.textContent = traitText(e, it);

    el.meFill.style.width = (100 * run.hp / run.maxHp) + '%';
    el.meHp.textContent = run.hp + '/' + run.maxHp;
    el.meBar.setAttribute('aria-valuemax', run.maxHp);
    el.meBar.setAttribute('aria-valuenow', run.hp);
    el.meBar.setAttribute('aria-label', 'HP');
    el.meBar.classList.toggle('is-low', run.hp <= run.maxHp * 0.3);
    /* v2.0.0: hero, low-HP pulse, combo and fever */
    var ava = run.hero || 'knight';
    if (el.heroAva.getAttribute('data-hero') !== ava) { el.heroAva.innerHTML = heroArt(ava); el.heroAva.setAttribute('data-hero', ava); }
    /* v2.0.1: the rogue's next sword stroke is a crit — a gold ring on the hero */
    var ready = C.bladeReady(run);
    el.heroAva.classList.toggle('is-ready', ready);
    if (ready) el.heroAva.setAttribute('title', t('hero.ready')); else el.heroAva.removeAttribute('title');
    el.battleScreen.classList.toggle('is-low', run.hp > 0 && run.hp <= run.maxHp * 0.3);
    el.boardWrap.classList.toggle('is-fever', run.fever > 0);
    el.comboChip.classList.toggle('is-fever', run.fever > 0);
    el.comboChip.textContent = run.fever > 0 ? t('fever.chip', { n: run.fever })
      : t('combo.chip', { n: run.combo | 0, max: C.FEVER_AT });
    el.comboChip.classList.toggle('is-on', (run.combo | 0) > 0);
    el.blockVal.textContent = run.block;
    el.blockChip.classList.toggle('is-on', run.block > 0);
    el.mpVal.textContent = run.mp;
    el.goldVal.textContent = run.gold + run.coins;
    var st = [];
    if (run.poison.turns > 0) st.push(t('status.poison', { n: run.poison.turns }));
    if (run.burn.turns > 0) st.push(t('status.burn', { n: run.burn.turns }));
    el.statusChip.hidden = !st.length;
    el.statusChip.textContent = st.join(' · ');

    el.hintStrike.textContent = t('skill.strike.hint', { n: run.atk * (C.treeLv(run, 'strike') >= 1 ? 7 : 6) });
    el.hintBarrier.textContent = t('skill.barrier.hint', { n: 25 + run.def * 2 + (C.treeLv(run, 'barrier') >= 1 ? 10 : 0) + ((C.heroOf(run) || {}).wall || 0) });
    el.hintCleanse.textContent = t('skill.cleanse.hint', { n: C.treeLv(run, 'cleanse') >= 1 ? 45 : 35 });
    /* v1.6.0: a skill you can't use now stays pressable (aria-disabled), so a
       tap explains why and a long press shows what it does. */
    el.skills.forEach(function (b) {
      var id = b.getAttribute('data-skill'), cost = C.skillCost(run, id), lv = C.treeLv(run, id);
      b.querySelector('.skill-cost').textContent = cost + ' MP';
      b.setAttribute('aria-disabled', busy || run.phase !== 'battle' || run.skillUsed || run.mp < cost ? 'true' : 'false');
      b.querySelector('.skill-tree').textContent = lv ? '\u25C6'.repeat(lv) : '';
    });
    var rel = run.relics || [];
    el.relicRow.hidden = !rel.length;
    el.relicRow.innerHTML = rel.map(function (id) {
      return '<span class="relic-chip" title="' + esc(t('relic.' + id + '.d')) + '">' +
        '<svg aria-hidden="true"><use href="#ico-relic"/></svg>' + esc(t('relic.' + id)) +
        '<span class="sr-only"> — ' + esc(t('relic.' + id + '.d')) + '</span></span>';
    }).join('');
    renderBoard();
    renderPreview();
  }

  function traitText(e, it) {
    switch (e.trait) {
      case 'guard': return e.guard ? t('intent.guard') : it.guardNext ? t('intent.guardNext') : '';
      case 'poison': return t('intent.poison');
      case 'burn': return t('intent.burn');
      case 'erode': return t('intent.erode');
      case 'shell': return t('intent.shell');
      case 'enrage': return e.hp <= e.maxHp * 0.3 ? t('intent.enraged') : t('intent.enrage');
      case 'lock': return t('intent.lock');
      case 'smash': return it.kind === 'smash' ? '' : t('intent.smashIn', { n: it.smashIn });
      case 'drain': return t('intent.drain');
      case 'reflect': return t('intent.reflect');
      case 'regen': return e.grown ? t('intent.grown') : t('intent.regen');
      case 'royal': return it.kind === 'smash' ? t('intent.lock') : t('intent.royal', { n: it.smashIn });
      /* v1.5.0 bosses */
      case 'brood': return t(it.layEggs ? 'intent.eggsNow' : e.p2 ? 'intent.broodP2' : 'intent.brood', { n: it.eggs });
      case 'charge': return it.kind === 'bolt' ? t('intent.boltBreak', { n: it.breakAt }) : t('intent.boltIn', { n: it.boltIn });
      case 'twin': return t(e.p2 ? 'intent.twinP2' : 'intent.twin');
      default: return '';
    }
  }

  function renderPreview() {
    if (!path.length) { el.preview.innerHTML = lastLog || esc(t('preview.idle')); return; }
    var g = C.preview(run, path);
    if (!g) { el.preview.textContent = t('preview.short'); return; }
    var parts = [];
    if (g.dmg) parts.push('<b class="pv-s">' + esc(t('preview.dmg', { n: g.dmg })) + '</b>');
    if (g.block) parts.push('<b class="pv-b">' + esc(t('preview.block', { n: g.block })) + '</b>');
    if (g.heal) parts.push('<b class="pv-h">' + esc(t('preview.heal', { n: g.heal })) + '</b>');
    if (g.mp) parts.push('<b class="pv-m">' + esc(t('preview.mp', { n: g.mp })) + '</b>');
    if (g.coins) parts.push('<b class="pv-c">' + esc(t('preview.coins', { n: g.coins })) + '</b>');
    if (g.breaks) parts.push('<b class="pv-x">' + esc(t('preview.breaks')) + '</b>');
    var pw = C.strokePower(run.board, path);
    if (pw.mult > 1) {
      parts.push('<b class="pv-len pv-t' + pw.tier + '">' +
        esc(t(pw.max ? 'preview.multMax' : 'preview.mult', { n: pw.mult.toFixed(2) })) + '</b>');
    }
    var txt = parts.join(' · ');
    if (tapMode && !dragging) txt += ' — ' + esc(t('preview.tapConfirm'));
    el.preview.innerHTML = txt;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function paintPath() {
    var valid = path.length ? !!C.preview(run, path) : false;
    var cells = el.board.children;
    var head = path.length ? path[path.length - 1] : -1;
    var showHint = !!hint && !path.length && !busy;
    for (var i = 0; i < cells.length; i++) {
      var inP = path.indexOf(i) >= 0;
      cells[i].classList.toggle('in-path', inP);
      cells[i].classList.toggle('is-dead', inP && !valid);
      cells[i].classList.toggle('is-cursor', i === cursor && el.board === document.activeElement && kbActive);
      cells[i].classList.toggle('is-hint', showHint && hint.indexOf(i) >= 0);
      if (i !== head) cells[i].classList.remove('is-head');
    }
    /* the newest tile in the stroke bounces once (restart the animation) */
    if (head >= 0 && head !== headShown && cells[head]) {
      cells[head].classList.remove('is-head'); void cells[head].offsetWidth; cells[head].classList.add('is-head');
    }
    headShown = head;
    el.board.setAttribute('aria-activedescendant', 'cell' + cursor);
    var wrap = el.board.getBoundingClientRect();
    var pts = path.map(function (i) {
      var r = cells[i].getBoundingClientRect();
      return ((r.left + r.width / 2 - wrap.left) / wrap.width * 600).toFixed(1) + ',' + ((r.top + r.height / 2 - wrap.top) / wrap.height * 600).toFixed(1);
    });
    el.trailLine.setAttribute('points', pts.length > 1 ? pts.join(' ') : '');
    el.trail.classList.toggle('is-dead', !valid);
    /* v1.8.1: a longer run is a stronger run (×1.3 from 5 tiles, ×1.75 at 8).
       The trail thickens and glows by tier, and stepping up a tier while the
       stroke grows gives one pulse and, on Android, one short buzz. */
    var pw = valid ? C.strokePower(run.board, path) : { tier: 0 };
    el.trail.classList.toggle('is-t2', pw.tier === 2);
    el.trail.classList.toggle('is-t3', pw.tier === 3);
    if (pw.tier >= 2 && pw.tier > powerShown) {
      el.trail.classList.remove('is-surge'); void el.trail.getBoundingClientRect(); el.trail.classList.add('is-surge');
      buzz(pw.tier === 3 ? [10, 24, 10, 24, 16] : [8, 24, 8]);
      surges += 1;
    }
    if (pw.tier < 2) el.trail.classList.remove('is-surge');
    powerShown = pw.tier;
    var hp = showHint ? hint.map(function (i) {
      var r = cells[i].getBoundingClientRect();
      return ((r.left + r.width / 2 - wrap.left) / (wrap.width || 1) * 600).toFixed(1) + ',' + ((r.top + r.height / 2 - wrap.top) / (wrap.height || 1) * 600).toFixed(1);
    }) : [];
    el.hintLine.setAttribute('points', hp.length > 1 ? hp.join(' ') : '');
  }

  function clearPath() { path = []; tapMode = false; dragging = false; if (el.board && run) { paintPath(); renderPreview(); } }

  function float(text, kind, offset, tier) {
    var d = document.createElement('div');
    d.className = 'float float--' + kind + (tier >= 3 ? ' is-crush' : tier === 2 ? ' is-heavy' : '');
    d.style.top = (34 + (offset || 0) * 11) + '%';
    d.textContent = text;
    el.floats.appendChild(d);
    setTimeout(function () { d.remove(); }, 950);
  }

  /* ---------- turn ---------- */

  function commit() {
    if (busy || run.phase !== 'battle') return;
    var before = run.board.slice();
    var stroke = path.slice();
    var grown = !!run.enemy.grown, foe = enemyName(run.enemy);
    var res = C.playerMove(run, stroke);
    if (!res.ok) {
      sfx.bad();
      nope();
      if (res.reason === 'locked') toast(t('toast.locked'));
      else toast(t('preview.short'));
      clearPath();
      return;
    }
    path = []; tapMode = false; dragging = false;
    res.log.grew = !grown && !!run.enemy.grown;
    res.log.foe = foe;
    play(res.log, before, stroke);
  }

  function play(log, before, stroke) {
    busy = true;
    el.board.classList.add('is-busy');
    sfx.fire(stroke.length);
    var cells = el.board.children;
    /* tiles burst in stroke order, 22 ms apart (capped), so a long stroke reads
       as one sweep */
    var stagger = Math.min(stroke.length, 8) * 22;
    stroke.forEach(function (i, k) {
      cells[i].classList.remove('in-path', 'is-dead', 'is-head', 'is-hint');
      cells[i].style.animationDelay = Math.min(k, 8) * 22 + 'ms';
      cells[i].classList.add('is-pop');
    });
    el.trailLine.setAttribute('points', '');
    el.hintLine.setAttribute('points', '');
    var n = 0;
    var tier = C.hitTier(log.dmg, run.enemy ? run.enemy.maxHp : 0, !!log.killed);
    if (log.dmg) { float('-' + log.dmg, 'dmg', n++, tier); hitFx(tier); snd('hit', tier >= 3 ? 99 : log.dmg, 60); }
    if (log.block) float('+' + log.block, 'block', n++);
    if (log.heal) { float('+' + log.heal, 'heal', n++); snd('heal', 0, 90); }
    if (log.mp) { float('MP +' + log.mp, 'mp', n++); snd('mana', 0, 120); }
    if (log.coins) { float('+' + log.coins + 'G', 'coin', n++); snd('coin', 0, 140); }
    if (log.chains) snd('chain', log.chains, 230 + stagger);
    /* v2.0.0: a rogue crit, the combo and the fever */
    if (log.crit) { float(t('float.crit'), 'crit', n++, 3); snd('crit', 0, 40); }
    if (log.feverStart) {
      float(t('float.fever'), 'fever', n++, 3);
      snd('fever', 0, 200 + stagger); buzz([16, 30, 16, 30, 40]);
      setTimeout(function () { toast(t('fever.start', { n: C.FEVER_TURNS, x: C.FEVER_DMG })); }, 260 + stagger);
    } else if (log.combo > 0) snd('combo', log.combo, 180 + stagger);

    /* v1.8.0: a short hit-stop after a heavy blow, so it lands before the board moves */
    wait(230 + stagger + (tier >= 3 ? 110 : tier === 2 ? 60 : 0)).then(function () {
      renderBoard(before);
      renderBattleNumbers();
      if (log.chains && !log.feverStart) toast(t('preview.chain', { n: log.chains + 1 }));
      return log.enemy ? attackFx(log.enemy) : wait(120);
    }).then(function () {
      if (log.enemy) {
        var ev = log.enemy;
        if (ev.interrupted) snd('breakBolt');
        else if (ev.kind === 'bolt') snd('bolt');
        if (ev.taken + ev.dot > 0) { mePop('-' + (ev.taken + ev.dot), 'hurt'); sfx.hurt(); hurtFx(ev.taken + ev.dot); }
        else { mePop(t('float.blocked'), 'block'); sfx.block(); }
        if (run.hp > 0 && run.hp <= run.maxHp * 0.3) snd('heart', 0, 420);
        /* stats: a smash or bolt fully blocked; a broken bolt */
        if ((ev.kind === 'smash' || ev.kind === 'bolt') && ev.taken === 0 && ev.blocked > 0) bump('perfect');
        if (ev.interrupted) bump('breaks');
      }
      if (log.eggs && log.eggs.length) snd('egg', 0, 160);
      phaseFx(log);
      top('maxStroke', log.stroke || stroke.length);
      top('maxChains', log.chains);
      if (log.reflect) mePop('-' + log.reflect, 'hurt');
      noteToast(log);
      lastLog = turnText(log);
      busy = false;
      el.board.classList.remove('is-busy');
      persist();
      afterTurn(log);
    });
  }

  /* ---------- v1.8.0: hit feel ----------
     Light, heavy and crushing hits: bigger numbers, a harder knock-back, a
     screen shake on a crushing blow and a matching vibration. v2.0.2: reduced
     motion keeps all of it, smaller (style.css); vibration follows the sound button. */
  function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }
  function hitFx(tier) {
    if (!tier) return;
    el.enemy.classList.remove('is-hit', 'is-hit2', 'is-hit3', 'is-windup', 'is-lunge');   // v2.0.1: an attack pose must not hide the hit
    void el.enemy.offsetWidth;
    el.enemy.classList.add(tier >= 3 ? 'is-hit3' : tier === 2 ? 'is-hit2' : 'is-hit');
    buzz(tier >= 3 ? [22, 30, 45] : tier === 2 ? 22 : 10);
    if (tier >= 3) restart(el.battleScreen, 'is-quake');   // v2.0.2: a 2 px shake with reduced motion
  }
  function hurtFx(n) {
    restart(el.me, 'is-hurt');
    var big = run && n >= run.maxHp * 0.2;
    buzz(big ? [35, 25, 35] : 18);
    /* v2.0.0: red vignette at the edges (the board centre stays clear) and a
       knock-back on the hero; reduced motion keeps a softer flash and a 3 px shake */
    el.vignette.classList.toggle('is-big', !!big);
    restart(el.vignette, 'is-flash');
    restart(el.heroAva, big ? 'is-knock2' : 'is-knock');
    if (big) restart(el.battleScreen, 'is-jolt');
  }
  /* v2.0.0: a number next to the hero, so damage taken reads where it lands */
  function mePop(text, kind) {
    var d = document.createElement('div');
    d.className = 'me-pop me-pop--' + kind;
    d.textContent = text;
    el.mePops.appendChild(d);
    while (el.mePops.children.length > 3) el.mePops.firstChild.remove();
    setTimeout(function () { d.remove(); }, 900);
  }
  /* v2.0.0: the enemy's turn on screen — wind-up, then a charge, a slash or a
     shot, then the hit lands. Transform/opacity only; at most 360 ms. */
  var shotTimer = 0, lungeTimer = 0;
  function attackFx(ev) {
    var style = attackStyle(run.enemy ? run.enemy.id : ''), big = ev.kind !== 'hit' && ev.kind !== 'fizzle';
    el.enemy.classList.remove('is-windup', 'is-lunge'); void el.enemy.offsetWidth;
    el.enemy.classList.add('is-windup');
    snd('windup', big ? 1 : 0);
    return wait(150).then(function () {
      el.enemy.classList.remove('is-windup');
      snd(style, big ? 1 : 0);
      if (style === 'charge') {
        restart(el.enemy, 'is-lunge');
        clearTimeout(lungeTimer);
        lungeTimer = setTimeout(function () { el.enemy.classList.remove('is-lunge'); }, 320);   // v2.0.1
      }
      else if (style === 'slash') { el.slashFx.classList.toggle('is-big', big); restart(el.slashFx, 'is-on'); }
      else {
        var a = el.enemyArt.getBoundingClientRect(), b = el.heroAva.getBoundingClientRect(), o = el.battleScreen.getBoundingClientRect();
        el.shotFx.style.left = (a.left + a.width / 2 - o.left) + 'px';
        el.shotFx.style.top = (a.top + a.height / 2 - o.top) + 'px';
        el.shotFx.style.setProperty('--dx', (b.left + b.width / 2 - a.left - a.width / 2) + 'px');
        el.shotFx.style.setProperty('--dy', (b.top + b.height / 2 - a.top - a.height / 2) + 'px');
        el.shotFx.setAttribute('data-kind', run.enemy ? run.enemy.id : '');
        el.shotFx.classList.toggle('is-big', big);
        restart(el.shotFx, 'is-on');
        clearTimeout(shotTimer);
        shotTimer = setTimeout(function () { el.shotFx.classList.remove('is-on'); }, 400);
      }
      if (big) restart(el.battleScreen, 'is-jolt');
      return wait(style === 'shot' ? 210 : 170);
    });
  }

  /* v1.5.0: a boss's second phase (or the red warden rising) */
  function phaseFx(log) {
    if (!log.phase2 || !run.enemy) return;
    snd(run.enemy.trait === 'twin' ? 'rise' : 'phase2');
    buzz([30, 40, 30]);
    el.enemy.classList.remove('is-phase'); void el.enemy.offsetWidth; el.enemy.classList.add('is-phase');
  }
  /* v1.5.0: a boss stage opens with its name and a short sting */
  function bossIntro() {
    var e = run.enemy, alt = C.ALT_BOSS[run.stage] === e.id;
    toast(t(alt ? 'toast.bossNew' : 'toast.boss', { name: enemyName(e) }));
    snd('bossIntro', 0, 120);
    el.enemy.classList.remove('is-intro'); void el.enemy.offsetWidth; el.enemy.classList.add('is-intro');
  }

  /* the one toast a turn shows, most important first */
  function noteToast(log) {
    if (log.phase2) toast(t(run.enemy && run.enemy.trait === 'twin' ? 'toast.twinRise' : 'toast.phase2', { name: log.foe || '' }));
    else if (log.enemy && log.enemy.interrupted) toast(t('toast.boltBroken'));
    else if (log.eggs && log.eggs.length) toast(t('toast.eggs', { n: log.eggs.length }));
    else if (log.locked && log.locked.length) toast(t('toast.lockPhase', { name: log.foe || '' }));
    else if (log.bossHeal) toast(t('toast.bossHeal', { n: log.bossHeal }));
    else if (log.grew) toast(t('toast.grown'));
    else if (log.reflect) toast(t('toast.reflect', { n: log.reflect }));
    else if (log.reshuffled) toast(t('toast.reshuffle'));
  }

  function turnText(log) {
    var you = [];
    if (log.dmg) you.push(t('preview.dmg', { n: log.dmg }));
    if (log.block) you.push(t('preview.block', { n: log.block }));
    if (log.heal) you.push(t('preview.heal', { n: log.heal }));
    if (log.mp) you.push(t('preview.mp', { n: log.mp }));
    if (log.coins) you.push(t('preview.coins', { n: log.coins }));
    var s = esc(you.join(' · '));
    if (log.reflect) s += ' · ' + esc(t('log.reflect', { n: log.reflect }));
    if (log.enemy) s += ' → ' + esc(t('log.enemy', { raw: log.enemy.raw, taken: log.enemy.taken + log.enemy.dot }));
    if (log.enemy && log.enemy.drain) s += ' · ' + esc(t('log.drain', { n: log.enemy.drain }));
    return s;
  }

  function renderBattleNumbers() {
    /* refresh everything but the board (which is animating) */
    var keep = el.board.innerHTML;
    renderBattle();
    if (busy) el.board.innerHTML = keep;
  }

  function afterTurn(log, bySkill) {
    if (run.tutorial) { tutorialStep(log, bySkill); return; }
    if (log.killed) { noteKill(log.killed); bump('kills'); }
    if (log.bossKill) { bump('bossKills'); if (log.flawless) bump('flawless'); }
    if (log.cleared && run.mode !== 'daily') top('deepest', run.cleared);
    top('maxHit', log.dmg);
    checkAch(false);
    if (coach && (log.cleared || run.phase === 'over')) coachDone(false);
    else if (coach && !bySkill) coachShow(coach + 1);
    if (run.phase === 'over') { finish(); return; }
    if (log.cleared) {
      sfx.clear();
      track('stage_clear', { stage: run.stage, turns: run.stageTurns, mode: run.mode, diff: run.diff });
      run._lastGain = log.goldGain || 0;
      persist();
      renderBattle();
      if (run.phase === 'relic') openRelic(); else openClear(run._lastGain);
      return;
    }
    renderBattle();
    var nextKind = C.intent(run).kind;
    if (nextKind === 'bolt') snd('boltWarn', 0, 260);
    else if (nextKind !== 'hit') snd('warn', 0, 260);   // v2.0.0: a big hit is coming
    if (log.feverEnd) toast(t('fever.end'));
  }

  function skillNope(id) {
    sfx.bad(); buzz(30);
    var b = el.skills.filter(function (x) { return x.getAttribute('data-skill') === id; })[0];
    if (!b || reduceMotion) return;
    b.classList.remove('is-nope'); void b.offsetWidth; b.classList.add('is-nope');
  }
  function castSkill(id) {
    if (busy || !run || run.phase !== 'battle') return;
    var cost = C.skillCost(run, id);
    if (run.skillUsed) { skillNope(id); toast(t('skill.used')); return; }
    if (run.mp < cost) { skillNope(id); toast(t('skill.noMp', { n: cost })); return; }
    var grown = !!run.enemy.grown, foe = enemyName(run.enemy);
    var res = C.castSkill(run, id);
    if (!res.ok) return;
    res.log.grew = !grown && !!run.enemy.grown;
    res.log.foe = foe;
    sfx.skill(id);
    bump('skills');
    track('skill_cast', { skill: id, stage: run.stage });
    var log = res.log;
    if (log.dmg) { var st = C.hitTier(log.dmg, run.enemy ? run.enemy.maxHp : 0, !!log.killed); float('-' + log.dmg, 'dmg', 0, st); hitFx(st); }
    if (log.block) float('+' + log.block, 'block', 0);
    if (log.heal) float('+' + log.heal, 'heal', 0);
    buzz([12, 30, 18]);
    if (log.unlocked) toast(t('toast.unlocked', { n: log.unlocked }));
    lastLog = esc(t('skill.' + id)) + (log.reflect ? ' · ' + esc(t('log.reflect', { n: log.reflect })) : '');
    if (log.reflect) mePop('-' + log.reflect, 'hurt');
    phaseFx(log);
    noteToast(log);
    persist();
    afterTurn(log, true);
  }

  /* v1.6.0: what a skill does with your tree nodes, for the long-press tip */
  function skillDetail(id) {
    var lv = run ? C.treeLv(run, id) : (save.tree[id] || 0), parts = [t('skill.' + id + '.d')];
    C.TREE[id].forEach(function (node, i) { if (lv > i) parts.push(t('tree.' + id + '.' + node + '.d')); });
    return t('skill.' + id) + ' · ' + parts.join(' · ');
  }

  /* ---------- relic sheet (after stages 3, 6, 9, 13, 17) ---------- */

  function openRelic() {
    el.clearSheet.hidden = true;
    el.relicOffers.innerHTML = run.relicOffers.map(function (id) {
      return '<button class="offer offer--relic" type="button" data-relic="' + id + '">' +
        '<svg class="offer-ico relic-ico" aria-hidden="true"><use href="#ico-relic"/></svg>' +
        '<span class="offer-txt"><b>' + esc(t('relic.' + id)) + '</b><span>' + esc(t('relic.' + id + '.d')) + '</span></span></button>';
    }).join('');
    el.relicSheet.hidden = false;
    setTimeout(function () { var f = el.relicOffers.querySelector('.offer'); if (f) f.focus(); }, 30);
  }
  function takeRelic(id) {
    var stage = run.stage;
    if (!C.pickRelic(run, id).ok) { sfx.bad(); return; }
    save.relics[id] = (save.relics[id] || 0) + 1;
    sfx.buy();
    track('relic_pick', { relic: id, stage: stage });
    el.relicSheet.hidden = true;
    persist();
    renderBattle();
    openClear(run._lastGain || 0);
  }

  /* ---------- permanent upgrades (start screen) ---------- */

  var META_ICON = { atk: 's', def: 'b', hp: 'h', heal: 'h', mp: 'm', gold: 'c' };
  /* v1.6.0: the vault has two tabs — stats (permanent upgrades) and the skill tree */
  var metaTab = 'stats';
  function canBuy() {
    var n = 0;
    C.META.forEach(function (id) { var lv = save.meta[id] || 0; if (lv < C.META_MAX && save.bank >= C.metaCost(lv)) n++; });
    Object.keys(C.TREE).forEach(function (id) { var lv = save.tree[id] || 0; if (lv < 3 && save.bank >= C.treeCost(lv)) n++; });
    return n;
  }
  function treeHtml() {
    return Object.keys(C.TREE).map(function (id) {
      var lv = save.tree[id] || 0;
      return '<div class="tree-row"><p class="tree-head"><b>' + esc(t('skill.' + id)) + '</b> <span class="lv">' + lv + '/3</span></p>' +
        '<div class="tree-nodes">' + C.TREE[id].map(function (node, i) {
          var own = lv > i, next = lv === i, cost = C.treeCost(i), ok = next && save.bank >= cost;
          var state = own ? 'is-own' : next ? 'is-next' : 'is-locked';
          return '<button class="tree-node ' + state + '" type="button" data-tree="' + id + '"' + (ok ? '' : ' disabled') +
            ' aria-label="' + esc(t('tree.' + id + '.' + node) + ', ' + t('tree.' + id + '.' + node + '.d') + ', ' +
              (own ? t('tree.own') : next ? t('clear.cost', { n: cost }) : t('tree.locked'))) + '">' +
            '<span class="tree-tier">' + (i + 1) + '</span><b>' + esc(t('tree.' + id + '.' + node)) + '</b>' +
            '<span>' + esc(t('tree.' + id + '.' + node + '.d')) + '</span>' +
            '<span class="tree-cost">' + esc(own ? t('tree.own') : next ? t('clear.cost', { n: cost }) : t('tree.locked')) + '</span></button>';
        }).join('') + '</div></div>';
    }).join('');
  }
  function openMeta(tab) {
    if (tab) metaTab = tab;
    el.metaBank.textContent = t('meta.bank', { n: save.bank });
    el.metaTabs.forEach(function (b) {
      var on = b.getAttribute('data-tab') === metaTab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    el.metaHint.textContent = t(metaTab === 'tree' ? 'tree.hint' : 'meta.hint');
    el.metaSheet.hidden = false;
    if (metaTab === 'tree') { el.metaList.innerHTML = treeHtml(); return; }
    el.metaList.innerHTML = C.META.map(function (id) {
      var lv = save.meta[id] || 0, cost = C.metaCost(lv), max = lv >= C.META_MAX;
      return '<div class="meta-row">' +
        '<svg class="offer-ico" style="color:var(--c-' + META_ICON[id] + ')" aria-hidden="true"><use href="#sym-' + META_ICON[id] + '"/></svg>' +
        '<span class="offer-txt"><b>' + esc(t('meta.' + id)) + ' <span class="lv">Lv ' + lv + '/' + C.META_MAX + '</span></b>' +
        '<span>' + esc(t('meta.' + id + '.now', { n: C.metaBonus(id, lv) })) +
        (max ? '' : ' → ' + esc(t('meta.' + id + '.now', { n: C.metaBonus(id, lv + 1) }))) + '</span></span>' +
        '<button class="mm-btn meta-buy" type="button" data-meta="' + id + '"' + (max || save.bank < cost ? ' disabled' : '') + '>' +
        esc(max ? t('meta.max') : t('clear.cost', { n: cost })) + '</button></div>';
    }).join('');
  }
  function buyTree(id) {
    var lv = save.tree[id] || 0, cost = C.treeCost(lv);
    if (lv >= 3 || save.bank < cost) { sfx.bad(); return; }
    save.bank -= cost;
    save.tree[id] = lv + 1;
    sfx.buy(); buzz(20);
    track('tree_buy', { skill: id, tier: lv + 1 });
    persist();
    openMeta('tree');
    var nodes = el.metaList.querySelectorAll('[data-tree="' + id + '"]'), got = nodes[lv];
    if (got && !reduceMotion) got.classList.add('is-got');
    var nx = nodes[lv + 1];
    if (nx && !nx.disabled) nx.focus(); else el.metaClose.focus();
    renderStart();
  }
  function buyMeta(id) {
    var lv = save.meta[id] || 0, cost = C.metaCost(lv);
    if (lv >= C.META_MAX || save.bank < cost) { sfx.bad(); return; }
    save.bank -= cost;
    save.meta[id] = lv + 1;
    sfx.buy();
    track('meta_buy', { upgrade: id, level: lv + 1 });
    persist();
    checkAch(false);
    openMeta();
    var b = el.metaList.querySelector('[data-meta="' + id + '"]');
    if (b && !b.disabled) b.focus(); else el.metaClose.focus();
    renderStart();
  }

  /* ---------- codex (start screen) ---------- */

  /* v1.7.1: the codex has two tabs, monsters and relics, with a progress bar */
  var codexTab = 'enemy';
  function relicFound() { return C.RELICS.filter(function (id) { return save.relics[id] > 0; }).length; }
  function openCodex(tab) {
    if (tab) codexTab = tab;
    var found = codexFound(), max = C.ENEMIES.length - 1, rf = relicFound(), rmax = C.RELICS.length;
    var rel = codexTab === 'relic';
    el.codexTabs.forEach(function (b) {
      var on = b.getAttribute('data-ctab') === codexTab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      b.textContent = t(b.getAttribute('data-ctab') === 'relic' ? 'codex.tabRelic' : 'codex.tabEnemy',
        b.getAttribute('data-ctab') === 'relic' ? { n: rf, max: rmax } : { n: found, max: max });
    });
    el.codexCount.textContent = rel ? t('codex.relicCount', { n: rf, max: rmax }) : t('codex.count', { n: found, max: max });
    var pct = Math.round(100 * (rel ? rf / rmax : found / max));
    el.codexBar.firstElementChild.style.width = pct + '%';
    el.codexBar.setAttribute('aria-valuenow', String(pct));
    el.codexList.innerHTML = rel ? C.RELICS.map(function (id, k) {
      var n = save.relics[id] || 0;
      return '<div class="codex-row' + (n ? '' : ' is-unknown') + '">' +
        '<div class="codex-art codex-art--relic" aria-hidden="true">' + (n ? '<svg><use href="#ico-relic"/></svg>' : '?') + '</div>' +
        '<div class="codex-txt"><b>' + (k + 1) + '. ' + esc(n ? t('relic.' + id) : t('codex.unknown')) + '</b>' +
        '<span>' + esc(n ? t('relic.' + id + '.d') : t('codex.relicHint', { list: C.RELIC_STAGES.join('·') })) + '</span></div>' +
        '<span class="codex-kills">' + esc(t('codex.picked', { n: n })) + '</span></div>';
    }).join('') : C.ENEMIES.slice(1).map(function (e, k) {
      var c = save.codex[e.id], seen = c && c.seen, boss = BOSS_IDS.indexOf(e.id) >= 0;
      return '<div class="codex-row' + (seen ? '' : ' is-unknown') + (boss ? ' is-boss' : '') + '">' +
        '<div class="codex-art" aria-hidden="true">' + (seen ? enemyArt(e.id) : '?') + '</div>' +
        '<div class="codex-txt"><b>' + (k + 1) + '. ' + esc(seen ? t('enemy.' + e.id) : t('codex.unknown')) +
        (boss ? ' <i class="codex-tag">' + esc(t('codex.boss')) + '</i>' : '') + '</b>' +
        (seen ? '<span>' + esc(t('codex.' + e.id)) + '</span><span class="codex-tip">' + esc(t('codex.tip', { tip: t('codex.' + e.id + '.tip') })) + '</span>' +
          '<span class="codex-where">' + esc(t(C.ALT_BOSS[C.firstStage(e.id)] === e.id ? 'codex.whereAlt' : 'codex.where', { n: C.firstStage(e.id) })) + '</span>'
          : '<span>' + esc(t(C.ALT_BOSS[C.firstStage(e.id)] === e.id ? 'codex.hintAlt' : 'codex.hint', { n: C.firstStage(e.id) })) + '</span>') +
        '</div><span class="codex-kills">' + esc(t('codex.kills', { n: c ? c.kills : 0 })) + '</span></div>';
    }).join('');
    el.codexList.setAttribute('aria-labelledby', 'ctab-' + codexTab);
    if (el.codexSheet.hidden) track('codex_open', { found: found, relics: rf });
    el.codexSheet.hidden = false;
  }


  /* ---------- achievements sheet (start screen, v1.5.0) ---------- */

  function openAch() {
    el.achCount.textContent = t('ach.count', { n: achCount(), max: C.ACHIEVEMENTS.length });
    el.achList.innerHTML = C.ACHIEVEMENTS.map(function (a) {
      var got = save.ach[a.id], p = C.achievementProgress(a, save.stats);
      return '<div class="ach-row' + (got ? ' is-got' : '') + '">' +
        '<svg class="ach-ico" aria-hidden="true"><use href="#ico-badge"/></svg>' +
        '<div class="ach-txt"><b>' + esc(t('ach.' + a.id)) + '</b><span>' + esc(t('ach.' + a.id + '.d')) + '</span>' +
        (got ? '' : '<span class="ach-bar" aria-hidden="true"><i style="width:' + Math.round(100 * p / a.goal) + '%"></i></span>') +
        '</div><span class="ach-prog">' + esc(got ? t('ach.got', { day: got }) : p + '/' + a.goal) + '</span></div>';
    }).join('');
    el.achSheet.hidden = false;
    track('achievements_open', { earned: achCount() });
  }

  /* ---------- clear sheet ---------- */

  var OFFER_ICON = { atk: 's', def: 'b', hp: 'h', heal: 'h', mana: 'm' };
  function openClear(gain) {
    el.clearTitle.textContent = t('clear.title', { n: run.stage });
    el.clearGold.textContent = t('clear.gold', { n: gain, total: run.gold });
    el.offers.innerHTML = run.offers.map(function (id) {
      var cost = C.upgradeCost(id, run);
      return '<button class="offer" type="button" data-offer="' + id + '"' + (run.gold < cost ? ' disabled' : '') + '>' +
        '<svg class="offer-ico t-' + OFFER_ICON[id] + '" style="color:var(--c-' + OFFER_ICON[id] + ')" aria-hidden="true"><use href="#sym-' + OFFER_ICON[id] + '"/></svg>' +
        '<span class="offer-txt"><b>' + esc(t('up.' + id)) + '</b><span>' + esc(t('up.' + id + '.d')) + '</span></span>' +
        '<span class="offer-cost">' + esc(t('clear.cost', { n: cost })) + '</span></button>';
    }).join('');
    el.restBtn.textContent = t('clear.rest', { n: C.hasRelic(run, 'vial') ? 45 : 30 });
    el.relicSheet.hidden = true;
    el.clearSheet.hidden = false;
    var first = el.offers.querySelector('.offer:not(:disabled)') || el.restBtn;
    setTimeout(function () { first.focus(); }, 30);
  }
  function pick(id) {
    var res = C.choose(run, id);
    if (!res.ok) { sfx.bad(); return; }
    if (id !== 'rest') sfx.buy();
    delete run._lastGain;
    el.clearSheet.hidden = true;
    lastLog = '';
    clearPath();
    track('stage_start', { stage: run.stage, boss: !!run.enemy.boss, mode: run.mode, diff: run.diff });
    noteSeen(run.enemy.id);
    persist();
    renderBattle();
    el.board.focus({ preventScroll: true });
    if (run.enemy.boss) bossIntro();
  }

  /* ---------- result ---------- */

  function finish() {
    var r = run.result;
    coachHide();
    music();
    if (r.won) sfx.win(); else sfx.lose();
    track('run_end', { stage: r.stage, score: r.score, won: r.won, cleared: r.cleared, turns: run.turns, mode: run.mode, diff: run.diff, hero: run.hero || '' });
    var daily = run.mode === 'daily', practice = !!run.practice, isBest = false;
    /* Gold earned at clears goes to the bank, also after giving up. The first
       daily clear of the day banks double (a game rule, not an ad reward). */
    var bank = practice ? 0 : r.earned || 0, doubled = false;
    if (practice) { /* v1.7.0: a past day's dungeon from a seed code is practice only */ }
    else if (daily) {
      rollDay();
      isBest = r.score > save.daily.best;
      if (isBest) save.daily.best = r.score;
      if (r.won && !save.daily.won) {
        save.daily.won = true; bank *= 2; doubled = true;
        /* v1.6.0: days in a row with a daily clear */
        var day = save.daily.day;
        if (save.streak.last !== day) save.streak = { n: save.streak.last === dayBefore(day) ? save.streak.n + 1 : 1, last: day };
        track('daily_streak', { days: save.streak.n });
      }
      save.drun = null;
    } else {
      isBest = !save.best || r.score > save.best.score;
      if (isBest) save.best = { stage: r.won ? run.lastStage : r.stage, score: r.score, won: !!r.won, diff: run.diff || 'normal' };
      save.run = null;
    }
    save.bank += bank;
    r.banked = bank; r.doubled = doubled; r.isBest = isBest;
    /* v2.0.0: deepest stage reached with each hero (practice runs too, since
       they are played the same way; the tutorial has no hero) */
    if (run.hero) { var reached = r.won ? run.lastStage : r.stage; if (reached > (save.heroBest[run.hero] || 0)) save.heroBest[run.hero] = reached; }
    bump('runs');
    bump('earned', bank);
    if (r.won && daily && !practice) bump('dailyWins');
    if (r.won && !daily) { bump('wins'); if (run.diff === 'hard') bump('winsHard'); }
    persist();
    checkAch(false);
    renderBattle();
    finishText();
    el.newBest.hidden = !isBest;
    drawCard();
    el.resultSheet.hidden = false;
    setTimeout(function () { (el.againBtn.disabled ? el.homeBtn : el.againBtn).focus(); }, 30);
  }

  function giveUp() {
    if (busy || !run || run.phase !== 'battle') return;
    if (run.tutorial) { coachDone(true); run = null; showStart(); return; }
    var now = Date.now();
    if (now - armed.giveUp > 3000) { armed.giveUp = now; toast(t('toast.giveUp')); return; }
    armed.giveUp = 0;
    run.phase = 'over';
    run.result = { won: false, stage: run.stage, score: C.score(run), cleared: run.cleared, earned: run.earned || 0, mode: run.mode, diff: run.diff };
    finish();
  }

  function copyResult() {
    var r = run && run.result; if (!r) return;
    var text = shareText();
    var done = function () { toast(t('result.copied')); track('share_result', { method: 'copy', stage: r.stage, score: r.score }); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  /* v1.7.0: the result line carries the run's seed code and a link that opens it */
  /* v2.1.0: on a portal the link is the portal's game page (a ?code= would not
     reach the game frame there, so the code stays in its own line instead) */
  function shareUrl() {
    if (P.onPortal) return P.pageUrl || URL_HOME;
    var code = C.runCode(run); return code ? URL_HOME + '?code=' + code : URL_HOME;
  }
  function cardHost() {
    if (!(P.onPortal && P.pageUrl)) return URL_HOME.replace(/^https:\/\//, '').replace(/\/$/, '');
    var h = P.pageUrl.replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/$/, '');
    return h.length > 44 ? h.slice(0, 43) + '…' : h;   // a long portal path must not reach the code line
  }
  function shareText() {
    var r = run.result, url = shareUrl(), code = C.runCode(run);
    var text = run.mode === 'daily'
      ? t(r.won ? 'result.shareDailyWin' : 'result.shareDaily', { day: run.day, stage: r.stage, score: r.score, url: url,
          rule: run.rule ? t('rule.' + run.rule) : '-' }) + (r.won && !run.practice && streakNow() > 1 ? ' ' + t('result.shareStreak', { n: streakNow() }) : '')
      : r.won ? t('result.shareWin', { score: r.score, url: url }) : t('result.share', { stage: r.stage, score: r.score, url: url });
    return code ? text + '\n' + t('result.codeLine', { code: code }) : text;
  }

  /* ---------- v1.7.0: result card (inline SVG, drawn from the run) ---------- */
  function xml(v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function cardSvg() {
    var r = run.result, daily = run.mode === 'daily', code = C.runCode(run);
    var head = run.practice ? t('card.practice', { day: run.day }) : daily ? t('card.daily', { day: run.day }) : t('card.adv') + ' · ' + t('diff.' + (run.diff || 'normal'));
    var big = r.won ? t('card.win') : t('card.lose', { n: r.stage, last: run.lastStage });
    var bits = [t('card.turns', { n: run.turns }), t('card.boss', { n: run.bossKills })];
    if (run.hero) bits.unshift(t('hero.' + run.hero));   // v2.0.0
    if (daily && run.rule) bits.unshift(t('rule.' + run.rule));
    if (daily && !run.practice && r.won && streakNow() > 1) bits.push(t('daily.streak', { n: streakNow() }));
    var host = cardHost();
    var tiles = '';
    ['s', 'b', 'h', 'm', 'c'].forEach(function (k, i) {
      tiles += '<rect x="' + (436 + i * 30) + '" y="40" width="24" height="24" rx="6" class="k-' + k + '"/>';
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 315" width="1200" height="630" role="img" aria-label="' + xml(head + ' · ' + big + ' · ' + t('result.score', { n: r.score })) + '">' +
      '<style>text{font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Segoe UI",sans-serif}' +
      '.k-s{fill:#e86a6a}.k-b{fill:#6aa7e8}.k-h{fill:#7ed6a1}.k-m{fill:#a98ae8}.k-c{fill:#e8c46a}</style>' +
      '<rect width="600" height="315" rx="24" fill="#0f2b28"/>' +
      '<rect x="12" y="12" width="576" height="291" rx="16" fill="none" stroke="#38f2c7" stroke-opacity=".45" stroke-width="2"/>' +
      tiles +
      '<text x="40" y="58" fill="#38f2c7" font-size="15" font-weight="700" letter-spacing="2">MINT DUNGEON</text>' +
      '<text x="40" y="96" fill="#d9f5ec" font-size="20" font-weight="600">' + xml(head) + '</text>' +
      '<text x="40" y="160" fill="#ffffff" font-size="52" font-weight="800">' + xml(big) + '</text>' +
      '<text x="40" y="204" fill="#38f2c7" font-size="28" font-weight="700">' + xml(t('result.score', { n: r.score })) + '</text>' +
      '<text x="40" y="236" fill="#b7d9cf" font-size="16">' + xml(bits.join(' · ')) + '</text>' +
      (code ? '<text x="40" y="279" fill="#ffffff" font-size="18" font-weight="700" letter-spacing="1">' + xml(t('card.code', { code: code })) + '</text>' : '') +
      '<text x="560" y="279" fill="#7fa89c" font-size="13" text-anchor="end">' + xml(host) + '</text>' +
      '</svg>';
  }
  function drawCard() { if (el.shareCard && run && run.result) el.shareCard.innerHTML = cardSvg(); }
  /* PNG via canvas where the browser has one; the SVG file otherwise */
  function cardBlob(cb) {
    var svg = cardSvg(), svgBlob = new Blob([svg], { type: 'image/svg+xml' });
    var cv = document.createElement('canvas');
    if (!window.Image || typeof cv.toBlob !== 'function' || /jsdom/i.test(navigator.userAgent || '')) { cb(svgBlob, 'svg'); return; }
    var img = new Image();
    img.onload = function () {
      cv.width = 1200; cv.height = 630;
      var g = cv.getContext('2d');
      if (!g) { cb(svgBlob, 'svg'); return; }
      g.drawImage(img, 0, 0, 1200, 630);
      cv.toBlob(function (b) { cb(b || svgBlob, b ? 'png' : 'svg'); }, 'image/png');
    };
    img.onerror = function () { cb(svgBlob, 'svg'); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function cardName(ext) { return 'mint-dungeon-' + (run.mode === 'daily' ? run.day : C.runCode(run) || 'run') + '.' + ext; }
  function saveCard() {
    if (!run || !run.result) return;
    cardBlob(function (blob, ext) {
      var a = document.createElement('a'), url = URL.createObjectURL(blob);
      a.href = url; a.download = cardName(ext);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast(t('result.cardSaved'));
      track('share_result', { method: 'card_' + ext, stage: run.result.stage, score: run.result.score });
    });
  }
  /* The phone's share sheet with the card image where it takes files, the
     text and link where it doesn't, and a copy where there is no share sheet. */
  function shareResult() {
    var r = run && run.result; if (!r) return;
    if (!navigator.share) { copyResult(); return; }
    var data = { title: t('doc.title'), text: shareText(), url: shareUrl() };
    data.text = data.text.replace(data.url, '').replace(/\s+\n/, '\n').trim();
    var go = function (d, method) {
      navigator.share(d).then(function () { track('share_result', { method: method, stage: r.stage, score: r.score }); }, function () {});
    };
    cardBlob(function (blob, ext) {
      var file = null;
      try { file = new File([blob], cardName(ext), { type: blob.type }); } catch (e) { file = null; }
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) go({ files: [file], text: data.text + '\n' + data.url }, 'share_card');
      else go(data, 'share');
    });
  }

  /* ---------- v1.7.0: seed codes ---------- */
  var seedPick = null;
  function openSeed(code) {
    el.seedInput.value = code || '';
    el.seedCur.textContent = save.run ? t('seed.cur', { code: C.runCode(save.run) }) : '';
    seedCheck();
    el.seedSheet.hidden = false;
    setTimeout(function () { el.seedInput.focus(); }, 30);
  }
  function seedCheck() {
    var raw = el.seedInput.value.trim(), p = raw ? C.parseCode(raw) : null, msg = '';
    seedPick = null;
    if (raw && !p) msg = t('seed.bad');
    else if (p && p.kind === 'seed') {
      seedPick = p;
      msg = t('seed.adv', { diff: t('diff.' + save.diff) }) + (save.run ? t('seed.advLose') : '');
    } else if (p && p.kind === 'daily') {
      var day = today(), rule = ruleText(C.dailyRule(p.day));
      if (p.day > day) msg = t('seed.future');
      else {
        seedPick = p;
        msg = p.day === day ? t('seed.today', { day: p.day, rule: rule, n: dailyLeft(), max: DAILY_TRIES }) : t('seed.past', { day: p.day, rule: rule });
      }
    }
    el.seedInfo.textContent = msg;
    el.seedInfo.classList.toggle('is-bad', !!raw && !seedPick);
    el.seedGo.disabled = !seedPick;
  }
  function seedGo() {
    var p = seedPick; if (!p) return;
    if (p.kind === 'seed' && save.run) {
      var now = Date.now();
      if (now - armed.newRun > 3000) { armed.newRun = now; toast(t('start.confirmNew')); return; }
      armed.newRun = 0;
    }
    audio();
    el.seedSheet.hidden = true;
    if (p.kind === 'daily' && p.day === today()) { track('seed_start', { kind: 'daily' }); startDaily(); return; }
    if (p.kind === 'daily') startPractice(p.day);
    else {
      run = C.newRun(p.seed, { meta: save.meta, diff: save.diff, tree: save.tree, hero: save.hero });
      save.run = run;
      persist();
      track('seed_start', { kind: 'seed', diff: run.diff });
      track('stage_start', { stage: 1, boss: false, mode: 'normal', diff: run.diff });
      clearPath(); lastLog = ''; showBattle();
    }
  }
  /* A past day's dungeon: same boards and rule, no tries used, nothing banked
     or recorded, and not kept for resuming. */
  function startPractice(day) {
    run = C.newRun(C.dailySeed(day), { mode: 'daily', day: day, hero: save.hero });
    run.practice = true;
    track('seed_start', { kind: 'practice', rule: run.rule });
    track('stage_start', { stage: 1, boss: false, mode: 'practice' });
    clearPath(); lastLog = ''; showBattle();
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
  }

  /* ---------- input: pointer ---------- */

  /* Tile centres are measured once when a stroke starts (36 layout reads per
     pointermove were a cost on small phones) and dropped when it ends. */
  function measure() {
    var cells = el.board.children, out = [];
    for (var i = 0; i < cells.length; i++) {
      var r = cells[i].getBoundingClientRect();
      out.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width });
    }
    return out;
  }
  function cellAt(x, y, strict) {
    var g = geo || measure(), best = -1, bestD = Infinity;
    for (var i = 0; i < g.length; i++) {
      var d = Math.max(Math.abs(x - g[i].x), Math.abs(y - g[i].y));
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) return -1;
    /* while dragging, only the inner part of a tile counts, so a swipe that
       grazes a corner does not jump diagonally */
    return bestD <= g[best].w * (strict ? 0.42 : 0.62) ? best : -1;
  }

  function extend(i) {
    var last = path[path.length - 1];
    if (i === last) return false;
    if (path.length > 1 && i === path[path.length - 2]) { path.pop(); sfx.unlink(); return true; }
    if (path.indexOf(i) >= 0) return false;
    if (run.locks[i] > 0) return false;
    if (!C.adjacent(last, i)) return false;
    path.push(i);
    sfx.link(path.length);
    return true;
  }

  /* A diagonal step usually means the finger cut a corner. When one of the two
     tiles in between matches the tile the stroke is on, take it on the way. */
  function reach(i) {
    if (extend(i)) return true;
    var last = path[path.length - 1];
    if (last === undefined || path.indexOf(i) >= 0 || run.locks[i] > 0) return false;
    var lr = Math.floor(last / C.W), lc = last % C.W, ir = Math.floor(i / C.W), ic = i % C.W;
    if (Math.abs(lr - ir) !== 1 || Math.abs(lc - ic) !== 1) return false;
    var sym = run.board[last];   // the symbol of the run being drawn now
    if (run.board[i] !== sym) return false;
    var via = [lr * C.W + ic, ir * C.W + lc];
    for (var k = 0; k < 2; k++) {
      var b = via[k];
      if (run.board[b] !== sym || run.locks[b] > 0 || path.indexOf(b) >= 0) continue;
      if (extend(b)) { extend(i); return true; }
    }
    return false;
  }
  /* Fast swipes skip tiles between two pointer events; walk the segment in
     quarter-tile steps so every tile the finger crossed is counted. */
  function trace(x, y) {
    var g = geo || measure(), step = (g[0] ? g[0].w : 40) * 0.25;
    var px = lastPt ? lastPt.x : x, py = lastPt ? lastPt.y : y;
    var dx = x - px, dy = y - py, n = Math.max(1, Math.min(48, Math.ceil(Math.sqrt(dx * dx + dy * dy) / (step || 10))));
    var changed = false;
    for (var k = 1; k <= n; k++) {
      var i = cellAt(px + dx * k / n, py + dy * k / n, true);
      if (i >= 0 && reach(i)) changed = true;
    }
    lastPt = { x: x, y: y };
    return changed;
  }
  function nope() {
    if (reduceMotion) return;
    el.board.classList.remove('is-nope'); void el.board.offsetWidth; el.board.classList.add('is-nope');
  }

  function onDown(ev) {
    if (busy || !run || run.phase !== 'battle') return;
    kbActive = false;
    geo = measure();
    lastPt = { x: ev.clientX, y: ev.clientY };
    var i = cellAt(ev.clientX, ev.clientY, false);
    if (i < 0) return;
    ev.preventDefault();
    if (run.locks[i] > 0) { toast(t('toast.locked')); sfx.bad(); return; }
    if (tapMode && path.length) {
      var last = path[path.length - 1];
      if (i === last && path.length > 1) { if (C.preview(run, path)) commit(); else clearPath(); return; }
      if (extend(i)) { paintPath(); renderPreview(); return; }
    }
    path = [i];
    tapMode = false;
    dragging = true;
    sfx.link(1);
    try { el.board.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    paintPath(); renderPreview();
  }
  /* v1.8.0: one-hand cancel. Drag the finger off the board (more than half a
     tile past its edge) and let go there to drop the stroke, no button needed. */
  var offBoard = false;
  function isOff(x, y) {
    var r = el.board.getBoundingClientRect(), m = r.width / 12;
    return x < r.left - m || x > r.right + m || y < r.top - m || y > r.bottom + m;
  }
  function onMove(ev) {
    if (!dragging) return;
    var off = isOff(ev.clientX, ev.clientY);
    if (off !== offBoard) {
      offBoard = off;
      el.board.classList.toggle('is-cancel', off);
      if (off) { buzz(8); el.preview.textContent = t('preview.cancel'); }
      else renderPreview();
    }
    if (off) return;
    var list = ev.getCoalescedEvents ? ev.getCoalescedEvents() : null;
    if (!list || !list.length) list = [ev];
    var changed = false;
    for (var k = 0; k < list.length; k++) if (trace(list[k].clientX, list[k].clientY)) changed = true;
    if (changed) { paintPath(); renderPreview(); }
  }
  function onUp(ev) {
    geo = null; lastPt = null;
    if (!dragging) return;
    dragging = false;
    var cancel = offBoard || (ev && typeof ev.clientX === 'number' && ev.pointerType && isOff(ev.clientX, ev.clientY));
    offBoard = false;
    el.board.classList.remove('is-cancel');
    if (cancel && path.length) { sfx.unlink(); toast(t('toast.cancelled')); track('stroke_cancel', { len: path.length }); clearPath(); return; }
    if (path.length >= 2) {
      if (C.preview(run, path)) commit();
      else { sfx.bad(); nope(); toast(t('preview.short')); clearPath(); }
    } else {
      tapMode = true;   // a single tap: keep building by taps
      paintPath(); renderPreview();
    }
  }

  /* ---------- input: keyboard ---------- */

  var kbActive = false;
  function onBoardKey(ev) {
    if (busy || !run || run.phase !== 'battle') return;
    var k = ev.key, r = Math.floor(cursor / C.W), c = cursor % C.W, moved = true;
    if (k === 'ArrowUp' && r > 0) cursor -= C.W;
    else if (k === 'ArrowDown' && r < C.H - 1) cursor += C.W;
    else if (k === 'ArrowLeft' && c > 0) cursor -= 1;
    else if (k === 'ArrowRight' && c < C.W - 1) cursor += 1;
    else moved = false;
    if (moved) { ev.preventDefault(); kbActive = true; paintPath(); return; }
    if (k === 'Enter' || k === ' ') {
      ev.preventDefault(); kbActive = true;
      if (!path.length) { if (run.locks[cursor] > 0) { toast(t('toast.locked')); return; } path = [cursor]; tapMode = true; sfx.link(1); }
      else if (cursor === path[path.length - 1]) { if (C.preview(run, path)) { commit(); return; } clearPath(); return; }
      else if (!extend(cursor)) { if (run.locks[cursor] > 0) { toast(t('toast.locked')); return; } path = [cursor]; tapMode = true; }
      paintPath(); renderPreview();
    } else if (k === 'Escape') { clearPath(); }
    else if (k === 'Backspace') { ev.preventDefault(); path.pop(); if (!path.length) tapMode = false; paintPath(); renderPreview(); }
  }
  function onGlobalKey(ev) {
    if (ev.key === 'Escape' && !el.tutSheet.hidden) { el.tutSheet.hidden = true; showStart(); el.tutBtn.focus(); return; }
    if (ev.key === 'Escape' && (!el.metaSheet.hidden || !el.codexSheet.hidden || !el.achSheet.hidden || !el.seedSheet.hidden)) { closeSheets(); return; }
    if (!run || el.battleScreen.hidden || !el.clearSheet.hidden || !el.resultSheet.hidden || !el.relicSheet.hidden) return;
    if (ev.target && /INPUT|TEXTAREA/.test(ev.target.tagName)) return;
    if (ev.key === '1') castSkill('strike');
    else if (ev.key === '2') castSkill('barrier');
    else if (ev.key === '3') castSkill('cleanse');
  }

  /* ---------- sound button ---------- */

  /* ---------- v1.8.0: music and the one-hand layout ---------- */
  function musicWanted() {
    if (!save.sound || !save.bgm || document.hidden || !run || el.battleScreen.hidden || run.result || (el.tutSheet && !el.tutSheet.hidden)) return '';
    if (run.fever > 0) return 'fever';   // v2.0.0
    return run.enemy && run.enemy.boss ? 'boss' : 'dungeon';
  }
  function music() {
    var want = musicWanted();
    if (!want && !chip) return;
    var a = want ? audio() : actx;
    if (!a || !window.MDSfx) return;
    try { if (!chip) chip = window.MDSfx.create(a); if (chip.music && chip.song !== want) chip.music(want); } catch (e) { /* silence */ }
  }
  function paintHand() {
    document.body.classList.toggle('hand-left', save.hand === 'left');
    el.handBtn.setAttribute('aria-pressed', save.hand === 'left' ? 'true' : 'false');
    el.handBtn.textContent = t(save.hand === 'left' ? 'hand.left' : 'hand.right');
  }
  function paintSound() {
    var on = save.sound && save.bgm;
    el.bgmBtn.classList.toggle('is-muted', !on);
    el.bgmBtn.disabled = !save.sound;
    el.bgmBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.bgmBtn.setAttribute('aria-label', t(on ? 'a11y.bgmOff' : 'a11y.bgmOn'));
    el.soundBtn.classList.toggle('is-muted', !save.sound);
    el.soundBtn.setAttribute('aria-pressed', save.sound ? 'true' : 'false');
    var key = save.sound ? 'a11y.soundOff' : 'a11y.soundOn';
    el.soundBtn.setAttribute('data-i18n-aria-label', key);
    el.soundBtn.setAttribute('aria-label', t(key));
  }

  /* ---------- boot ---------- */

  /* v2.1.0: portals ask for no links out to other game sites, so on a portal
     the MonoMint hub links go away (the brand stays as a plain label). The
     guide, privacy and terms links stay. */
  function portalLinks() {
    document.body.setAttribute('data-portal', P.id);
    if (!P.onPortal) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-offsite]'), function (e) { e.hidden = true; });
    var brand = document.querySelector('.hud-brand');
    if (brand) { brand.removeAttribute('href'); brand.removeAttribute('data-i18n-aria-label'); brand.removeAttribute('aria-label'); }
  }

  function boot() {
    grab();
    load();
    seedStats();
    checkAch(true);
    paintSound();
    paintHand();
    var pill = document.querySelector('.hud-pill');
    if (pill) pill.textContent = 'v' + C.VERSION;
    portalLinks();

    el.playBtn.addEventListener('click', function () { audio(); startRun(false); });
    el.newRunBtn.addEventListener('click', function () {
      var now = Date.now();
      if (now - armed.newRun > 3000) { armed.newRun = now; toast(t('start.confirmNew')); return; }
      armed.newRun = 0; audio(); startRun(true);
    });
    el.board.addEventListener('pointerdown', onDown);
    el.board.addEventListener('pointermove', onMove);
    el.board.addEventListener('pointerup', onUp);
    el.board.addEventListener('pointercancel', function () { dragging = false; geo = null; lastPt = null; offBoard = false; el.board.classList.remove('is-cancel'); clearPath(); });
    el.board.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    el.board.addEventListener('animationend', function (ev) { if (ev.animationName === 'nope') el.board.classList.remove('is-nope'); });
    el.coachSkip.addEventListener('click', function () {
      var tut = run && run.tutorial;
      coachDone(true);
      if (tut) { run = null; showStart(); el.tutBtn.focus(); return; }
      el.board.focus({ preventScroll: true });
    });
    el.board.addEventListener('keydown', onBoardKey);
    el.board.addEventListener('focus', function () { paintPath(); });
    el.board.addEventListener('blur', function () { paintPath(); });
    document.addEventListener('keydown', onGlobalKey);
    /* v1.6.0: tap casts; a long press (0.45 s) shows what the skill does and casts nothing */
    el.skills.forEach(function (b) {
      var timer = 0, held = false;
      function stop() { clearTimeout(timer); timer = 0; }
      b.addEventListener('pointerdown', function () {
        held = false; stop();
        timer = setTimeout(function () { held = true; timer = 0; buzz(15); toast(skillDetail(b.getAttribute('data-skill'))); }, 450);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, stop); });
      b.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
      b.addEventListener('click', function () {
        if (held) { held = false; return; }
        castSkill(b.getAttribute('data-skill'));
      });
    });
    el.giveUpBtn.addEventListener('click', giveUp);
    el.offers.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-offer]');
      if (b && !b.disabled) pick(b.getAttribute('data-offer'));
    });
    el.restBtn.addEventListener('click', function () { pick('rest'); });
    el.relicOffers.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-relic]');
      if (b) takeRelic(b.getAttribute('data-relic'));
    });
    el.dailyBtn.addEventListener('click', function () { audio(); startDaily(); });
    el.heroRow.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-hero]');
      if (b) setHero(b.getAttribute('data-hero'), false);
    });
    el.heroRow.addEventListener('keydown', function (ev) {
      var step = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      ev.preventDefault();
      var i = C.HERO_IDS.indexOf(save.hero);
      setHero(C.HERO_IDS[(i + step + C.HERO_IDS.length) % C.HERO_IDS.length], true);
    });
    armUnlock();
    el.diffRow.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-diff]');
      if (b) setDiff(b.getAttribute('data-diff'), false);
    });
    el.diffRow.addEventListener('keydown', function (ev) {
      var step = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      ev.preventDefault();
      var i = C.DIFFS.indexOf(save.diff);
      setDiff(C.DIFFS[(i + step + C.DIFFS.length) % C.DIFFS.length], true);
    });
    el.metaBtn.addEventListener('click', function () { openMeta('stats'); setTimeout(function () { el.metaClose.focus(); }, 30); });
    el.codexBtn.addEventListener('click', function () { openCodex(); setTimeout(function () { el.codexClose.focus(); }, 30); });
    el.codexTabs.forEach(function (b) {
      b.addEventListener('click', function () { openCodex(b.getAttribute('data-ctab')); });
      b.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        var o = el.codexTabs.filter(function (x) { return x !== b; })[0];
        openCodex(o.getAttribute('data-ctab')); o.focus(); ev.preventDefault();
      });
    });
    el.tutBtn.addEventListener('click', function () { audio(); startTutorial(); });
    el.tutPlay.addEventListener('click', function () { el.tutSheet.hidden = true; audio(); startRun(false); });
    el.tutHome.addEventListener('click', function () { el.tutSheet.hidden = true; showStart(); el.tutBtn.focus(); });
    el.metaList.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-meta]');
      if (b && !b.disabled) buyMeta(b.getAttribute('data-meta'));
      var n = ev.target.closest('[data-tree]');
      if (n && !n.disabled) buyTree(n.getAttribute('data-tree'));
    });
    el.metaTabs.forEach(function (b) {
      b.addEventListener('click', function () { openMeta(b.getAttribute('data-tab')); });
      b.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
        var o = el.metaTabs.filter(function (x) { return x !== b; })[0];
        openMeta(o.getAttribute('data-tab')); o.focus(); ev.preventDefault();
      });
    });
    /* v1.6.0: on a phone, drag a sheet's top edge down to close it */
    ['metaSheet', 'codexSheet', 'achSheet', 'seedSheet'].forEach(function (id) {
      var panel = el[id].querySelector('.panel'), y0 = null, dy = 0;
      panel.addEventListener('pointerdown', function (ev) {
        if (ev.pointerType !== 'touch' || panel.scrollTop > 0) return;
        if (ev.clientY - panel.getBoundingClientRect().top > 64) return;
        y0 = ev.clientY; dy = 0;
      });
      panel.addEventListener('pointermove', function (ev) {
        if (y0 === null) return;
        dy = Math.max(0, ev.clientY - y0);
        if (!reduceMotion) panel.style.transform = 'translateY(' + dy + 'px)';
      });
      function end() {
        if (y0 === null) return;
        y0 = null; panel.style.transform = '';
        if (dy > 80) { buzz(10); closeSheets(); }
        dy = 0;
      }
      panel.addEventListener('pointerup', end);
      panel.addEventListener('pointercancel', end);
    });
    el.metaClose.addEventListener('click', closeSheets);
    el.codexClose.addEventListener('click', closeSheets);
    el.achBtn.addEventListener('click', function () { openAch(); setTimeout(function () { el.achClose.focus(); }, 30); });
    el.achClose.addEventListener('click', closeSheets);
    el.againBtn.addEventListener('click', function () {
      el.resultSheet.hidden = true;
      if (run && run.practice) startPractice(run.day);
      else if (run && run.mode === 'daily') startDaily(); else startRun(true);
    });
    el.homeBtn.addEventListener('click', function () { el.resultSheet.hidden = true; run = null; showStart(); });
    el.goalBtn.addEventListener('click', function () {
      track('goal_vault', { bank: save.bank });
      el.resultSheet.hidden = true; run = null; showStart();
      openMeta('stats');
      setTimeout(function () { el.metaClose.focus(); }, 30);
    });
    el.copyBtn.addEventListener('click', copyResult);
    el.shareBtn.addEventListener('click', shareResult);
    el.cardBtn.addEventListener('click', saveCard);
    el.seedBtn.addEventListener('click', function () { openSeed(''); });
    el.seedInput.addEventListener('input', seedCheck);
    el.seedInput.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); seedGo(); } });
    el.seedGo.addEventListener('click', seedGo);
    el.seedClose.addEventListener('click', closeSheets);
    el.soundBtn.addEventListener('click', function () { save.sound = !save.sound; persist(); paintSound(); if (save.sound) snd('tap'); music(); });
    el.bgmBtn.addEventListener('click', function () {
      save.bgm = !save.bgm; persist(); paintSound(); music();
      track('bgm_toggle', { on: save.bgm });
    });
    el.handBtn.addEventListener('click', function () {
      save.hand = save.hand === 'left' ? 'right' : 'left'; persist(); paintHand();
      track('hand_pick', { hand: save.hand });
    });
    document.addEventListener('visibilitychange', function () { audioBack(); music(); });
    window.addEventListener('resize', function () { geo = null; if (run && !el.battleScreen.hidden) paintPath(); });

    if (I && I.onChange) I.onChange(function () {
      paintSound();
      paintHand();
      if (!el.battleScreen.hidden && run) {
        renderBattle();
        if (coach) coachShow(coach);
        if (!el.clearSheet.hidden) openClear(run._lastGain || 0);
        if (!el.relicSheet.hidden) openRelic();
        if (!el.resultSheet.hidden) { finishText(); drawCard(); }
      } else {
        renderStart();
        if (!el.metaSheet.hidden) openMeta();
        if (!el.codexSheet.hidden) openCodex();
        if (!el.tutSheet.hidden && el.tutSheet._secs) tutText(el.tutSheet._secs);
        if (!el.achSheet.hidden) openAch();
        if (!el.seedSheet.hidden) seedCheck();
      }
    });

    if (ADS_ENABLED) { /* Phase 4: fill [data-ad-slot] after approval. */ }
    registerOffline();

    rollDay();
    persist();
    showStart();
    track('app_start', { lang: I ? I.lang : 'ko', resume: !!save.run });
    /* v1.7.0: a shared link (?code=XXXX-XXXX) opens the seed sheet with the code
       filled in; nothing starts until the player taps. */
    var q = /[?&]code=([^&#]*)/.exec(location.search || '');
    if (q) { var qc = ''; try { qc = decodeURIComponent(q[1]); } catch (e) { qc = q[1]; } openSeed(qc.slice(0, 12)); track('seed_link', { ok: !!seedPick }); }
  }

  /* ---------- first-run guide (v1.4.0) ----------
     Three short steps on the first normal run's first stage: (1) draw the
     suggested stroke, (2) read the enemy's next hit and guard, (3) mana and
     skills. It never blocks input; Skip ends it. Done is kept in the save. */
  function coachShow(step) {
    if (step > 3) { coachDone(false); return; }
    var first = coach !== step;
    coach = step;
    var sym = step === 2 ? 'b' : null;
    hint = step === 3 ? null : C.hintPath(run, sym);
    var hs = hint ? run.board[hint[0]] : 's';
    el.coachStep.textContent = step + '/3';
    el.coachText.textContent = t('coach.s' + step, { sym: symName(hs), n: hint ? hint.length : 3 });
    el.coach.hidden = false;
    el.intent.classList.toggle('is-coach', step === 2);
    el.skills.forEach(function (b) { b.classList.toggle('is-coach', step === 3); });
    paintPath();
    if (first) track('tutorial_step', { step: step });
  }
  function coachHide() {
    coach = 0; hint = null;
    if (!el.coach) return;
    el.coach.hidden = true;
    el.intent.classList.remove('is-coach');
    el.skills.forEach(function (b) { b.classList.remove('is-coach'); });
    if (run && el.board.children.length) paintPath();
  }
  function coachDone(skipped) {
    var step = coach;
    coachHide();
    if (save.tut) return;
    save.tut = true;
    persist();
    track(skipped ? 'tutorial_skip' : 'tutorial_done', { step: step });
  }

  /* v1.3.0: offline copy for installed / bookmarked play. Only on https (or
     localhost) and only at the top level, so embeds such as itch.io skip it. */
  function registerOffline() {
    try {
      if (!('serviceWorker' in navigator)) return;
      var host = location.hostname;
      if (location.protocol !== 'https:' && host !== 'localhost' && host !== '127.0.0.1') return;
      if (window.top !== window.self) return;
      navigator.serviceWorker.register('sw.js').catch(function () {});
    } catch (e) { /* a blocked frame check or old browser: play online only */ }
  }

  /* ---------- v1.7.1: 30-second tutorial (replayable, practice board) ----------
     A fixed board where each step has a move: link swords, then shields before
     the telegraphed hit, then a skill. Nothing is saved, banked or recorded. */
  var TUT_SEED = 10;
  function startTutorial() {
    run = C.newRun(TUT_SEED, {});
    run.tutorial = true;
    run.tutStart = Date.now();
    run.enemy.hp = run.enemy.maxHp = 200;   // steps 1-2 can't end the fight early
    run.mp = C.MP_MAX;
    track('tutorial_start', { replay: !!save.tut });
    clearPath(); lastLog = '';
    showBattle();
  }
  function tutorialStep(log, bySkill) {
    if (bySkill || log.cleared || run.phase === 'over' || coach >= 3) { tutorialEnd(); return; }
    if (coach === 2) { run.enemy.hp = Math.min(run.enemy.hp, 12); run.mp = C.MP_MAX; run.skillUsed = false; }
    renderBattle();
    coachShow(coach + 1);
  }
  function tutText(secs) {
    el.tutTitle.textContent = t('tut.done');
    el.tutLine.textContent = t('tut.doneLine', { n: secs });
  }
  function tutorialEnd() {
    var secs = Math.max(1, Math.round((Date.now() - run.tutStart) / 1000));
    coachHide();
    var replay = !!save.tut;
    save.tut = true;
    persist();
    track('tutorial_done', { step: 3, replay: replay, secs: secs });
    sfx.win();
    run = null;
    music();
    el.battleScreen.hidden = true;
    el.startScreen.hidden = false;
    renderStart();
    tutText(secs);
    el.tutSheet._secs = secs;
    el.tutPlay.textContent = save.run ? t('start.resume', { stage: save.run.stage }) : t('start.play');
    el.tutSheet.hidden = false;
    setTimeout(function () { el.tutPlay.focus(); }, 30);
  }

  function closeSheets() {
    var back = !el.metaSheet.hidden ? el.metaBtn : !el.achSheet.hidden ? el.achBtn : !el.seedSheet.hidden ? el.seedBtn : el.codexBtn;
    el.metaSheet.hidden = true;
    el.seedSheet.hidden = true;
    el.codexSheet.hidden = true;
    el.achSheet.hidden = true;
    renderStart();
    back.focus();
  }

  function finishText() {
    var r = run.result, daily = run.mode === 'daily';
    el.resultTitle.textContent = r.won ? t(run.practice ? 'result.practiceWin' : daily ? 'result.dailyWin' : 'result.win') : t('result.lose', { n: r.stage });
    el.resultScore.textContent = t('result.score', { n: r.score });
    el.resultDetail.textContent = t('result.detail', { cleared: r.cleared, boss: run.bossKills, turns: run.turns }) +
      (daily ? (run.rule ? ' · ' + t('rule.' + run.rule) : '') + (r.won && !run.practice && streakNow() ? ' · ' + t('daily.streak', { n: streakNow() }) : '')
        : ' · ' + t('result.diff', { name: t('diff.' + (run.diff || 'normal')) }));
    el.resultBank.textContent = run.practice ? t('result.practice') : t(r.doubled ? 'result.bankDouble' : 'result.bank', { n: r.banked || 0, total: save.bank });
    if (run.practice) {
      el.resultBest.textContent = '';
      el.againBtn.textContent = t('result.againPractice');
      el.againBtn.disabled = false;
    } else if (daily) {
      var left = dailyLeft();
      el.resultBest.textContent = t('daily.bestLeft', { score: save.daily.best, n: left, max: DAILY_TRIES });
      el.againBtn.textContent = left > 0 ? t('result.againDaily', { n: left }) : t('daily.none');
      el.againBtn.disabled = left <= 0;
    } else {
      el.resultBest.textContent = t('result.best', { stage: save.best.stage, score: save.best.score });
      el.againBtn.textContent = t('result.again');
      el.againBtn.disabled = false;
    }
    goalsText();
  }

  /* v1.9.0: next goals under the result — what the banked gold buys now (or
     how much the cheapest upgrade still needs) and the closest badge. Not
     shown after a practice run, which banks nothing. */
  function goalsText() {
    var goals = run && run.practice ? [] : C.nextGoals({ bank: save.bank, meta: save.meta, tree: save.tree, stats: save.stats, ach: save.ach });
    var buy = false;
    el.goalsList.innerHTML = goals.map(function (g) {
      var line;
      if (g.kind === 'buy') { buy = true; line = t('goal.buy', { bank: g.bank, n: g.n }); }
      else if (g.kind === 'save') {
        var name = g.id.indexOf('tree.') === 0 ? t('goal.tree', { skill: t('skill.' + g.id.slice(5)) }) : t('meta.' + g.id);
        line = t('goal.save', { name: name, gap: g.gap });
      } else line = t('goal.ach', { name: t('ach.' + g.id), have: g.have, goal: g.goal });
      return '<li class="goal goal--' + g.kind + '">' + esc(line) + '</li>';
    }).join('');
    el.resultGoals.hidden = goals.length === 0;
    el.goalBtn.hidden = !buy;
    return goals;
  }

  /* test hook for tools/qa.mjs and tools/smoke-dom.mjs */
  window.__md = { portal: P, get run() { return run; }, get save() { return save; }, checkAch: checkAch, attackStyle: attackStyle, goals: function () { return C.nextGoals({ bank: save.bank, meta: save.meta, tree: save.tree, stats: save.stats, ach: save.ach }); },
    get song() { return chip && chip.song || ''; },
    get audioUnlocked() { return unlocked; },   // v2.0.1 QA
    get heldSounds() { return held.length; },   // v2.0.2 QA
    snd: function (n, a, d) { snd(n, a, d); },
    get surges() { return surges; },
    /* v1.8.1 QA: draw a stroke tile by tile without a finger */
    draw: function (p) { path = []; for (var k = 0; k < p.length; k++) { path.push(p[k]); paintPath(); } renderPreview(); },
    clear: function () { clearPath(); },
    commit: function (p) { path = p.slice(); commit(); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
