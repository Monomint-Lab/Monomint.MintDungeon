/* Mint Dungeon — core rules (v1.0.0)
   ---------------------------------------------------------------------------
   Pure game logic: no DOM, no timers, no storage. The page (game.js) and the
   Node tests (tests/core.test.js) both run this same file, so what the tests
   prove is what the player gets.

   Rules and numbers follow docs/GDD.md. When this file and the GDD disagree,
   the GDD is the source of truth for numbers (balance patches update both).

   Symbols
     s = sword   (damage)        b = shield (block)      h = potion (heal)
     m = mana    (MP +1 / tile)  c = coin   (gold +1 / tile, paid on clear)
*/
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MDCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var W = 6, H = 6, N = W * H;
  var SYMBOLS = ['s', 'b', 'h', 'm', 'c'];
  var LAST_STAGE = 10;
  var BOSS_STAGES = [5, 10];
  var MP_MAX = 10;
  var BOSS_HP = 1.25;  // GDD §5-5 knob: first playtest may lower this to 1.10

  /* ---------- seeded random ---------- */

  function fnv1a(str) {
    var h = 0x811c9dc5;
    str = String(str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  /* mulberry32 with its state kept on an object, so a saved run resumes the
     exact same sequence after a reload. */
  function Rng(state) { this.s = state >>> 0; }
  Rng.prototype.next = function () {
    var a = (this.s = (this.s + 0x6D2B79F5) >>> 0);
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Rng.prototype.int = function (n) { return Math.floor(this.next() * n); };
  Rng.prototype.pick = function (arr) { return arr[this.int(arr.length)]; };

  function stageRng(runSeed, stage) { return new Rng(fnv1a(runSeed + ':' + stage)); }

  /* ---------- multipliers ---------- */

  function lengthMult(n) {
    if (n < 3) return 0;
    if (n >= 8) return 1.75;
    return [1, 1.15, 1.3, 1.45, 1.6][n - 3];
  }
  function groupMult(count) { return count >= 3 ? 1.2 : count === 2 ? 1.1 : 1; }

  /* ---------- board helpers ---------- */

  function rc(i) { return [Math.floor(i / W), i % W]; }
  function adjacent(a, b) {
    var p = rc(a), q = rc(b);
    return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) === 1;
  }
  function isLocked(locks, i) { return !!(locks && locks[i] > 0); }

  /* Straight lines of 3+ (rows and columns). Locked cells never match. */
  function findLines(board, locks) {
    var hit = {};
    var groups = [];
    function scan(cells) {
      var start = 0;
      for (var k = 1; k <= cells.length; k++) {
        var same = k < cells.length &&
          board[cells[k]] === board[cells[start]] &&
          !isLocked(locks, cells[k]) && !isLocked(locks, cells[start]);
        if (!same) {
          var len = k - start;
          if (len >= 3 && !isLocked(locks, cells[start])) {
            var run = cells.slice(start, k);
            groups.push({ sym: board[cells[start]], cells: run });
            for (var r = 0; r < run.length; r++) hit[run[r]] = true;
          }
          start = k;
        }
      }
    }
    var r, c, line;
    for (r = 0; r < H; r++) { line = []; for (c = 0; c < W; c++) line.push(r * W + c); scan(line); }
    for (c = 0; c < W; c++) { line = []; for (r = 0; r < H; r++) line.push(r * W + c); scan(line); }
    return { groups: groups, cells: Object.keys(hit).map(Number) };
  }

  /* A move exists when some symbol has a 4-connected group of 3+ free cells:
     any connected group of 3 cells contains a simple 3-cell path. */
  function hasMove(board, locks) {
    var seen = new Array(N);
    for (var i = 0; i < N; i++) {
      if (seen[i] || isLocked(locks, i)) continue;
      var sym = board[i], stack = [i], size = 0;
      seen[i] = true;
      while (stack.length) {
        var x = stack.pop(); size++;
        if (size >= 3) return true;
        var nb = neighbours(x);
        for (var k = 0; k < nb.length; k++) {
          var y = nb[k];
          if (!seen[y] && !isLocked(locks, y) && board[y] === sym) { seen[y] = true; stack.push(y); }
        }
      }
    }
    return false;
  }

  function neighbours(i) {
    var p = rc(i), out = [];
    if (p[0] > 0) out.push(i - W);
    if (p[0] < H - 1) out.push(i + W);
    if (p[1] > 0) out.push(i - 1);
    if (p[1] < W - 1) out.push(i + 1);
    return out;
  }

  /* Gravity: survivors fall, new symbols drop in from the top. Locks belong
     to positions (a stone slab on the floor), not to symbols. */
  function collapse(board, removed, rng) {
    var gone = {};
    for (var i = 0; i < removed.length; i++) gone[removed[i]] = true;
    var next = board.slice();
    var fresh = [];
    for (var c = 0; c < W; c++) {
      var keep = [];
      for (var r = H - 1; r >= 0; r--) {
        var idx = r * W + c;
        if (!gone[idx]) keep.push(board[idx]);
      }
      for (var r2 = H - 1, k = 0; r2 >= 0; r2--, k++) {
        var at = r2 * W + c;
        if (k < keep.length) next[at] = keep[k];
        else { next[at] = rng.pick(SYMBOLS); fresh.push(at); }
      }
    }
    return { board: next, fresh: fresh };
  }

  function randomBoard(rng) {
    var b = [];
    for (var i = 0; i < N; i++) b.push(rng.pick(SYMBOLS));
    return b;
  }

  /* Stage start: clear every straight line for free (no effects) so the
     player begins on a quiet board, then make sure a move exists. */
  function settle(board, rng, locks) {
    for (var guard = 0; guard < 60; guard++) {
      var lines = findLines(board, locks);
      if (!lines.cells.length) break;
      board = collapse(board, lines.cells, rng).board;
    }
    return ensureMove(board, rng, locks).board;
  }

  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = rng.int(i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* Up to 3 shuffles; if none leaves a move, build a fresh board. */
  function ensureMove(board, rng, locks) {
    if (hasMove(board, locks)) return { board: board, reshuffled: 0 };
    for (var tries = 1; tries <= 3; tries++) {
      var s = shuffle(board, rng);
      if (hasMove(s, locks) && !findLines(s, locks).cells.length) return { board: s, reshuffled: tries };
    }
    for (var g = 0; g < 50; g++) {
      var fresh = randomBoard(rng);
      if (hasMove(fresh, locks) && !findLines(fresh, locks).cells.length) return { board: fresh, reshuffled: 4 };
    }
    return { board: randomBoard(rng), reshuffled: 4 };
  }

  /* ---------- the stroke ---------- */

  /* Validate a stroke and cut it into same-symbol runs. Only runs of 3+
     count; shorter runs leave their tiles on the board. */
  function readPath(board, locks, path) {
    if (!path || !path.length) return { ok: false, reason: 'empty', segments: [] };
    var seen = {};
    for (var i = 0; i < path.length; i++) {
      var p = path[i];
      if (p < 0 || p >= N || p !== Math.floor(p)) return { ok: false, reason: 'range', segments: [] };
      if (seen[p]) return { ok: false, reason: 'repeat', segments: [] };
      if (isLocked(locks, p)) return { ok: false, reason: 'locked', segments: [] };
      if (i > 0 && !adjacent(path[i - 1], p)) return { ok: false, reason: 'gap', segments: [] };
      seen[p] = true;
    }
    var segments = [], start = 0;
    for (var k = 1; k <= path.length; k++) {
      if (k === path.length || board[path[k]] !== board[path[start]]) {
        if (k - start >= 3) segments.push({ sym: board[path[start]], cells: path.slice(start, k) });
        start = k;
      }
    }
    return { ok: segments.length > 0, reason: segments.length ? '' : 'short', segments: segments };
  }

  /* Totals for a set of runs. `chain` = automatic line clears (50%, no group
     bonus). Damage/block/heal use floor(base × n × m(n) × g); mana and coins
     are +1 a tile (halved in a chain). */
  function effectOf(segments, stats, chain) {
    var out = { dmg: 0, block: 0, heal: 0, mp: 0, coins: 0 };
    var g = chain ? 1 : groupMult(segments.length);
    for (var i = 0; i < segments.length; i++) {
      var s = segments[i], n = s.cells.length;
      var m = chain ? 0.5 : lengthMult(n);
      if (s.sym === 's') out.dmg += Math.floor(stats.atk * n * m * g);
      else if (s.sym === 'b') out.block += Math.floor(stats.def * n * m * g);
      else if (s.sym === 'h') out.heal += Math.floor(stats.heal * n * m * g);
      else if (s.sym === 'm') out.mp += chain ? Math.floor(n * 0.5) : n;
      else if (s.sym === 'c') out.coins += chain ? Math.floor(n * 0.5) : n;
    }
    return out;
  }

  /* ---------- enemies ---------- */

  var ENEMIES = [
    null,
    { id: 'slime',  trait: 'none' },
    { id: 'bat',    trait: 'double' },     // every 2nd turn ×1.5
    { id: 'golem',  trait: 'guard' },      // every 3rd turn: next player turn deals 50%
    { id: 'vine',   trait: 'poison' },     // hit → poison 2/turn, 3 turns
    { id: 'keeper', trait: 'smash' },      // boss: every 3rd turn ×2.0, announced
    { id: 'skull',  trait: 'enrage' },     // HP ≤ 30% → ATK +3
    { id: 'shade',  trait: 'erode' },      // halves your block before the hit
    { id: 'beetle', trait: 'shell' },      // any single hit of 10+ is cut by 3
    { id: 'ember',  trait: 'burn' },       // hit → burn 3/turn, 2 turns
    { id: 'crown',  trait: 'lock' }        // boss: at 66% and 33% HP, locks 2 tiles for 2 turns
  ];

  function isBoss(stage) { return BOSS_STAGES.indexOf(stage) >= 0; }

  function enemyFor(stage) {
    var hp = Math.round(32 * Math.pow(1.28, stage - 1));
    var atk = Math.round(5 * Math.pow(1.16, stage - 1));
    var gold = 8 + 4 * (stage - 1);
    if (isBoss(stage)) { hp = Math.round(hp * BOSS_HP); atk = Math.round(atk * 1.4); gold *= 3; }
    var e = ENEMIES[stage];
    return {
      id: e.id, trait: e.trait, boss: isBoss(stage),
      hp: hp, maxHp: hp, atk: atk, gold: gold,
      turn: 1,           // the enemy's next attack is its turn N
      guard: false,      // golem stance active during this player turn
      phase: 0           // crown: how many lock phases have fired
    };
  }

  /* What the enemy will do on its next turn — shown before the player moves. */
  function intent(run) {
    var e = run.enemy, t = e.turn;
    var atk = e.atk + Math.floor((t - 1) / 4);
    if (e.trait === 'enrage' && e.hp <= e.maxHp * 0.3) atk += 3;
    var kind = 'hit', dmg = atk;
    if (e.trait === 'double' && t % 2 === 0) { kind = 'double'; dmg = Math.round(atk * 1.5); }
    if (e.trait === 'smash' && t % 3 === 0) { kind = 'smash'; dmg = Math.round(atk * 2); }
    var smashIn = 0;
    if (e.trait === 'smash') smashIn = (3 - (t % 3)) % 3;
    return {
      kind: kind, dmg: dmg,
      guardNext: e.trait === 'guard' && t % 3 === 0,
      poison: e.trait === 'poison', burn: e.trait === 'burn', erode: e.trait === 'erode',
      smashIn: smashIn
    };
  }

  /* ---------- upgrades ---------- */

  var UPGRADES = [
    { id: 'atk',  cost: 30 },
    { id: 'def',  cost: 25 },
    { id: 'hp',   cost: 25 },
    { id: 'heal', cost: 30 },
    { id: 'mana', cost: 20 }
  ];
  var SKILLS = {
    strike:  { mp: 6 },
    barrier: { mp: 6 },
    cleanse: { mp: 8 }
  };

  /* ---------- the run ---------- */

  function newRun(seed) {
    seed = (seed >>> 0) || (Math.floor(Math.random() * 4294967296) >>> 0);
    var run = {
      v: 1, seed: seed, stage: 1, phase: 'battle',
      hp: 100, maxHp: 100, atk: 4, def: 3, heal: 3,
      mp: 0, gold: 0, coins: 0, block: 0,
      poison: { turns: 0, dmg: 0 }, burn: { turns: 0, dmg: 0 },
      mpNext: 0, skillUsed: false,
      bossKills: 0, cleared: 0, turns: 0, stageTurns: 0,
      offers: null, result: null
    };
    startStage(run, 1);
    return run;
  }

  function startStage(run, stage) {
    run.stage = stage;
    run.phase = 'battle';
    run.enemy = enemyFor(stage);
    run.block = 0;
    run.coins = 0;
    run.mp = Math.min(MP_MAX, run.mp + run.mpNext);
    run.mpNext = 0;
    run.skillUsed = false;
    run.stageTurns = 0;
    run.offers = null;
    run.locks = new Array(N).fill(0);
    var rng = stageRng(run.seed, stage);
    run.board = settle(randomBoard(rng), rng, run.locks);
    run.rng = rng.s;
    return run;
  }

  /* Player damage → enemy, after golem stance and beetle shell. */
  function hitEnemy(run, dmg) {
    var e = run.enemy;
    if (dmg <= 0) return 0;
    if (e.guard) dmg = Math.floor(dmg * 0.5);
    if (e.trait === 'shell' && dmg >= 10) dmg -= 3;
    e.hp = Math.max(0, e.hp - dmg);
    return dmg;
  }

  function applyGain(run, gain, log) {
    var dealt = hitEnemy(run, gain.dmg);
    var before = run.hp;
    run.hp = Math.min(run.maxHp, run.hp + gain.heal);
    run.block += gain.block;
    run.mp = Math.min(MP_MAX, run.mp + gain.mp);
    run.coins += gain.coins;
    log.dmg += dealt; log.block += gain.block; log.heal += run.hp - before;
    log.mp += gain.mp; log.coins += gain.coins;
  }

  /* Crown lock phases fire when its HP first drops past 66% and 33%. */
  function crownCheck(run, rng, log) {
    var e = run.enemy;
    if (e.trait !== 'lock' || e.hp <= 0) return;
    var want = e.hp <= e.maxHp * 0.33 ? 2 : e.hp <= e.maxHp * 0.66 ? 1 : 0;
    while (e.phase < want) {
      e.phase++;
      var free = [];
      for (var i = 0; i < N; i++) if (!run.locks[i]) free.push(i);
      for (var k = 0; k < 2 && free.length; k++) {
        var at = free.splice(rng.int(free.length), 1)[0];
        run.locks[at] = 2;
        log.locked.push(at);
      }
      log.phase = e.phase;
    }
  }

  function emptyLog() {
    return { dmg: 0, block: 0, heal: 0, mp: 0, coins: 0, chains: 0, removed: [], chainCells: [],
             locked: [], phase: 0, reshuffled: 0, enemy: null, cleared: false, dead: false };
  }

  /* One player turn: the stroke, the automatic chains, then the enemy. */
  function playerMove(run, path) {
    if (run.phase !== 'battle') return { ok: false, reason: 'phase' };
    var read = readPath(run.board, run.locks, path);
    if (!read.ok) return { ok: false, reason: read.reason };
    var rng = new Rng(run.rng);
    var log = emptyLog();
    log.segments = read.segments.map(function (s) { return { sym: s.sym, n: s.cells.length }; });

    applyGain(run, effectOf(read.segments, run, false), log);
    var removed = [];
    read.segments.forEach(function (s) { removed = removed.concat(s.cells); });
    log.removed = removed;
    run.board = collapse(run.board, removed, rng).board;

    for (var chain = 0; chain < 3; chain++) {
      var lines = findLines(run.board, run.locks);
      if (!lines.cells.length) break;
      log.chains++;
      log.chainCells.push(lines.cells);
      applyGain(run, effectOf(lines.groups, run, true), log);
      run.board = collapse(run.board, lines.cells, rng).board;
    }
    /* Lines left after the 3rd chain stay on the board — the next stroke
       can use them. */

    run.turns++; run.stageTurns++;
    crownCheck(run, rng, log);
    if (run.enemy.hp <= 0) { run.rng = rng.s; clearStage(run, rng, log); return { ok: true, log: log }; }

    run.enemy.guard = false;
    enemyTurn(run, log);
    if (run.hp <= 0) { run.rng = rng.s; endRun(run, false); log.dead = true; return { ok: true, log: log }; }

    var fixed = ensureMove(run.board, rng, run.locks);
    run.board = fixed.board; log.reshuffled = fixed.reshuffled;
    run.rng = rng.s;
    run.skillUsed = false;
    return { ok: true, log: log };
  }

  function enemyTurn(run, log) {
    var e = run.enemy, it = intent(run);
    var ev = { kind: it.kind, raw: it.dmg, blocked: 0, taken: 0, dot: 0, status: '', guard: false };
    if (it.erode) run.block = Math.floor(run.block / 2);
    ev.blocked = Math.min(run.block, it.dmg);
    ev.taken = it.dmg - ev.blocked;
    run.hp = Math.max(0, run.hp - ev.taken);
    if (it.poison && ev.taken > 0) { run.poison = { turns: 3, dmg: 2 }; ev.status = 'poison'; }
    if (it.burn && ev.taken > 0) { run.burn = { turns: 2, dmg: 3 }; ev.status = 'burn'; }
    /* damage over time ticks at the end of the enemy turn and ignores block */
    if (run.hp > 0 && run.poison.turns > 0) { run.hp = Math.max(0, run.hp - run.poison.dmg); ev.dot += run.poison.dmg; run.poison.turns--; }
    if (run.hp > 0 && run.burn.turns > 0) { run.hp = Math.max(0, run.hp - run.burn.dmg); ev.dot += run.burn.dmg; run.burn.turns--; }
    if (it.guardNext) { e.guard = true; ev.guard = true; }
    for (var i = 0; i < N; i++) if (run.locks[i] > 0) run.locks[i]--;
    run.block = 0;
    e.turn++;
    log.enemy = ev;
  }

  function clearStage(run, rng, log) {
    log.cleared = true;
    run.gold += run.enemy.gold + run.coins;
    log.goldGain = run.enemy.gold + run.coins;
    run.coins = 0;
    run.cleared++;
    if (run.enemy.boss) run.bossKills++;
    run.poison = { turns: 0, dmg: 0 };
    run.burn = { turns: 0, dmg: 0 };
    if (run.stage >= LAST_STAGE) { endRun(run, true); return; }
    var pool = UPGRADES.map(function (u) { return u.id; });
    var offers = [];
    while (offers.length < 3) offers.push(pool.splice(rng.int(pool.length), 1)[0]);
    run.offers = offers;
    run.phase = 'shop';
  }

  function upgradeCost(id) {
    for (var i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) return UPGRADES[i].cost;
    return Infinity;
  }

  /* Buy one of the three offers, or take the free 30% heal ('rest'). */
  function choose(run, id) {
    if (run.phase !== 'shop') return { ok: false, reason: 'phase' };
    if (id === 'rest') {
      run.hp = Math.min(run.maxHp, run.hp + Math.floor(run.maxHp * 0.3));
    } else {
      if (run.offers.indexOf(id) < 0) return { ok: false, reason: 'offer' };
      var cost = upgradeCost(id);
      if (run.gold < cost) return { ok: false, reason: 'gold' };
      run.gold -= cost;
      if (id === 'atk') run.atk += 2;
      else if (id === 'def') run.def += 2;
      else if (id === 'hp') { run.maxHp += 15; run.hp += 15; }
      else if (id === 'heal') run.heal += 1;
      else if (id === 'mana') run.mpNext += 2;
    }
    startStage(run, run.stage + 1);
    return { ok: true };
  }

  function castSkill(run, id) {
    if (run.phase !== 'battle') return { ok: false, reason: 'phase' };
    var sk = SKILLS[id];
    if (!sk) return { ok: false, reason: 'skill' };
    if (run.skillUsed) return { ok: false, reason: 'used' };
    if (run.mp < sk.mp) return { ok: false, reason: 'mp' };
    run.mp -= sk.mp;
    run.skillUsed = true;
    var log = emptyLog();
    log.skill = id;
    if (id === 'strike') log.dmg = hitEnemy(run, Math.floor(run.atk * 6));
    else if (id === 'barrier') { log.block = 25 + run.def * 2; run.block += log.block; }
    else if (id === 'cleanse') {
      var before = run.hp;
      run.hp = Math.min(run.maxHp, run.hp + Math.floor(run.maxHp * 0.35));
      log.heal = run.hp - before;
      run.poison = { turns: 0, dmg: 0 }; run.burn = { turns: 0, dmg: 0 };
    }
    var rng = new Rng(run.rng);
    crownCheck(run, rng, log);
    if (run.enemy.hp <= 0) clearStage(run, rng, log);
    run.rng = rng.s;
    return { ok: true, log: log };
  }

  function score(run) {
    return run.cleared * 100 + Math.max(0, run.hp) * 2 + run.gold * 2 + run.bossKills * 500;
  }

  function endRun(run, won) {
    run.phase = 'over';
    run.result = { won: won, stage: run.stage, score: score(run), cleared: run.cleared };
  }

  /* Preview of a stroke while the finger is still down. */
  function preview(run, path) {
    var read = readPath(run.board, run.locks, path);
    if (!read.segments.length) return null;
    var g = effectOf(read.segments, run, false);
    if (run.enemy.guard) g.dmg = Math.floor(g.dmg * 0.5);
    if (run.enemy.trait === 'shell' && g.dmg >= 10) g.dmg -= 3;
    return g;
  }

  return {
    VERSION: VERSION, W: W, H: H, N: N, SYMBOLS: SYMBOLS, LAST_STAGE: LAST_STAGE, MP_MAX: MP_MAX,
    UPGRADES: UPGRADES, SKILLS: SKILLS, ENEMIES: ENEMIES,
    fnv1a: fnv1a, Rng: Rng, stageRng: stageRng,
    lengthMult: lengthMult, groupMult: groupMult,
    adjacent: adjacent, findLines: findLines, hasMove: hasMove, collapse: collapse,
    readPath: readPath, effectOf: effectOf, enemyFor: enemyFor, intent: intent,
    newRun: newRun, startStage: startStage, playerMove: playerMove, castSkill: castSkill,
    choose: choose, upgradeCost: upgradeCost, score: score, preview: preview
  };
});
