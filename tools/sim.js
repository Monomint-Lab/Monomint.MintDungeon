#!/usr/bin/env node
/* Mint Dungeon — balance simulation with a simple greedy bot.
   Usage: node tools/sim.js [runs=200] [seedBase=1] [metaLevel=0] [mode=normal|daily] [diff=easy|normal|hard] [bosses=old|new] [rule=none|glass|surge|bounty|iron] [tree] [hero=none|knight|rogue|sage]
   metaLevel sets every permanent upgrade to that level (0-10).
   The bot is not a strong player; it picks the best single-symbol stroke it
   can find (DFS, length ≤ 8) and uses skills by simple rules. Treat its
   numbers as a lower bound for a careful human. */
'use strict';
const C = require('../core.js');

const RUNS = +process.argv[2] || 200;
const BASE = +process.argv[3] || 1;
const META_LV = Math.max(0, Math.min(10, +process.argv[4] || 0));
const MODE = process.argv[5] === 'daily' ? 'daily' : 'normal';
const DIFF = C.DIFFS.includes(process.argv[6]) ? process.argv[6] : 'normal';
const BOSSES = ['old', 'new'].includes(process.argv[7]) ? process.argv[7] : '';
const RULE = C.DAILY_RULES.concat('none').includes(process.argv[8]) ? process.argv[8] : 'none';   // v1.6.0: daily rule (daily mode)
const TREE = process.argv[9] === 'tree' ? { strike: 3, barrier: 3, cleanse: 3 } : {};               // v1.6.0: full skill tree (normal mode)   // v1.5.0: force the boss set (default: seed coin flip)
const HERO = C.HERO_IDS.includes(process.argv[10]) ? process.argv[10] : '';   // v2.0.0: hero (default: none, the v1.x rules)
const META = Object.fromEntries(C.META.map(id => [id, META_LV]));
const SECONDS_PER_TURN = 5; // rough human pace: look, drag, watch the enemy hit

function neighbours(i) {
  const r = Math.floor(i / 6), c = i % 6, out = [];
  if (r > 0) out.push(i - 6); if (r < 5) out.push(i + 6);
  if (c > 0) out.push(i - 1); if (c < 5) out.push(i + 1);
  return out;
}

function longestFrom(run, start) {
  const sym = run.board[start];
  let best = [start], budget = 400;
  (function dfs(path, seen) {
    if (--budget < 0) return;
    if (path.length > best.length) best = path.slice();
    if (path.length >= 8) return;
    for (const j of neighbours(path[path.length - 1])) {
      if (seen.has(j) || run.board[j] !== sym || run.locks[j] > 0) continue;
      seen.add(j); path.push(j); dfs(path, seen); path.pop(); seen.delete(j);
    }
  })([start], new Set([start]));
  return best;
}

function value(run, path) {
  const g = C.preview(run, path);
  if (!g) return -1;
  const it = C.intent(run);
  const threat = it.dmg;
  let v = g.dmg * 1.0;
  if (g.dmg >= run.enemy.hp) v += 1000;
  v += Math.min(g.block, threat) * (run.hp < 60 ? 1.2 : 0.8);
  v += Math.min(g.heal, run.maxHp - run.hp) * (run.hp < run.maxHp * 0.5 ? 1.3 : 0.4);
  v += g.mp * 2.5 + g.coins * 0.8;
  if (g.breaks) v += threat * 0.8;   // v1.5.0: breaking the storm priest's bolt saves most of the hit
  return v;
}

function botTurn(run) {
  const it = C.intent(run);
  const cost = id => C.skillCost(run, id);
  if (run.mp >= cost('strike') && run.enemy.hp <= run.atk * 6) C.castSkill(run, 'strike');
  else if (run.mp >= cost('cleanse') && run.hp < run.maxHp * 0.4) C.castSkill(run, 'cleanse');
  else if (run.mp >= cost('barrier') && it.dmg >= run.hp * 0.35) C.castSkill(run, 'barrier');
  else if (run.mp >= 10) C.castSkill(run, 'strike');
  if (run.phase !== 'battle') return;
  let best = null, bestV = -1;
  for (let i = 0; i < 36; i++) {
    if (run.locks[i] > 0) continue;
    const p = longestFrom(run, i);
    if (p.length < 3) continue;
    const v = value(run, p);
    if (v > bestV) { bestV = v; best = p; }
  }
  if (!best) throw new Error('no move found — board should always have one');
  const res = C.playerMove(run, best);
  if (!res.ok) throw new Error('bot move rejected: ' + res.reason);
  strokes++; crits += res.log.crit || 0; if (res.log.feverStart) fevers++;   // v2.0.1: hero feel
}

function shop(run) {
  const order = ['atk', 'hp', 'def', 'heal', 'mana'];
  if (run.hp < run.maxHp * 0.45) { C.choose(run, 'rest'); return; }
  for (const id of order) {
    if (run.offers.includes(id) && run.gold >= C.upgradeCost(id, run)) { C.choose(run, id); return; }
  }
  C.choose(run, 'rest');
}

/* relic preference: a fixed order, first one on offer */
const RELIC_ORDER = ['opener', 'echo', 'moss', 'spring', 'edge', 'herald', 'focus', 'spill', 'vial', 'salve', 'haggle', 'purse'];
function relic(run) {
  const id = RELIC_ORDER.find(x => run.relicOffers.includes(x));
  C.pickRelic(run, id);
}

const LAST = MODE === 'daily' ? C.DAILY_LAST : C.LAST_STAGE;
const reached = Array(LAST + 2).fill(0);
let earnedTotal = 0;
let wins = 0, turnsTotal = 0, scoreTotal = 0;
let strokes = 0, crits = 0, fevers = 0;
const turnsToStage3 = [], turnsToStage5 = [];
for (let k = 0; k < RUNS; k++) {
  const run = C.newRun(BASE + k * 7919, { meta: META, mode: MODE, diff: DIFF, bosses: BOSSES, rule: RULE, day: 'sim', tree: TREE, hero: HERO });
  let guard = 0;
  while (run.phase !== 'over' && guard++ < 4000) {
    if (run.phase === 'battle') {
      botTurn(run);
      if (run.stage >= 3 && turnsToStage3.length === k) turnsToStage3.push(run.turns);
      if (run.stage >= 5 && turnsToStage5.length <= k && turnsToStage5[k] === undefined) turnsToStage5[k] = run.turns;
    } else if (run.phase === 'shop') shop(run);
    else if (run.phase === 'relic') relic(run);
  }
  earnedTotal += run.result.earned;
  const stage = run.result.won ? LAST + 1 : run.result.stage;
  reached[stage]++;
  if (run.result.won) wins++;
  turnsTotal += run.turns; scoreTotal += run.result.score;
}

const pct = n => (100 * n / RUNS).toFixed(1) + '%';
const median = a => { const s = a.filter(x => x !== undefined).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
console.log(`Mint Dungeon sim — ${RUNS} runs, core v${C.VERSION}, mode ${MODE}, difficulty ${DIFF}, permanent upgrades Lv ${META_LV}${BOSSES ? `, bosses ${BOSSES}` : ''}${HERO ? `, hero ${HERO}` : ''}`);
console.log(`died at stage (${LAST + 1} = cleared):`);
for (let s = 1; s <= LAST + 1; s++) if (reached[s]) console.log(`  ${String(s).padStart(2)}: ${String(reached[s]).padStart(4)}  ${pct(reached[s])}`);
console.log(`clear rate: ${pct(wins)}`);
console.log(`avg turns/run: ${(turnsTotal / RUNS).toFixed(1)} (~${(turnsTotal / RUNS * SECONDS_PER_TURN / 60).toFixed(1)} min at ${SECONDS_PER_TURN}s/turn)`);
console.log(`median turns to reach stage 3: ${median(turnsToStage3)}, stage 5: ${median(turnsToStage5)}`);
console.log(`avg score: ${(scoreTotal / RUNS).toFixed(0)}`);
console.log(`avg gold banked per run: ${(earnedTotal / RUNS).toFixed(0)}`);
console.log(`per run: ${(crits / RUNS).toFixed(1)} crits, ${(fevers / RUNS).toFixed(1)} fevers · crit on ${(100 * crits / Math.max(1, strokes)).toFixed(1)}% of strokes`);
