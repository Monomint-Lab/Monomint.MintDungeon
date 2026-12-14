/* Mint Dungeon — v1.7.0 tests: seed codes. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('seed code: 8 characters as XXXX-XXXX, round trips every 32-bit seed', () => {
  for (const s of [1, 7, 123456789, 2147483648, 4294967295]) {
    const code = C.seedCode(s);
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    assert.deepEqual(C.parseCode(code), { kind: 'seed', seed: s });
  }
  assert.equal(C.seedCode(0), '');
});

test('daily code: carries the date, the same for everyone on that day', () => {
  for (const day of ['2020-01-01', '2026-12-13', '2028-02-29']) {
    const code = C.seedCode(0, day);
    assert.deepEqual(C.parseCode(code), { kind: 'daily', day });
    assert.equal(C.runCode(C.newRun(C.dailySeed(day), { mode: 'daily', day })), code);
  }
  assert.equal(C.seedCode(0, '2026-02-30'), '');
  assert.equal(C.seedCode(0, 'today'), '');
});

test('parse: forgiving input, check character catches typos', () => {
  const code = C.seedCode(987654321);
  assert.deepEqual(C.parseCode(' ' + code.toLowerCase().replace('-', ' ') + ' '), { kind: 'seed', seed: 987654321 });
  const bad = code.slice(0, 2) + (code[2] === 'A' ? 'B' : 'A') + code.slice(3);
  assert.equal(C.parseCode(bad), null);
  assert.equal(C.parseCode(''), null);
  assert.equal(C.parseCode('ABCD-EFG'), null);
  assert.equal(C.parseCode('UUUU-UUUU'), null);
  // O reads as 0, I and L read as 1
  const z = C.seedCode(1);
  assert.deepEqual(C.parseCode(z.replace(/0/g, 'O')), { kind: 'seed', seed: 1 });
});

test('a run made from a parsed code is the same dungeon', () => {
  const p = C.parseCode(C.seedCode(424242));
  const a = C.newRun(p.seed, {}), b = C.newRun(424242, {});
  assert.deepEqual(a.board, b.board);
  assert.equal(a.enemy.id, b.enemy.id);
  assert.equal(C.runCode(a), C.seedCode(424242));
});

test('v1.7.1 tutorial board (seed 10): a sword stroke, then a shield stroke, without ending the fight', () => {
  const r = C.newRun(10, {});
  r.enemy.hp = r.enemy.maxHp = 200;
  const a = C.hintPath(r, null);
  assert.ok(a && a.length >= 3 && r.board[a[0]] === 's');
  C.playerMove(r, a);
  assert.equal(r.phase, 'battle');
  const b = C.hintPath(r, 'b');
  assert.ok(b && b.length >= 3 && r.board[b[0]] === 'b');
});

/* v1.8.0: hit tiers for the screen */
test('hit tiers: light, heavy, crushing, and a kill is always crushing', () => {
  assert.equal(C.hitTier(0, 100, false), 0);
  assert.equal(C.hitTier(5, 100, false), 1);
  assert.equal(C.hitTier(15, 100, false), 2);
  assert.equal(C.hitTier(25, 400, false), 2);
  assert.equal(C.hitTier(35, 100, false), 3);
  assert.equal(C.hitTier(60, 999, false), 3);
  assert.equal(C.hitTier(1, 100, true), 3);
  assert.equal(C.hitTier(10, 0, false), 1);
  assert.equal(C.hitTier(NaN, 100, false), 0);
});

/* v1.8.1: stroke power for the trail */
test('stroke power: tiers by the run under the finger, mixed strokes count the last run', () => {
  const b = new Array(36).fill('s');
  assert.deepEqual(C.strokePower(b, []), { n: 0, mult: 0, tier: 0, max: false });
  assert.equal(C.strokePower(b, [0, 1]).tier, 0);
  assert.equal(C.strokePower(b, [0, 1, 2]).tier, 1);
  assert.equal(C.strokePower(b, [0, 1, 2, 3]).mult, 1.15);
  const five = C.strokePower(b, [0, 1, 2, 3, 4]);
  assert.equal(five.tier, 2); assert.equal(five.mult, 1.3);
  const eight = C.strokePower(b, [0, 1, 2, 3, 4, 5, 11, 10]);
  assert.equal(eight.tier, 3); assert.equal(eight.mult, 1.75); assert.ok(eight.max);
  const mixed = b.slice(); mixed[0] = 'b'; mixed[1] = 'b'; mixed[2] = 'b';
  const m = C.strokePower(mixed, [0, 1, 2, 3, 4, 5, 11]);
  assert.equal(m.n, 4); assert.equal(m.tier, 1);
});
