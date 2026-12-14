'use strict';
/* v1.5.0 itch.io release build: release notes come from the CHANGELOG, and
   the package carries every file index.html loads (sfx.js included). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../core.js');
const ROOT = path.join(__dirname, '..');

test('release notes are the CHANGELOG section for this version', async () => {
  const b = await import('../tools/build-itch.mjs');
  const log = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const notes = b.releaseNotes(C.VERSION, log);
  assert.match(notes.split('\n')[0], new RegExp('^## v' + C.VERSION.replace(/\./g, '\\.') + '\\b'));
  assert.ok(!/\n## /.test(notes), 'stops at the next version');
  assert.equal(b.releaseNotes('9.9.9', log), '');
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/releases/v' + C.VERSION + '.md')), 'devlog text for this version');
});

test('the package has every local file the pages load', async () => {
  const b = await import('../tools/build-itch.mjs');
  const entries = b.buildEntries();
  assert.deepEqual(b.missingFiles(entries), []);
  assert.ok(entries.some(e => e.name === 'sfx.js'));
  const html = entries.find(e => e.name === 'index.html').data.toString('utf8');
  assert.ok(b.localRefs(html).includes('sfx.js'));
  assert.deepEqual(b.missingFiles([{ name: 'index.html', data: Buffer.from('<script src="gone.js?v=1"></script>') }]), ['index.html → gone.js']);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'sfx.js?v=" + C.VERSION + "'"), 'offline copy keeps sfx.js');
  const a = b.makeZip(entries), z = b.makeZip(b.buildEntries());
  assert.ok(a.equals(z), 'same input, same zip');
});

/* v2.0.1: sitemap.xml at the site root lists the two pages by their canonical URLs */
test('sitemap.xml lists the canonical URL of every page', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const canon = ['index.html', 'guide.html'].map(f => {
    const m = fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<link rel="canonical" href="([^"]+)">/);
    assert.ok(m, f + ' has a canonical link');
    return m[1];
  });
  assert.deepEqual(locs.slice().sort(), canon.slice().sort());
  assert.equal((xml.match(/<url>/g) || []).length, (xml.match(/<\/url>/g) || []).length);
  for (const d of xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) assert.match(d[1], /^\d{4}-\d{2}-\d{2}$/);
});
