'use strict';
/* v1.3.0 — easy difficulty ATK, offline cache list, itch.io package. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const C = require('../core.js');

const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('easy lowers enemy ATK by 15%, other difficulties keep it', () => {
  for (const s of [1, 5, 12, 20]) {
    const n = C.enemyFor(s, 'normal').atk;
    assert.equal(C.enemyFor(s, 'easy').atk, Math.max(1, Math.round(n * 0.85)), 'stage ' + s);
    assert.equal(C.enemyFor(s, 'hard').atk, n, 'stage ' + s);
    assert.equal(C.enemyFor(s).atk, n);
  }
});

test('one version everywhere the cache key matters', () => {
  assert.equal(C.VERSION, JSON.parse(read('package.json')).version);
  for (const f of ['index.html', 'guide.html', 'sw.js']) {
    const keys = read(f).match(/\?v=[0-9.]+/g) || [];
    assert.ok(keys.length > 0, f);
    for (const k of keys) assert.equal(k, '?v=' + C.VERSION, f);
  }
  assert.match(read('sw.js'), new RegExp("mint-dungeon-v" + C.VERSION.replace(/\./g, '\\.')));
});

test('every file the offline cache lists exists', () => {
  const list = read('sw.js').match(/var SHELL = \[([\s\S]*?)\];/)[1].match(/'([^']+)'/g).map(s => s.slice(1, -1));
  for (const item of list) {
    if (item === './') continue;
    assert.ok(fs.existsSync(path.join(ROOT, item.split('?')[0])), item);
  }
  for (const f of ['index.html', 'game.js', 'core.js', 'i18n.js', 'style.css']) {
    assert.ok(list.some(x => x.split('?')[0] === f), f + ' cached');
  }
});

test('the game registers the service worker only at the top level over https', () => {
  const g = read('game.js');
  assert.match(g, /serviceWorker\.register\('sw\.js'\)/);
  assert.match(g, /window\.top !== window\.self/);
  assert.match(g, /location\.protocol !== 'https:'/);
});

function unzip(buf) {
  const out = {};
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    const lnlen = buf.readUInt16LE(off + 26), lelen = buf.readUInt16LE(off + 28);
    const data = zlib.inflateRawSync(buf.slice(off + 30 + lnlen + lelen, off + 30 + lnlen + lelen + csize));
    assert.equal(data.length, size, name);
    out[name] = data;
    p += 46 + nlen + elen + clen;
  }
  return out;
}

test('itch.io package: index.html at the root, no ad loader, game files unchanged', async () => {
  const B = await import('../tools/build-itch.mjs');
  const files = unzip(B.makeZip(B.buildEntries()));
  const names = Object.keys(files);
  assert.ok(names.includes('index.html'));
  assert.ok(!names.some(n => /^(tests|tools|docs)\//.test(n) || n === 'sw.js' || n === 'manifest.webmanifest'), names.join(','));
  for (const n of ['index.html', 'guide.html']) {
    const html = files[n].toString('utf8');
    assert.doesNotMatch(html, /googlesyndication/, n);
    assert.match(html, /G-SLP33NQ8TS/, n + ' keeps GA4');
  }
  assert.doesNotMatch(files['index.html'].toString('utf8'), /rel="manifest"/);
  for (const n of ['core.js', 'game.js', 'i18n.js', 'style.css']) assert.ok(files[n].equals(fs.readFileSync(path.join(ROOT, n))), n);
  // every local script and stylesheet the page loads is in the package
  const refs = [...files['index.html'].toString('utf8').matchAll(/(?:src|href)="([^":#]+?)(?:\?v=[0-9.]+)?"/g)].map(m => m[1]);
  for (const r of refs) if (/\.(js|css|svg|png)$/.test(r)) assert.ok(names.includes(r), 'missing ' + r);
});

test('the site files keep the AdSense loader (only the package drops it)', () => {
  for (const f of ['index.html', 'guide.html']) assert.match(read(f), /ca-pub-4329093663684341/, f);
});
