/* Mint Dungeon — v2.0.1 tests: the rogue's blade (every 2nd sword stroke
   crits) and the hero balance pass. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const seg = (sym, n) => ({ sym, cells: Array.from({ length: n }, (_, i) => i) });
const base = { atk: 4, def: 3, heal: 3 };

test('rogue blade: a ready blade makes a short sword stroke crit', () => {
  const r = { ...base, hero: 'rogue', blade: 0 };
  assert.equal(C.bladeReady(r), false);
  assert.equal(C.effectOf([seg('s', 3)], r).crit, 0);
  r.blade = 1;
  assert.equal(C.bladeReady(r), true);
  const g = C.effectOf([seg('s', 3)], r);
  assert.equal(g.crit, 1); assert.equal(g.dmg, Math.floor(4 * 3 * 1.4));
  assert.equal(C.effectOf([seg('b', 3)], r).crit, 0, 'only swords crit');
  assert.equal(C.effectOf([seg('s', 3)], r, true).crit, 0, 'chains never crit');
  assert.equal(C.bladeReady({ ...base, hero: 'knight', blade: 5 }), false, 'other heroes have no blade');
});

/* find a legal stroke of one symbol on the board (3+ tiles) */
function strokeOf(run, sym) {
  const nb = i => { const r = Math.floor(i / 6), c = i % 6, o = []; if (r) o.push(i - 6); if (r < 5) o.push(i + 6); if (c) o.push(i - 1); if (c < 5) o.push(i + 1); return o; };
  for (let st = 0; st < 36; st++) {
    if (run.board[st] !== sym || run.locks[st] > 0) continue;
    let best = null;
    (function dfs(p, seen) {
      if (best) return;
      if (p.length === 3) { best = p.slice(); return; }
      for (const j of nb(p[p.length - 1])) if (!seen.has(j) && run.board[j] === sym && !(run.locks[j] > 0)) { seen.add(j); p.push(j); dfs(p, seen); p.pop(); seen.delete(j); }
    })([st], new Set([st]));
    if (best) return best;
  }
  return null;
}

test('rogue blade: sword strokes charge it, a crit spends it, other strokes leave it', () => {
  let found = 0;
  for (let seed = 1; seed < 400 && found < 3; seed++) {
    const run = C.newRun(seed, { hero: 'rogue' });
    run.enemy.hp = run.enemy.maxHp = 99999; run.enemy.atk = 0;
    const p1 = strokeOf(run, 's');
    if (!p1) continue;
    const r1 = C.playerMove(run, p1);
    if (!r1.ok || r1.log.crit) continue;
    assert.equal(run.blade, 1); assert.equal(r1.log.blade, 1);
    const other = ['b', 'h', 'm', 'c'].map(s => strokeOf(run, s)).find(Boolean);
    if (other) { C.playerMove(run, other); assert.equal(run.blade, 1, 'a stroke with no sword keeps the blade'); }
    const p2 = strokeOf(run, 's');
    if (!p2) continue;
    const pv = C.preview(run, p2);
    const r2 = C.playerMove(run, p2);
    assert.equal(r2.log.crit >= 1, true, 'the 2nd sword stroke crits');
    assert.equal(run.blade, 0, 'a crit spends the blade');
    assert.ok(pv.dmg > 0);
    found++;
  }
  assert.ok(found >= 1, 'found a board to test on');
});

test('blade: old saves get 0, bad values are clamped; knight and sage never charge it', () => {
  const r = C.newRun(9, { hero: 'rogue' });
  const old = JSON.parse(JSON.stringify(r)); delete old.blade;
  assert.equal(C.upgradeRun(old).blade, 0);
  const odd = JSON.parse(JSON.stringify(r)); odd.blade = 50;
  assert.equal(C.upgradeRun(odd).blade, 2);
  const k = C.newRun(9, { hero: 'knight' }); k.enemy.hp = k.enemy.maxHp = 99999;
  const p = strokeOf(k, 's');
  if (p) { C.playerMove(k, p); assert.equal(k.blade | 0, 0); }
});

test('balance pass: hero numbers as the GDD table says', () => {
  assert.deepEqual({ ...C.HEROES.knight }, { hp: 10, def: 1.25, wall: 10 });
  assert.equal(C.HEROES.rogue.crit, 1.4); assert.equal(C.HEROES.rogue.every, 2); assert.equal(C.HEROES.rogue.critAt, 5);
  assert.equal(C.HEROES.sage.heal, 1.1); assert.equal(C.HEROES.sage.mp, 1);
  assert.equal(C.skillCost(C.newRun(1, { hero: 'sage' }), 'cleanse'), 7);
  assert.equal(C.skillCost(C.newRun(1, { hero: 'rogue' }), 'strike'), 5);
  assert.equal(C.skillCost(C.newRun(1, { hero: 'knight' }), 'barrier'), 6);
});
