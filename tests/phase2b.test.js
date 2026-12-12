/* Mint Dungeon — Phase 2b rule tests (stages 11-20, new enemies, difficulty). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('a normal run now has 20 stages, bosses at 5, 10, 15, 20; daily stays at 5', () => {
  const r = C.newRun(3);
  assert.equal(r.lastStage, 20);
  assert.deepEqual(C.BOSS_STAGES, [5, 10, 15, 20]);
  assert.equal(C.newRun(3, { mode: 'daily', day: '2026-12-13' }).lastStage, 5);
  for (let s = 1; s <= 20; s++) assert.equal(C.enemyFor(s).boss, C.BOSS_STAGES.includes(s), 'stage ' + s);
});

test('stages 11-20: six elites return and four new enemies appear', () => {
  const ids = [];
  for (let s = 11; s <= 20; s++) ids.push((C.enemyFor(s).elite ? '+' : '') + C.enemyFor(s).id);
  assert.deepEqual(ids, ['+bat', 'wisp', '+golem', 'thorn', 'hydra', '+vine', '+shade', '+beetle', '+ember', 'monarch']);
  assert.equal(C.ENEMIES.length - 1, 17, '14 + the three v1.5.0 bosses');
  assert.deepEqual(['wisp', 'thorn', 'hydra', 'monarch'].map(C.firstStage), [12, 14, 15, 20]);
  for (let s = 1; s <= 10; s++) assert.equal(C.enemyFor(s).elite, false);
});

test('stages 1-10 keep the v1.0 numbers; HP and ATK keep rising to 20', () => {
  assert.deepEqual([1, 4, 10].map(s => C.enemyFor(s).maxHp), [32, 67, Math.round(Math.round(32 * 1.28 ** 9) * 1.25)]);
  let lastHp = 0, lastAtk = 0;
  for (let s = 11; s <= 19; s++) {
    if (C.BOSS_STAGES.includes(s)) continue;
    const e = C.enemyFor(s);
    assert.ok(e.maxHp > lastHp && e.atk >= lastAtk, 'stage ' + s);
    lastHp = e.maxHp; lastAtk = e.atk;
  }
});

test('difficulty scales enemy HP, gold and score; daily ignores it', () => {
  const n = C.enemyFor(7, 'normal').maxHp;
  assert.equal(C.enemyFor(7, 'easy').maxHp, Math.round(n * 0.75));
  assert.equal(C.enemyFor(7, 'hard').maxHp, Math.round(n * 1.3));
  assert.equal(C.newRun(5, { diff: 'hard' }).diff, 'hard');
  assert.equal(C.newRun(5, { diff: 'nope' }).diff, 'normal');
  assert.equal(C.newRun(5, { diff: 'hard', mode: 'daily', day: 'x' }).diff, 'normal');

  const easy = C.newRun(4, { diff: 'easy' });
  easy.enemy.hp = 1; easy.mp = 10; easy.coins = 4;
  C.castSkill(easy, 'strike');
  assert.equal(easy.gold, Math.floor((8 + 4) * 0.75));

  const a = C.newRun(9), b = C.newRun(9, { diff: 'hard' });
  for (const r of [a, b]) { r.cleared = 3; r.gold = 40; r.hp = 50; r.bossKills = 0; }
  assert.equal(C.score(b), Math.round(C.score(a) * 1.5));
});

test('wisp heals by the HP damage it deals, never past max', () => {
  const r = C.newRun(21);
  C.startStage(r, 12);
  r.enemy.hp = r.enemy.maxHp - 3; r.block = 0;
  const before = r.hp;
  const mv = firstMove(r);
  C.playerMove(r, mv);
  if (r.phase === 'battle') {
    assert.ok(r.hp < before);
    assert.ok(r.enemy.hp <= r.enemy.maxHp);
  }
  const w = C.newRun(21);
  C.startStage(w, 12);
  w.enemy.hp = 10; w.block = 1000;
  const hp0 = w.enemy.hp;
  C.playerMove(w, firstMove(w, 'b'));
  if (w.phase === 'battle') assert.ok(w.enemy.hp <= hp0, 'fully blocked hits heal nothing');
});

test('thornback reflects 20% (max 8) of a surviving stroke, ignoring block', () => {
  const r = C.newRun(5);
  C.startStage(r, 14);
  r.mp = 10; r.atk = 5; r.block = 50; r.hp = 80;
  r.enemy.hp = 9999; r.enemy.maxHp = 9999;
  const res = C.castSkill(r, 'strike');            // 30 damage, shell-free → 6 back
  assert.equal(res.log.dmg, 30);
  assert.equal(res.log.reflect, 6);
  assert.equal(r.hp, 74);
  const k = C.newRun(5);
  C.startStage(k, 14);
  k.mp = 10; k.atk = 30; k.hp = 80;
  k.enemy.hp = 9999; k.enemy.maxHp = 9999;
  assert.equal(C.castSkill(k, 'strike').log.reflect, 8);
  const d = C.newRun(5);
  C.startStage(d, 14);
  d.mp = 10; d.atk = 30; d.hp = 3; d.enemy.hp = 9999; d.enemy.maxHp = 9999;
  const out = C.castSkill(d, 'strike');
  assert.equal(d.phase, 'over'); assert.equal(out.log.dead, true);
  const kill = C.newRun(5);
  C.startStage(kill, 14);
  kill.mp = 10; kill.atk = 30; kill.hp = 3; kill.enemy.hp = 5;
  assert.equal(C.castSkill(kill, 'strike').log.reflect, 0, 'no thorns once it is dead');
});

test('hydra regenerates 2% a turn and grows ATK +4 once below half', () => {
  const r = C.newRun(8);
  C.startStage(r, 15);
  const e = r.enemy, atk0 = C.intent(r).dmg;
  r.mp = 10; r.atk = Math.ceil(e.maxHp * 0.55 / 6);
  C.castSkill(r, 'strike');
  assert.ok(e.grown);
  assert.equal(C.intent(r).dmg - atk0, 4);
  const t = C.newRun(8);
  C.startStage(t, 15);
  t.enemy.hp = 100; t.block = 9999; t.atk = 0;
  const log = C.playerMove(t, firstMove(t, 'b')).log;
  assert.equal(log.enemy.regen, Math.floor(t.enemy.maxHp * 0.02));
});

test('mint monarch smashes every 3rd turn and locks tiles at 66% and 33%', () => {
  const r = C.newRun(13);
  C.startStage(r, 20);
  assert.equal(r.enemy.boss, true);
  r.enemy.turn = 3;
  assert.equal(C.intent(r).kind, 'smash');
  r.enemy.turn = 1;
  r.mp = 10; r.atk = Math.ceil(r.enemy.maxHp * 0.4 / 6);
  const log = C.castSkill(r, 'strike').log;
  assert.equal(log.locked.length, 2);
  assert.ok(C.hasMove(r.board, r.locks));
});

test('a v2 run upgrades to v3: normal runs reach stage 20, daily stays at 5', () => {
  const r = C.newRun(30);
  const old = JSON.parse(JSON.stringify(r));
  old.v = 2; old.lastStage = 10; delete old.diff; delete old.enemy.elite; delete old.enemy.grown;
  const up = C.upgradeRun(old);
  assert.equal(up.v, 3); assert.equal(up.lastStage, 20); assert.equal(up.diff, 'normal');
  const d = JSON.parse(JSON.stringify(C.newRun(30, { mode: 'daily', day: 'x' })));
  d.v = 2; delete d.diff;
  assert.equal(C.upgradeRun(d).lastStage, 5);
});

test('relics are offered after stages 3, 6, 9, 13 and 17', () => {
  assert.deepEqual(C.RELIC_STAGES, [3, 6, 9, 13, 17]);
  const r = C.newRun(2);
  C.startStage(r, 13);
  r.enemy.hp = 1; r.mp = 10;
  C.castSkill(r, 'strike');
  assert.equal(r.phase, 'relic');
});

test('a boss kill heals 50% of max HP, except on the final stage', () => {
  const r = C.newRun(6);
  C.startStage(r, 15);
  r.hp = 10; r.enemy.hp = 1; r.mp = 10;
  const log = C.castSkill(r, 'strike').log;
  assert.equal(log.bossHeal, 50); assert.equal(r.hp, 60);
  const d = C.newRun(6, { mode: 'daily', day: 'x' });
  C.startStage(d, 5);
  d.hp = 10; d.enemy.hp = 1; d.mp = 10;
  C.castSkill(d, 'strike');
  assert.equal(d.hp, 10, 'daily stage 5 is its last');
});

test('clearing stage 20 wins the run', () => {
  const r = C.newRun(6);
  C.startStage(r, 20);
  r.enemy.hp = 1; r.mp = 10; r.hp = 10;
  C.castSkill(r, 'strike');
  assert.equal(r.hp, 10);
  assert.equal(r.phase, 'over'); assert.equal(r.result.won, true); assert.equal(r.result.diff, 'normal');
});

/* the first legal 3-stroke, preferring one symbol */
function firstMove(run, want) {
  const order = want ? [want, 'h', 'm', 'c', 's'] : ['b', 'h', 'm', 'c', 's'];
  for (const sym of order) {
    for (let i = 0; i < 36; i++) {
      if (run.board[i] !== sym) continue;
      const p = dfs(run, [i]);
      if (p) return p;
    }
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
    if (path.includes(j) || run.locks[j] > 0 || run.board[j] !== run.board[path[0]]) continue;
    const r = dfs(run, path.concat(j));
    if (r) return r;
  }
  return null;
}
