// THE NUCLEAR-DETONATION MODEL — pure maths, no React, no network, no map library.
//
// Everything that draws a nuclear-effects ring anywhere on the site (the street map, the
// 3D globe, the azimuthal world map, the small local-results map) and the survival guide's
// own diagram reads its numbers from here, so a ring can never disagree with the book.
//
// ── WHERE THE NUMBERS COME FROM ─────────────────────────────────────────────
// Blast and thermal ranges are the public, declassified Glasstone & Dolan, "The Effects of
// Nuclear Weapons" (US DoD/AEC, 1977) values for an AIR BURST AT THE OPTIMUM HEIGHT, as
// tabulated for 1 kt, 20 kt, 1 Mt and 20 Mt (en.wikipedia.org/wiki/Effects_of_nuclear_explosions,
// "Summary of the effects"). Between and beyond those four yields we interpolate on a
// log–log line, which is exactly how a power law (the cube-root scaling the physics follows)
// looks — so at the four published yields the rings are the published numbers.
//
//                       1 kt    20 kt    1 Mt    20 Mt      (ground range, km)
//   20 psi  (levelled)   0.2     0.6     2.4      6.4
//    5 psi  (collapse)   0.6     1.7     6.2     17
//    1 psi  (windows)    1.7     4.7    17       47
//   3rd-degree burns     0.6     2.5    12       38
//
// The fireball is the Glasstone & Dolan maximum air-burst radius (a 1 Mt fireball is about
// 5,700 ft / 1.74 km across, so 0.87 km radius), scaled as yield^0.4. The ~500 rem prompt
// radiation range and the fallout plume are PLANNING-GRADE fits: good to a factor of ~1.5,
// shaped by weather and terrain in real life, and labelled that way wherever they are shown.
//
// WHAT THIS IS NOT: a targeting tool or a forecast. It answers one question — "if a bomb of
// this size went off at this point, which of my surroundings would be in which zone, and
// what should I do?" — which is what civil-defence guidance (Ready.gov, FEMA, the US HHS
// REMM zones) tells people to understand BEFORE it happens.

const KT = [1, 20, 1000, 20000];
const TABLE = {
  heavy: [0.2, 0.6, 2.4, 6.4],
  moderate: [0.6, 1.7, 6.2, 17],
  light: [1.7, 4.7, 17, 47],
  burn: [0.6, 2.5, 12, 38],
};

export const MIN_KT = 0.1;
export const MAX_KT = 100000; // 100 Mt — twice the largest bomb ever tested.

const clampKt = (kt) => Math.max(MIN_KT, Math.min(MAX_KT, Number(kt) || 1000));

/** Log–log interpolation through the published points; end slopes extend past them. */
function interp(row, kt) {
  const x = Math.log(clampKt(kt));
  const xs = KT.map(Math.log);
  const ys = row.map(Math.log);
  let i = 0;
  if (x >= xs[xs.length - 1]) i = xs.length - 2;
  else if (x > xs[0]) while (x > xs[i + 1]) i += 1;
  const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return Math.exp(ys[i] + t * (ys[i + 1] - ys[i]));
}

/** A ground burst throws energy into the ground and loses the air-burst height gain: smaller
 *  blast and thermal ranges, a bigger fireball, and a crater with a heavy fallout plume. */
const SURFACE = { blast: 0.8, thermal: 0.7, fireball: 1.15 };

export const YIELD_PRESETS = [
  { id: 'hiroshima', kt: 15, label: '15 kt', name: 'Hiroshima, 1945' },
  { id: 'k100', kt: 100, label: '100 kt', name: 'Low-yield warhead' },
  { id: 'k300', kt: 300, label: '300 kt', name: 'Typical modern warhead' },
  { id: 'mt1', kt: 1000, label: '1 Mt', name: 'One megaton' },
  { id: 'mt5', kt: 5000, label: '5 Mt', name: 'Largest strategic warheads' },
  { id: 'mt50', kt: 50000, label: '50 Mt', name: 'Tsar Bomba, 1961 — the largest ever tested' },
];

export const DENSITIES = [
  { id: 'rural', label: 'Rural', perKm2: 60, note: 'farmland, small towns' },
  { id: 'suburb', label: 'Suburb', perKm2: 1500, note: 'houses with yards' },
  { id: 'city', label: 'City', perKm2: 4000, note: 'a typical large city' },
  { id: 'dense', label: 'Dense city', perKm2: 10000, note: 'New York, Tokyo inner wards' },
  { id: 'core', label: 'City core', perKm2: 25000, note: 'downtown, daytime' },
];

export const WINDS = [
  ['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315],
];

export function formatYield(kt) {
  if (kt >= 1000) {
    const mt = kt / 1000;
    return `${Number.isInteger(mt) ? mt : mt.toFixed(mt < 10 ? 1 : 0)} Mt`;
  }
  return `${kt >= 10 ? Math.round(kt) : +kt.toFixed(1)} kt`;
}

const KM_PER_MI = 1.609344;
/** "6.2 km" / "3.9 mi" — one decimal under 10, none above. */
export function formatDistance(km, unit = 'mi') {
  const v = unit === 'km' ? km : km / KM_PER_MI;
  const u = unit === 'km' ? 'km' : 'mi';
  if (v < 0.1) return `${Math.round(v * (unit === 'km' ? 1000 : 5280))} ${unit === 'km' ? 'm' : 'ft'}`;
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u}`;
}

/**
 * The zones for one detonation, OUTERMOST FIRST (so a map can paint them in order and the
 * inner, worse zone ends up on top). `radiusKm` is ground range from ground zero.
 */
export function zonesFor({ kt = 1000, burst = 'air' } = {}) {
  const k = clampKt(kt);
  const ground = burst === 'surface';
  const b = ground ? SURFACE.blast : 1;
  const th = ground ? SURFACE.thermal : 1;
  const heavy = interp(TABLE.heavy, k) * b;
  const moderate = interp(TABLE.moderate, k) * b;
  const light = interp(TABLE.light, k) * b;
  const burn = interp(TABLE.burn, k) * th;
  const fireball = 0.87 * (k / 1000) ** 0.4 * (ground ? SURFACE.fireball : 1);
  // ~500 rem prompt radiation: ground range, with the air-burst height already taken out.
  const radiation = Math.min(heavy * 1.05, 0.8 * k ** 0.153);

  return [
    {
      id: 'light', radiusKm: light, colour: '#facc15', fill: 0.10, name: 'Light damage', gauge: '1 psi',
      summary: 'Windows shatter; flying glass is the main danger. Doors and roofs damaged, lightly built walls cracked.',
      survive: 'Most people survive the blast if they are not at a window. Expect injuries from glass, fires, and a long wait for help.',
      odds: 'Roughly 95%+ survive the blast itself',
    },
    {
      id: 'burn', radiusKm: burn, colour: '#ec4899', fill: 0, dashed: true, name: 'Flash burns', gauge: '3rd-degree',
      summary: 'Bare skin facing the flash gets third-degree burns; dry paper, leaves and fabric ignite. (Overlaps the other zones.)',
      survive: 'Anything between you and the flash — a wall, a car, even a table — stops the burn. Look away and get behind cover the instant it flashes.',
      odds: 'Survivable with shelter from the flash; a burn centre is a long way off',
    },
    {
      id: 'moderate', radiusKm: moderate, colour: '#f97316', fill: 0.16, name: 'Moderate damage', gauge: '5 psi',
      summary: 'Most houses and light commercial buildings collapse; people and vehicles are thrown. Fires everywhere; streets blocked by rubble.',
      survive: 'About half the people here die at once. Odds improve sharply in a basement, a reinforced concrete interior room or a tunnel.',
      odds: 'About 50% in the open or a house; far better in a basement',
    },
    {
      id: 'heavy', radiusKm: heavy, colour: '#ef4444', fill: 0.26, name: 'Severe damage', gauge: '20 psi',
      summary: 'Even reinforced concrete buildings are wrecked or flattened. Rubble can be 30 ft deep; nothing above ground is usable.',
      survive: 'Survival is very unlikely above ground. Only deep, hardened spaces (deep subway, tunnels, bunkers) give a chance.',
      odds: 'Under 2% above ground; possible only in deep hardened shelter',
    },
    {
      id: 'radiation', radiusKm: radiation, colour: '#a855f7', fill: 0, dashed: true, name: 'Prompt radiation', gauge: '~500 rem',
      summary: 'A radiation dose from the burst itself (arrives within a second) that kills roughly half of those exposed within weeks. At megaton sizes it falls inside the blast-destroyed zone, so blast and heat kill first.',
      survive: 'Distance and dense material (earth, concrete) cut it. Deep shelter is the only real protection.',
      odds: 'About 50% die within weeks if unshielded; most are already dead from blast',
    },
    {
      id: 'fireball', radiusKm: fireball, colour: '#fff7ed', fill: 0.55, name: 'Fireball', gauge: 'max size',
      summary: 'Everything is vaporised or melted. A ground burst also digs a crater and sucks up tonnes of earth that becomes fallout.',
      survive: 'No survival.',
      odds: 'None',
    },
  ];
}

/** Idealised "dangerous fallout" plume for a GROUND burst — null for an air burst. */
export function falloutFor({ kt = 1000, burst = 'air' } = {}) {
  if (burst !== 'surface') return null;
  const s = clampKt(kt) / 1000;
  return {
    id: 'fallout', colour: '#84cc16', name: 'Dangerous fallout',
    lengthKm: 120 * s ** 0.45,
    widthKm: 18 * s ** 0.4,
    summary: 'The cigar-shaped area downwind where an UNSHELTERED person gets a disabling or lethal dose within a day or two. Real plumes are lumpy and shift with the wind; the boundary is a planning line, not a wall.',
    survive: 'Get inside the strongest, densest building you can reach — a basement or the middle of a big building — and STAY for at least 24 hours (up to 2 weeks if told to). Radiation falls off fast: 7× the time means ~10× less.',
    odds: 'Sheltered, most survive; unsheltered, a lethal dose within 1–2 days',
  };
}

// ── geometry (spherical earth, good to well under a pixel at these sizes) ───

const R_EARTH = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** The point `distKm` from (lat, lng) along `bearingDeg` (0 = north, 90 = east). */
export function destination(lat, lng, bearingDeg, distKm) {
  const d = distKm / R_EARTH;
  const b = rad(bearingDeg);
  const p1 = rad(lat);
  const l1 = rad(lng);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [((deg(l2) + 540) % 360) - 180, deg(p2)];
}

/** A closed ring of [lng, lat] points, `radiusKm` from the centre. */
export function circleRing(lat, lng, radiusKm, steps = 90) {
  const ring = [];
  for (let i = 0; i < steps; i += 1) ring.push(destination(lat, lng, (360 * i) / steps, radiusKm));
  ring.push(ring[0]);
  return ring;
}

/** The fallout plume as a closed ring: an ellipse that starts a little upwind of ground zero
 *  and runs `lengthKm` downwind. `windToDeg` is the direction the wind blows TOWARD. */
export function falloutRing(lat, lng, fallout, windToDeg = 90, steps = 72) {
  const a = fallout.lengthKm * 0.55;
  const bAxis = fallout.widthKm / 2;
  const centreAlong = fallout.lengthKm * 0.45;
  const ring = [];
  for (let i = 0; i < steps; i += 1) {
    const t = (2 * Math.PI * i) / steps;
    const along = centreAlong + a * Math.cos(t); // km downwind of ground zero
    const across = bAxis * Math.sin(t); // km to the wind's right
    const dist = Math.hypot(along, across);
    const bearing = windToDeg + deg(Math.atan2(across, along));
    ring.push(destination(lat, lng, bearing, dist));
  }
  ring.push(ring[0]);
  return ring;
}

/** GeoJSON for every zone (+ fallout), outermost first. Properties carry the paint. */
export function zonesGeoJSON({ lat, lng, kt, burst, windToDeg }) {
  const features = [];
  for (const z of zonesFor({ kt, burst })) {
    features.push({
      type: 'Feature',
      properties: { id: z.id, colour: z.colour, fill: z.fill, dashed: !!z.dashed, name: z.name },
      geometry: { type: 'Polygon', coordinates: [circleRing(lat, lng, z.radiusKm)] },
    });
  }
  const f = falloutFor({ kt, burst });
  if (f) {
    features.unshift({
      type: 'Feature',
      properties: { id: f.id, colour: f.colour, fill: 0.14, dashed: true, name: f.name },
      geometry: { type: 'Polygon', coordinates: [falloutRing(lat, lng, f, windToDeg)] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** The [west, south, east, north] box that holds the whole blast picture (fallout excluded —
 *  at megaton sizes a plume would zoom the map out past the damage you came to see). */
export function blastBounds({ lat, lng, kt, burst }) {
  const r = Math.max(...zonesFor({ kt, burst }).map((z) => z.radiusKm));
  const n = destination(lat, lng, 0, r)[1];
  const s = destination(lat, lng, 180, r)[1];
  const e = destination(lat, lng, 90, r)[0];
  const w = destination(lat, lng, 270, r)[0];
  return [w, s, e, n];
}

/** Great-circle distance in km. */
export function distanceKm(aLat, aLng, bLat, bLng) {
  const dp = rad(bLat - aLat);
  const dl = rad(bLng - aLng);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dl / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ── people ──────────────────────────────────────────────────────────────────

/** Share of the people in each band who are killed / hurt in the first day, with no medical
 *  help. Planning-grade assumptions informed by the 1979 OTA study and Hiroshima/Nagasaki
 *  surveys — shown in the app so nobody mistakes them for a measurement. */
export const CASUALTY_RATES = {
  heavy: { killed: 0.98, injured: 0.02 },
  moderate: { killed: 0.5, injured: 0.4 },
  lightBurned: { killed: 0.15, injured: 0.45 }, // 1–5 psi AND inside the flash-burn radius
  light: { killed: 0.05, injured: 0.25 },
};

const area = (r) => Math.PI * r * r;

/**
 * First-day deaths and injuries for a uniform population density (people per km²).
 * It deliberately UNDER-counts: it leaves out fallout, lack of medical care, collapsing
 * infrastructure and the people who die in the following weeks — in Hiroshima those later
 * deaths roughly equalled the first-day ones.
 */
export function estimateCasualties({ kt = 1000, burst = 'air', perKm2 = 4000 } = {}) {
  const z = Object.fromEntries(zonesFor({ kt, burst }).map((x) => [x.id, x.radiusKm]));
  const aHeavy = area(z.heavy);
  const aMod = area(z.moderate) - aHeavy;
  const aLightAll = area(z.light) - area(z.moderate);
  const burnReach = Math.min(z.burn, z.light);
  const aLightBurned = Math.max(0, area(burnReach) - area(z.moderate));
  const aLight = Math.max(0, aLightAll - aLightBurned);
  const R = CASUALTY_RATES;
  const killed = perKm2 * (aHeavy * R.heavy.killed + aMod * R.moderate.killed + aLightBurned * R.lightBurned.killed + aLight * R.light.killed);
  const injured = perKm2 * (aHeavy * R.heavy.injured + aMod * R.moderate.injured + aLightBurned * R.lightBurned.injured + aLight * R.light.injured);
  const exposed = perKm2 * area(z.light);
  return { killed, injured, exposed, areaKm2: area(z.light) };
}

/** "≈ 570,000" — two significant figures, never false precision. */
export function roundPeople(n) {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 100) return String(Math.round(n));
  const mag = 10 ** (Math.floor(Math.log10(n)) - 1);
  return (Math.round(n / mag) * mag).toLocaleString('en-US');
}

/** Which band a distance falls in, with what to expect and what to do. */
export function verdictAt(distKm, { kt = 1000, burst = 'air' } = {}) {
  const zones = zonesFor({ kt, burst });
  const by = Object.fromEntries(zones.map((z) => [z.id, z]));
  const band = ['fireball', 'heavy', 'moderate', 'light'].map((id) => by[id]).find((z) => distKm <= z.radiusKm) || null;
  const burned = distKm <= by.burn.radiusKm;
  // The blast wave travels at about the speed of sound (0.34 km/s) once it has weakened; the
  // flash arrives at the speed of light. The gap is the warning you get.
  const warnSeconds = Math.round(distKm / 0.343);
  return { band, burned, warnSeconds, fallout: falloutFor({ kt, burst }) };
}

/** The flash-to-blast gap, said in words. */
export function warningText(distKm) {
  const s = Math.round(distKm / 0.343);
  if (s < 3) return 'no warning — the blast arrives with the flash';
  if (s < 90) return `about ${s} seconds between the flash and the blast wave`;
  return `about ${(s / 60).toFixed(1)} minutes between the flash and the blast wave`;
}
