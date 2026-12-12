/* 민트 던전 — UI, input, sound, save. v1.0.0
   Rules live in core.js (window.MDCore); this file only shows them.
   Storage: localStorage only (monomint.dungeon.v1). No server, no login. */
(function () {
  'use strict';

  var C = window.MDCore;
  var I = window.MonoMintI18n;
  var STORE = 'monomint.dungeon.v1';
  var URL_HOME = 'https://monomint-lab.github.io/Monomint.MintDungeon/';
  /* Ad slots exist in the markup but stay empty until AdSense approval.
     Never during battle, never rewarded. See docs/GDD.md §9. */
  var ADS_ENABLED = false;

  function t(k, v) { return I ? I.t(k, v) : k; }
  function $(id) { return document.getElementById(id); }
  function track(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) { /* ignore */ }
  }
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function wait(ms) { return new Promise(function (r) { setTimeout(r, reduceMotion ? 0 : ms); }); }

  /* ---------- save ---------- */

  var save = { v: 1, run: null, best: null, sound: true };
  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || d.v !== 1) return;
      save.best = d.best && typeof d.best.score === 'number' ? d.best : null;
      save.sound = d.sound !== false;
      var r = d.run;
      if (r && r.v === 1 && Array.isArray(r.board) && r.board.length === C.N && r.enemy && (r.phase === 'battle' || r.phase === 'shop')) save.run = r;
    } catch (e) { /* private mode or broken JSON: start clean */ }
  }
  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* storage full or blocked */ }
  }

  /* ---------- sound (Web Audio synth, no files) ---------- */

  var actx = null;
  function audio() {
    if (!save.sound) return null;
    if (!actx) {
      var A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      try { actx = new A(); } catch (e) { return null; }
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(freq, dur, type, vol, slide, delay) {
    var a = audio(); if (!a) return;
    var t0 = a.currentTime + (delay || 0);
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.08, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  var sfx = {
    link: function (n) { tone(392 * Math.pow(2, Math.min(n, 12) / 12), 0.07, 'triangle', 0.05); },
    fire: function () { tone(660, 0.12, 'square', 0.04, 990); },
    hit: function () { tone(180, 0.14, 'sawtooth', 0.05, 90); },
    hurt: function () { tone(140, 0.2, 'square', 0.05, 70); },
    block: function () { tone(520, 0.08, 'triangle', 0.05); },
    skill: function () { tone(440, 0.1, 'sine', 0.06, 880); tone(880, 0.12, 'sine', 0.04, 1320, 0.08); },
    clear: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.14, 'triangle', 0.06, 0, i * 0.09); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.22, 'sine', 0.06, 0, i * 0.15); }); },
    buy: function () { tone(988, 0.08, 'triangle', 0.05); tone(1319, 0.1, 'triangle', 0.04, 0, 0.07); },
    bad: function () { tone(200, 0.09, 'square', 0.03); }
  };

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
    crown: '<path d="M8 50 12 18l12 14 8-20 8 20 12-14 4 32Z" fill="#38f2c7"/><rect x="8" y="48" width="48" height="8" rx="3" fill="#1fcfa6"/><circle cx="32" cy="36" r="5" fill="#ffd76a"/><circle cx="18" cy="40" r="3" fill="#ff7a6b"/><circle cx="46" cy="40" r="3" fill="#8fb5ff"/><path d="M12 18v0M32 12v0M52 18v0" stroke="#fff" stroke-width="5" stroke-linecap="round"/>'
  };
  function enemyArt(id) { return '<svg viewBox="0 0 64 64" role="presentation">' + (ART[id] || ART.slime) + '</svg>'; }

  /* ---------- state ---------- */

  var run = null;
  var path = [];          // cell indexes in the stroke being built
  var dragging = false;
  var tapMode = false;    // a stroke built by taps: tap the last tile again to fire
  var busy = false;
  var cursor = 14;        // keyboard cursor
  var lastLog = '';       // the turn summary shown under the board
  var armed = { giveUp: 0, newRun: 0 };

  var el = {};
  function grab() {
    ['startScreen', 'battleScreen', 'startBest', 'playBtn', 'newRunBtn', 'enemyArt', 'stageTag', 'bossTag',
     'enemyName', 'enemyBar', 'enemyFill', 'enemyHp', 'intent', 'intentDmg', 'intentKind', 'traitLine',
     'board', 'trail', 'trailLine', 'floats', 'preview', 'meBar', 'meFill', 'meHp', 'blockVal', 'blockChip',
     'mpVal', 'goldVal', 'statusChip', 'hintStrike', 'hintBarrier', 'giveUpBtn', 'clearSheet', 'clearTitle',
     'clearGold', 'offers', 'restBtn', 'resultSheet', 'resultTitle', 'resultScore', 'newBest', 'resultDetail',
     'resultBest', 'againBtn', 'copyBtn', 'homeBtn', 'toast', 'soundBtn'].forEach(function (id) { el[id] = $(id); });
    el.enemy = document.querySelector('.enemy');
    el.me = document.querySelector('.me');
    el.skills = Array.prototype.slice.call(document.querySelectorAll('.skill'));
  }

  var toastTimer = 0;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2200);
  }

  /* ---------- screens ---------- */

  function showStart() {
    el.startScreen.hidden = false;
    el.battleScreen.hidden = true;
    el.clearSheet.hidden = true;
    el.resultSheet.hidden = true;
    renderStart();
  }
  function renderStart() {
    var b = save.best;
    el.startBest.textContent = b ? t('start.best', { stage: b.stage, score: b.score }) : t('start.bestNone');
    if (save.run) {
      el.playBtn.textContent = t('start.resume', { stage: save.run.stage });
      el.newRunBtn.hidden = false;
    } else {
      el.playBtn.textContent = t('start.play');
      el.newRunBtn.hidden = true;
    }
  }
  function showBattle() {
    el.startScreen.hidden = true;
    el.battleScreen.hidden = false;
    renderBattle();
    if (run.phase === 'shop') openClear(run._lastGain || 0);
    else { el.clearSheet.hidden = true; el.board.focus({ preventScroll: true }); }
  }

  function startRun(fresh) {
    if (fresh || !save.run) {
      run = C.newRun();
      save.run = run;
      persist();
      track('stage_start', { stage: 1, boss: false });
    } else {
      run = save.run;
    }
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
      var cls = 'cell t-' + s + (locked ? ' is-locked' : '');
      if (dropFrom && dropFrom[i] !== s) cls += ' is-drop';
      var label = t('a11y.cell', { sym: symName(s), r: Math.floor(i / C.W) + 1, c: (i % C.W) + 1 }) + (locked ? ' · ' + t('a11y.locked') : '');
      html += '<div class="' + cls + '" id="cell' + i + '" data-i="' + i + '" role="img" aria-label="' + label + '">' +
        '<svg aria-hidden="true"><use href="#sym-' + s + '"/></svg>' +
        (locked ? '<svg class="lock" aria-hidden="true"><use href="#ico-lock"/></svg>' : '') + '</div>';
    }
    el.board.innerHTML = html;
    paintPath();
  }

  function renderBattle() {
    var e = run.enemy, it = C.intent(run);
    el.enemy.classList.toggle('is-boss', !!e.boss);
    el.enemyArt.innerHTML = enemyArt(e.id);
    el.stageTag.textContent = t('hud.stage', { n: run.stage });
    el.bossTag.hidden = !e.boss;
    el.enemyName.textContent = t('enemy.' + e.id);
    el.enemyFill.style.width = (100 * e.hp / e.maxHp) + '%';
    el.enemyHp.textContent = e.hp + '/' + e.maxHp;
    el.enemyBar.setAttribute('aria-valuemax', e.maxHp);
    el.enemyBar.setAttribute('aria-valuenow', e.hp);
    el.enemyBar.setAttribute('aria-label', t('enemy.' + e.id) + ' HP');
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
    el.blockVal.textContent = run.block;
    el.blockChip.classList.toggle('is-on', run.block > 0);
    el.mpVal.textContent = run.mp;
    el.goldVal.textContent = run.gold + run.coins;
    var st = [];
    if (run.poison.turns > 0) st.push(t('status.poison', { n: run.poison.turns }));
    if (run.burn.turns > 0) st.push(t('status.burn', { n: run.burn.turns }));
    el.statusChip.hidden = !st.length;
    el.statusChip.textContent = st.join(' · ');

    el.hintStrike.textContent = t('skill.strike.hint', { n: run.atk * 6 });
    el.hintBarrier.textContent = t('skill.barrier.hint', { n: 25 + run.def * 2 });
    el.skills.forEach(function (b) {
      var sk = C.SKILLS[b.getAttribute('data-skill')];
      b.disabled = busy || run.phase !== 'battle' || run.skillUsed || run.mp < sk.mp;
    });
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
    var txt = parts.join(' · ');
    if (tapMode && !dragging) txt += ' — ' + esc(t('preview.tapConfirm'));
    el.preview.innerHTML = txt;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function paintPath() {
    var valid = path.length ? !!C.preview(run, path) : false;
    var cells = el.board.children;
    for (var i = 0; i < cells.length; i++) {
      var inP = path.indexOf(i) >= 0;
      cells[i].classList.toggle('in-path', inP);
      cells[i].classList.toggle('is-dead', inP && !valid);
      cells[i].classList.toggle('is-cursor', i === cursor && el.board === document.activeElement && kbActive);
    }
    el.board.setAttribute('aria-activedescendant', 'cell' + cursor);
    var wrap = el.board.getBoundingClientRect();
    var pts = path.map(function (i) {
      var r = cells[i].getBoundingClientRect();
      return ((r.left + r.width / 2 - wrap.left) / wrap.width * 600).toFixed(1) + ',' + ((r.top + r.height / 2 - wrap.top) / wrap.height * 600).toFixed(1);
    });
    el.trailLine.setAttribute('points', pts.length > 1 ? pts.join(' ') : '');
    el.trail.classList.toggle('is-dead', !valid);
  }

  function clearPath() { path = []; tapMode = false; dragging = false; if (el.board && run) { paintPath(); renderPreview(); } }

  function float(text, kind, offset) {
    if (reduceMotion) return;
    var d = document.createElement('div');
    d.className = 'float float--' + kind;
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
    var res = C.playerMove(run, stroke);
    if (!res.ok) {
      sfx.bad();
      if (res.reason === 'locked') toast(t('toast.locked'));
      else toast(t('preview.short'));
      clearPath();
      return;
    }
    path = []; tapMode = false; dragging = false;
    play(res.log, before, stroke);
  }

  function play(log, before, stroke) {
    busy = true;
    el.board.classList.add('is-busy');
    sfx.fire();
    var cells = el.board.children;
    stroke.forEach(function (i) { cells[i].classList.remove('in-path', 'is-dead'); cells[i].classList.add('is-pop'); });
    el.trailLine.setAttribute('points', '');
    var n = 0;
    if (log.dmg) { float('-' + log.dmg, 'dmg', n++); el.enemy.classList.remove('is-hit'); void el.enemy.offsetWidth; el.enemy.classList.add('is-hit'); setTimeout(sfx.hit, 60); }
    if (log.block) float('+' + log.block, 'block', n++);
    if (log.heal) float('+' + log.heal, 'heal', n++);
    if (log.mp) float('MP +' + log.mp, 'mp', n++);
    if (log.coins) float('+' + log.coins + 'G', 'coin', n++);

    wait(230).then(function () {
      renderBoard(before);
      renderBattleNumbers();
      if (log.chains) toast(t('preview.chain', { n: log.chains + 1 }));
      return wait(log.enemy ? 260 : 120);
    }).then(function () {
      if (log.enemy) {
        var ev = log.enemy;
        if (ev.taken + ev.dot > 0) { float('-' + (ev.taken + ev.dot), 'hurt', 0); sfx.hurt(); el.me.classList.remove('is-hurt'); void el.me.offsetWidth; el.me.classList.add('is-hurt'); }
        else sfx.block();
      }
      if (log.locked && log.locked.length) toast(t('toast.lockPhase'));
      else if (log.reshuffled) toast(t('toast.reshuffle'));
      lastLog = turnText(log);
      busy = false;
      el.board.classList.remove('is-busy');
      persist();
      afterTurn(log);
    });
  }

  function turnText(log) {
    var you = [];
    if (log.dmg) you.push(t('preview.dmg', { n: log.dmg }));
    if (log.block) you.push(t('preview.block', { n: log.block }));
    if (log.heal) you.push(t('preview.heal', { n: log.heal }));
    if (log.mp) you.push(t('preview.mp', { n: log.mp }));
    if (log.coins) you.push(t('preview.coins', { n: log.coins }));
    var s = esc(you.join(' · '));
    if (log.enemy) s += ' → ' + esc(t('log.enemy', { raw: log.enemy.raw, taken: log.enemy.taken + log.enemy.dot }));
    return s;
  }

  function renderBattleNumbers() {
    /* refresh everything but the board (which is animating) */
    var keep = el.board.innerHTML;
    renderBattle();
    if (busy) el.board.innerHTML = keep;
  }

  function afterTurn(log) {
    if (run.phase === 'over') { finish(); return; }
    if (log.cleared) {
      sfx.clear();
      track('stage_clear', { stage: run.stage, turns: run.stageTurns });
      run._lastGain = log.goldGain || 0;
      persist();
      renderBattle();
      openClear(run._lastGain);
      return;
    }
    renderBattle();
  }

  function castSkill(id) {
    if (busy || !run || run.phase !== 'battle') return;
    var sk = C.SKILLS[id];
    if (run.skillUsed) { toast(t('skill.used')); return; }
    if (run.mp < sk.mp) { toast(t('skill.noMp', { n: sk.mp })); return; }
    var res = C.castSkill(run, id);
    if (!res.ok) return;
    sfx.skill();
    track('skill_cast', { skill: id, stage: run.stage });
    var log = res.log;
    if (log.dmg) { float('-' + log.dmg, 'dmg', 0); el.enemy.classList.remove('is-hit'); void el.enemy.offsetWidth; el.enemy.classList.add('is-hit'); }
    if (log.block) float('+' + log.block, 'block', 0);
    if (log.heal) float('+' + log.heal, 'heal', 0);
    lastLog = esc(t('skill.' + id));
    if (log.locked && log.locked.length) toast(t('toast.lockPhase'));
    persist();
    afterTurn(log);
  }

  /* ---------- clear sheet ---------- */

  var OFFER_ICON = { atk: 's', def: 'b', hp: 'h', heal: 'h', mana: 'm' };
  function openClear(gain) {
    el.clearTitle.textContent = t('clear.title', { n: run.stage });
    el.clearGold.textContent = t('clear.gold', { n: gain, total: run.gold });
    el.offers.innerHTML = run.offers.map(function (id) {
      var cost = C.upgradeCost(id);
      return '<button class="offer" type="button" data-offer="' + id + '"' + (run.gold < cost ? ' disabled' : '') + '>' +
        '<svg class="offer-ico t-' + OFFER_ICON[id] + '" style="color:var(--c-' + OFFER_ICON[id] + ')" aria-hidden="true"><use href="#sym-' + OFFER_ICON[id] + '"/></svg>' +
        '<span class="offer-txt"><b>' + esc(t('up.' + id)) + '</b><span>' + esc(t('up.' + id + '.d')) + '</span></span>' +
        '<span class="offer-cost">' + esc(t('clear.cost', { n: cost })) + '</span></button>';
    }).join('');
    el.restBtn.textContent = t('clear.rest');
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
    track('stage_start', { stage: run.stage, boss: !!run.enemy.boss });
    persist();
    renderBattle();
    el.board.focus({ preventScroll: true });
  }

  /* ---------- result ---------- */

  function finish() {
    var r = run.result;
    if (r.won) sfx.clear(); else sfx.lose();
    track('run_end', { stage: r.stage, score: r.score, won: r.won, cleared: r.cleared, turns: run.turns });
    var isBest = !save.best || r.score > save.best.score;
    if (isBest) save.best = { stage: r.won ? 10 : r.stage, score: r.score, won: !!r.won };
    save.run = null;
    persist();
    renderBattle();
    el.resultTitle.textContent = r.won ? t('result.win') : t('result.lose', { n: r.stage });
    el.resultScore.textContent = t('result.score', { n: r.score });
    el.newBest.hidden = !isBest;
    el.resultDetail.textContent = t('result.detail', { cleared: r.cleared, boss: run.bossKills, turns: run.turns });
    el.resultBest.textContent = t('result.best', { stage: save.best.stage, score: save.best.score });
    el.resultSheet.hidden = false;
    setTimeout(function () { el.againBtn.focus(); }, 30);
  }

  function giveUp() {
    if (busy || !run || run.phase !== 'battle') return;
    var now = Date.now();
    if (now - armed.giveUp > 3000) { armed.giveUp = now; toast(t('toast.giveUp')); return; }
    armed.giveUp = 0;
    run.phase = 'over';
    run.result = { won: false, stage: run.stage, score: C.score(run), cleared: run.cleared };
    finish();
  }

  function copyResult() {
    var r = run && run.result; if (!r) return;
    var text = r.won ? t('result.shareWin', { score: r.score, url: URL_HOME }) : t('result.share', { stage: r.stage, score: r.score, url: URL_HOME });
    var done = function () { toast(t('result.copied')); track('share_result', { method: 'copy', stage: r.stage, score: r.score }); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
  }

  /* ---------- input: pointer ---------- */

  function cellAt(x, y, strict) {
    var cells = el.board.children, best = -1, bestD = Infinity;
    for (var i = 0; i < cells.length; i++) {
      var r = cells[i].getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var d = Math.max(Math.abs(x - cx), Math.abs(y - cy));
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) return -1;
    var w = cells[best].getBoundingClientRect().width;
    /* while dragging, only the inner part of a tile counts, so a swipe that
       grazes a corner does not jump diagonally */
    return bestD <= w * (strict ? 0.42 : 0.62) ? best : -1;
  }

  function extend(i) {
    var last = path[path.length - 1];
    if (i === last) return false;
    if (path.length > 1 && i === path[path.length - 2]) { path.pop(); sfx.link(path.length); return true; }
    if (path.indexOf(i) >= 0) return false;
    if (run.locks[i] > 0) return false;
    if (!C.adjacent(last, i)) return false;
    path.push(i);
    sfx.link(path.length);
    return true;
  }

  function onDown(ev) {
    if (busy || !run || run.phase !== 'battle') return;
    kbActive = false;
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
  function onMove(ev) {
    if (!dragging) return;
    var i = cellAt(ev.clientX, ev.clientY, true);
    if (i < 0) return;
    if (extend(i)) { paintPath(); renderPreview(); }
  }
  function onUp() {
    if (!dragging) return;
    dragging = false;
    if (path.length >= 2) {
      if (C.preview(run, path)) commit();
      else { sfx.bad(); toast(t('preview.short')); clearPath(); }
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
    if (!run || el.battleScreen.hidden || !el.clearSheet.hidden || !el.resultSheet.hidden) return;
    if (ev.target && /INPUT|TEXTAREA/.test(ev.target.tagName)) return;
    if (ev.key === '1') castSkill('strike');
    else if (ev.key === '2') castSkill('barrier');
    else if (ev.key === '3') castSkill('cleanse');
  }

  /* ---------- sound button ---------- */

  function paintSound() {
    el.soundBtn.classList.toggle('is-muted', !save.sound);
    el.soundBtn.setAttribute('aria-pressed', save.sound ? 'true' : 'false');
    var key = save.sound ? 'a11y.soundOff' : 'a11y.soundOn';
    el.soundBtn.setAttribute('data-i18n-aria-label', key);
    el.soundBtn.setAttribute('aria-label', t(key));
  }

  /* ---------- boot ---------- */

  function boot() {
    grab();
    load();
    paintSound();

    el.playBtn.addEventListener('click', function () { audio(); startRun(false); });
    el.newRunBtn.addEventListener('click', function () {
      var now = Date.now();
      if (now - armed.newRun > 3000) { armed.newRun = now; toast(t('start.confirmNew')); return; }
      armed.newRun = 0; audio(); startRun(true);
    });
    el.board.addEventListener('pointerdown', onDown);
    el.board.addEventListener('pointermove', onMove);
    el.board.addEventListener('pointerup', onUp);
    el.board.addEventListener('pointercancel', function () { dragging = false; clearPath(); });
    el.board.addEventListener('keydown', onBoardKey);
    el.board.addEventListener('focus', function () { paintPath(); });
    el.board.addEventListener('blur', function () { paintPath(); });
    document.addEventListener('keydown', onGlobalKey);
    el.skills.forEach(function (b) { b.addEventListener('click', function () { castSkill(b.getAttribute('data-skill')); }); });
    el.giveUpBtn.addEventListener('click', giveUp);
    el.offers.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-offer]');
      if (b && !b.disabled) pick(b.getAttribute('data-offer'));
    });
    el.restBtn.addEventListener('click', function () { pick('rest'); });
    el.againBtn.addEventListener('click', function () { el.resultSheet.hidden = true; startRun(true); });
    el.homeBtn.addEventListener('click', function () { el.resultSheet.hidden = true; run = null; showStart(); });
    el.copyBtn.addEventListener('click', copyResult);
    el.soundBtn.addEventListener('click', function () { save.sound = !save.sound; persist(); paintSound(); if (save.sound) sfx.link(3); });
    window.addEventListener('resize', function () { if (run && !el.battleScreen.hidden) paintPath(); });

    if (I && I.onChange) I.onChange(function () {
      paintSound();
      if (!el.battleScreen.hidden && run) {
        renderBattle();
        if (!el.clearSheet.hidden) openClear(run._lastGain || 0);
        if (!el.resultSheet.hidden) finishText();
      } else renderStart();
    });

    if (ADS_ENABLED) { /* Phase 4: fill [data-ad-slot] after approval. */ }

    showStart();
    track('app_start', { lang: I ? I.lang : 'ko', resume: !!save.run });
  }

  function finishText() {
    var r = run.result;
    el.resultTitle.textContent = r.won ? t('result.win') : t('result.lose', { n: r.stage });
    el.resultScore.textContent = t('result.score', { n: r.score });
    el.resultDetail.textContent = t('result.detail', { cleared: r.cleared, boss: run.bossKills, turns: run.turns });
    el.resultBest.textContent = t('result.best', { stage: save.best.stage, score: save.best.score });
  }

  /* test hook for tools/qa.mjs */
  window.__md = { get run() { return run; }, commit: function (p) { path = p.slice(); commit(); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
