'use strict';
/* v1.5.0 chiptune engine: every sound schedules real notes with finite
   numbers, the voice cap holds, and a broken context never throws. */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../sfx.js');
const C = require('../core.js');
const pkg = require('../package.json');

function param(log, label) {
  const p = { value: 1 };
  for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) {
    p[m] = (v, t) => { log.push({ label, m, v, t }); return p; };
  }
  return p;
}
function fakeCtx() {
  const log = [], started = [];
  let live = 0;
  const node = (kind) => ({ kind, connect() {}, disconnect() {} });
  const ctx = {
    currentTime: 1, sampleRate: 44100, destination: node('dest'), log, started,
    get live() { return live; },
    createGain() { const n = node('gain'); n.gain = param(log, 'gain'); return n; },
    createDynamicsCompressor() { return node('comp'); },
    createBiquadFilter() { const n = node('filter'); n.frequency = param(log, 'filter'); return n; },
    createPeriodicWave(re, im) { assert.equal(re.length, im.length); return { re, im }; },
    createBuffer(ch, len, rate) { const d = new Float32Array(len); return { length: len, sampleRate: rate, getChannelData: () => d }; },
    createOscillator() {
      const n = node('osc'); n.frequency = param(log, 'freq');
      n.setPeriodicWave = (w) => { n.wave = w; };
      n.start = (t) => { started.push({ kind: 'osc', t }); live++; };
      n.stop = (t) => { log.push({ label: 'stop', v: t, t }); n._end = () => { live--; n.onended && n.onended(); }; ctx._ends.push(n); };
      return n;
    },
    createBufferSource() {
      const n = node('noise'); n.playbackRate = param(log, 'rate');
      n.start = (t) => { started.push({ kind: 'noise', t }); live++; };
      n.stop = (t) => { log.push({ label: 'stop', v: t, t }); n._end = () => { live--; n.onended && n.onended(); }; ctx._ends.push(n); };
      return n;
    },
    _ends: [],
    endAll() { ctx._ends.splice(0).forEach(n => n._end()); }
  };
  return ctx;
}

test('version matches the game', () => {
  assert.equal(S.VERSION, C.VERSION);
  assert.equal(S.VERSION, pkg.version);
});

test('every sound plays notes with finite, audible numbers', () => {
  assert.ok(S.NAMES.length >= 28, 'a full set of sounds');
  for (const name of S.NAMES) {
    for (const arg of [undefined, 0, 1, 7, 99, -3, 'x']) {
      const ctx = fakeCtx(), s = S.create(ctx);
      assert.equal(s.play(name, arg), true, name);
      assert.ok(ctx.started.length > 0, name + ' starts a note');
      for (const e of ctx.log) {
        assert.ok(Number.isFinite(e.v) && Number.isFinite(e.t), `${name}(${arg}) ${e.label} ${e.v}`);
        if (e.label === 'freq') assert.ok(e.v >= 20 && e.v <= 18000, `${name} freq ${e.v}`);
        if (e.label === 'gain') assert.ok(e.v > 0 && e.v <= 0.3, `${name} gain ${e.v}`);
        assert.ok(e.t >= ctx.currentTime, `${name} schedules in the future`);
      }
      const stops = ctx.log.filter(e => e.label === 'stop').map(e => e.v);
      assert.ok(Math.max(...stops) - ctx.currentTime < 2.5, name + ' is short');
    }
  }
});

test('the link sound climbs with the stroke length', () => {
  const freqOf = (n) => {
    const ctx = fakeCtx(); S.create(ctx).play('link', n);
    return ctx.log.find(e => e.label === 'freq').v;
  };
  let last = 0;
  for (let n = 1; n <= 12; n++) { const f = freqOf(n); assert.ok(f > last, 'link ' + n); last = f; }
});

test('pulse waves have the asked duty and the voice cap holds', () => {
  const c = S.pulseCoeffs(0.5, 8);
  assert.ok(Math.abs(c.re[1]) < 1e-9, '50% duty has no cosine part');
  assert.ok(c.im[2] < 1e-9 && c.im[1] > 0, 'square: odd harmonics only');
  assert.ok(Math.abs(S.hz(69) - 440) < 1e-9 && Math.abs(S.hz(81) - 880) < 1e-9);
  const ctx = fakeCtx(), s = S.create(ctx);
  for (let i = 0; i < 40; i++) s.play('win');
  assert.ok(ctx.live <= S.MAX_VOICES, 'never more than the cap at once: ' + ctx.live);
  ctx.endAll();
  assert.equal(ctx.live, 0);
  assert.equal(s.play('tap'), true);
  assert.equal(ctx.live, 1, 'voices free up when notes end');
});

test('unknown names and a broken context never throw', () => {
  const s = S.create(fakeCtx());
  assert.equal(s.play('nope'), false);
  const bad = fakeCtx();
  bad.createOscillator = () => { throw new Error('closed'); };
  const s2 = S.create(bad);
  assert.equal(s2.play('fire', 5), false);
  const bare = fakeCtx();
  delete bare.createPeriodicWave; delete bare.createBiquadFilter; delete bare.createDynamicsCompressor;
  assert.equal(S.create(bare).play('hit', 80), true, 'falls back to plain square waves');
});

/* v1.8.0: background music */
test('music loops are well formed and stay in range', () => {
  for (const [name, song] of Object.entries(S.SONGS)) {
    assert.equal(song.lead.length, 32, name);
    assert.equal(song.bass.length, 32, name);
    assert.equal(song.drum.length, 32, name);
    assert.ok(song.bpm >= 80 && song.bpm <= 160, name);
    for (const n of song.lead.concat(song.bass)) if (n != null) assert.ok(n >= 28 && n <= 96, name + ' ' + n);
    assert.match(song.drum, /^[khs.]+$/);
  }
});

test('music schedules notes ahead, keeps its voice cap and stops cleanly', () => {
  const ctx = fakeCtx(), chip = S.create(ctx);
  try {
    assert.equal(chip.music('nope'), false);
    assert.equal(chip.music('dungeon'), true);
    assert.equal(chip.song, 'dungeon');
    const first = ctx.started.length;
    assert.ok(first > 0, 'the first tick plays notes');
    assert.ok(chip.synth.musicActive <= S.BGM_VOICES);
    ctx.currentTime += 2; chip._musicTick();
    assert.ok(chip.synth.musicActive <= S.BGM_VOICES, 'voice cap holds');
    ctx.endAll();
    assert.equal(chip.synth.musicActive, 0);
    assert.equal(chip.music('boss'), true);
    assert.equal(chip.song, 'boss');
    assert.ok(chip.play('hit', 30), 'effects still play over music');
  } finally {
    chip.music('');
  }
  assert.equal(chip.song, '');
  assert.equal(chip._musicTick(), 0, 'no song, nothing scheduled');
});

test('a tab that comes back late does not play a backlog', () => {
  const ctx = fakeCtx(), chip = S.create(ctx);
  try {
    chip.music('dungeon');
    ctx.endAll();
    const before = ctx.started.length;
    ctx.currentTime += 60;
    const n = chip._musicTick();
    assert.ok(n > 0 && n <= 8, 'only the next moment is scheduled, got ' + n);
    assert.ok(ctx.started.length - before < 30);
  } finally { chip.music(''); }
});
