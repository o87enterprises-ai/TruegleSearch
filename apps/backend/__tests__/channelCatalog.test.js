// A channel is read from YouTube once and from the database after that.
const mockStore = { videos: new Map(), state: null, down: false };

// A small stand-in for the five statements ChannelCatalog runs.
jest.mock('../db/connection', () => ({
  query: async (sql, p = []) => {
    if (mockStore.down) throw new Error('db down');
    const s = mockStore;
    if (sql.startsWith('CREATE')) return { rows: [] };
    if (sql.startsWith('INSERT INTO channel_videos')) {
      return {
        rows: p[1].map((id, i) => {
          const inserted = !s.videos.has(id);
          s.videos.set(id, { video_id: id, title: p[2][i], published: p[3][i] });
          return { inserted };
        }),
      };
    }
    if (sql.startsWith('INSERT INTO channel_catalog')) { s.state = { next_token: p[1], built_at: p[2], checked_at: p[3] }; return { rows: [] }; }
    if (sql.startsWith('SELECT next_token')) return { rows: s.state ? [s.state] : [] };
    if (sql.startsWith('SELECT count')) return { rows: [{ n: s.videos.size }] };
    if (sql.startsWith('DELETE FROM channel_videos')) { s.videos.clear(); return { rows: [] }; }
    if (sql.startsWith('DELETE FROM channel_catalog')) { s.state = null; return { rows: [] }; }
    if (sql.startsWith('SELECT video_id')) {
      const rows = [...s.videos.values()].sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
      return { rows: rows.slice(p[2], p[2] + p[1]) };
    }
    throw new Error(`unexpected sql: ${sql}`);
  },
}));

const catalog = require('../services/ChannelCatalog');

// A channel of `size` uploads; video n-1 is the newest. Pages of 50, newest first.
function channel(size) {
  const youtube = { size, calls: 0, fail: null };
  youtube.fetchPage = async (_id, token) => {
    youtube.calls += 1;
    if (youtube.fail) throw youtube.fail;
    const from = Number(token || 0);
    const videos = [];
    for (let i = from; i < Math.min(from + 50, youtube.size); i += 1) {
      const n = youtube.size - 1 - i;
      videos.push({ videoId: `v${n}`, title: `Upload ${n}`, published: new Date(1e12 + n * 60000).toISOString() });
    }
    return { videos, nextPageToken: from + 50 < youtube.size ? String(from + 50) : null };
  };
  return youtube;
}

const NOW = 2e12;

beforeEach(() => {
  mockStore.videos.clear(); mockStore.state = null; mockStore.down = false;
  catalog.__resetTables();
});

test('a page is paid for once, then served from the database', async () => {
  const yt = channel(120);
  const first = await catalog.read('UCx', 0, 50, yt.fetchPage, NOW);
  expect(first.videos).toHaveLength(50);
  expect(first.videos[0].url).toBe('https://www.youtube.com/watch?v=v119');
  expect(first.nextOffset).toBe(50);
  const spent = yt.calls;

  const again = await catalog.read('UCx', 0, 50, yt.fetchPage, NOW + 1000);
  expect(again.videos).toHaveLength(50);
  expect(yt.calls).toBe(spent);
});

test('walking to the end stores the whole channel', async () => {
  const yt = channel(120);
  await catalog.read('UCx', 0, 50, yt.fetchPage, NOW);
  const rest = await catalog.read('UCx', 50, 500, yt.fetchPage, NOW);
  expect(rest.videos).toHaveLength(70);
  expect(rest.nextOffset).toBeNull();
  expect(yt.calls).toBe(3);
  await catalog.read('UCx', 0, 500, yt.fetchPage, NOW);
  expect(yt.calls).toBe(3);
});

test('after six hours one request picks up new uploads', async () => {
  const yt = channel(60);
  await catalog.read('UCx', 0, 500, yt.fetchPage, NOW);
  yt.size = 63;
  const spent = yt.calls;
  const later = await catalog.read('UCx', 0, 500, yt.fetchPage, NOW + catalog.CHECK_MS + 1);
  expect(later.videos[0].videoId).toBe('v62');
  expect(later.videos).toHaveLength(63);
  expect(yt.calls).toBe(spent + 1);
});

test('after thirty days the list is rebuilt', async () => {
  const yt = channel(60);
  await catalog.read('UCx', 0, 500, yt.fetchPage, NOW);
  yt.size = 10; // 50 were deleted from YouTube
  const later = await catalog.read('UCx', 0, 500, yt.fetchPage, NOW + catalog.MAX_AGE_MS + 1);
  expect(later.videos).toHaveLength(10);
});

test('out of quota: stored videos are still served; nothing stored is an error', async () => {
  const yt = channel(120);
  await catalog.read('UCx', 0, 50, yt.fetchPage, NOW);
  yt.fail = Object.assign(new Error('DataAPI 403'), { status: 403 });
  const hit = await catalog.read('UCx', 0, 500, yt.fetchPage, NOW);
  expect(hit.videos.length).toBeGreaterThanOrEqual(50);
  expect(hit.nextOffset).not.toBeNull();

  mockStore.videos.clear(); mockStore.state = null;
  await expect(catalog.read('UCx', 0, 50, yt.fetchPage, NOW)).rejects.toThrow('403');
});

test('no database: null, so the route reads YouTube itself', async () => {
  mockStore.down = true;
  expect(await catalog.read('UCx', 0, 50, channel(5).fetchPage, NOW)).toBeNull();
});
