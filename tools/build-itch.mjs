#!/usr/bin/env node
/* Mint Dungeon — itch.io HTML5 package (v1.4.0).
   Usage: node tools/build-itch.mjs [outDir=dist]
   Writes dist/mint-dungeon-itch-v<version>.zip with index.html at the root,
   as itch.io asks for HTML5 uploads. Uses only Node built-ins (no zip tool).

   What changes in the package (the site files in the repo stay as they are):
   - The AdSense loader is removed. Ads are approved for the MonoMint site
     only, and itch.io pages carry no third-party ads from us.
   - The web app manifest link is removed; sw.js is not shipped (the game
     already skips the service worker inside an embed).
   - Tests, tools, docs and repo files are left out.
   Uploading to itch.io is the owner's step; this only builds the file. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const VERSION = require(path.join(ROOT, 'core.js')).VERSION;
const OUT_DIR = path.resolve(ROOT, process.argv[2] || 'dist');

const FILES = [
  'index.html', 'guide.html', 'style.css', 'i18n.js', 'core.js', 'game.js', 'LICENSE',
  'assets/brand.css', 'assets/i18n.js', 'assets/icon.svg', 'assets/icon-192.png', 'assets/icon-512.png'
];

const ADSENSE = /^[ \t]*<script[^>]+pagead2\.googlesyndication\.com[^>]*><\/script>[ \t]*\r?\n/m;
const MANIFEST = /^[ \t]*<link rel="manifest"[^>]*>[ \t]*\r?\n/m;

export function transformHtml(name, html) {
  let out = html.replace(ADSENSE, '');
  if (name === 'index.html') out = out.replace(MANIFEST, '');
  return out;
}

/* ---- minimal ZIP writer (deflate, no zip64; the package is well under 4 GB) ---- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 12 << 5 | 13; // fixed stamp: same input → same zip

export function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(8, 8); lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10); ch.writeUInt16LE(DOS_TIME, 12);
    ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

export function buildEntries() {
  return FILES.map(name => {
    let data = fs.readFileSync(path.join(ROOT, name));
    if (name.endsWith('.html')) data = Buffer.from(transformHtml(name, data.toString('utf8')), 'utf8');
    return { name, data };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const entries = buildEntries();
  for (const e of entries) {
    const text = e.name.endsWith('.html') ? e.data.toString('utf8') : '';
    if (/googlesyndication/.test(text) || (e.name === 'index.html' && /rel="manifest"/.test(text))) {
      console.error('build-itch: ad or manifest tag left in ' + e.name); process.exit(1);
    }
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `mint-dungeon-itch-v${VERSION}.zip`);
  const zip = makeZip(entries);
  fs.writeFileSync(file, zip);
  const raw = entries.reduce((a, e) => a + e.data.length, 0);
  console.log(`build-itch: ${entries.length} files, ${(raw / 1024).toFixed(1)} KB → ${path.relative(ROOT, file)} (${(zip.length / 1024).toFixed(1)} KB)`);
}
