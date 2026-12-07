// "What is typically here" for lakes, reserves and hunting areas.
//
// HONESTY: OpenStreetMap says WHERE a lake or reserve is, not what lives in it. These notes
// are general knowledge keyed to the climate band of the pin's latitude plus the kind of
// place. They are a starting point for someone who has never been there — not a survey of
// the site, and not legal permission. Seasons, licences, bag limits and bans vary by place;
// hunting, fishing and foraging are illegal in many of the areas mapped here.

/** Rough climate band from latitude alone (no network, no data file). */
export function bandFor(lat) {
  const a = Math.abs(lat);
  if (a < 23.5) return 'tropical';
  if (a < 40) return 'warm';
  if (a < 55) return 'cool';
  if (a < 66) return 'boreal';
  return 'arctic';
}

export const BAND_LABEL = {
  tropical: 'tropical', warm: 'warm-temperate', cool: 'cool-temperate', boreal: 'northern forest', arctic: 'arctic',
};

const FISH = {
  tropical: 'tilapia, catfish, carp, snakehead',
  warm: 'bass, bluegill and other panfish, catfish, carp; trout in cold upland streams',
  cool: 'trout, bass, pike, walleye, perch, panfish',
  boreal: 'pike, walleye, whitefish, lake trout, grayling, char',
  arctic: 'Arctic char, whitefish, grayling',
};
const GAME = {
  tropical: 'wild pig, deer, small mammals, game birds',
  warm: 'white-tailed deer, feral hog, turkey, quail, rabbit, squirrel, dove, ducks and geese',
  cool: 'deer, elk (in the west), turkey, grouse, pheasant, rabbit, squirrel, ducks and geese',
  boreal: 'moose, caribou, deer in the south, snowshoe hare, grouse, ptarmigan, beaver',
  arctic: 'caribou, muskox, arctic hare, ptarmigan, geese',
};
const FORAGE = {
  tropical: 'fruit trees, palms, bamboo shoots, root crops (many look-alikes are toxic)',
  warm: 'acorns, hickory and pecan nuts, persimmon, berries, wild greens, cattail',
  cool: 'acorns, hazelnuts, berries, wild greens, cattail, maple and birch sap in spring',
  boreal: 'blueberries, cranberries, cloudberries, spruce tips, birch sap, firewood',
  arctic: 'berries, willow, lichens (poor food); wood is scarce',
};

/** { title, lines: [[label, text], …] } or null when there is nothing useful to add. */
export function fieldNote(item) {
  if (!item || !['fresh', 'reserve', 'hunting'].includes(item.cat)) return null;
  const band = bandFor(item.lat);
  const zone = BAND_LABEL[band];
  const lines = [];
  if (item.cat === 'fresh') {
    lines.push(['Fish', `${FISH[band]} (typical for a ${zone} climate).`]);
    lines.push(['Wildlife', 'Waterfowl, beaver, muskrat and deer come to drink; shorelines hold cattail, reeds and clay.']);
    lines.push(['Care', 'Rivers flood and change course; ice is rarely safe. Avoid green scum (toxic algae). Brackish or salty water cannot be drunk.']);
  } else if (item.cat === 'reserve') {
    lines.push(['Wildlife', `${GAME[band]} are typical for a ${zone} climate, and protected land often holds more of it.`]);
    lines.push(['Resources', `Water, firewood, shelter and food plants (${FORAGE[band]}).`]);
    lines.push(['Rules', 'Hunting, fishing, fires, foraging and camping are often restricted or banned in reserves and parks. Rangers and wardens know the land: they are a source of help, not just rules.']);
  } else {
    lines.push(['Game', `${GAME[band]} (typical for a ${zone} climate).`]);
    lines.push(['Also', `Water and ${FORAGE[band]}.`]);
    lines.push(['Rules', 'Normally needs a licence, an open season and a hunter-safety course. Wear blaze orange in season and never shoot toward houses or roads.']);
  }
  if (item.species) lines.unshift(['Mapped species', item.species]);
  return { title: `What is typically here (${zone} climate)`, lines };
}
