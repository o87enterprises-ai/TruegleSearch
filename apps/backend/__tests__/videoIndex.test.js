// Truegle's own video index (migration 030): what gets written, when it is read,
// and that it can never record anything about a person.
const fs = require('fs');
const path = require('path');

const mockQuery = jest.fn();
const mockLookup = jest.fn();
jest.mock('../db/connection', () => ({ query: (...a) => mockQuery(...a) }));
jest.mock('../services/OembedService', () => ({ lookup: (...a) => mockLookup(...a) }));
const VideoIndex = require('../services/VideoIndex');

beforeEach(() => {
  mockQuery.mockReset(); mockQuery.mockResolvedValue({ rows: [] });
  mockLookup.mockReset();
});

const yt = (extra = {}) => ({ url: 'https://www.youtube.com/watch?v=abcdefghijk', title: 'A song', source: 'youtube', channel: 'Artist', ...extra });
const insert = () => mockQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO video_index'));

describe('keyFromUrl', () => {
  it.each([
    ['https://youtu.be/abcdefghijk', 'youtube:abcdefghijk'],
    ['https://m.youtube.com/shorts/abcdefghijk', 'youtube:abcdefghijk'],
    ['https://player.vimeo.com/video/123456789', 'vimeo:123456789'],
    ['https://www.dailymotion.com/video/x8abcde_some-title', 'dailymotion:x8abcde'],
    ['https://evilyoutube.com/watch?v=abcdefghijk', null],
    ['https://www.youtube.com/@channel', null],
    ['not a url', null],
  ])('%s', (url, key) => expect(VideoIndex.keyFromUrl(url)).toBe(key));
});

describe('add', () => {
  it('writes one row per video, marking API data so it can expire', async () => {
    const n = await VideoIndex.add([
      yt(),
      yt({ url: 'https://youtu.be/abcdefghijk', source: 'brave', channel: undefined }),
      { url: 'https://www.dailymotion.com/video/x8abcde', title: 'Clip - Dailymotion', source: 'searxng' },
      { url: 'https://example.com/page', title: 'Not a video' },
    ]);
    expect(n).toBe(2);
    const [, args] = insert();
    expect(args).toEqual([
      ['youtube:abcdefghijk', 'dailymotion:x8abcde'],
      ['A song', 'Clip'],
      ['Artist', null],
      [1, 0],
    ]);
  });

  it('never throws', async () => {
    mockQuery.mockRejectedValue(new Error('db down'));
    await expect(VideoIndex.add([yt()])).resolves.toBe(0);
  });
});

describe('addPlayed', () => {
  it('takes the title from the platform, not from the browser', async () => {
    mockLookup.mockResolvedValue({ title: 'Real title', author: 'Real channel' });
    await VideoIndex.addPlayed('youtube:abcdefghijk');
    expect(insert()[1][1]).toEqual(['Real title']);
  });

  it('ignores keys it cannot rebuild a URL for', async () => {
    for (const key of ['tiktok:123', 'youtube:../x', '__proto__:abc', undefined]) {
      expect(await VideoIndex.addPlayed(key)).toBe(0);
    }
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockLookup).not.toHaveBeenCalled();
  });
});

describe('fill', () => {
  const videos = { category: 'videos', dateRange: 'any', safeSearch: 'safe' };
  const stored = { rows: [{ media_key: 'youtube:abcdefghijk', title: 'A song', channel: 'Artist' }] };
  const fresh = Array.from({ length: 5 }, (_, i) => ({ url: `https://youtu.be/bbbbbbbbbb${i}` }));

  it('answers when YouTube is out, as a playable video row', async () => {
    mockQuery.mockResolvedValue(stored);
    const [row] = await VideoIndex.fill('a song', videos, fresh, ['youtube']);
    expect(row).toMatchObject({ url: 'https://www.youtube.com/watch?v=abcdefghijk', category: 'videos' });
  });

  it('stays out of the way when fresh results are plentiful', async () => {
    expect(await VideoIndex.fill('a song', videos, fresh, [])).toEqual([]);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('honours site: and never sends the operator to full-text search', async () => {
    await VideoIndex.fill('celly cel site:youtube.com', videos, [], []);
    expect(mockQuery.mock.calls[0][1].slice(0, 2)).toEqual(['celly cel', 'youtube']);
    mockQuery.mockClear();
    await VideoIndex.fill('celly cel site:rumble.com', videos, [], []);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('skips other tabs, later pages and date filters', async () => {
    for (const f of [{ ...videos, category: 'web' }, { ...videos, page: 2 }, { ...videos, dateRange: 'week' }]) {
      expect(await VideoIndex.fill('a song', f, [], ['youtube'])).toEqual([]);
    }
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('does not repeat a video the fresh results already hold', async () => {
    mockQuery.mockResolvedValue(stored);
    expect(await VideoIndex.fill('a song', videos, [yt()], [])).toEqual([]);
  });
});

describe('privacy', () => {
  it('has no column or statement that could identify anyone', () => {
    const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
    const sql = read('migrations/030_video_index.sql').replace(/^--.*$/gm, '');
    const statements = read('services/VideoIndex.js').match(/`(?:INSERT|SELECT|DELETE)[^`]*`/g).join('\n');
    expect(`${sql}\n${statements}`).not.toMatch(/\b(user|user_id|session|ip|query|searched_by)\b/i);
  });
});
