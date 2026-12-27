const fs = require('fs');
const path = require('path');
const roster = require('../config/creatorsRoster');

// The two rosters are kept in step by hand; a creator missing here has a pill that loads nothing.
test('every creator on the website is in the server roster with the same channel', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../frontend/src/content/creators.js'), 'utf8');
  const front = [...src.matchAll(/slug: '([^']+)'[\s\S]*?channelId: '([^']+)'/g)].map((m) => [m[1], m[2]]);
  expect(front.length).toBeGreaterThan(20);
  expect(Object.fromEntries(roster.map((c) => [c.slug, c.channelId]))).toEqual(Object.fromEntries(front));
});

test('both rosters put each creator in the same categories', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../frontend/src/content/creators.js'), 'utf8');
  const front = [...src.matchAll(/slug: '([^']+)'[\s\S]*?featured: (?:true|false),(?: categories: \[([^\]]*)\])?/g)]
    .map((m) => [m[1], [...(m[2] || '').matchAll(/'([^']+)'/g)].map((x) => x[1])]);
  expect(Object.fromEntries(roster.map((c) => [c.slug, c.categories || []]))).toEqual(Object.fromEntries(front));
});
