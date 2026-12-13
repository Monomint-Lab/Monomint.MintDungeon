/* Mint Dungeon — v1.6.0 tests: skill tree and the daily rule. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

function battle(opts, stage) {
  const r = C.newRun(21, opts);
  if (stage) C.startStage(r, stage);
  r.mp = 10; r.skillUsed = false;
  return r;
}

test('skill tree: 3 nodes a skill, bought in order, costs 60/120/200', () => {
  assert.deepEqual(Object.keys(C.TREE), ['strike', 'barrier', 'cleanse']);
  Object.values(C.TREE).forEach(nodes => assert.equal(nodes.length, 3));
  assert.deepEqual([0, 1, 2, 3].map(C.treeCost), [60, 120, 200, Infinity]);
});

test('tier 2 makes a skill cost 1 MP less, never below 1', () => {
  const base = battle({});
  const r = battle({ tree: { strike: 2, barrier: 1, cleanse: 3 } });
  assert.equal(C.skillCost(r, 'strike'), C.skillCost(base, 'strike') - 1);
  assert.equal(C.skillCost(r, 'barrier'), C.skillCost(base, 'barrier'));
  assert.equal(C.skillCost(r, 'cleanse'), C.skillCost(base, 'cleanse') - 1);
  r.relics.push('focus');
  assert.equal(C.skillCost(r, 'strike'), C.skillCost(base, 'strike') - 2);
});

test('strike: tier 1 hits ATK×7, tier 3 ignores golem stance and beetle shell', () => {
  const a = battle({}), b = battle({ tree: { strike: 1 } });
  a.enemy.hp = a.enemy.maxHp = 999; b.enemy.hp = b.enemy.maxHp = 999;
  assert.equal(C.castSkill(a, 'strike').log.dmg, a.atk * 6);
  assert.equal(C.castSkill(b, 'strike').log.dmg, b.atk * 7);
  const g2 = battle({ tree: { strike: 2 } }), g3 = battle({ tree: { strike: 3 } });
  for (const r of [g2, g3]) { r.enemy.hp = r.enemy.maxHp = 999; r.enemy.guard = true; r.enemy.trait = 'shell'; }
  const half = Math.floor(g2.atk * 7 * 0.5) - 3;
  assert.equal(C.castSkill(g2, 'strike').log.dmg, half);
  assert.equal(C.castSkill(g3, 'strike').log.dmg, g3.atk * 7);
});

test('barrier: tier 1 +10 block, tier 3 heals 10% max HP', () => {
  const r = battle({ tree: { barrier: 3 } });
  r.hp = 50;
  const log = C.castSkill(r, 'barrier').log;
  assert.equal(log.block, 25 + r.def * 2 + 10);
  assert.equal(log.heal, Math.floor(r.maxHp * 0.1));
  const base = battle({});
  base.hp = 50;
  const lb = C.castSkill(base, 'barrier').log;
  assert.equal(lb.block, 25 + base.def * 2);
  assert.equal(lb.heal, 0);
});

test('cleanse: tier 1 heals 45%, tier 3 frees every locked tile', () => {
  const r = battle({ tree: { cleanse: 3 } });
  r.hp = 10; r.locks[0] = 2; r.locks[7] = 1;
  const log = C.castSkill(r, 'cleanse').log;
  assert.equal(log.heal, Math.floor(r.maxHp * 0.45));
  assert.equal(log.unlocked, 2);
  assert.equal(r.locks.filter(x => x > 0).length, 0);
  const base = battle({});
  base.hp = 10; base.locks[0] = 2;
  const lb = C.castSkill(base, 'cleanse').log;
  assert.equal(lb.heal, Math.floor(base.maxHp * 0.35));
  assert.equal(base.locks[0], 2);
});

test('the daily dungeon ignores the tree; levels are clamped to 0-3', () => {
  const d = C.newRun(5, { mode: 'daily', day: '2026-12-13', tree: { strike: 3 } });
  assert.deepEqual(d.tree, {});
  const n = C.newRun(5, { tree: { strike: 9, barrier: -2, nope: 3 } });
  assert.deepEqual(n.tree, { strike: 3 });
});

test('daily rule: one per date, same for everyone, all four show up', () => {
  assert.deepEqual(C.DAILY_RULES, ['glass', 'surge', 'bounty', 'iron']);
  assert.equal(C.dailyRule('2026-12-13'), C.dailyRule('2026-12-13'));
  const seen = new Set();
  for (let i = 1; i <= 60; i++) seen.add(C.dailyRule('2027-01-' + String(i).padStart(2, '0')));
  assert.equal(seen.size, 4);
  const d = C.newRun(C.dailySeed('2026-12-13'), { mode: 'daily', day: '2026-12-13' });
  assert.equal(d.rule, C.dailyRule('2026-12-13'));
  assert.equal(C.newRun(1, {}).rule, '', 'normal runs have no rule');
});

test('daily rule effects', () => {
  const day = '2026-12-13', seed = C.dailySeed(day);
  const none = C.newRun(seed, { mode: 'daily', day, rule: 'none' });
  const glass = C.newRun(seed, { mode: 'daily', day, rule: 'glass' });
  assert.equal(glass.maxHp, 70);
  assert.equal(glass.enemy.maxHp, Math.round(none.enemy.maxHp * 0.8));
  const surge = C.newRun(seed, { mode: 'daily', day, rule: 'surge' });
  assert.equal(surge.mp, C.MP_MAX);
  assert.equal(C.skillCost(surge, 'strike'), C.skillCost(none, 'strike') + 1);
  const bounty = C.newRun(seed, { mode: 'daily', day, rule: 'bounty' });
  assert.equal(bounty.goldPct, 50);
  const iron = C.newRun(seed, { mode: 'daily', day, rule: 'iron' });
  assert.equal(iron.enemy.maxHp, Math.round(none.enemy.maxHp * 1.25));
  assert.equal(iron.enemy.atk, Math.max(1, Math.round(none.enemy.atk * 0.8)));
  C.startStage(iron, 4);
  C.startStage(none, 4);
  assert.equal(iron.enemy.maxHp, Math.round(none.enemy.maxHp * 1.25), 'the rule holds on every stage');
});

test('a v1.5.0 run in the save gets the v1.6.0 fields', () => {
  const r = C.newRun(3, {});
  delete r.tree; delete r.rule;
  const u = C.upgradeRun(JSON.parse(JSON.stringify(r)));
  assert.deepEqual(u.tree, {});
  assert.equal(u.rule, '');
  assert.equal(C.skillCost(u, 'strike'), 6);
});
