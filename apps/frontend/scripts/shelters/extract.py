#!/usr/bin/env python3
"""Pull Shelters & supplies candidates out of an OpenStreetMap extract (.osm.pbf).

WHY: the live map asks Overpass for one 0.5 degree cell at a time, which cannot work zoomed
out. This reads a whole regional extract once, offline, and writes newline-delimited JSON that
build.mjs turns into the static data the app serves. The tag test below mirrors the Overpass
query in src/components/map/shelters/sheltersData.js (`q`); build.mjs then runs that file's own
`normalise()` so a place gets the same category here as it does live.

    python -I extract.py oregon.osm.pbf oregon.ndjson

Needs: pip install osmium (4.x). Memory: well under 1 GB for a state.

HOW (three scans, no polygon assembly, which was the slow part):
  1. relations: tagged parks / lakes / protected areas -> remember their outer member ways
  2. nodes + ways: tagged candidates, filtered in C++ so Python only sees the few that match
  3. ways: bounding box of just the member ways from scan 1, so a relation's pin is the centre
     of its outline (what Overpass `out center` gives live)
Known small gap: objects whose ONLY marker is a `bunker_type` tag are skipped (the live query
also takes them); real bunkers carry military=bunker or building=bunker as well.
"""
import json
import math
import sys

import osmium
from osmium.filter import EntityFilter, TagFilter

KEEP = (
    'emergency amenity shelter_type military building bunker_type tunnel name man_made railway '
    'boundary leisure protection_title hunting natural salt water waterway content access '
    'access:conditional operator species species:en description note'
).split()

PAIRS = [
    ('emergency', 'fallout_shelter'), ('military', 'bunker'),
    ('building', 'bunker'), ('building', 'silo'), ('building', 'granary'), ('building', 'grain_bin'),
    ('man_made', 'adit'), ('man_made', 'silo'), ('man_made', 'water_tower'), ('man_made', 'water_well'), ('man_made', 'storage_tank'),
    ('natural', 'cave_entrance'), ('natural', 'spring'), ('natural', 'water'),
    ('amenity', 'food_bank'), ('amenity', 'hunting_stand'),
    ('waterway', 'river'), ('leisure', 'nature_reserve'),
    ('boundary', 'national_park'), ('boundary', 'protected_area'),
    ('tunnel', 'yes'), ('hunting', 'yes'),
]


def want(t):
    """Exact superset test: anything the Overpass query would have returned."""
    g = t.get
    if g('emergency') == 'fallout_shelter' or g('military') == 'bunker':
        return True
    if g('building') in ('bunker', 'silo', 'granary', 'grain_bin'):
        return True
    m = g('man_made')
    if m in ('adit', 'silo', 'water_tower', 'water_well'):
        return True
    if m == 'storage_tank' and ('grain' in g('content', '') or 'food' in g('content', '')):
        return True
    n = g('natural')
    if n in ('cave_entrance', 'spring'):
        return True
    if g('amenity') in ('food_bank', 'hunting_stand'):
        return True
    if 'name' not in t:
        return False
    return (
        g('tunnel') == 'yes' or n == 'water' or g('waterway') == 'river'
        or g('leisure') == 'nature_reserve' or g('boundary') in ('national_park', 'protected_area')
        or g('hunting') == 'yes'
    )


def tag_dict(o):
    return {t.k: t.v for t in o.tags}


def bbox(nodes):
    lo_lat = lo_lon = 999.0
    hi_lat = hi_lon = -999.0
    for n in nodes:
        loc = n.location
        if not loc.valid():
            continue
        if loc.lat < lo_lat: lo_lat = loc.lat
        if loc.lat > hi_lat: hi_lat = loc.lat
        if loc.lon < lo_lon: lo_lon = loc.lon
        if loc.lon > hi_lon: hi_lon = loc.lon
    return None if hi_lat < -900 else (lo_lat, lo_lon, hi_lat, hi_lon)


def main(src, dst):
    # 1. relations
    rels = {}
    member_ways = set()
    for r in osmium.FileProcessor(src, osmium.osm.RELATION):
        tags = tag_dict(r)
        if tags.get('type') not in ('multipolygon', 'boundary', 'site') or not want(tags):
            continue
        refs = [m.ref for m in r.members if m.type == 'w' and m.role in ('outer', '')]
        if not refs:
            continue
        rels[r.id] = (tags, refs)
        member_ways.update(refs)
    print(f'relations: {len(rels)} candidates, {len(member_ways)} member ways')

    out = open(dst, 'w', encoding='utf-8')
    n_out = 0
    seen_river = set()

    def emit(typ, oid, lat, lng, tags):
        nonlocal n_out
        if tags.get('waterway') == 'river' and tags.get('name'):
            k = (tags['name'], math.floor(lat / 0.1), math.floor(lng / 0.1))
            if k in seen_river:
                return
            seen_river.add(k)
        slim = {k: tags[k] for k in KEEP if k in tags}
        out.write(json.dumps({'type': typ, 'id': oid, 'lat': round(lat, 5), 'lon': round(lng, 5), 'tags': slim}, separators=(',', ':'), ensure_ascii=False) + '\n')
        n_out += 1

    # 2. nodes and ways (filtered in C++)
    fp = osmium.FileProcessor(src, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(TagFilter(*PAIRS))
    for o in fp:
        tags = tag_dict(o)
        if not want(tags):
            continue
        if o.is_node():
            if o.location.valid():
                emit('node', o.id, o.location.lat, o.location.lon, tags)
        else:
            b = bbox(o.nodes)
            if b:
                emit('way', o.id, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, tags)

    # 3. member ways -> relation centres
    if rels:
        boxes = {}
        fp = osmium.FileProcessor(src, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(EntityFilter(osmium.osm.WAY))
        for w in fp:
            if w.id in member_ways:
                b = bbox(w.nodes)
                if b:
                    boxes[w.id] = b
        for rid, (tags, refs) in rels.items():
            bs = [boxes[x] for x in refs if x in boxes]
            if not bs:
                continue
            lat = (min(b[0] for b in bs) + max(b[2] for b in bs)) / 2
            lng = (min(b[1] for b in bs) + max(b[3] for b in bs)) / 2
            emit('relation', rid, lat, lng, tags)
    out.close()
    print(f'{src}: {n_out} candidates -> {dst}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('usage: extract.py in.osm.pbf out.ndjson')
    main(sys.argv[1], sys.argv[2])
