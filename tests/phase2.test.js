/* Mint Dungeon — Phase 2 rule tests (permanent upgrades, relics, daily). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const seg = (sym, n) => ({ sym, cells: Array.from({ length: n }, (_, i) => i) });
const withRelic = (id, base) => Object.assign({ atk: 4, def: 3, heal: 3, relics: [id] }, base || {});

test('permanent upgrade prices follow round(20 × 1.35^lv), 10 levels', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(C.metaCost), [20, 27, 36, 49, 298]);
  assert.equal(C.metaCost(10), Infinity);
  assert.deepEqual(C.META, ['atk', 'def', 'hp', 'heal', 'mp', 'gold']);
});

test('permanent upgrades shape a new normal run, never a daily run', () => {
  const meta = { atk: 4, def: 3, hp: 2, heal: 6, mp: 3, gold: 5 };
  const r = C.newRun(11, { meta });
  assert.deepEqual([r.atk, r.def, r.maxHp, r.hp, r.heal, r.mp, r.goldPct], [6, 4, 110, 110, 5, 3, 50]);
  const d = C.newRun(11, { meta, mode: 'daily', day: '2026-12-13', rule: 'none' });   // v1.6.0: no daily rule
  assert.deepEqual([d.atk, d.def, d.maxHp, d.heal, d.mp, d.goldPct], [4, 3, 100, 3, 0, 0]);
  assert.equal(d.lastStage, 5);
});

test('gold bonus raises the clear payout and the banked total', () => {
  const r = C.newRun(4, { meta: { gold: 5 } });   // +50%
  r.enemy.hp = 1; r.mp = 10; r.coins = 4;
  C.castSkill(r, 'strike');
  assert.equal(r.gold, Math.floor((8 + 4) * 1.5));
  assert.equal(r.earned, r.gold);
});

test('daily dungeon: same date → same boards; ends as a win after stage 5', () => {
  const day = '2026-12-13';
  const a = C.newRun(C.dailySeed(day), { mode: 'daily', day });
  const b = C.newRun(C.dailySeed(day), { mode: 'daily', day });
  const c = C.newRun(C.dailySeed('2026-12-14'), { mode: 'daily', day: '2026-12-14' });
  assert.deepEqual(a.board, b.board);
  assert.notDeepEqual(a.board, c.board);
  C.startStage(a, 5);
  a.enemy.hp = 1; a.mp = 10;
  C.castSkill(a, 'strike');
  assert.equal(a.phase, 'over');
  assert.equal(a.result.won, true);
  assert.equal(a.result.mode, 'daily');
});

test('relic offers come after stages 3, 6, 9 and lead to the shop', () => {
  const r = C.newRun(21);
  C.startStage(r, 3);
  r.enemy.hp = 1; r.mp = 10;
  C.castSkill(r, 'strike');
  assert.equal(r.phase, 'relic');
  assert.equal(new Set(r.relicOffers).size, 3);
  assert.equal(C.pickRelic(r, 'nope').reason, 'offer');
  const id = r.relicOffers[0];
  assert.ok(C.pickRelic(r, id).ok);
  assert.equal(r.phase, 'shop');
  assert.deepEqual(r.relics, [id]);
  // stage 4 clear: no relic
  C.choose(r, 'rest');
  r.enemy.hp = 1; r.mp = 10; r.skillUsed = false;
  C.castSkill(r, 'strike');
  assert.equal(r.phase, 'shop');
});

test('relic offers never repeat an owned relic', () => {
  const r = C.newRun(5);
  r.relics = C.RELICS.slice(0, 10);
  C.startStage(r, 6);
  r.enemy.hp = 1; r.mp = 10;
  C.castSkill(r, 'strike');
  assert.deepEqual(r.relicOffers.slice().sort(), C.RELICS.slice(10).sort());
});

test('relic effects on a stroke: echo, edge, purse', () => {
  assert.equal(C.effectOf([seg('s', 4)], withRelic('echo'), true).dmg, 12, 'chains at 75%');
  assert.equal(C.effectOf([seg('m', 4)], withRelic('echo'), true).mp, 3);
  assert.equal(C.effectOf([seg('s', 5)], withRelic('edge')).dmg, 26 + 5);
  assert.equal(C.effectOf([seg('s', 4)], withRelic('edge')).dmg, 18, 'edge needs 5+');
  assert.equal(C.effectOf([seg('c', 3)], withRelic('purse')).coins, 6);
});

test('relic purse costs 1 HEAL when taken', () => {
  const r = C.newRun(8);
  r.phase = 'relic'; r.relicOffers = ['purse', 'moss', 'vial'];
  C.pickRelic(r, 'purse');
  assert.equal(r.heal, 2);
});

test('relic opener doubles only the first stroke of a stage', () => {
  const r = C.newRun(31); r.relics = ['opener'];
  const p = findAnyPath(r);
  const plain = C.newRun(31);
  assert.equal(C.preview(r, p).dmg, C.preview(plain, p).dmg * 2);
  r.stageTurns = 1;
  assert.equal(C.preview(r, p).dmg, C.preview(plain, p).dmg);
});

test('relics focus, haggle, vial, herald', () => {
  const r = C.newRun(41); r.relics = ['focus', 'haggle', 'vial', 'herald'];
  assert.equal(C.skillCost(r, 'strike'), 5);
  assert.equal(C.skillCost(r, 'cleanse'), 7);
  assert.equal(C.upgradeCost('atk', r), 25);
  r.mp = 5; assert.ok(C.castSkill(r, 'strike').ok);
  r.phase = 'shop'; r.offers = ['atk', 'def', 'hp']; r.hp = 40;
  C.choose(r, 'rest');
  assert.equal(r.hp, 40 + 45);
  r.mp = 0; C.startStage(r, 5);
  assert.equal(r.mp, 5, 'boss stage starts with MP +5');
});

test('relics moss, spring, salve, spill on the enemy turn', () => {
  const r = C.newRun(51); r.relics = ['moss', 'spring', 'salve'];
  r.enemy = C.enemyFor(4); // vine: poison
  r.block = 20; r.mp = 0;
  // run an enemy turn through a real stroke
  const p = findAnyPath(r);
  const res = C.playerMove(r, p);
  assert.ok(res.ok);
  if (res.log.enemy) {
    assert.ok(r.block <= 5, 'carried block is capped at 5');
    assert.ok(r.mp >= 1, 'spring adds MP');
    if (r.poison.turns || res.log.enemy.status === 'poison') assert.equal(r.poison.dmg, 1);
  }
  const s = C.newRun(61); s.relics = ['spill']; s.hp = s.maxHp;
  s.board = s.board.map(() => 'c');
  [0, 1, 2].forEach(i => { s.board[i] = 'h'; });
  const out = C.playerMove(s, [0, 1, 2]);
  assert.ok(out.ok);
  assert.equal(out.log.heal, 0, 'already at full HP');
  assert.ok(out.log.block >= 9, 'the heal of 9 (plus any chain heal) turns into block');
});

test('a Phase 1 save upgrades to v3 and keeps playing', () => {
  const r = C.newRun(71);
  const old = JSON.parse(JSON.stringify(r));
  old.v = 1; delete old.mode; delete old.lastStage; delete old.relics; delete old.goldPct; delete old.earned;
  old.gold = 12;
  const up = C.upgradeRun(old);
  assert.equal(up.v, 3); assert.equal(up.lastStage, 20); assert.equal(up.diff, 'normal'); assert.deepEqual(up.relics, []); assert.equal(up.earned, 12);
  assert.ok(C.playerMove(up, findAnyPath(up)).ok);
  assert.equal(C.upgradeRun({ v: 9 }), null);
});

function findAnyPath(run) {
  for (let i = 0; i < 36; i++) { const p = dfs(run, [i]); if (p) return p; }
  throw new Error('no path');
}
function dfs(run, path) {
  if (path.length === 3) return path;
  const last = path[path.length - 1];
  for (const d of [-6, 6, -1, 1]) {
    const j = last + d;
    if (j < 0 || j >= 36) continue;
    if ((d === 1 || d === -1) && Math.floor(j / 6) !== Math.floor(last / 6)) continue;
    if (path.includes(j) || run.locks[j] > 0 || run.board[j] !== run.board[path[0]]) continue;
    const r = dfs(run, path.concat(j));
    if (r) return r;
  }
  return null;
}

test('a lock phase fired by a skill always leaves a legal stroke (v1.0.0 bug)', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const run = C.newRun(seed);
    C.startStage(run, 10);
    run.mp = 10; run.atk = 30;
    C.castSkill(run, 'strike');
    assert.ok(C.hasMove(run.board, run.locks), 'seed ' + seed);
  }
});
