/* Mint Dungeon — v2.0.0 tests: three heroes and the combo fever. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const seg = (sym, n) => ({ sym, cells: Array.from({ length: n }, (_, i) => i) });
const base = { atk: 4, def: 3, heal: 3 };

test('heroes: three ids, each with its own numbers', () => {
  assert.deepEqual(C.HERO_IDS, ['knight', 'rogue', 'sage']);
  assert.equal(C.heroOf({ hero: 'nobody' }), null);
  assert.equal(C.heroOf(null), null);
  assert.equal(C.heroOf({ hero: 'rogue' }).crit, 1.4);   // v2.0.1: was 1.5
});

test('a run with no hero keeps the v1.x rules', () => {
  const a = C.newRun(4242), b = C.newRun(4242, { hero: 'bad' });
  assert.equal(a.hero, ''); assert.equal(b.hero, '');
  assert.equal(a.maxHp, 100); assert.equal(a.combo, 0); assert.equal(a.fever, 0);
  assert.equal(C.skillCost(a, 'strike'), 6);
  assert.deepEqual(a.board, b.board);
});

test('knight: +10 HP, shields ×1.25, barrier +10', () => {
  const r = C.newRun(11, { hero: 'knight' });
  assert.equal(r.maxHp, 110); assert.equal(r.hp, 110);
  const k = { ...base, hero: 'knight' };
  assert.equal(C.effectOf([seg('b', 4)], k).block, Math.floor(3 * 4 * 1.15 * 1.25));
  r.mp = C.MP_MAX;
  const none = C.newRun(11); none.mp = C.MP_MAX;
  const lk = C.castSkill(r, 'barrier'), ln = C.castSkill(none, 'barrier');
  assert.equal(lk.log.block - ln.log.block, 10);
});

test('rogue: a sword run of 5+ crits ×1.4 (not in chains), strike costs 1 less', () => {
  const r = { ...base, hero: 'rogue' };
  const four = C.effectOf([seg('s', 4)], r), five = C.effectOf([seg('s', 5)], r);
  assert.equal(four.crit, 0); assert.equal(four.dmg, Math.floor(4 * 4 * 1.15));
  assert.equal(five.crit, 1); assert.equal(five.dmg, Math.floor(4 * 5 * 1.3 * 1.4));
  assert.equal(C.effectOf([seg('s', 6)], r, true).crit, 0, 'chains never crit');
  assert.equal(C.skillCost(C.newRun(3, { hero: 'rogue' }), 'strike'), 5);
});

test('sage: heals ×1.1, +1 MP each stage, cleanse costs 1 less', () => {
  const s = { ...base, hero: 'sage' };
  assert.equal(C.effectOf([seg('h', 4)], s).heal, Math.floor(3 * 4 * 1.15 * 1.1));
  const r = C.newRun(5, { hero: 'sage' }), n = C.newRun(5);
  assert.equal(r.mp - n.mp, 1);
  assert.equal(C.skillCost(r, 'cleanse'), 7);
});

test('fever: three strong turns light it, it lasts two turns at ×1.5', () => {
  const run = { combo: 0, fever: 0 };
  const log = () => ({});
  let l = log(); C.feverStep(run, l, true); assert.equal(run.combo, 1); assert.equal(l.combo, 1);
  l = log(); C.feverStep(run, l, true); assert.equal(run.combo, 2);
  l = log(); C.feverStep(run, l, true);
  assert.equal(l.feverStart, true); assert.equal(run.fever, C.FEVER_TURNS); assert.equal(run.combo, 0);
  assert.equal(C.effectOf([seg('s', 3)], { ...base, fever: 1 }).dmg, Math.floor(4 * 3 * 1.5));
  assert.equal(C.effectOf([seg('b', 3)], { ...base, fever: 1 }).block, 9, 'only swords are boosted');
  l = log(); C.feverStep(run, l, false); assert.equal(l.fever, true); assert.equal(run.fever, 1);
  l = log(); C.feverStep(run, l, false); assert.equal(l.feverEnd, true); assert.equal(run.fever, 0);
});

test('fever: a weak turn resets the combo', () => {
  const run = { combo: 2, fever: 0 };
  const l = {}; C.feverStep(run, l, false);
  assert.equal(run.combo, 0); assert.equal(l.combo, 0); assert.ok(!l.feverStart);
});

test('a real stroke moves the combo: 5+ tiles or a chain counts as strong', () => {
  const run = C.newRun(2024);
  const path = C.hintPath(run);
  const res = C.playerMove(run, path);
  assert.ok(res.ok);
  const strong = path.length >= C.STRONG_STROKE || res.log.chains > 0;
  assert.equal(run.combo, strong ? 1 : 0);
  assert.equal(res.log.combo, run.combo);
});

test('older saves gain hero, combo and fever; bad values are clamped', () => {
  const r = C.newRun(8, { hero: 'sage' });
  const old = JSON.parse(JSON.stringify(r));
  delete old.hero; delete old.combo; delete old.fever;
  const up = C.upgradeRun(old);
  assert.equal(up.hero, ''); assert.equal(up.combo, 0); assert.equal(up.fever, 0);
  const odd = JSON.parse(JSON.stringify(r)); odd.combo = 99; odd.fever = -3; odd.hero = 'dragon';
  const u2 = C.upgradeRun(odd);
  assert.equal(u2.combo, C.FEVER_AT - 1); assert.equal(u2.fever, 0); assert.equal(u2.hero, '');
  assert.equal(C.upgradeRun(JSON.parse(JSON.stringify(r))).hero, 'sage');
});

test('the result names the hero', () => {
  const run = C.newRun(77, { hero: 'knight' });
  run.hp = 1; run.enemy.atk = 999;
  let guard = 0;
  while (run.phase === 'battle' && guard++ < 50) { const p = C.hintPath(run); if (!p) break; C.playerMove(run, p); }
  assert.ok(run.result); assert.equal(run.result.hero, 'knight');
});
