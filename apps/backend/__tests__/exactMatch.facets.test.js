/**
 * REPORTED 2026-12-04: "tom tom api key signup" (and "tomtom api key signup") on
 * the live site ranked govinfo, USDA, NREL and other government signup pages
 * ahead of TomTom's own. The results held TomTom pages (42 of 87), but each
 * TomTom page matched 3 of 4 words (tomtom api key) and each government page
 * matched 3 of 4 (api key signup), and inside a crowd of generic signup pages
 * "signup" looked rarer than "tomtom" and so outweighed it.
 *
 * Words that name a KIND of page (api, key, signup, tutorial...) now weigh half
 * of the word that names the SUBJECT.
 */
const { orderByExactMatch, exactMatch, queryKeywords } = require('../services/exactMatch');

const generic = (host, name) => ({
  title: `API Key Signup | ${name}`,
  snippet: `Use the form below to sign up for an API key and get started with ${name}.`,
  url: `https://${host}/api-signup`,
  finalScore: 0.578,
});

const tomtom = (host, title, path) => ({
  title,
  snippet: 'Create a TomTom account, then copy your API key from the developer dashboard.',
  url: `https://${host}${path}`,
  finalScore: 0.578,
});

// Live, 42 of 87 results mentioned TomTom, so "tomtom" was COMMON in the result set while
// "signup" was rarer. That is what let the generic pages win; a handful of TomTom pages
// would not reproduce it.
const manyTomTom = () => Array.from({ length: 30 }, (_, i) => tomtom(
  `docs${i}.example.org`, `TomTom Search API key example ${i}`, `/tomtom/${i}`,
));

const crowd = () => [
  ...manyTomTom(),
  generic('www.govinfo.gov', 'GovInfo'),
  generic('sftool.gov', 'GSA Sustainable Facilities Tool'),
  generic('fdc.nal.usda.gov', 'USDA FoodData Central'),
  generic('api.data.gov', 'api.data.gov'),
  generic('developer.nrel.gov', 'NREL Developer Network'),
  generic('www.census.gov', 'Census Bureau'),
  tomtom('developer.tomtom.com', 'How to get a TomTom API key', '/how-to-get-tomtom-api-key'),
  tomtom('mapsmarker.com', 'How to register a TomTom API key', '/tomtom-api-key'),
  tomtom('developer.tomtom.com', 'TomTom API keys | Developer Portal', '/keys'),
];

const isTomTom = (r) => /tomtom/i.test(r.title + r.url);

describe('subject words outrank facet words', () => {
  it.each(['tomtom api key signup', 'tom tom api key signup'])(
    '"%s" puts the TomTom pages ahead of generic signup pages',
    (query) => {
      const out = orderByExactMatch(query, crowd());
      expect(out.slice(0, 10).every(isTomTom)).toBe(true);
    },
  );

  it('does not drop or duplicate anything', () => {
    const input = crowd();
    const out = orderByExactMatch('tom tom api key signup', input);
    expect(out).toHaveLength(input.length);
    expect(new Set(out.map((r) => r.url + r.title)).size).toBe(new Set(input.map((r) => r.url + r.title)).size);
  });
});

describe('"tom tom" typed, "TomTom" written', () => {
  it('counts the joined word for both typed words, even though the keywords de-duplicate', () => {
    expect(queryKeywords('tom tom api')).toEqual(['tom', 'api']);
    const m = exactMatch('tom tom api', { title: 'TomTom API', snippet: '', url: 'https://x.com/' });
    expect(m.matched).toBe(2);
    expect(m.inTitle).toBe(2);
  });
});

describe('what must not change', () => {
  it('a query made only of facet words keeps its existing order', () => {
    const input = [
      { title: 'API key signup', snippet: 'sign up', url: 'https://a.com/', finalScore: 0.2 },
      { title: 'API key signup', snippet: 'sign up', url: 'https://b.com/', finalScore: 0.9 },
    ];
    const out = orderByExactMatch('api key signup', input);
    expect(out[0].url).toBe('https://b.com/'); // tie on words, so the blended score still decides
  });

  it('a page holding the subject still beats one that merely shares a facet word', () => {
    const input = [
      { title: 'Free tutorial', snippet: 'a tutorial on many things', url: 'https://a.com/', finalScore: 0.9 },
      { title: 'Python tutorial', snippet: 'learn python', url: 'https://b.com/', finalScore: 0.1 },
    ];
    expect(orderByExactMatch('python tutorial', input)[0].url).toBe('https://b.com/');
  });
});
