/* Mint Dungeon — core rules (v2.0.1)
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

  var VERSION = '2.0.2';
  var W = 6, H = 6, N = W * H;
  var SYMBOLS = ['s', 'b', 'h', 'm', 'c'];
  var LAST_STAGE = 20;       // Phase 2b: stages 11-20 (v1.0-1.1 ended at 10)
  var DAILY_LAST = 5;        // the daily dungeon is stages 1-5 on today's seed
  var BOSS_STAGES = [5, 10, 15, 20];

  /* ---------- Phase 2b: difficulty (normal runs only; daily is always 'normal') ----------
     hp scales enemy HP, atk scales enemy base ATK (v1.3.0: easy −15%), gold scales gold from clears (and so the bank),
     score scales the final score. */
  var REGEN = 0.02;    // hydra heals this share of max HP each turn
  var DIFFS = ['easy', 'normal', 'hard'];
  var DIFF = {
    easy:   { hp: 0.75, atk: 0.85, gold: 0.75, score: 1 },
    normal: { hp: 1,    atk: 1,    gold: 1,    score: 1 },
    hard:   { hp: 1.3,  atk: 1,    gold: 1,    score: 1.5 }
  };
  function diffOf(run) { return DIFF[run && run.diff] ? run.diff : 'normal'; }
  var MP_MAX = 10;
  var BOSS_HP = 1.25;  // GDD §5-5 knob: first playtest may lower this to 1.10
  var BOSS_HEAL = 0.5; // Phase 2b: share of max HP healed on a boss kill (stage 20 ends the run)

  /* ---------- Phase 2: permanent upgrades (bought with banked gold) ----------
     Each has 10 levels; level L costs round(20 × 1.35^L). Bonus per level is
     in metaBonus(). They apply to normal runs only — the daily dungeon starts
     everyone from the same base stats. */
  var META = ['atk', 'def', 'hp', 'heal', 'mp', 'gold'];
  var META_MAX = 10;
  function metaCost(lv) { return lv >= META_MAX ? Infinity : Math.round(20 * Math.pow(1.35, lv)); }
  function metaBonus(id, lv) {
    lv = Math.max(0, Math.min(META_MAX, lv | 0));
    switch (id) {
      case 'atk': return Math.floor(lv / 2);     // +1 ATK every 2 levels (max +5)
      case 'def': return Math.floor(lv / 2);     // +1 DEF every 2 levels (max +5)
      case 'hp': return lv * 5;                  // +5 max HP a level (max +50)
      case 'heal': return Math.floor(lv / 3);    // +1 HEAL every 3 levels (max +3)
      case 'mp': return lv;                      // +1 starting MP a level (max 10)
      case 'gold': return lv * 10;               // +10% gold from clears a level (max +100%)
      default: return 0;
    }
  }

  /* ---------- Phase 2: relics (pick 1 of 3 after clearing stage 3, 6, 9, 13, 17) ---------- */
  var RELICS = ['opener', 'moss', 'spill', 'echo', 'purse', 'herald',
                'edge', 'focus', 'vial', 'spring', 'salve', 'haggle'];
  var RELIC_STAGES = [3, 6, 9, 13, 17];
  function hasRelic(run, id) { return !!(run && run.relics && run.relics.indexOf(id) >= 0); }
  function dailySeed(day) { return fnv1a('daily:' + day); }

  /* ---------- v1.6.0: skill tree (bought with banked gold, normal runs only) ----------
     Each skill has 3 nodes bought in order. Tier 1 makes the skill stronger,
     tier 2 makes it cost 1 MP less, tier 3 adds a new effect. The daily
     dungeon ignores the tree, like permanent upgrades, so everyone starts even. */
  var TREE = {
    strike:  ['power', 'thrift', 'pierce'],   // ×6 → ×7 ATK · −1 MP · ignores golem stance and beetle shell
    barrier: ['wall', 'thrift', 'mend'],      // +10 block · −1 MP · also heals 10% max HP
    cleanse: ['bloom', 'thrift', 'unlock']    // heal 35% → 45% · −1 MP · also clears board locks
  };
  var TREE_COST = [60, 120, 200];

  /* v2.0.0: three heroes. A run without one (older saves, tests, the sim's
     default) plays by the v1.x rules unchanged. */
  var HERO_IDS = ['knight', 'rogue', 'sage'];
  var HEROES = {
    knight: { hp: 10, def: 1.25, wall: 10 },             // more HP, shields ×1.25, barrier skill +10 block
    rogue:  { crit: 1.4, critAt: 5, every: 2, cost: { strike: -1 } },   // v2.0.1: every 2nd sword stroke (or a run of 5+) crits ×1.4, strike −1 MP
    sage:   { heal: 1.1, mp: 1, cost: { cleanse: -1 } }             // v2.0.1: heals ×1.1 (was 1.2), +1 MP each stage, cleanse −1 MP
  };
  function heroOf(run) { return run && HEROES[run.hero] ? HEROES[run.hero] : null; }
  /* v2.0.1: the rogue's blade — sword strokes since the last crit; the next
     sword stroke crits once it reaches every − 1 */
  function bladeReady(run) { var h = heroOf(run); return !!(h && h.every && (run.blade | 0) >= h.every - 1); }
  /* v2.0.0: combo fever. FEVER_AT strong turns in a row (a stroke of 5+ tiles
     or any chain) start FEVER_TURNS turns of ×FEVER_DMG stroke damage. */
  var FEVER_AT = 3, FEVER_TURNS = 2, FEVER_DMG = 1.5, STRONG_STROKE = 5;
  function treeCost(tier) { return tier >= 0 && tier < TREE_COST.length ? TREE_COST[tier] : Infinity; }
  function treeLv(run, id) { return Math.max(0, Math.min(3, (run && run.tree && run.tree[id]) | 0)); }

  /* ---------- v1.6.0: daily rule (one per date, from the seed) ----------
     glass: enemy HP −20%, your max HP −30% · surge: start with full MP, skills +1 MP
     bounty: +50% gold from clears · iron: enemy HP +25%, enemy ATK −20% */
  var DAILY_RULES = ['glass', 'surge', 'bounty', 'iron'];
  function dailyRule(day) { return DAILY_RULES[fnv1a('rule:' + day) % DAILY_RULES.length]; }

  /* ---------- v1.8.0: hit feel ----------
     How hard a hit lands, for the screen: 0 none, 1 light, 2 heavy (15%+ of
     the foe's max HP or 25+), 3 crushing (35%+, 60+, or the killing blow). */
  function hitTier(dmg, maxHp, killed) {
    dmg = +dmg || 0;
    if (dmg <= 0) return 0;
    if (killed) return 3;
    var f = maxHp > 0 ? dmg / maxHp : 0;
    return f >= 0.35 || dmg >= 60 ? 3 : f >= 0.15 || dmg >= 25 ? 2 : 1;
  }

  /* ---------- v1.7.0: seed codes ----------
     8 characters (Crockford base32, no I L O U), shown as XXXX-XXXX. The first
     7 carry 33 bits: a kind bit (0 adventure seed, 1 daily date) and a 32-bit
     number (the run seed, or days since 2020-01-01 for a daily). The 8th is a
     check character so a typo is caught before a run starts. */
  var CODE_ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  var DAY0 = Date.UTC(2020, 0, 1), DAY_MS = 86400000;
  function dayNum(day) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
    if (!m) return -1;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(t);
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return -1;
    return Math.round((t - DAY0) / DAY_MS);
  }
  function dayFrom(n) { return new Date(DAY0 + n * DAY_MS).toISOString().slice(0, 10); }
  function packCode(kind, n) {
    var v = kind * 4294967296 + (n >>> 0), body = '';
    for (var i = 0; i < 7; i++) { body = CODE_ABC[v % 32] + body; v = Math.floor(v / 32); }
    var all = body + CODE_ABC[fnv1a('code:' + body) % 32];
    return all.slice(0, 4) + '-' + all.slice(4);
  }
  /* seedCode(seed) for an adventure, seedCode(0, '2026-12-13') for a daily */
  function seedCode(seed, day) {
    if (day) { var n = dayNum(day); return n < 0 ? '' : packCode(1, n); }
    return (seed >>> 0) ? packCode(0, seed) : '';
  }
  function runCode(run) { return !run ? '' : run.mode === 'daily' ? seedCode(0, run.day) : seedCode(run.seed); }
  /* → {kind: 'seed', seed} or {kind: 'daily', day}, or null for a bad code.
     Takes lower case, spaces and dashes; O reads as 0 and I/L as 1. */
  function parseCode(text) {
    var c = String(text || '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(c)) return null;
    var body = c.slice(0, 7);
    if (CODE_ABC[fnv1a('code:' + body) % 32] !== c[7]) return null;
    var v = 0;
    for (var i = 0; i < 7; i++) v = v * 32 + CODE_ABC.indexOf(body[i]);
    var kind = Math.floor(v / 4294967296), n = v % 4294967296;
    if (kind === 0) return n ? { kind: 'seed', seed: n } : null;
    if (kind === 1) return n < 36600 ? { kind: 'daily', day: dayFrom(n) } : null;
    return null;
  }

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

  /* v1.8.1: how strong the run under the finger is right now. `n` is the
     length of the same-symbol run that ends at the newest tile. Tier 0 is
     not yet a run (under 3), 1 is 3-4 tiles, 2 is 5-7 (×1.3 and up), 3 is
     8 or more (the ×1.75 cap). The board uses it for the trail and buzz. */
  function strokePower(board, path) {
    var n = 0;
    if (path && path.length) {
      var sym = board[path[path.length - 1]];
      for (var k = path.length - 1; k >= 0 && board[path[k]] === sym; k--) n++;
    }
    var tier = n >= 8 ? 3 : n >= 5 ? 2 : n >= 3 ? 1 : 0;
    return { n: n, mult: lengthMult(n), tier: tier, max: n >= 8 };
  }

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
    var out = { dmg: 0, block: 0, heal: 0, mp: 0, coins: 0, crit: 0 };
    var hero = heroOf(stats) || {};
    var fever = stats && stats.fever > 0 ? FEVER_DMG : 1;   // v2.0.0
    var g = chain ? 1 : groupMult(segments.length);
    var half = hasRelic(stats, 'echo') ? 0.75 : 0.5;     // relic: chains at 75%
    for (var i = 0; i < segments.length; i++) {
      var s = segments[i], n = s.cells.length;
      var m = chain ? half : lengthMult(n);
      if (s.sym === 's') {
        var crit = !chain && hero.crit && (n >= hero.critAt || bladeReady(stats)) ? hero.crit : 1;   // v2.0.0 rogue
        if (crit > 1) out.crit++;
        out.dmg += Math.floor(stats.atk * n * m * g * crit * fever);
        if (!chain && n >= 5 && hasRelic(stats, 'edge')) out.dmg += 5;   // relic: 5+ swords +5
      }
      else if (s.sym === 'b') out.block += Math.floor(stats.def * n * m * g * (hero.def || 1));
      else if (s.sym === 'h') out.heal += Math.floor(stats.heal * n * m * g * (hero.heal || 1));
      else if (s.sym === 'm') out.mp += chain ? Math.floor(n * half) : n;
      else if (s.sym === 'c') out.coins += (chain ? Math.floor(n * half) : n) * (hasRelic(stats, 'purse') ? 2 : 1);
    }
    return out;
  }

  /* ---------- enemies ---------- */

  /* The 14 kinds of enemy, in codex order. */
  var ENEMIES = [
    null,
    { id: 'slime',   trait: 'none' },
    { id: 'bat',     trait: 'double' },     // every 2nd turn ×1.5
    { id: 'golem',   trait: 'guard' },      // every 3rd turn: next player turn deals 50%
    { id: 'vine',    trait: 'poison' },     // hit → poison 2/turn, 3 turns
    { id: 'keeper',  trait: 'smash' },      // boss: every 3rd turn ×2.0, announced
    { id: 'skull',   trait: 'enrage' },     // HP ≤ 30% → ATK +3
    { id: 'shade',   trait: 'erode' },      // halves your block before the hit
    { id: 'beetle',  trait: 'shell' },      // any single hit of 10+ is cut by 3
    { id: 'ember',   trait: 'burn' },       // hit → burn 3/turn, 2 turns
    { id: 'crown',   trait: 'lock' },       // boss: at 66% and 33% HP, locks 2 tiles for 2 turns
    /* Phase 2b */
    { id: 'wisp',    trait: 'drain' },      // heals by the HP damage it deals
    { id: 'thorn',   trait: 'reflect' },    // a stroke it survives sends back 20% (max 8), ignoring block
    { id: 'hydra',   trait: 'regen' },      // boss: heals 2% max HP a turn; at 50% HP, ATK +4 once
    { id: 'monarch', trait: 'royal' },      // boss: smash every 3rd turn and locks at 66%/33%
    /* v1.5.0: three boss fights that can take the place of the boss at 5, 10
       or 15 (a coin flip on the run seed, so a run is still repeatable) */
    { id: 'mire',    trait: 'brood' },      // boss: lays 2 eggs every 3rd turn (every 2nd at 50% HP); each egg +2 to its hit
    { id: 'storm',   trait: 'charge' },     // boss: a ×2.0 bolt every 4th turn (3rd at 50% HP); deal 8% of its HP that turn to break it
    { id: 'twin',    trait: 'twin' }        // boss: 65% HP, rises once at 50% as the red warden (ATK +2, ×1.5 every 2nd turn)
  ];
  /* v1.5.0: the alternate boss for each boss stage, and the knobs */
  var ALT_BOSS = { 5: 'mire', 10: 'storm', 15: 'twin' };
  var EGG_TURNS = 3;       // eggs stay locked for 3 of your turns
  var BOLT_MULT = 2.0;
  var BOLT_BREAK = 0.08;   // share of the storm priest's max HP that breaks a bolt
  var STORM_HP = 0.85;     // the bolt is its threat, so it has less HP than the crown
  var TWIN_HP = 0.65, TWIN_RISE = 0.5, TWIN_ATK = 2;
  var EGG_HIT = 2;         // each standing egg adds this to the mire mother's hit
  /* Which boss a run meets at a boss stage. opts.bosses on newRun can force
     'old' or 'new' (tests, the balance sim); otherwise the run seed decides. */
  function bossOf(run, stage) {
    var alt = ALT_BOSS[stage];
    if (!alt) return null;
    var pick = run && run.bosses;
    if (pick === 'old') return null;
    if (pick === 'new') return alt;
    return fnv1a((run ? run.seed : 0) + ':boss:' + stage) & 1 ? alt : null;
  }
  /* Which enemy each stage brings. 11-20 bring back six old foes as elites
     (stronger numbers, same trait) and the four new ones. */
  var STAGE_PLAN = [null,
    'slime', 'bat', 'golem', 'vine', 'keeper', 'skull', 'shade', 'beetle', 'ember', 'crown',
    'bat*', 'wisp', 'golem*', 'thorn', 'hydra', 'vine*', 'shade*', 'beetle*', 'ember*', 'monarch'];
  function kindOf(id) {
    for (var i = 1; i < ENEMIES.length; i++) if (ENEMIES[i].id === id) return ENEMIES[i];
    return null;
  }
  function firstStage(id) {
    for (var a in ALT_BOSS) if (ALT_BOSS[a] === id) return +a;
    for (var s = 1; s < STAGE_PLAN.length; s++) if (STAGE_PLAN[s].replace('*', '') === id) return s;
    return 0;
  }

  function isBoss(stage) { return BOSS_STAGES.indexOf(stage) >= 0; }

  /* Stages 1-10 keep the v1.0 curve; past 10 it grows more slowly so 11-20
     is reachable with permanent upgrades and relics. */
  function baseHp(stage) {
    return stage <= 10 ? 32 * Math.pow(1.28, stage - 1) : 32 * Math.pow(1.28, 9) * Math.pow(1.04, stage - 10);
  }
  function baseAtk(stage) {
    return stage <= 10 ? 5 * Math.pow(1.16, stage - 1) : 5 * Math.pow(1.16, 9) * Math.pow(1.04, stage - 10);
  }

  function enemyFor(stage, diff, kindId) {
    var d = DIFF[diff] || DIFF.normal;
    var hp = Math.round(baseHp(stage));
    var atk = Math.round(baseAtk(stage));
    var gold = 8 + 4 * (stage - 1);
    if (isBoss(stage)) { hp = Math.round(hp * BOSS_HP); atk = Math.round(atk * 1.4); gold *= 3; }
    hp = Math.max(1, Math.round(hp * d.hp));
    atk = Math.max(1, Math.round(atk * d.atk));
    var tag = kindId || STAGE_PLAN[stage] || 'slime';
    var e = kindOf(tag.replace('*', ''));
    if (e.trait === 'twin') hp = Math.max(1, Math.round(hp * TWIN_HP));
    if (e.trait === 'charge') hp = Math.max(1, Math.round(hp * STORM_HP));
    return {
      id: e.id, trait: e.trait, boss: isBoss(stage), elite: tag.indexOf('*') > 0,
      hp: hp, maxHp: hp, atk: atk, gold: gold,
      turn: 1,           // the enemy's next attack is its turn N
      guard: false,      // golem stance active during this player turn
      phase: 0,          // crown/monarch: how many lock phases have fired
      grown: false,      // hydra: ATK +4 has happened
      p2: false,         // v1.5.0 mire/storm: second phase (HP ≤ 50%); twin: the red warden has risen
      dealt: 0           // v1.5.0: damage taken from the player since the enemy's last turn
    };
  }

  /* What the enemy will do on its next turn — shown before the player moves. */
  function intent(run) {
    var e = run.enemy, t = e.turn;
    var atk = e.atk + Math.floor((t - 1) / 4);
    if (e.trait === 'enrage' && e.hp <= e.maxHp * 0.3) atk += 3;
    if (e.grown) atk += 4;
    if (e.trait === 'twin' && e.p2) atk += TWIN_ATK;
    var kind = 'hit', dmg = atk, eggs = 0, breakAt = 0;
    if ((e.trait === 'double' || (e.trait === 'twin' && e.p2)) && t % 2 === 0) { kind = 'double'; dmg = Math.round(atk * 1.5); }
    if (e.trait === 'brood') {
      for (var i = 0; i < N; i++) if (run.locks && run.locks[i] > 0) eggs++;
      dmg += eggs * EGG_HIT;
    }
    var boltEvery = e.p2 ? 3 : 4, boltIn = 0;
    if (e.trait === 'charge') {
      if (t % boltEvery === 0) {
        kind = 'bolt'; dmg = Math.round(atk * BOLT_MULT);
        breakAt = Math.max(1, Math.ceil(e.maxHp * BOLT_BREAK) - (e.dealt || 0));
      } else boltIn = boltEvery - (t % boltEvery);
    }
    var smasher = e.trait === 'smash' || e.trait === 'royal';
    if (smasher && t % 3 === 0) { kind = 'smash'; dmg = Math.round(atk * 2); }
    var smashIn = 0;
    if (smasher) smashIn = (3 - (t % 3)) % 3;
    return {
      kind: kind, dmg: dmg,
      guardNext: e.trait === 'guard' && t % 3 === 0,
      poison: e.trait === 'poison', burn: e.trait === 'burn', erode: e.trait === 'erode',
      smashIn: smashIn,
      eggs: eggs, layEggs: e.trait === 'brood' && t % (e.p2 ? 2 : 3) === 0,
      breakAt: breakAt, boltIn: boltIn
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

  function skillCost(run, id) {
    var sk = SKILLS[id];
    if (!sk) return Infinity;
    var mp = sk.mp - (hasRelic(run, 'focus') ? 1 : 0)                  // relic: skills −1 MP
      - (treeLv(run, id) >= 2 ? 1 : 0)                                  // v1.6.0 tree tier 2
      + (run && run.rule === 'surge' ? 1 : 0)                            // v1.6.0 daily rule
      + (((heroOf(run) || {}).cost || {})[id] || 0);                                  // v2.0.0 hero signature
    return Math.max(1, mp);
  }

  /* ---------- the run ---------- */

  /* opts.mode: 'normal' (stages 1-20, permanent upgrades apply) or 'daily'
     (stages 1-5, base stats, seed from the date). opts.meta: {atk: lv, ...}.
     opts.diff: 'easy' | 'normal' | 'hard' (normal runs only).
     v1.6.0: opts.tree: {strike: 0-3, ...} (normal runs only); a daily run
     takes today's rule from opts.day. */
  function newRun(seed, opts) {
    opts = opts || {};
    seed = (seed >>> 0) || (Math.floor(Math.random() * 4294967296) >>> 0);
    var daily = opts.mode === 'daily';
    var meta = daily ? {} : (opts.meta || {});
    function mb(id) { return metaBonus(id, meta[id] || 0); }
    var run = {
      v: 3, seed: seed, mode: daily ? 'daily' : 'normal', day: daily ? String(opts.day || '') : '',
      diff: daily || !DIFF[opts.diff] ? 'normal' : opts.diff,
      lastStage: daily ? DAILY_LAST : LAST_STAGE,
      stage: 1, phase: 'battle',
      hp: 100 + mb('hp'), maxHp: 100 + mb('hp'),
      atk: 4 + mb('atk'), def: 3 + mb('def'), heal: 3 + mb('heal'),
      mp: Math.min(MP_MAX, mb('mp')), gold: 0, coins: 0, block: 0, goldPct: mb('gold'), earned: 0,
      poison: { turns: 0, dmg: 0 }, burn: { turns: 0, dmg: 0 },
      mpNext: 0, skillUsed: false, relics: [], relicOffers: null,
      bossKills: 0, cleared: 0, turns: 0, stageTurns: 0,
      offers: null, result: null,
      tree: {}, rule: '',
      hero: HEROES[opts.hero] ? opts.hero : '', combo: 0, fever: 0, blade: 0   // v2.0.0 (blade v2.0.1)
    };
    if (heroOf(run) && heroOf(run).hp) { run.maxHp += heroOf(run).hp; run.hp = run.maxHp; }
    if (!daily && opts.tree) Object.keys(TREE).forEach(function (id) {
      var lv = Math.max(0, Math.min(3, opts.tree[id] | 0));
      if (lv) run.tree[id] = lv;
    });
    if (daily) {
      run.rule = opts.rule === 'none' ? '' : DAILY_RULES.indexOf(opts.rule) >= 0 ? opts.rule : dailyRule(run.day);   // 'none': tests and sim
      if (run.rule === 'glass') { run.maxHp = Math.round(run.maxHp * 0.7); run.hp = run.maxHp; }
      if (run.rule === 'surge') run.mp = MP_MAX;
      if (run.rule === 'bounty') run.goldPct += 50;
    }
    if (opts.bosses === 'old' || opts.bosses === 'new') run.bosses = opts.bosses;
    startStage(run, 1);
    return run;
  }

  /* Older saves lack later fields; fill them so the run keeps playing.
     v1 (Phase 1) → v2 (Phase 2) → v3 (Phase 2b: difficulty, 20 stages). */
  function upgradeRun(run) {
    if (!run || typeof run !== 'object') return null;
    if (run.v === 1) {
      run.v = 2; run.mode = 'normal'; run.day = '';
      run.goldPct = 0; run.earned = run.gold || 0; run.relics = []; run.relicOffers = null;
    }
    if (run.v === 2) {
      run.v = 3; run.diff = 'normal';
      if (run.mode !== 'daily') run.lastStage = LAST_STAGE;
      if (run.enemy) { run.enemy.elite = false; run.enemy.grown = false; }
    }
    if (run.v === 3) {   // v1.6.0 fields, same save version
      if (!run.tree || typeof run.tree !== 'object') run.tree = {};
      if (typeof run.rule !== 'string') run.rule = '';
      if (!HEROES[run.hero]) run.hero = '';                                  // v2.0.0
      run.combo = Math.max(0, Math.min(FEVER_AT - 1, run.combo | 0));
      run.fever = Math.max(0, Math.min(FEVER_TURNS, run.fever | 0));
      run.blade = Math.max(0, Math.min(2, run.blade | 0));                     // v2.0.1
    }
    return run.v === 3 ? run : null;
  }

  function startStage(run, stage) {
    run.stage = stage;
    run.phase = 'battle';
    run.enemy = enemyFor(stage, diffOf(run), bossOf(run, stage));
    if (run.rule === 'glass') { run.enemy.hp = run.enemy.maxHp = Math.max(1, Math.round(run.enemy.maxHp * 0.8)); }
    if (run.rule === 'iron') {
      run.enemy.hp = run.enemy.maxHp = Math.max(1, Math.round(run.enemy.maxHp * 1.25));
      run.enemy.atk = Math.max(1, Math.round(run.enemy.atk * 0.8));
    }
    run.block = 0;
    run.coins = 0;
    run.mp = Math.min(MP_MAX, run.mp + run.mpNext + (isBoss(stage) && hasRelic(run, 'herald') ? 5 : 0) + ((heroOf(run) || {}).mp || 0));
    run.mpNext = 0;
    run.skillUsed = false;
    run.stageTurns = 0;
    run.stageHurt = 0;
    run.offers = null;
    run.locks = new Array(N).fill(0);
    var rng = stageRng(run.seed, stage);
    run.board = settle(randomBoard(rng), rng, run.locks);
    run.rng = rng.s;
    return run;
  }

  /* Player damage → enemy, after golem stance and beetle shell. */
  function hitEnemy(run, dmg, pierce) {
    var e = run.enemy;
    if (dmg <= 0) return 0;
    if (e.guard && !pierce) dmg = Math.floor(dmg * 0.5);
    if (e.trait === 'shell' && dmg >= 10 && !pierce) dmg -= 3;
    e.hp = Math.max(0, e.hp - dmg);
    e.dealt = (e.dealt || 0) + dmg;
    if (e.trait === 'regen' && !e.grown && e.hp > 0 && e.hp <= e.maxHp * 0.5) e.grown = true;   // hydra grows once
    /* v1.5.0 boss phases */
    if ((e.trait === 'brood' || e.trait === 'charge') && !e.p2 && e.hp > 0 && e.hp <= e.maxHp * 0.5) { e.p2 = true; e.justP2 = true; }
    if (e.trait === 'twin' && !e.p2 && e.hp <= 0) {    // the blue warden falls, the red one rises
      e.p2 = true; e.justP2 = true;
      e.hp = Math.max(1, Math.round(e.maxHp * TWIN_RISE));
    }
    return dmg;
  }

  function applyGain(run, gain, log) {
    var dealt = hitEnemy(run, gain.dmg);
    var before = run.hp;
    run.hp = Math.min(run.maxHp, run.hp + gain.heal);
    if (hasRelic(run, 'spill')) gain.block += gain.heal - (run.hp - before);   // relic: overheal → block
    run.block += gain.block;
    run.mp = Math.min(MP_MAX, run.mp + gain.mp);
    run.coins += gain.coins;
    log.dmg += dealt; log.block += gain.block; log.heal += run.hp - before;
    log.crit += gain.crit || 0;
    log.mp += gain.mp; log.coins += gain.coins;
  }

  /* Crown/monarch lock phases fire when its HP first drops past 66% and 33%. */
  function crownCheck(run, rng, log) {
    var e = run.enemy;
    if ((e.trait !== 'lock' && e.trait !== 'royal') || e.hp <= 0) return;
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
             locked: [], phase: 0, reshuffled: 0, reflect: 0, enemy: null, cleared: false, dead: false,
             phase2: false, eggs: [], stroke: 0, crit: 0, fever: false, feverStart: false, feverEnd: false, combo: 0 };
  }

  /* Thornback: a stroke or strike it survives sends back 20% of the damage
     dealt (max 8), straight to HP. Returns true if that killed the player. */
  function thorns(run, log) {
    var e = run.enemy;
    if (e.trait !== 'reflect' || e.hp <= 0 || log.dmg <= 0) return false;
    var back = Math.min(8, Math.floor(log.dmg * 0.2));
    if (!back) return false;
    run.hp = Math.max(0, run.hp - back);
    run.stageHurt = (run.stageHurt || 0) + back;
    log.reflect = back;
    return run.hp <= 0;
  }

  /* One player turn: the stroke, the automatic chains, then the enemy. */
  function playerMove(run, path) {
    if (run.phase !== 'battle') return { ok: false, reason: 'phase' };
    var read = readPath(run.board, run.locks, path);
    if (!read.ok) return { ok: false, reason: read.reason };
    var rng = new Rng(run.rng);
    var log = emptyLog();
    log.segments = read.segments.map(function (s) { return { sym: s.sym, n: s.cells.length }; });
    log.stroke = path.length;

    var first = effectOf(read.segments, run, false);
    if (run.stageTurns === 0 && hasRelic(run, 'opener')) first.dmg *= 2;   // relic: first stroke ×2
    applyGain(run, first, log);
    var hh = heroOf(run);
    if (hh && hh.every && read.segments.some(function (sg) { return sg.sym === 's'; })) {   // v2.0.1 rogue blade
      run.blade = first.crit ? 0 : Math.min(hh.every - 1, (run.blade | 0) + 1);
    }
    log.blade = run.blade | 0;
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
    feverStep(run, log, path.length >= STRONG_STROKE || log.chains > 0);

    run.turns++; run.stageTurns++;
    crownCheck(run, rng, log);
    phaseNote(run, log);
    if (run.enemy.hp <= 0) { run.rng = rng.s; clearStage(run, rng, log); return { ok: true, log: log }; }
    if (thorns(run, log)) { run.rng = rng.s; endRun(run, false); log.dead = true; return { ok: true, log: log }; }

    run.enemy.guard = false;
    enemyTurn(run, log, rng);
    if (run.hp <= 0) { run.rng = rng.s; endRun(run, false); log.dead = true; return { ok: true, log: log }; }

    var fixed = ensureMove(run.board, rng, run.locks);
    run.board = fixed.board; log.reshuffled = fixed.reshuffled;
    run.rng = rng.s;
    run.skillUsed = false;
    return { ok: true, log: log };
  }

  /* v2.0.0: after a stroke, a fever turn is spent, or a strong turn builds
     the combo (a weak one resets it). Skills never touch it. */
  function feverStep(run, log, strong) {
    if (run.fever > 0) {
      log.fever = true;
      run.fever--;
      if (!run.fever) log.feverEnd = true;
    } else if (strong) {
      run.combo = (run.combo | 0) + 1;
      if (run.combo >= FEVER_AT) { run.combo = 0; run.fever = FEVER_TURNS; log.feverStart = true; }
    } else run.combo = 0;
    log.combo = run.combo;
  }

  /* v1.5.0: copy a boss phase change into the turn log (once) */
  function phaseNote(run, log) {
    if (run.enemy && run.enemy.justP2) { log.phase2 = true; delete run.enemy.justP2; }
  }

  function enemyTurn(run, log, rng) {
    var e = run.enemy, it = intent(run);
    var ev = { kind: it.kind, raw: it.dmg, blocked: 0, taken: 0, dot: 0, status: '', guard: false };
    if (it.kind === 'bolt' && (e.dealt || 0) >= Math.ceil(e.maxHp * BOLT_BREAK)) {
      /* storm priest: you hit hard enough to break the bolt — a weak zap instead */
      ev.kind = 'fizzle'; ev.interrupted = true;
      ev.raw = Math.max(1, Math.round(it.dmg / BOLT_MULT * 0.5));
      it = { kind: 'fizzle', dmg: ev.raw };
    }
    if (it.erode) run.block = Math.floor(run.block / 2);
    ev.blocked = Math.min(run.block, it.dmg);
    ev.taken = it.dmg - ev.blocked;
    var hpBefore = run.hp;
    run.hp = Math.max(0, run.hp - ev.taken);
    if (e.trait === 'drain' && hpBefore > run.hp) {     // wisp: heals by the HP damage dealt
      ev.drain = Math.min(e.maxHp - e.hp, hpBefore - run.hp);
      e.hp += ev.drain;
    }
    var salve = hasRelic(run, 'salve') ? 1 : 0;   // relic: poison and burn tick 1 less
    if (it.poison && ev.taken > 0) { run.poison = { turns: 3, dmg: 2 - salve }; ev.status = 'poison'; }
    if (it.burn && ev.taken > 0) { run.burn = { turns: 2, dmg: 3 - salve }; ev.status = 'burn'; }
    /* damage over time ticks at the end of the enemy turn and ignores block */
    if (run.hp > 0 && run.poison.turns > 0) { run.hp = Math.max(0, run.hp - run.poison.dmg); ev.dot += run.poison.dmg; run.poison.turns--; }
    if (run.hp > 0 && run.burn.turns > 0) { run.hp = Math.max(0, run.hp - run.burn.dmg); ev.dot += run.burn.dmg; run.burn.turns--; }
    if (it.guardNext) { e.guard = true; ev.guard = true; }
    if (e.trait === 'regen') {                          // hydra: 2% a turn
      ev.regen = Math.min(e.maxHp - e.hp, Math.max(1, Math.floor(e.maxHp * REGEN)));
      e.hp += ev.regen;
    }
    run.stageHurt = (run.stageHurt || 0) + (hpBefore - run.hp);
    for (var i = 0; i < N; i++) if (run.locks[i] > 0) run.locks[i]--;
    if (it.layEggs && rng && run.hp > 0) {              // mire mother: 2 eggs, locked for 3 of your turns
      var free = [];
      for (var f = 0; f < N; f++) if (!run.locks[f]) free.push(f);
      for (var k = 0; k < 2 && free.length; k++) {
        var at = free.splice(rng.int(free.length), 1)[0];
        run.locks[at] = EGG_TURNS;
        log.eggs.push(at);
      }
    }
    e.dealt = 0;
    /* relic: up to 5 unused block carries over */
    run.block = hasRelic(run, 'moss') ? Math.min(5, Math.max(0, run.block - ev.blocked)) : 0;
    if (run.hp > 0 && hasRelic(run, 'spring')) run.mp = Math.min(MP_MAX, run.mp + 1);   // relic: MP +1 a turn
    e.turn++;
    log.enemy = ev;
  }

  function clearStage(run, rng, log) {
    log.cleared = true;
    var gain = Math.floor((run.enemy.gold + run.coins) * (1 + (run.goldPct || 0) / 100) * DIFF[diffOf(run)].gold);
    run.gold += gain;
    run.earned = (run.earned || 0) + gain;
    log.goldGain = gain;
    log.killed = run.enemy.id;
    run.coins = 0;
    run.cleared++;
    if (run.enemy.boss) {
      run.bossKills++;
      log.bossKill = run.enemy.id;
      log.flawless = !run.stageHurt;   // v1.5.0: beat a boss without losing HP in that stage
    }
    /* Phase 2b: a boss kill heals 50% of max HP, so a long run has breathers
       (not on the last stage, so it can't pad the final score) */
    if (run.enemy.boss && run.stage < (run.lastStage || LAST_STAGE)) {
      log.bossHeal = Math.min(run.maxHp - run.hp, Math.floor(run.maxHp * BOSS_HEAL));
      run.hp += log.bossHeal;
    }
    run.poison = { turns: 0, dmg: 0 };
    run.burn = { turns: 0, dmg: 0 };
    if (run.stage >= (run.lastStage || LAST_STAGE)) { endRun(run, true); return; }
    var pool = UPGRADES.map(function (u) { return u.id; });
    var offers = [];
    while (offers.length < 3) offers.push(pool.splice(rng.int(pool.length), 1)[0]);
    run.offers = offers;
    if (RELIC_STAGES.indexOf(run.stage) >= 0) {
      var rp = RELICS.filter(function (id) { return !hasRelic(run, id); });
      var ro = [];
      while (ro.length < 3 && rp.length) ro.push(rp.splice(rng.int(rp.length), 1)[0]);
      run.relicOffers = ro;
      run.phase = ro.length ? 'relic' : 'shop';
    } else run.phase = 'shop';
  }

  /* Take one of the three relics; the shop follows. */
  function pickRelic(run, id) {
    if (run.phase !== 'relic') return { ok: false, reason: 'phase' };
    if (!run.relicOffers || run.relicOffers.indexOf(id) < 0) return { ok: false, reason: 'offer' };
    run.relics.push(id);
    if (id === 'purse') run.heal = Math.max(1, run.heal - 1);   // the price of double coins
    run.relicOffers = null;
    run.phase = 'shop';
    return { ok: true };
  }

  function upgradeCost(id, run) {
    for (var i = 0; i < UPGRADES.length; i++) {
      if (UPGRADES[i].id === id) return Math.max(0, UPGRADES[i].cost - (hasRelic(run, 'haggle') ? 5 : 0));
    }
    return Infinity;
  }

  /* Buy one of the three offers, or take the free 30% heal ('rest'). */
  function choose(run, id) {
    if (run.phase !== 'shop') return { ok: false, reason: 'phase' };
    if (id === 'rest') {
      var pct = hasRelic(run, 'vial') ? 0.45 : 0.3;   // relic: rest heals 45%
      run.hp = Math.min(run.maxHp, run.hp + Math.floor(run.maxHp * pct));
    } else {
      if (run.offers.indexOf(id) < 0) return { ok: false, reason: 'offer' };
      var cost = upgradeCost(id, run);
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
    var cost = skillCost(run, id);
    if (run.mp < cost) return { ok: false, reason: 'mp' };
    run.mp -= cost;
    run.skillUsed = true;
    var log = emptyLog();
    log.skill = id;
    var tl = treeLv(run, id), before = run.hp;
    if (id === 'strike') log.dmg = hitEnemy(run, Math.floor(run.atk * (tl >= 1 ? 7 : 6)), tl >= 3);
    else if (id === 'barrier') {
      log.block = 25 + run.def * 2 + (tl >= 1 ? 10 : 0) + ((heroOf(run) || {}).wall || 0); run.block += log.block;
      if (tl >= 3) { run.hp = Math.min(run.maxHp, run.hp + Math.floor(run.maxHp * 0.1)); log.heal = run.hp - before; }
    } else if (id === 'cleanse') {
      run.hp = Math.min(run.maxHp, run.hp + Math.floor(run.maxHp * (tl >= 1 ? 0.45 : 0.35)));
      log.heal = run.hp - before;
      run.poison = { turns: 0, dmg: 0 }; run.burn = { turns: 0, dmg: 0 };
      if (tl >= 3) {
        for (var li = 0; li < N; li++) if (run.locks[li] > 0) { run.locks[li] = 0; log.unlocked = (log.unlocked || 0) + 1; }
      }
    }
    var rng = new Rng(run.rng);
    crownCheck(run, rng, log);
    phaseNote(run, log);
    if (run.enemy.hp <= 0) clearStage(run, rng, log);
    else if (thorns(run, log)) { endRun(run, false); log.dead = true; }
    else if (log.locked.length) {
      /* a lock phase fired by a skill can leave no legal stroke (v1.0.0 bug) */
      var fixed = ensureMove(run.board, rng, run.locks);
      run.board = fixed.board; log.reshuffled = fixed.reshuffled;
    }
    run.rng = rng.s;
    return { ok: true, log: log };
  }

  function score(run) {
    var raw = run.cleared * 100 + Math.max(0, run.hp) * 2 + run.gold * 2 + run.bossKills * 500;
    return Math.round(raw * DIFF[diffOf(run)].score);
  }

  function endRun(run, won) {
    run.phase = 'over';
    run.result = { won: won, stage: run.stage, score: score(run), cleared: run.cleared,
                   earned: run.earned || 0, mode: run.mode || 'normal', diff: diffOf(run), hero: run.hero || '' };
  }

  /* Preview of a stroke while the finger is still down. */
  function preview(run, path) {
    var read = readPath(run.board, run.locks, path);
    if (!read.segments.length) return null;
    var g = effectOf(read.segments, run, false);
    if (run.stageTurns === 0 && hasRelic(run, 'opener')) g.dmg *= 2;
    if (run.enemy.guard) g.dmg = Math.floor(g.dmg * 0.5);
    if (run.enemy.trait === 'shell' && g.dmg >= 10) g.dmg -= 3;
    var it = intent(run);
    if (it.kind === 'bolt') g.breaks = g.dmg >= it.breakAt;   // v1.5.0: this stroke would break the bolt
    return g;
  }

  /* v1.4.0: a short stroke to suggest (first-run guide, screenshots).
     Tries every simple path of 3-4 free tiles of one symbol and keeps the
     one with the best preview; sym limits it to one symbol. Deterministic:
     ties go to the lower start tile. Returns null when nothing fits. */
  function hintPath(run, sym) {
    var best = null, bestV = -1, board = run.board, locks = run.locks;
    function score(g, s) {
      return g.dmg * 2 + g.block + g.heal + g.mp + g.coins + (s === 's' ? 0.5 : 0);
    }
    function dfs(path) {
      var s = board[path[0]];
      if (path.length >= 3) {
        var g = preview(run, path);
        if (g) { var v = score(g, s); if (v > bestV) { bestV = v; best = path.slice(); } }
      }
      if (path.length >= 4) return;
      var nb = neighbours(path[path.length - 1]);
      for (var k = 0; k < nb.length; k++) {
        var y = nb[k];
        if (path.indexOf(y) < 0 && !isLocked(locks, y) && board[y] === s) { path.push(y); dfs(path); path.pop(); }
      }
    }
    for (var i = 0; i < N; i++) {
      if (isLocked(locks, i) || (sym && board[i] !== sym)) continue;
      dfs([i]);
    }
    return best;
  }

  /* ---------- v1.5.0 achievements ----------
     20 badges. Pure functions of a lifetime stats object that the page keeps
     in its save (game.js). No rewards: they are a record, not a currency.
     goal = the number shown as progress; stat = the stats field it reads. */
  var ACHIEVEMENTS = [
    { id: 'first',     stat: 'kills',      goal: 1 },     // win a stage
    { id: 'boss',      stat: 'bossKills',  goal: 1 },     // beat a boss
    { id: 'deep10',    stat: 'deepest',    goal: 10 },    // clear stage 10 in one run
    { id: 'champion',  stat: 'wins',       goal: 1 },     // clear stage 20
    { id: 'hardwin',   stat: 'winsHard',   goal: 1 },     // clear stage 20 on hard
    { id: 'stroke8',   stat: 'maxStroke',  goal: 8 },     // one stroke of 8+ tiles
    { id: 'stroke12',  stat: 'maxStroke',  goal: 12 },
    { id: 'chain3',    stat: 'maxChains',  goal: 3 },     // 3 chains in one turn
    { id: 'hit60',     stat: 'maxHit',     goal: 60 },    // 60+ damage in one turn
    { id: 'hit150',    stat: 'maxHit',     goal: 150 },
    { id: 'guard',     stat: 'perfect',    goal: 1 },     // block a smash or bolt with no HP lost
    { id: 'flawless',  stat: 'flawless',   goal: 1 },     // beat a boss without losing HP in that stage
    { id: 'breaker',   stat: 'breaks',     goal: 1 },     // break the storm priest's bolt
    { id: 'trio',      stat: 'newBosses',  goal: 3 },     // beat all three v1.5.0 bosses
    { id: 'caster',    stat: 'skills',     goal: 30 },    // cast 30 skills
    { id: 'codex9',    stat: 'codex',      goal: 9 },     // 9 kinds in the codex
    { id: 'codexAll',  stat: 'codex',      goal: 17 },    // every kind
    { id: 'daily',     stat: 'dailyWins',  goal: 1 },     // clear today's dungeon
    { id: 'rich',      stat: 'earned',     goal: 1000 },  // bank 1000 gold in all
    { id: 'maxed',     stat: 'metaMax',    goal: 10 }     // one permanent upgrade at Lv 10
  ];
  function achievementProgress(a, stats) {
    var v = stats && +stats[a.stat] || 0;
    return Math.min(a.goal, Math.max(0, Math.floor(v)));
  }
  /* ids of every badge the stats have earned, in list order */
  function achievementsFor(stats) {
    return ACHIEVEMENTS.filter(function (a) { return achievementProgress(a, stats) >= a.goal; })
      .map(function (a) { return a.id; });
  }

  /* ---------- v1.9.0: next goals (result screen) ----------
     Two short lines that give the next run a reason, from the save alone:
     the vault (how many upgrades the banked gold buys now, or how much more
     the cheapest one needs) and the locked achievement closest to done.
     o = {bank, meta: {id: lv}, tree: {id: tier}, stats, ach: {id: day}}.
     Returns [] when there is nothing left to aim for. Pure, no rewards. */
  function nextGoals(o) {
    o = o || {};
    var bank = Math.max(0, Math.floor(+o.bank || 0));
    var meta = o.meta || {}, tree = o.tree || {}, ach = o.ach || {}, stats = o.stats || {};
    var out = [], buy = 0, gap = Infinity, gapId = null;
    META.forEach(function (id) {
      var lv = meta[id] | 0, cost = metaCost(lv);
      if (cost === Infinity) return;
      if (bank >= cost) buy++;
      else if (cost - bank < gap) { gap = cost - bank; gapId = id; }
    });
    Object.keys(TREE).forEach(function (id) {
      var lv = tree[id] | 0, cost = treeCost(lv);
      if (cost === Infinity) return;
      if (bank >= cost) buy++;
      else if (cost - bank < gap) { gap = cost - bank; gapId = 'tree.' + id; }
    });
    if (buy > 0) out.push({ kind: 'buy', n: buy, bank: bank });
    else if (gapId) out.push({ kind: 'save', gap: gap, id: gapId, bank: bank });
    var best = null, bestRatio = -1;
    ACHIEVEMENTS.forEach(function (a) {
      if (ach[a.id]) return;
      var have = achievementProgress(a, stats), ratio = have / a.goal;
      if (have >= a.goal) return;           // earned but not yet recorded: the page toasts it
      if (ratio > bestRatio) { bestRatio = ratio; best = { kind: 'ach', id: a.id, have: have, goal: a.goal }; }
    });
    if (best) out.push(best);
    return out;
  }

  return {
    VERSION: VERSION, W: W, H: H, N: N, SYMBOLS: SYMBOLS, LAST_STAGE: LAST_STAGE, DAILY_LAST: DAILY_LAST,
    MP_MAX: MP_MAX, UPGRADES: UPGRADES, SKILLS: SKILLS, ENEMIES: ENEMIES,
    BOSS_STAGES: BOSS_STAGES, STAGE_PLAN: STAGE_PLAN, firstStage: firstStage, kindOf: kindOf,
    ALT_BOSS: ALT_BOSS, bossOf: bossOf, BOLT_BREAK: BOLT_BREAK,
    ACHIEVEMENTS: ACHIEVEMENTS, achievementsFor: achievementsFor, achievementProgress: achievementProgress, nextGoals: nextGoals,
    DIFFS: DIFFS, DIFF: DIFF,
    META: META, META_MAX: META_MAX, metaCost: metaCost, metaBonus: metaBonus,
    TREE: TREE, TREE_COST: TREE_COST, treeCost: treeCost, treeLv: treeLv,
    HERO_IDS: HERO_IDS, HEROES: HEROES, heroOf: heroOf, bladeReady: bladeReady, feverStep: feverStep,
    FEVER_AT: FEVER_AT, FEVER_TURNS: FEVER_TURNS, FEVER_DMG: FEVER_DMG, STRONG_STROKE: STRONG_STROKE,
    DAILY_RULES: DAILY_RULES, dailyRule: dailyRule,
    RELICS: RELICS, RELIC_STAGES: RELIC_STAGES, hasRelic: hasRelic, pickRelic: pickRelic,
    skillCost: skillCost, dailySeed: dailySeed, upgradeRun: upgradeRun,
    seedCode: seedCode, runCode: runCode, parseCode: parseCode, dayNum: dayNum, hitTier: hitTier,
    fnv1a: fnv1a, Rng: Rng, stageRng: stageRng,
    lengthMult: lengthMult, groupMult: groupMult, strokePower: strokePower,
    adjacent: adjacent, findLines: findLines, hasMove: hasMove, collapse: collapse,
    readPath: readPath, effectOf: effectOf, enemyFor: enemyFor, intent: intent,
    newRun: newRun, startStage: startStage, playerMove: playerMove, castSkill: castSkill,
    choose: choose, upgradeCost: upgradeCost, score: score, preview: preview, hintPath: hintPath
  };
});
