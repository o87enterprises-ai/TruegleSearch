#!/usr/bin/env node
// Turn extract.py output (one .ndjson per region) into the static Shelters data the app serves.
//
//   node scripts/shelters/build.mjs <ndjson dir> <out dir>      e.g. ... public/shelters
//
// Three levels, so every zoom has something to draw without asking Overpass:
//   c/<x>_<y>.json   every place in a 0.5 degree cell (the same grid as sheltersData.js CELL)
//   b/<bx>_<by>.json 2 degree block, thinned to the most useful places  (zoom ~6.5 to 9)
//   overview.json    the whole region thinned to about one place per degree  (zoom below ~6.5)
//   manifest.json    which cells / blocks exist, so a missing cell means "nothing there"
//
// Records are compact arrays, see packFeature() / unpackFeature() in sheltersStatic.js:
//   [id, lat, lng, cat, kind, name, access, operator, species, description]  (trailing "" cut)
// Classification is src/.../sheltersData.js normalise(), the same code the live map runs.
import fs from 'node:fs';
import path from 'node:path';
import { normalise, dedupe, CELL } from '../../src/components/map/shelters/sheltersData.js';
import { packFeature } from '../../src/components/map/shelters/sheltersStatic.js';

const [, , inDir, outDir] = process.argv;
if (!inDir || !outDir) { console.error('usage: build.mjs <ndjson dir> <out dir>'); process.exit(1); }

const BLOCK = 2;
const OVERVIEW_GRID = 1;
const OVERVIEW_CAP = 8000;
const BLOCK_GRID = 0.1;
const BLOCK_CAP = 350;

// What matters most when you can only draw a few: somewhere to shelter, then water, then food.
const WEIGHT = { underground: 100, water: 80, food: 70, cave: 60, hunting: 40, reserve: 30, fresh: 10 };
function score(f) {
  let s = WEIGHT[f.cat] || 0;
  if (f.kind === 'National park') s += 55;
  else if (f.kind === 'Lake' || f.kind === 'Reservoir') s += 12;
  else if (f.kind === 'Pond' || f.kind === 'Water body') s -= 6;
  else if (f.kind === 'River') s += 4;
  if (f.name) s += 8;
  if (f.cat === 'water' && f.kind === 'Spring') s += 6;
  return s;
}

/** Best place per `grid` degree square, then the best `cap` of those. */
function thin(list, grid, cap) {
  const best = new Map();
  for (const f of list) {
    const k = `${Math.floor(f.lat / grid)}_${Math.floor(f.lng / grid)}`;
    const cur = best.get(k);
    if (!cur || score(f) > score(cur.f) || (score(f) === score(cur.f) && f.id < cur.f.id)) best.set(k, { f, s: score(f) });
  }
  return [...best.values()].sort((a, b) => b.s - a.s || (a.f.id < b.f.id ? -1 : 1)).slice(0, cap).map((x) => x.f);
}

// 1. read everything, classify, dedupe across regions (a park straddling a state line appears twice)
const byId = new Map();
let raw = 0;
for (const file of fs.readdirSync(inDir).filter((n) => n.endsWith('.ndjson')).sort()) {
  const text = fs.readFileSync(path.join(inDir, file), 'utf8');
  let n = 0;
  for (const line of text.split('\n')) {
    if (!line) continue;
    const o = JSON.parse(line);
    const f = normalise({ type: o.type, id: o.id, lat: o.lat, lon: o.lon, tags: o.tags });
    raw += 1;
    if (f && !byId.has(f.id)) { byId.set(f.id, f); n += 1; }
  }
  console.log(`${file}: +${n}`);
}
const all = dedupe([...byId.values()]).sort((a, b) => (a.id < b.id ? -1 : 1));
console.log(`${raw} candidates -> ${all.length} places`);

// 2. group
const cells = new Map(); const blocks = new Map();
for (const f of all) {
  const ck = `${Math.floor(f.lng / CELL)}_${Math.floor(f.lat / CELL)}`;
  const bk = `${Math.floor(f.lng / BLOCK)}_${Math.floor(f.lat / BLOCK)}`;
  (cells.get(ck) || cells.set(ck, []).get(ck)).push(f);
  (blocks.get(bk) || blocks.set(bk, []).get(bk)).push(f);
}

// 3. write (fresh directory so a rebuild never leaves stale cells behind)
fs.rmSync(outDir, { recursive: true, force: true });
for (const d of ['c', 'b']) fs.mkdirSync(path.join(outDir, d), { recursive: true });
const write = (p, rows) => { const s = JSON.stringify(rows.map(packFeature)); fs.writeFileSync(path.join(outDir, p), s); return s.length; };
let bytes = 0;
for (const [k, list] of cells) bytes += write(`c/${k}.json`, list);
const cellBytes = bytes;
for (const [k, list] of blocks) bytes += write(`b/${k}.json`, thin(list, BLOCK_GRID, BLOCK_CAP));
bytes += write('overview.json', thin(all, OVERVIEW_GRID, OVERVIEW_CAP));
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({
  v: 1, built: new Date().toISOString().slice(0, 10), count: all.length, cell: CELL, block: BLOCK,
  cells: [...cells.keys()].sort(), blocks: [...blocks.keys()].sort(),
}));
const by = {}; for (const f of all) by[f.cat] = (by[f.cat] || 0) + 1;
console.log(by);
console.log(`${cells.size} cell files (${(cellBytes / 1048576).toFixed(1)} MB), ${blocks.size} block files, total ${(bytes / 1048576).toFixed(1)} MB raw JSON`);
