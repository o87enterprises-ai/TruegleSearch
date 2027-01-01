const mockUploads = jest.fn();
jest.mock('../services/YouTubeGateway', () => ({ channelUploads: (id) => mockUploads(id) }));
const { fetchFunLane, __cache } = require('../services/FunVideos');
const CHANNELS = require('../config/funChannels');

const feed = (id, titles) => ({
  kind: 'invidious',
  data: titles.map((title, i) => ({ videoId: `${id}`.slice(-9) + `0${i}`, title, published: 1700000000 - i })),
});

beforeEach(() => { __cache.items = null; mockUploads.mockReset(); });

test('one clip from each channel before any channel repeats; political titles dropped', async () => {
  mockUploads.mockImplementation(async (id) => feed(id, ['Trump rally fail', 'Puppy meets kitten', 'Best trick shot']));
  const { items } = await fetchFunLane('', CHANNELS.length);
  expect(new Set(items.map((p) => p.author)).size).toBe(CHANNELS.length);
  expect(items.map((p) => p.title)).not.toContain('Trump rally fail');
  expect(items[0].platform).toBe('Fun Clips');
});

test('a failing channel is absent, and a typed search gets no clips', async () => {
  mockUploads.mockImplementation(async (id) => {
    if (id === CHANNELS[0].channelId) throw new Error('down');
    return feed(id, ['Puppy meets kitten']);
  });
  expect((await fetchFunLane('', 50)).items).toHaveLength(CHANNELS.length - 1);
  expect((await fetchFunLane('nvidia', 50)).items).toEqual([]);
});
