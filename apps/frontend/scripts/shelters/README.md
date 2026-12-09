# Prebuilt Shelters & supplies data

The Shelters layer used to ask Overpass (OpenStreetMap's live query server) for one 0.5° cell at a
time, so it could not draw anything zoomed out. This builds a static copy once, offline, and the
site serves it as ordinary files. Nothing here costs money and no third party sees a request.

```
OpenStreetMap extract (.osm.pbf)  ->  extract.py  ->  .ndjson  ->  build.mjs  ->  public/shelters/
```

## What the app reads (`public/shelters/`)

| file | what | used at |
| --- | --- | --- |
| `overview.json` | whole region, about one place per degree, best first | zoom below 6.5 |
| `b/<bx>_<by>.json` | 2° block, the ~350 most useful places | zoom 6.5 to 9 |
| `c/<x>_<y>.json` | every place in one 0.5° cell | zoom 9+ (the normal load) |
| `manifest.json` | which cells and blocks exist; a cell not listed has nothing mapped | all |

"Most useful" is `score()` in `build.mjs`: shelters first, then water, food, caves, hunting,
reserves, lakes. Records are compact arrays, see `src/components/map/shelters/sheltersStatic.js`.

A place outside the built region (not in the manifest) falls back to the live Overpass lookup,
so the layer still works abroad. Whatever the app loads is kept on the device for offline use.

## Rebuild (about once a year, or when OSM has grown a lot)

Needs Python 3 with `pip install osmium`, Node, and about 20 GB of free disk for the downloads.
Use per-state extracts from <https://download.geofabrik.de/north-america/us/>; they keep memory
low (a state needs well under 1 GB) and each finishes in under a minute.

```powershell
# 1. one state (repeat for each, or loop)
python -I scripts/shelters/extract.py oregon-latest.osm.pbf ndjson/oregon.ndjson
# 2. every ndjson in the folder -> the served files
node scripts/shelters/build.mjs ndjson public/shelters
```

`build.mjs` deletes and rewrites `public/shelters/`, so a rebuild never leaves stale cells.
Classification is the same `normalise()` the live map runs (`sheltersData.js`), so a place gets
the same category either way. The whole US is about 40 MB of JSON before Cloudflare compresses it.

## Notes

* Data is © OpenStreetMap contributors, ODbL. The popup already says "OpenStreetMap, may be wrong".
* The Android app does **not** bundle these files (they would add tens of MB to the APK):
  `apps/android` deletes `dist/shelters` before syncing and the app fetches them from
  `https://truegle.info/shelters/` instead, then keeps what it loaded.
* Known small gap: an object whose only marker is a `bunker_type` tag is skipped by `extract.py`
  (the live query also returns those); real bunkers carry `military=bunker` or `building=bunker`.
* Cloudflare Pages allows 20,000 files and 25 MiB per file per deploy; this uses a few thousand.
