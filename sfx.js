/* Mint Dungeon — chiptune sound effects (v2.1.0)
   ---------------------------------------------------------------------------
   Every sound is made on the spot with Web Audio: pulse waves (12.5%, 25%,
   50% duty, the classic 8-bit timbres), a triangle bass and a noise channel.
   No audio files. Written for this game; the melodies are our own.

   Usage (game.js):  var s = MDSfx.create(audioContext); s.play('link', 3);
   Node tests load the same file with a fake AudioContext.

   Notes are MIDI numbers (60 = middle C, 69 = A 440 Hz). */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MDSfx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_VOICES = 24;      // more than this at once and new notes are dropped
  var MASTER = 0.7;
  var BGM_LEVEL = 0.32;     // music sits under the effects
  var BGM_VOICES = 8;
  var PENTA = [0, 2, 4, 7, 9];
  var MAJOR = [0, 4, 7, 9, 11];   // v2.0.2: a brighter, fanfare-like run

  function hz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  /* Fourier series of a pulse wave with the given duty (0-1). */
  function pulseCoeffs(duty, n) {
    var re = new Float32Array(n), im = new Float32Array(n);
    for (var k = 1; k < n; k++) {
      re[k] = Math.sin(2 * Math.PI * k * duty) / (k * Math.PI);
      im[k] = (1 - Math.cos(2 * Math.PI * k * duty)) / (k * Math.PI);
    }
    return { re: re, im: im };
  }

  function Synth(ctx) {
    this.ctx = ctx;
    this.active = 0;
    this.waves = {};
    var comp = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
    this.out = ctx.createGain();
    this.out.gain.value = MASTER;
    if (comp) { this.out.connect(comp); comp.connect(ctx.destination); } else this.out.connect(ctx.destination);
    /* v1.8.0: music has its own quieter bus and its own voice budget, so it
       never takes a voice from a sound effect */
    this.music = ctx.createGain();
    this.music.gain.value = BGM_LEVEL;
    this.music.connect(this.out);
    this.musicActive = 0;
  }

  Synth.prototype.wave = function (osc, kind) {
    if (kind === 'tri') { osc.type = 'triangle'; return; }
    var duty = kind === 'p12' ? 0.125 : kind === 'p25' ? 0.25 : 0.5;
    if (!this.ctx.createPeriodicWave) { osc.type = 'square'; return; }
    if (!this.waves[kind]) {
      var c = pulseCoeffs(duty, 32);
      this.waves[kind] = this.ctx.createPeriodicWave(c.re, c.im);
    }
    osc.setPeriodicWave(this.waves[kind]);
  };

  Synth.prototype.noiseBuffer = function (short) {
    var key = short ? 'nShort' : 'nLong';
    if (this[key]) return this[key];
    var rate = this.ctx.sampleRate || 44100;
    var len = short ? 93 : Math.floor(rate * 0.5);   // a 93-sample loop sounds metallic
    var buf = this.ctx.createBuffer(1, len, rate), d = buf.getChannelData(0), x = 0x7ace;
    for (var i = 0; i < len; i++) { x ^= x << 7; x ^= x >> 9; x &= 0xffff; d[i] = (x / 32768) - 1; }
    this[key] = buf;
    return buf;
  };

  /* One note. o: {w: 'p12'|'p25'|'sq'|'tri'|'noise', n: midi, f: Hz, d: seconds,
     v: volume 0-0.3, at: delay, slide: semitones over the note, short: metallic
     noise, lp/hp: filter cut-off in Hz}. */
  Synth.prototype.note = function (o) {
    var bgm = !!o.bgm;
    if (bgm ? this.musicActive >= BGM_VOICES : this.active >= MAX_VOICES) return false;
    var ctx = this.ctx, t0 = ctx.currentTime + (this.base || 0) + (o.at || 0), d = clamp(o.d || 0.1, 0.01, 2);
    var vol = clamp(o.v == null ? 0.08 : o.v, 0.001, 0.3);
    var freq = o.f || hz(o.n == null ? 69 : o.n);
    var src;
    if (o.w === 'noise') {
      src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer(o.short);
      src.loop = true;
      src.playbackRate.setValueAtTime(clamp(freq / 440, 0.05, 8), t0);
    } else {
      src = ctx.createOscillator();
      this.wave(src, o.w || 'sq');
      src.frequency.setValueAtTime(clamp(freq, 20, 18000), t0);
      if (o.slide) src.frequency.exponentialRampToValueAtTime(clamp(freq * Math.pow(2, o.slide / 12), 20, 18000), t0 + d);
    }
    var g = ctx.createGain(), node = src;
    if ((o.lp || o.hp) && ctx.createBiquadFilter) {
      var fl = ctx.createBiquadFilter();
      fl.type = o.lp ? 'lowpass' : 'highpass';
      fl.frequency.setValueAtTime(clamp(o.lp || o.hp, 40, 16000), t0);
      node.connect(fl); node = fl;
    }
    /* 8-bit style envelope: instant attack, short hold, quick fall */
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    g.gain.setValueAtTime(vol, t0 + d * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    node.connect(g); g.connect(bgm ? this.music : this.out);
    var self = this;
    if (bgm) { this.musicActive++; src.onended = function () { self.musicActive = Math.max(0, self.musicActive - 1); }; }
    else { this.active++; src.onended = function () { self.active = Math.max(0, self.active - 1); }; }
    src.start(t0); src.stop(t0 + d + 0.03);
    return true;
  };

  /* a run of notes, step seconds apart */
  Synth.prototype.seq = function (w, notes, step, d, v, at, extra) {
    for (var i = 0; i < notes.length; i++) {
      if (notes[i] == null) continue;
      var o = { w: w, n: notes[i], d: d, v: v, at: (at || 0) + i * step };
      if (extra) for (var k in extra) o[k] = extra[k];
      this.note(o);
    }
  };

  /* ---------- the sounds ---------- */
  var SOUNDS = {
    /* tile added to the stroke: a short plucked step up a major scale with a
       blade tick, so a long stroke builds like a run-up (v2.0.2: less of a
       puzzle chime) */
    link: function (s, n) {
      n = clamp(n | 0 || 1, 1, 20) - 1;
      s.note({ w: 'sq', n: 62 + Math.min(2, Math.floor(n / 5)) * 12 + MAJOR[n % 5], d: 0.05, v: 0.04, lp: 3200 });
      s.note({ w: 'noise', f: 5000, d: 0.02, v: 0.015, short: true, hp: 5000 });
    },
    unlink: function (s) { s.note({ w: 'p12', n: 62, d: 0.04, v: 0.035, slide: -3 }); },
    /* stroke released: an up-arpeggio, longer and higher for longer strokes */
    fire: function (s, n) {
      n = clamp(n | 0 || 3, 3, 16);
      var root = 60 + Math.min(12, (n - 3) * 2), notes = [root, root + 4, root + 7];
      if (n >= 6) notes.push(root + 12);
      if (n >= 9) notes.push(root + 16);
      s.seq('sq', notes, 0.03, 0.07, 0.045);
      s.note({ w: 'noise', f: 2600, d: 0.12, v: 0.045, hp: 2200, slide: 12 });   // v2.0.2: a sword swish
    },
    chain: function (s, k) {
      k = clamp(k | 0 || 1, 1, 4);
      var r = 67 + k * 2;   // v2.0.2: a short brass stab instead of a bell
      s.seq('sq', [r, r + 4, r + 7, r + 12], 0.04, 0.08, 0.045);
      s.note({ w: 'tri', n: r - 24, d: 0.16, v: 0.09 });
    },
    hit: function (s, dmg) {
      var big = dmg >= 50;
      s.note({ w: 'noise', f: 600, d: big ? 0.22 : 0.12, v: big ? 0.12 : 0.08, lp: big ? 1600 : 2400 });
      s.note({ w: 'sq', n: 52, d: 0.12, v: 0.05, slide: -12 });
      if (big) s.note({ w: 'tri', n: 40, d: 0.3, v: 0.12, slide: -10, at: 0.02 });
    },
    hurt: function (s) {
      s.note({ w: 'sq', n: 57, d: 0.2, v: 0.06, slide: -12 });
      s.note({ w: 'noise', f: 300, d: 0.16, v: 0.08, lp: 900 });
    },
    block: function (s) {
      s.note({ w: 'p12', n: 91, d: 0.05, v: 0.04 });
      s.note({ w: 'p12', n: 96, d: 0.08, v: 0.035, at: 0.04 });
      s.note({ w: 'noise', f: 4000, d: 0.04, v: 0.02, short: true, hp: 5000 });
    },
    heal: function (s) { s.seq('tri', [72, 76, 79, 84], 0.05, 0.1, 0.09); },
    mana: function (s) { s.seq('p12', [93, 98, 100], 0.03, 0.05, 0.03); },
    coin: function (s) { s.seq('sq', [84, 88, 96], 0.04, 0.07, 0.035); },
    strike: function (s) {
      s.note({ w: 'noise', f: 1800, d: 0.3, v: 0.1, lp: 2500 });
      s.note({ w: 'sq', n: 79, d: 0.28, v: 0.06, slide: -24 });
      s.note({ w: 'tri', n: 43, d: 0.3, v: 0.12, slide: -7, at: 0.05 });
    },
    barrier: function (s) {
      [60, 64, 67].forEach(function (n) { s.note({ w: 'tri', n: n, d: 0.32, v: 0.07 }); });
      s.seq('p12', [84, 91], 0.08, 0.1, 0.03, 0.05);
    },
    cleanse: function (s) { s.seq('p25', [72, 76, 79, 83, 86, 91], 0.035, 0.08, 0.04); },
    skillOff: function (s) { s.note({ w: 'p12', n: 50, d: 0.08, v: 0.03 }); },
    /* boss fights */
    bossIntro: function (s) {
      s.seq('sq', [45, 48, 52, 51], 0.16, 0.2, 0.06);
      s.note({ w: 'tri', n: 33, d: 0.8, v: 0.12 });
      s.note({ w: 'noise', f: 120, d: 0.7, v: 0.05, lp: 400 });
    },
    phase2: function (s) {
      s.seq('sq', [76, 72, 76, 72, 76, 72], 0.07, 0.07, 0.045);
      s.note({ w: 'noise', f: 200, d: 0.45, v: 0.06, lp: 700 });
      s.note({ w: 'tri', n: 38, d: 0.45, v: 0.1, slide: 5 });
    },
    boltWarn: function (s) { s.seq('p12', [88, 93, 88, 93], 0.045, 0.04, 0.03); },
    bolt: function (s) {
      s.note({ w: 'noise', f: 3000, d: 0.35, v: 0.12, hp: 1500 });
      s.note({ w: 'sq', n: 84, d: 0.3, v: 0.05, slide: -36 });
    },
    breakBolt: function (s) {
      s.note({ w: 'noise', f: 5000, d: 0.12, v: 0.08, short: true, hp: 4000 });
      s.seq('p12', [96, 91, 88, 84, 79], 0.03, 0.06, 0.035, 0.03);
    },
    egg: function (s) {
      s.note({ w: 'tri', n: 52, d: 0.12, v: 0.1, slide: -9 });
      s.note({ w: 'tri', n: 50, d: 0.12, v: 0.08, slide: -9, at: 0.1 });
    },
    rise: function (s) {
      s.seq('sq', [48, 55, 60, 63, 67], 0.06, 0.1, 0.05);
      s.note({ w: 'noise', f: 400, d: 0.5, v: 0.06, lp: 1200, at: 0.05 });
    },
    /* jingles */
    clear: function (s) {
      s.seq('p25', [72, 76, 79, 84, 88], 0.08, 0.12, 0.05);
      s.seq('tri', [48, 55, 60], 0.13, 0.2, 0.1);
    },
    win: function (s) {
      s.seq('p25', [72, 72, 76, 79, null, 77, 79, 84], 0.11, 0.14, 0.05);
      s.seq('p12', [67, null, 72, null, 74, null, 76, 79], 0.11, 0.12, 0.03);
      s.seq('tri', [48, 48, 53, 53, 55, 55, 60, 60], 0.11, 0.18, 0.1);
    },
    lose: function (s) {
      s.seq('p25', [67, 66, 65, 64], 0.18, 0.22, 0.05);
      s.note({ w: 'tri', n: 40, d: 0.9, v: 0.1, slide: -5, at: 0.5 });
    },
    buy: function (s) { s.seq('p12', [84, 91], 0.06, 0.08, 0.04); },
    bad: function (s) { s.seq('sq', [46, 46], 0.07, 0.06, 0.035); },
    achieve: function (s) {
      s.seq('p25', [79, 83, 86, 91], 0.06, 0.1, 0.05);
      s.seq('p12', [98, 103], 0.05, 0.07, 0.03, 0.26);
      s.note({ w: 'tri', n: 55, d: 0.35, v: 0.09 });
    },
    tap: function (s) { s.note({ w: 'p12', n: 88, d: 0.03, v: 0.025 }); },

    /* ---- v2.0.0 ---- */
    /* hero picked: a short chord, a different root per hero */
    pick: function (s, i) {
      var r = [67, 63, 70][clamp(i | 0, 0, 2)];
      s.seq('p25', [r, r + 4, r + 7, r + 12], 0.04, 0.09, 0.045);
    },
    /* a rogue crit: a bright ring over a heavy thud */
    crit: function (s) {
      s.note({ w: 'p12', n: 96, d: 0.18, v: 0.05, slide: 2 });
      s.note({ w: 'sq', n: 84, d: 0.12, v: 0.04, at: 0.03 });
      s.note({ w: 'noise', f: 4200, d: 0.08, v: 0.05, hp: 3500 });
      s.note({ w: 'tri', n: 43, d: 0.2, v: 0.12, slide: -8 });
    },
    /* the combo builds: one step up per strong turn */
    combo: function (s, k) {
      k = clamp(k | 0 || 1, 1, 3);
      s.seq('p12', [79 + k * 5, 84 + k * 5], 0.05, 0.07, 0.04);
    },
    /* combo fever starts: a rising fanfare with a drum roll */
    fever: function (s) {
      s.seq('p25', [72, 76, 79, 84, 88, 91, 96], 0.045, 0.1, 0.05);
      s.seq('sq', [60, 64, 67, 72], 0.09, 0.14, 0.035, 0.02);
      for (var i = 0; i < 6; i++) s.note({ w: 'noise', f: 1800, d: 0.05, v: 0.03, lp: 3500, at: i * 0.05 });
      s.note({ w: 'tri', n: 48, d: 0.4, v: 0.1, at: 0.3 });
    },
    /* a big hit is announced for the next turn */
    warn: function (s) { s.seq('sq', [57, 63, 57, 63], 0.07, 0.06, 0.035); },
    /* enemy turn: wind-up, then the attack itself */
    windup: function (s, big) { s.note({ w: 'p12', n: big ? 50 : 55, d: 0.14, v: 0.035, slide: 7 }); },
    charge: function (s, big) {
      s.note({ w: 'noise', f: 500, d: 0.18, v: big ? 0.09 : 0.06, lp: 1200, slide: 6 });
      s.note({ w: 'tri', n: big ? 36 : 40, d: 0.16, v: 0.1, slide: -6, at: 0.1 });
    },
    slash: function (s, big) {
      s.note({ w: 'noise', f: 5000, d: 0.12, v: big ? 0.08 : 0.055, hp: 2500, slide: -12 });
      s.note({ w: 'p12', n: big ? 86 : 91, d: 0.08, v: 0.03, slide: -12, at: 0.02 });
    },
    shot: function (s, big) {
      s.note({ w: 'p25', n: big ? 79 : 84, d: 0.2, v: 0.04, slide: -14 });
      s.note({ w: 'noise', f: 2200, d: 0.1, v: 0.035, lp: 3000, at: 0.16 });
    },
    /* low HP: a soft double heartbeat */
    heart: function (s) {
      s.note({ w: 'tri', n: 38, d: 0.12, v: 0.12, slide: -4 });
      s.note({ w: 'tri', n: 36, d: 0.14, v: 0.09, slide: -4, at: 0.18 });
    }
  };
  var NAMES = Object.keys(SOUNDS);

  /* ---------- background music ----------
     v1.8.0 loops, rewritten in v2.0.2: bright, rhythmic dungeon-adventure
     tunes in major keys (Carpe.diem 님 found the old ones too puzzle-like).
     32 eighth-note steps each (4 bars); lead/bass/arp: MIDI or null (rest);
     drum: 'k' kick, 'h' hat, 's' snare, '.' rest. All written for this game. */
  var SONGS = {
    /* exploring: D major march, D–Bm–G–A, galloping octave bass */
    dungeon: {
      bpm: 140,
      lead: [74, 74, 78, 81, null, 78, 81, 86,   83, null, 81, 78, 79, null, 78, 74,
             79, 79, 83, 86, null, 83, 81, 79,   81, null, 78, 76, 78, 81, 85, null],
      bass: [38, 38, 50, 38, 38, 50, 45, 50,     35, 35, 47, 35, 35, 47, 42, 47,
             31, 31, 43, 31, 31, 43, 38, 43,     33, 33, 45, 33, 40, 45, 37, 45],
      arp:  [null, 66, null, 69, null, 66, null, 69,   null, 66, null, 71, null, 66, null, 71,
             null, 67, null, 71, null, 67, null, 74,   null, 69, null, 73, null, 76, null, 73],
      drum: 'k.hsk.hsk.hsk.hsk.hsk.hskkhskss.'
    },
    /* boss: a heroic charge in E minor (Em–C–D–B), driving eighths */
    boss: {
      bpm: 150,
      lead: [76, null, 79, 76, 83, null, 81, 79,   79, null, 76, 79, 84, 83, 81, null,
             78, null, 81, 78, 86, null, 84, 83,   83, 81, 78, 75, 78, null, 71, null],
      bass: [40, 52, 40, 52, 40, 52, 40, 52,     36, 48, 36, 48, 36, 48, 36, 48,
             38, 50, 38, 50, 38, 50, 38, 50,     35, 47, 35, 47, 35, 47, 39, 42],
      arp:  [null, 67, null, 71, null, 67, null, 71,   null, 67, null, 72, null, 67, null, 72,
             null, 66, null, 69, null, 66, null, 74,   null, 66, null, 71, null, 75, null, 71],
      drum: 'kshskshskshskshskshskshskkssksss'
    },
    /* combo fever: G major at full tilt (G–D–Em–C), four-on-the-floor */
    fever: {
      bpm: 160,
      lead: [79, 83, 86, 91, 90, 86, 88, null,   86, null, 90, 86, 93, 90, 88, 86,
             88, null, 91, 88, 95, 91, 90, 88,   84, 88, 91, 88, 86, null, 83, null],
      bass: [43, 55, 43, 55, 43, 55, 43, 55,     38, 50, 38, 50, 38, 50, 38, 50,
             40, 52, 40, 52, 40, 52, 40, 52,     36, 48, 36, 48, 38, 50, 42, null],
      arp:  [null, 71, null, 74, null, 71, null, 74,   null, 66, null, 69, null, 66, null, 69,
             null, 67, null, 71, null, 67, null, 71,   null, 64, null, 67, null, 66, null, 69],
      drum: 'khskkhskkhskkhskkhskkhskkhsskkss'
    }
  };
  var STEPS = 32, AHEAD = 0.3, TICK_MS = 90;

  function Music(synth) { this.s = synth; this.name = ''; this.timer = 0; this.step = 0; this.next = 0; }
  Music.prototype.start = function (name) {
    if (!SONGS[name]) return false;
    if (this.name === name && this.timer) return true;
    this.stop(true);
    var ctx = this.s.ctx, g = this.s.music.gain;
    this.name = name; this.step = 0; this.next = ctx.currentTime + 0.05;
    try { g.setValueAtTime(0.0001, ctx.currentTime); g.linearRampToValueAtTime(BGM_LEVEL, ctx.currentTime + 0.6); } catch (e) { /* old engines */ }
    var self = this;
    this.tick();
    if (typeof setInterval === 'function') this.timer = setInterval(function () { self.tick(); }, TICK_MS);
    else this.timer = 1;
    return true;
  };
  /* schedule every step that starts in the next AHEAD seconds */
  Music.prototype.tick = function () {
    var song = SONGS[this.name]; if (!song) return 0;
    var ctx = this.s.ctx, dt = 60 / song.bpm / 2, n = 0;
    if (this.next < ctx.currentTime - 0.5) this.next = ctx.currentTime + 0.02;   // tab came back: don't play a backlog
    while (this.next < ctx.currentTime + AHEAD && n < 16) {
      var i = this.step % STEPS, at = this.next - ctx.currentTime;
      if (song.lead[i] != null) this.s.note({ bgm: 1, w: 'p25', n: song.lead[i], d: dt * 0.85, v: 0.05, at: at });
      if (song.bass[i] != null) this.s.note({ bgm: 1, w: 'tri', n: song.bass[i], d: dt * 0.8, v: 0.11, at: at });
      if (song.arp && song.arp[i] != null) this.s.note({ bgm: 1, w: 'p12', n: song.arp[i], d: dt * 0.5, v: 0.022, at: at });
      var dr = song.drum[i];
      if (dr === 'k') this.s.note({ bgm: 1, w: 'tri', n: 36, d: 0.09, v: 0.14, slide: -12, at: at });
      else if (dr === 's') this.s.note({ bgm: 1, w: 'noise', f: 1800, d: 0.08, v: 0.05, lp: 3500, at: at });
      else if (dr === 'h') this.s.note({ bgm: 1, w: 'noise', f: 6000, d: 0.025, v: 0.025, short: true, hp: 6000, at: at });
      this.step++; this.next += dt; n++;
    }
    return n;
  };
  Music.prototype.stop = function (now) {
    if (this.timer && typeof clearInterval === 'function') clearInterval(this.timer);
    this.timer = 0;
    if (this.name && !now) {
      var ctx = this.s.ctx, g = this.s.music.gain;
      try { g.setValueAtTime(BGM_LEVEL, ctx.currentTime); g.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.3); } catch (e) { /* ignore */ }
    }
    this.name = '';
  };

  function create(ctx) {
    var synth = new Synth(ctx), music = new Music(synth);
    return {
      synth: synth,
      /* v2.0.2: at (seconds) schedules the sound on the audio clock, so a
         delayed sound no longer needs a timer outside the touch */
      play: function (name, arg, at) {
        var f = SOUNDS[name];
        if (!f) return false;
        synth.base = Math.max(0, +at || 0);
        try { f(synth, arg); } catch (e) { return false; } finally { synth.base = 0; }   // a sound must never break the game
        return true;
      },
      /* v1.8.0: music('dungeon' | 'boss') starts or switches the loop, music('') stops it */
      music: function (name) {
        try { if (!name) { music.stop(false); return true; } return music.start(name); } catch (e) { return false; }
      },
      get song() { return music.name; },
      _musicTick: function () { return music.tick(); }
    };
  }

  return { VERSION: '2.1.0', NAMES: NAMES, SONGS: SONGS, MAX_VOICES: MAX_VOICES, BGM_VOICES: BGM_VOICES, create: create, hz: hz, pulseCoeffs: pulseCoeffs };
});
