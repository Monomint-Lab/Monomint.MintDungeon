'use strict';
/* v2.1.0: PortalAdapter (portal.js) — which web-game portal we run on, and a
   rewarded-ad slot that stays closed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../core.js');
const P = require('../portal.js');
const ROOT = path.join(__dirname, '..');

test('portal.js version follows the game', () => {
  assert.equal(P.VERSION, C.VERSION);
});

test('detects the four portals and our own site', () => {
  const d = env => P.detect(env).id;
  assert.equal(d({ host: 'monomint-lab.github.io' }), 'web');
  assert.equal(d({ host: 'localhost' }), 'web');
  assert.equal(d({}), 'web');
  // itch.io game frame lives on a CDN host; the page is *.itch.io
  assert.equal(d({ host: 'html-classic.itch.zone' }), 'itch');
  assert.equal(d({ host: 'v6p9d9t4.ssl.hwcdn.net' }), 'itch');
  assert.equal(d({ host: 'x.example', referrer: 'https://someone.itch.io/mint-dungeon' }), 'itch');
  assert.equal(d({ host: 'x.example', ancestors: ['https://www.crazygames.com'] }), 'crazygames');
  assert.equal(d({ host: 'games.crazygames.co.uk' }), 'crazygames');
  assert.equal(d({ host: 'x.example', referrer: 'https://playgama.com/game/mint-dungeon' }), 'playgama');
  assert.equal(d({ host: 'html5.gamedistribution.com' }), 'gamedistribution');
  // an SDK object the portal put on the page wins over the host
  assert.equal(d({ host: 'x.example', globals: { CrazyGames: { SDK: {} } } }), 'crazygames');
  assert.equal(d({ host: 'x.example', globals: { gdsdk: { showAd() {} } } }), 'gamedistribution');
  assert.equal(d({ host: 'x.example', globals: { bridge: { advertisement: {} } } }), 'playgama');
  // look-alike hosts are not portals
  assert.equal(d({ host: 'notitch.io' }), 'web');
  assert.equal(d({ referrer: 'https://evil.example/?u=itch.io' }), 'web');
});

test('?portal= is for QA and only takes known ids', () => {
  assert.equal(P.detect({ param: 'itch', host: 'localhost' }).id, 'itch');
  assert.equal(P.detect({ param: 'CrazyGames', host: 'localhost' }).id, 'crazygames');
  assert.equal(P.detect({ param: 'web', host: 'html-classic.itch.zone' }).id, 'web');
  assert.equal(P.detect({ param: 'poki', host: 'localhost' }).id, 'web');
});

test('the page to share is the portal page, never the game frame', () => {
  let p = P.detect({ host: 'html-classic.itch.zone', referrer: 'https://someone.itch.io/mint-dungeon#top' });
  assert.equal(p.onPortal, true);
  assert.equal(p.name, 'itch.io');
  assert.equal(p.pageUrl, 'https://someone.itch.io/mint-dungeon');
  p = P.detect({ host: 'html-classic.itch.zone', referrer: 'https://html-classic.itch.zone/html/1/index.html' });
  assert.equal(p.pageUrl, null);
  p = P.detect({ host: 'x.example', ancestors: ['https://www.crazygames.com'], referrer: 'https://www.crazygames.com/game/mint-dungeon' });
  assert.equal(p.pageUrl, 'https://www.crazygames.com/game/mint-dungeon');
  p = P.detect({ host: 'html5.gamedistribution.com', referrer: 'https://other.example/' });
  assert.equal(p.pageUrl, null);
  p = P.detect({ host: 'monomint-lab.github.io', referrer: 'https://someone.itch.io/x' });
  assert.equal(p.id, 'itch');   // embedded from an itch page: still a portal
  p = P.detect({ host: 'monomint-lab.github.io' });
  assert.equal(p.onPortal, false);
  assert.equal(p.pageUrl, null);
});

test('rewarded-ad slot stays closed', async () => {
  assert.equal(P.ADS_ON, false);
  let called = 0;
  const g = { CrazyGames: { SDK: { ad: { requestAd() { called++; } } } } };
  const w = { location: { search: '', hostname: 'x.example' }, document: { referrer: '' }, CrazyGames: g.CrazyGames };
  const p = P.init(w);
  assert.equal(p.id, 'crazygames');
  assert.equal(p.rewardedReady(), false);
  assert.equal(await p.showRewarded(), false);
  assert.equal(called, 0, 'no ad call while ADS_ON is false');
  // the slot itself works once switched on (owner's decision)
  const r = P.rewarded('crazygames', { CrazyGames: { SDK: { ad: { requestAd(kind, cb) { called++; assert.equal(kind, 'rewarded'); cb.adFinished(); } } } } }, true);
  assert.equal(r.ready(), true);
  assert.equal(await r.show(), true);
  assert.equal(called, 1);
  assert.equal(await P.rewarded('itch', {}, true).show(), false);
});

test('no keys, no requests, no storage in portal.js', () => {
  const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  for (const bad of [/fetch\(/, /XMLHttpRequest/, /localStorage/, /createElement\(['"]script/, /ca-pub-/, /gtag\(/]) assert.doesNotMatch(src, bad);
});

test('index.html loads portal.js before game.js; ZIP and offline cache carry it', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const i = html.indexOf('portal.js?v='), g = html.indexOf('game.js?v=');
  assert.ok(i > 0 && i < g);
  assert.equal((html.match(/data-offsite/g) || []).length, 2);
  const b = await import('../tools/build-itch.mjs');
  assert.ok(b.buildEntries().some(e => e.name === 'portal.js'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes("'portal.js?v=" + C.VERSION + "'"));
});
