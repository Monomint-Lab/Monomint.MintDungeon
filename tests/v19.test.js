/* Mint Dungeon — v1.9.0 tests: next goals on the result sheet. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('next goals: counts what the bank buys right now', () => {
  const g = C.nextGoals({ bank: 60 });
  // fresh save: six vault upgrades at 20G and three skill trees at 60G
  assert.deepEqual({ ...g[0] }, { kind: 'buy', n: 9, bank: 60 });
  assert.equal(C.nextGoals({ bank: 20 })[0].n, 6);
});

test('next goals: when nothing is buyable, names the cheapest gap', () => {
  const g = C.nextGoals({ bank: 5 });
  assert.equal(g[0].kind, 'save');
  assert.equal(g[0].gap, 15);
  assert.equal(g[0].id, 'atk');
  const meta = {}; C.META.forEach(id => { meta[id] = C.META_MAX; });
  const t = C.nextGoals({ bank: 10, meta });
  assert.deepEqual({ ...t[0] }, { kind: 'save', gap: 50, id: 'tree.strike', bank: 10 });
});

test('next goals: a maxed vault and trees leave no gold goal', () => {
  const meta = {}; C.META.forEach(id => { meta[id] = C.META_MAX; });
  const tree = { strike: 3, barrier: 3, cleanse: 3 };
  const g = C.nextGoals({ bank: 9999, meta, tree });
  assert.ok(!g.some(x => x.kind === 'buy' || x.kind === 'save'));
});

test('next goals: the closest unearned badge, earned ones skipped', () => {
  const g = C.nextGoals({ bank: 0, stats: { maxStroke: 7, maxHit: 10 } });
  const a = g.find(x => x.kind === 'ach');
  assert.deepEqual({ ...a }, { kind: 'ach', id: 'stroke8', have: 7, goal: 8 });
  const b = C.nextGoals({ bank: 0, stats: { maxStroke: 7 }, ach: { stroke8: '2026-12-14' } }).find(x => x.kind === 'ach');
  assert.notEqual(b.id, 'stroke8');
});

test('next goals: bad input is safe and gives at most two lines', () => {
  for (const o of [undefined, {}, { bank: -5 }, { bank: 'x' }, { bank: 1e9, meta: null, tree: null }]) {
    const g = C.nextGoals(o);
    assert.ok(Array.isArray(g) && g.length <= 2);
    g.forEach(x => assert.ok(['buy', 'save', 'ach'].includes(x.kind)));
  }
});
