/* Mint Dungeon — v2.0.2 tests: Android effects (reduced motion no longer
   switches the combat feedback off, no dvh/backdrop traps), the first sound
   waits for the audio context, and the new adventure music. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../sfx.js');

const ROOT = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const game = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');

/* every @media (prefers-reduced-motion: reduce) { ... } block, braces balanced */
function reduceBlocks(src) {
  const out = [];
  let at = 0;
  for (;;) {
    const i = src.indexOf('@media (prefers-reduced-motion: reduce)', at);
    if (i < 0) return out;
    let k = src.indexOf('{', i), depth = 0, j = k;
    for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
    out.push(src.slice(k + 1, j));
    at = j;
  }
}

test('reduced motion never cuts every animation to nothing', () => {
  const blocks = reduceBlocks(css);
  assert.ok(blocks.length >= 4);
  for (const b of blocks) {
    assert.doesNotMatch(b, /animation-duration\s*:\s*\.01ms/, 'a global animation kill hid every hit on Android');
    assert.doesNotMatch(b, /(\.float|\.me-pop|\.vignette\.is-flash|is-hit[23]?\s+\.enemy-art|is-quake)[^{]*\{\s*animation\s*:\s*none/, 'combat feedback must stay on');
  }
  const all = blocks.join('\n');
  for (const sel of ['.float {', '.me-pop {', '.vignette.is-flash {', '.enemy.is-hit .enemy-art', '.enemy.is-hit3 .enemy-art', '#battleScreen.is-quake', '.hero-ava.is-knock'])
    assert.ok(all.includes(sel), 'reduced motion keeps a softer ' + sel);
});

test('soft shakes stay small (3 px or less)', () => {
  for (const name of ['softShake', 'softQuake']) {
    const m = css.match(new RegExp('@keyframes ' + name + ' \\{([^\\n]*)\\}'));
    assert.ok(m, name);
    for (const px of m[1].match(/-?\d+px/g)) assert.ok(Math.abs(parseInt(px, 10)) <= 3, name + ' ' + px);
  }
});

test('no backdrop blur and a vh fallback before every dvh board size', () => {
  assert.doesNotMatch(css, /backdrop-filter/);
  const lines = css.split('\n');
  lines.forEach((l, i) => {
    if (/--board:.*dvh/.test(l)) assert.match(lines.slice(Math.max(0, i - 3), i + 1).join('\n'), /@supports \(height: 100dvh\)/, 'dvh board size only inside @supports: line ' + (i + 1));
  });
  assert.match(css, /--board: min\(100%, 420px, max\(240px, calc\(100vh - 326px\)\)\);/);
});

test('game.js keeps the combat effects on with reduced motion', () => {
  assert.doesNotMatch(game, /function (float|mePop)\([^)]*\) \{\s*if \(reduceMotion\) return/);
  assert.doesNotMatch(game, /if \(reduceMotion\) return wait\(0\)/);
  assert.doesNotMatch(game, /!reduceMotion\) restart\(el\.(battleScreen|heroAva)/);
  assert.match(game, /UNLOCK_EVENTS = \['touchstart'/);
  assert.doesNotMatch(game, /setTimeout\(function \(\) \{ snd\(/, 'delayed sounds use the audio clock');
});

function fakeCtx() {
  const starts = [];
  const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), playbackRate: param(),
    setPeriodicWave() {}, start(t) { starts.push(t); }, stop() {} });
  return { currentTime: 5, sampleRate: 44100, destination: node(), starts, createGain: node, createDynamicsCompressor: node,
    createBiquadFilter: node, createOscillator: node, createBufferSource: node, createPeriodicWave: () => ({}),
    createBuffer: (c, n) => { const d = new Float32Array(n); return { length: n, getChannelData: () => d }; } };
}

test('play(name, arg, at) schedules on the audio clock and resets after', () => {
  const ctx = fakeCtx(), chip = S.create(ctx);
  assert.equal(chip.play('coin', 0, 0.25), true);
  assert.ok(ctx.starts.length > 0 && Math.min(...ctx.starts) >= 5.25 - 1e-9, 'delayed by 0.25 s');
  ctx.starts.length = 0;
  chip.play('coin');
  assert.ok(Math.min(...ctx.starts) < 5.25, 'the offset does not stick');
  assert.equal(chip.synth.base, 0);
});

test('v2.0.2 music: bright major-key loops with an arpeggio line', () => {
  assert.ok(S.VERSION >= '2.0.2', S.VERSION);   // later versions keep these loops
  for (const [name, song] of Object.entries(S.SONGS)) {
    assert.ok(song.bpm >= 136, name + ' is upbeat: ' + song.bpm);
    assert.equal(song.arp.length, 32, name);
    for (const n of song.arp) if (n != null) assert.ok(n >= 48 && n <= 96, name + ' arp ' + n);
    assert.ok(song.lead.filter(n => n != null).length >= 22, name + ' has a busy melody');
    assert.ok((song.drum.match(/[ks]/g) || []).length >= 14, name + ' has a driving beat');
  }
  /* the exploring loop is in D major: no C natural or F natural in the lead */
  for (const n of S.SONGS.dungeon.lead) if (n != null) assert.ok(![0, 5].includes(n % 12), 'dungeon lead ' + n);
  const ctx = fakeCtx(), chip = S.create(ctx);
  try { assert.equal(chip.music('dungeon'), true); assert.ok(ctx.starts.length > 0); assert.ok(chip.synth.musicActive <= S.BGM_VOICES); }
  finally { chip.music(''); }
});
