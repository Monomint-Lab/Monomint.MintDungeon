/* Mint Dungeon — v1.5.0 tests: three new boss fights and 20 achievements. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

function bossRun(stage, seed) {
  const r = C.newRun(seed || 11, { bosses: 'new' });
  C.startStage(r, stage);
  return r;
}
/* any legal stroke of one symbol (3 tiles), or null */
function strokeOf(run, sym) {
  const p = C.hintPath(run, sym);
  return p && p.length >= 3 ? p : null;
}

test('each boss stage 5/10/15 can bring the old or the new boss; stage 20 is always the monarch', () => {
  assert.deepEqual(C.ALT_BOSS, { 5: 'mire', 10: 'storm', 15: 'twin' });
  assert.equal(C.ENEMIES.length - 1, 17);
  assert.deepEqual(['mire', 'storm', 'twin'].map(C.firstStage), [5, 10, 15]);
  const seen = { 5: new Set(), 10: new Set(), 15: new Set(), 20: new Set() };
  for (let seed = 1; seed <= 200; seed++) {
    const r = C.newRun(seed);
    for (const s of [5, 10, 15, 20]) { C.startStage(r, s); seen[s].add(r.enemy.id); assert.ok(r.enemy.boss); }
  }
  assert.deepEqual([...seen[5]].sort(), ['keeper', 'mire']);
  assert.deepEqual([...seen[10]].sort(), ['crown', 'storm']);
  assert.deepEqual([...seen[15]].sort(), ['hydra', 'twin']);
  assert.deepEqual([...seen[20]], ['monarch']);
  // the same seed meets the same bosses (repeatable runs, same daily for everyone)
  const a = C.newRun(77), b = C.newRun(77);
  C.startStage(a, 10); C.startStage(b, 10);
  assert.equal(a.enemy.id, b.enemy.id);
  // forcing works both ways
  const o = C.newRun(5, { bosses: 'old' }); C.startStage(o, 5); assert.equal(o.enemy.id, 'keeper');
  const n = C.newRun(5, { bosses: 'new' }); C.startStage(n, 5); assert.equal(n.enemy.id, 'mire');
});

test('mire mother: lays 2 eggs every 3rd turn (2nd at half HP); each egg adds 2 to its hit', () => {
  const r = bossRun(5);
  r.hp = r.maxHp = 9999; r.enemy.hp = r.enemy.maxHp = 5000;
  const base = C.intent(r).dmg;
  let laid = 0;
  for (let k = 0; k < 3 && r.phase === 'battle'; k++) {
    const willLay = C.intent(r).layEggs;
    const res = C.playerMove(r, C.hintPath(r));
    assert.ok(res.ok);
    if (willLay) { assert.equal(res.log.eggs.length, 2); laid++; } else assert.equal(res.log.eggs.length, 0);
  }
  assert.equal(laid, 1, 'turn 3 lays');
  const eggs = r.locks.filter(x => x > 0).length;
  assert.equal(eggs, 2);
  assert.equal(C.intent(r).eggs, 2);
  assert.ok(C.intent(r).dmg >= base + 4, 'two eggs → +4');
  // half HP → phase 2, logged once, then eggs every 2nd turn
  r.mp = 10; r.atk = 450; r.skillUsed = false;
  const s = C.castSkill(r, 'strike');
  assert.equal(r.enemy.p2, true);
  assert.equal(s.log.phase2, true);
  assert.equal(C.intent(r).layEggs, r.enemy.turn % 2 === 0);
});

test('storm priest: a telegraphed ×2 bolt every 4th turn that a big enough turn breaks', () => {
  const r = bossRun(10);
  r.hp = r.maxHp = 9999; r.block = 0;
  const e = r.enemy;
  assert.equal(C.intent(r).boltIn, 3);
  e.turn = 4;
  const it = C.intent(r);
  assert.equal(it.kind, 'bolt');
  assert.equal(it.dmg, Math.round(e.atk * 2.0 + Math.floor(3 / 4) * 2.0));
  assert.equal(it.breakAt, Math.ceil(e.maxHp * C.BOLT_BREAK));
  // no damage → the bolt lands
  const hold = JSON.parse(JSON.stringify(r));
  hold.atk = 0;
  const res = C.playerMove(hold, C.hintPath(hold));
  assert.equal(res.log.enemy.kind, 'bolt');
  assert.equal(res.log.enemy.interrupted, undefined);
  // a strike that deals at least breakAt → a weak zap instead
  r.mp = 10; r.atk = Math.ceil(it.breakAt / 6) + 1;
  C.castSkill(r, 'strike');
  assert.ok(e.dealt >= it.breakAt);
  assert.equal(C.intent(r).breakAt, 0 + Math.max(1, Math.ceil(e.maxHp * C.BOLT_BREAK) - e.dealt), 'the bar shows what is left');
  const res2 = C.playerMove(r, C.hintPath(r));
  assert.equal(res2.log.enemy.kind, 'fizzle');
  assert.equal(res2.log.enemy.interrupted, true);
  assert.ok(res2.log.enemy.raw < it.dmg / 3);
  assert.equal(e.dealt, 0, 'the count starts again after its turn');
  // preview tells you when a stroke would break it
  const p = bossRun(10); p.enemy.turn = 4; p.atk = 999;
  assert.equal(C.preview(p, strokeOf(p, 's')).breaks, true);
  p.atk = 0;
  const g = C.preview(p, strokeOf(p, 's'));
  assert.ok(!g.breaks);
  // below half HP the bolt comes every 3rd turn
  const q = bossRun(10); q.enemy.p2 = true; q.enemy.turn = 6;
  assert.equal(C.intent(q).kind, 'bolt');
});

test('twin wardens: 65% HP, the red warden rises once at 50% with ATK +2 and a ×1.5 every 2nd turn', () => {
  const ref = C.newRun(3, { bosses: 'old' }); C.startStage(ref, 15);
  const r = bossRun(15, 3);
  const e = r.enemy;
  assert.equal(e.maxHp, Math.round(ref.enemy.maxHp * 0.65));
  const atk1 = C.intent(r).dmg;
  r.mp = 10; r.atk = 9999;
  const s = C.castSkill(r, 'strike');
  assert.equal(r.phase, 'battle', 'the first fall is not a win');
  assert.equal(s.log.phase2, true);
  assert.equal(e.p2, true);
  assert.equal(e.hp, Math.round(e.maxHp * 0.5));
  assert.ok(!s.log.cleared);
  e.turn = 1; assert.equal(C.intent(r).dmg, atk1 + 2);
  e.turn = 2; assert.equal(C.intent(r).kind, 'double');
  // the second fall wins the stage
  r.skillUsed = false; r.mp = 10;
  const k = C.castSkill(r, 'strike');
  assert.equal(k.log.cleared, true);
  assert.equal(k.log.bossKill, 'twin');
});

test('a boss beaten without losing HP in its stage is flagged flawless', () => {
  const r = bossRun(5);
  r.mp = 10; r.atk = 9999;
  const k = C.castSkill(r, 'strike');
  assert.equal(k.log.bossKill, 'mire');
  assert.equal(k.log.flawless, true);
  const h = bossRun(5);
  h.stageHurt = 3; h.mp = 10; h.atk = 9999;
  assert.equal(C.castSkill(h, 'strike').log.flawless, false);
  // stageHurt counts hits that get through
  const t = bossRun(5); t.block = 0; t.hp = 500; t.maxHp = 500;
  t.enemy.hp = t.enemy.maxHp = 9999;
  C.playerMove(t, C.hintPath(t));
  assert.ok(t.stageHurt > 0);
});

test('old saves keep playing: a v1.4 enemy object has no v1.5 fields', () => {
  const r = C.newRun(9, { bosses: 'new' });
  C.startStage(r, 10);
  delete r.enemy.dealt; delete r.enemy.p2; delete r.stageHurt;
  r.enemy.turn = 4;
  assert.ok(C.intent(r).breakAt > 0);
  const res = C.playerMove(r, C.hintPath(r));
  assert.ok(res.ok);
});

test('20 achievements with unique ids, each read from one stats field', () => {
  assert.equal(C.ACHIEVEMENTS.length, 20);
  const ids = C.ACHIEVEMENTS.map(a => a.id);
  assert.equal(new Set(ids).size, 20);
  for (const a of C.ACHIEVEMENTS) {
    assert.ok(a.goal >= 1 && typeof a.stat === 'string', a.id);
    assert.equal(C.achievementProgress(a, {}), 0);
    assert.equal(C.achievementProgress(a, { [a.stat]: a.goal * 5 }), a.goal, 'progress caps at the goal');
  }
  assert.deepEqual(C.achievementsFor({}), []);
  assert.deepEqual(C.achievementsFor({ kills: 1, maxStroke: 9 }), ['first', 'stroke8']);
  assert.deepEqual(C.achievementsFor({ maxStroke: 12, codex: 17 }), ['stroke8', 'stroke12', 'codex9', 'codexAll']);
  // the codex badge needs every kind there is
  assert.equal(C.ACHIEVEMENTS.find(a => a.id === 'codexAll').goal, C.ENEMIES.length - 1);
  assert.equal(C.ACHIEVEMENTS.find(a => a.id === 'maxed').goal, C.META_MAX);
  const all = Object.fromEntries(C.ACHIEVEMENTS.map(a => [a.stat, 1e6]));
  assert.equal(C.achievementsFor(all).length, 20);
  // junk in a save never throws or unlocks
  assert.deepEqual(C.achievementsFor({ kills: 'x', wins: NaN, maxHit: -5 }), []);
});

test('balance: with the bot, the new bosses stay close to the ones they replace', () => {
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  function deaths(lv, bosses, stage) {
    const out = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'sim.js'), '200', '1', String(lv), 'normal', 'normal', bosses]).stdout.toString();
    const rows = {};
    for (const m of out.matchAll(/^\s+(\d+):\s+(\d+)/gm)) rows[+m[1]] = +m[2];
    const reached = Object.entries(rows).filter(([s]) => +s >= stage).reduce((a, [, n]) => a + n, 0);
    return reached ? (rows[stage] || 0) / reached : 0;
  }
  // stage 5 at Lv 0, stage 10 at Lv 10: share of runs that reach the boss and die there
  for (const [lv, stage] of [[0, 5], [10, 10]]) {
    const o = deaths(lv, 'old', stage), n = deaths(lv, 'new', stage);
    assert.ok(Math.abs(o - n) <= 0.12, `stage ${stage} Lv ${lv}: old ${o.toFixed(2)} vs new ${n.toFixed(2)}`);
  }
});
