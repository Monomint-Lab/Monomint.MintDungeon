/* Mint Dungeon — core rule tests. Run: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const STATS = { atk: 4, def: 3, heal: 3 };
const seg = (sym, n) => ({ sym, cells: Array.from({ length: n }, (_, i) => i) });

test('length multiplier table (GDD 4-2)', () => {
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8, 12].map(C.lengthMult), [0, 1, 1.15, 1.3, 1.45, 1.6, 1.75, 1.75]);
  assert.deepEqual([1, 2, 3, 5].map(C.groupMult), [1, 1.1, 1.2, 1.2]);
});

test('worked examples from the GDD', () => {
  assert.equal(C.effectOf([seg('s', 3)], STATS).dmg, 12);
  assert.equal(C.effectOf([seg('s', 5)], STATS).dmg, 26);
  const both = C.effectOf([seg('s', 3), seg('b', 3)], STATS);
  assert.equal(both.dmg, 13); assert.equal(both.block, 9);
  assert.equal(C.effectOf([seg('h', 4)], STATS).heal, 13);
  assert.equal(C.effectOf([seg('m', 5)], STATS).mp, 5, 'mana ignores the length multiplier');
  assert.equal(C.effectOf([seg('s', 4)], STATS, true).dmg, 8, 'chains are a flat 50%');
});

test('enemy table matches the GDD (5-2)', () => {
  const want = { 1: [32, 5, 8], 2: [41, 6, 12], 3: [52, 7, 16], 4: [67, 8, 20], 5: [108, 13, 72],
    6: [110, 11, 28], 7: [141, 12, 32], 8: [180, 14, 36], 9: [231, 16, 40], 10: [369, 27, 132] };
  for (const s of Object.keys(want)) {
    const e = C.enemyFor(+s);
    assert.deepEqual([e.hp, e.atk, e.gold], want[s], 'stage ' + s);
  }
});

test('a stroke is cut into runs; only runs of 3+ count', () => {
  const b = Array(36).fill('c');
  // row 0: s s s b b b  → path along row 0 makes two runs
  ['s', 's', 's', 'b', 'b', 'b'].forEach((v, i) => { b[i] = v; });
  const r = C.readPath(b, null, [0, 1, 2, 3, 4, 5]);
  assert.ok(r.ok); assert.equal(r.segments.length, 2);
  const short = C.readPath(b, null, [0, 1, 6]);
  assert.equal(short.ok, false);
  assert.equal(C.readPath(b, null, [0, 2]).reason, 'gap', 'no jumps');
  assert.equal(C.readPath(b, null, [0, 1, 0]).reason, 'repeat', 'no revisits');
  assert.equal(C.readPath(b, null, [0, 7]).reason, 'gap', 'no diagonals');
});

test('three runs in one stroke fire together with the 1.2 group bonus', () => {
  const b = Array(36).fill('c');
  // snake: row0 s s s, row1 (right→left) b b b, row2 h h h
  [0, 1, 2].forEach(i => { b[i] = 's'; });
  [8, 7, 6].forEach(i => { b[i] = 'b'; });
  [12, 13, 14].forEach(i => { b[i] = 'h'; });
  const r = C.readPath(b, null, [0, 1, 2, 8, 7, 6, 12, 13, 14]);
  assert.ok(r.ok); assert.equal(r.segments.length, 3);
  const g = C.effectOf(r.segments, STATS);
  assert.deepEqual([g.dmg, g.block, g.heal], [14, 10, 10]);
});

test('same seed → same stage board; different seeds differ', () => {
  const a = C.newRun(12345), b = C.newRun(12345), c = C.newRun(54321);
  assert.deepEqual(a.board, b.board);
  assert.notDeepEqual(a.board, c.board);
  assert.equal(C.findLines(a.board, a.locks).cells.length, 0, 'stage starts quiet');
  assert.ok(C.hasMove(a.board, a.locks), 'stage starts with a move');
});

test('a saved run replays identically after JSON round-trip', () => {
  const a = C.newRun(777);
  const b = JSON.parse(JSON.stringify(a));
  const path = findAnyPath(a);
  C.playerMove(a, path); C.playerMove(b, path);
  assert.deepEqual(a.board, b.board);
  assert.equal(a.hp, b.hp); assert.equal(a.enemy.hp, b.enemy.hp);
});

test('invalid stroke costs no turn', () => {
  const run = C.newRun(9);
  const before = JSON.stringify(run);
  const res = C.playerMove(run, [0]);
  assert.equal(res.ok, false);
  assert.equal(JSON.stringify(run), before);
});

test('collapse keeps survivors in order and fills from the top', () => {
  const rng = new C.Rng(1);
  const b = Array.from({ length: 36 }, (_, i) => (i % 6 === 0 ? ['s', 'b', 'h', 'm', 'c', 's'][i / 6] : 'c'));
  const out = C.collapse(b, [30], rng); // remove bottom of column 0
  assert.equal(out.board[30], 'c'); // the 'c' from row 4 fell
  assert.equal(out.board[24], 'm');
  assert.deepEqual(out.fresh, [0]);
});

test('enemy traits: bat doubles on even turns, keeper smashes every 3rd', () => {
  const run = C.newRun(1);
  run.enemy = C.enemyFor(2);
  run.enemy.turn = 2; assert.equal(C.intent(run).kind, 'double');
  assert.equal(C.intent(run).dmg, 9);
  run.enemy = C.enemyFor(5);
  run.enemy.turn = 3; assert.equal(C.intent(run).kind, 'smash');
  assert.equal(C.intent(run).dmg, 26);
  run.enemy.turn = 1; assert.equal(C.intent(run).smashIn, 2);
  run.enemy.turn = 5; assert.equal(C.intent(run).dmg, 14, 'ATK +1 every 4 turns');
});

test('skills: once a turn, MP gated, strike = ATK×6', () => {
  const run = C.newRun(3);
  assert.equal(C.castSkill(run, 'strike').reason, 'mp');
  run.mp = 10;
  const hp = run.enemy.hp;
  assert.ok(C.castSkill(run, 'strike').ok);
  assert.equal(run.enemy.hp, hp - 24);
  assert.equal(C.castSkill(run, 'barrier').reason, 'used');
});

test('shop: offers 3 distinct, buy or rest, then next stage', () => {
  const run = C.newRun(4);
  run.enemy.hp = 1; run.mp = 10;
  C.castSkill(run, 'strike');
  assert.equal(run.phase, 'shop');
  assert.equal(new Set(run.offers).size, 3);
  assert.equal(run.gold, 8);
  const hp = run.hp;
  assert.equal(C.choose(run, run.offers[0]).reason, 'gold');
  assert.ok(C.choose(run, 'rest').ok);
  assert.equal(run.stage, 2);
  assert.equal(run.hp, Math.min(run.maxHp, hp + 30));
});

test('crown locks 2 tiles at 66% and again at 33%', () => {
  const run = C.newRun(5);
  C.startStage(run, 10);
  run.mp = 10; run.atk = 30; // strike 180
  C.castSkill(run, 'strike');
  assert.equal(run.locks.filter(x => x > 0).length, 2);
  run.skillUsed = false; run.mp = 10;
  C.castSkill(run, 'strike');
  assert.equal(run.locks.filter(x => x > 0).length, 4);
  assert.equal(C.readPath(run.board, run.locks, [run.locks.indexOf(2)]).reason, 'locked');
});

test('score formula', () => {
  assert.equal(C.score({ cleared: 4, hp: 50, gold: 20, bossKills: 0 }), 400 + 100 + 40);
  assert.equal(C.score({ cleared: 10, hp: 10, gold: 0, bossKills: 2 }), 1000 + 20 + 1000);
});

function findAnyPath(run) {
  // simple DFS for any 3-cell same-symbol path
  for (let i = 0; i < 36; i++) {
    const p = dfs(run, [i]);
    if (p) return p;
  }
  throw new Error('no path');
}
function dfs(run, path) {
  if (path.length === 3) return path;
  const last = path[path.length - 1];
  for (const d of [-6, 6, -1, 1]) {
    const j = last + d;
    if (j < 0 || j >= 36) continue;
    if ((d === 1 || d === -1) && Math.floor(j / 6) !== Math.floor(last / 6)) continue;
    if (path.includes(j) || run.board[j] !== run.board[path[0]]) continue;
    const r = dfs(run, path.concat(j));
    if (r) return r;
  }
  return null;
}
