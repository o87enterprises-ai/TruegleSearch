/**
 * A full page from ONE engine is not coverage. The check said "topping up from
 * API providers", but the free top-up only counted rows, so with 20+ rows from
 * Bing alone it asked for nothing (2026-12-04).
 */
const freeSearch = require('../services/freeSearchApis');
const SearchService = require('../services/SearchService');

const rows = (engines) => ({
  results: Array.from({ length: 22 }, (_, i) => ({
    title: `kakapo egg ${i}`,
    url: `https://ex${i}.org/kakapo-egg`,
    content: 'kakapo egg',
    engine: engines[i % engines.length],
  })),
});

const run = async (engines) => {
  const svc = new SearchService();
  Object.assign(svc, { searxngUrl: 'http://sx.test', searxngPrimary: true });
  jest.spyOn(svc, 'performSearXNGSearch').mockResolvedValue(rows(engines));
  await svc.performSearch('kakapo egg', { category: 'web' }, 'blue-pill');
};

describe('free backup when only one engine answers', () => {
  let topUp;
  beforeEach(() => {
    jest.spyOn(freeSearch, 'configured').mockReturnValue(['tavily']);
    topUp = jest.spyOn(freeSearch, 'topUp').mockResolvedValue([]);
  });
  afterEach(() => jest.restoreAllMocks());

  it('asks Tavily alone for one call on a full single-engine page', async () => {
    await run(['bing']);
    expect(topUp).toHaveBeenCalledTimes(1);
    expect(topUp.mock.calls[0][2]).toMatchObject({ needed: 1, only: ['tavily'] });
  });

  it('spends nothing when two engines fill the page', async () => {
    await run(['bing', 'google']);
    expect(topUp).not.toHaveBeenCalled();
  });
});
