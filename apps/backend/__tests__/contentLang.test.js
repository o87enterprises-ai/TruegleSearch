// The Feed/Tube language filter: detection, spoken-language lookup, Local/Global.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'test-only';
process.env.GOOGLE_API_KEY = process.env.GOOGLE_API_KEY || 'test-only';
process.env.GOOGLE_SEARCH_ENGINE_ID = process.env.GOOGLE_SEARCH_ENGINE_ID || 'test-only';

const mockSpoken = {}; // youtube id -> language its auto captions are in
jest.mock('../services/YouTubeGateway', () => ({
  captionList: jest.fn(async (id) => (mockSpoken[id]
    ? { data: { captions: [{ label: 'English', languageCode: 'en' }, { label: `${mockSpoken[id]} (auto-generated)`, languageCode: mockSpoken[id] }] } }
    : { data: { captions: [] } })),
}));

const { detectLang } = require('../services/langDetect');
const AudioLang = require('../services/AudioLang');
const ContentLang = require('../services/ContentLang');

const yt = (id) => `https://www.youtube.com/watch?v=${id}`;
const post = (title, extra = {}) => ({ id: title, title, url: 'https://example.com/p', ...extra });

beforeEach(() => { AudioLang.__known.clear(); for (const k of Object.keys(mockSpoken)) delete mockSpoken[k]; delete process.env.YOUTUBE_API_KEY; });

describe('detectLang', () => {
  test.each([
    ['The best viral clips of the week you have to watch', 'en'],
    ['Los mejores momentos de la semana que no te puedes perder', 'es'],
    ['Os melhores momentos da semana que você não pode perder', 'pt'],
    ['Les meilleurs moments de la semaine pour vous', 'fr'],
    ['Die besten Momente der Woche, die du nicht verpassen darfst', 'de'],
    ['Привет как дела у тебя', 'ru'],
    ['これは日本語のタイトルです', 'ja'],
    ['这是中文标题', 'zh'],
    ['मेरा नाम राम है', 'hi'],
    ['Video lucu banget yang tidak bisa kamu lewatkan', 'id'],
    ["Quelques mois après l'annexion de la Crimée...", 'fr'],
  ])('%s -> %s', (t, lang) => expect(detectLang(t).lang).toBe(lang));
  test('too little to tell is "und", never a guess', () => {
    for (const t of ['PART 2 viral clip highlights', '#fyp #foryou', 'Mind Unveiled', 'ok', '', null]) expect(detectLang(t).lang).toBe('und');
  });
});

describe('AudioLang (YouTube spoken language)', () => {
  test('reads the AUTO-GENERATED caption track, not a manual one', async () => {
    mockSpoken.aaaaaaaaaaa = 'es';
    const m = await AudioLang.lookup(['aaaaaaaaaaa']);
    expect(m.get('aaaaaaaaaaa')).toBe('es');
  });
  test('no auto track = unknown; answers are remembered (asked once)', async () => {
    const gateway = require('../services/YouTubeGateway');
    gateway.captionList.mockClear();
    expect((await AudioLang.lookup(['bbbbbbbbbbb'])).has('bbbbbbbbbbb')).toBe(false);
    mockSpoken.ccccccccccc = 'en';
    await AudioLang.lookup(['ccccccccccc']); await AudioLang.lookup(['ccccccccccc', 'bbbbbbbbbbb']);
    expect(gateway.captionList).toHaveBeenCalledTimes(2); // b once, c once
  });
  test('uses the Data API defaultAudioLanguage first when a key is set', async () => {
    process.env.YOUTUBE_API_KEY = 'k';
    const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => ({ items: [{ id: 'ddddddddddd', snippet: { defaultAudioLanguage: 'pt-BR' } }] }) }));
    const m = await AudioLang.lookup(['ddddddddddd'], { fetchImpl });
    expect(m.get('ddddddddddd')).toBe('pt');
  });
});

describe('Local / Global', () => {
  const payloadOf = (items) => ({ results: items, platforms: { tiktok: items }, nextCursor: {}, errors: {} });

  test('LOCAL keeps only the visitor\'s language (and undetermined text in their script)', async () => {
    const items = [post('The best clips of the week you have to watch'), post('Los mejores momentos de la semana que no te puedes perder'),
      post('PART 2 viral clip highlights'), post('Привет как дела у тебя')];
    const p = await ContentLang.annotate(payloadOf(items));
    const out = ContentLang.filterByLang(p, { lang: 'en-US', mode: 'local' });
    expect(out.results.map((r) => r.title)).toEqual(['The best clips of the week you have to watch', 'PART 2 viral clip highlights']);
    expect(out.platforms.tiktok).toHaveLength(2);
  });

  test('GLOBAL keeps everything, the visitor\'s language first, original order otherwise', async () => {
    const items = [post('Los mejores momentos de la semana que no te puedes perder'), post('PART 2 viral clip highlights'), post('The best clips of the week you have to watch')];
    const p = await ContentLang.annotate(payloadOf(items));
    const out = ContentLang.filterByLang(p, { lang: 'en', mode: 'global' });
    expect(out.results.map((r) => r.title)).toEqual(['The best clips of the week you have to watch', 'PART 2 viral clip highlights', 'Los mejores momentos de la semana que no te puedes perder']);
  });

  test('SPOKEN language wins: an English title over Spanish audio is NOT English', async () => {
    mockSpoken.eeeeeeeeeee = 'es';
    mockSpoken.fffffffffff = 'en';
    const items = [post('The best clips of the week you have to watch', { url: yt('eeeeeeeeeee') }),
      post('Los mejores momentos de la semana', { url: yt('fffffffffff') })];
    const p = await ContentLang.annotate(payloadOf(items));
    expect(ContentLang.filterByLang(p, { lang: 'en', mode: 'local' }).results.map((r) => r.url)).toEqual([yt('fffffffffff')]);
    expect(ContentLang.filterByLang(p, { lang: 'es', mode: 'local' }).results.map((r) => r.url)).toEqual([yt('eeeeeeeeeee')]);
  });

  test('a network\'s own language label is trusted (Mastodon/Bluesky)', async () => {
    const p = await ContentLang.annotate(payloadOf([post('Bonjour', { lang: 'fr' }), post('Hello', { lang: 'en-GB' })]));
    expect(ContentLang.filterByLang(p, { lang: 'fr', mode: 'local' }).results.map((r) => r.title)).toEqual(['Bonjour']);
  });

  test('never mutates the (cached) payload; no or bad language = unchanged', async () => {
    const items = [post('Los mejores momentos de la semana que no te puedes perder'), post('The best clips of the week you have to watch')];
    const p = await ContentLang.annotate(payloadOf(items));
    const snapshot = JSON.stringify(p);
    ContentLang.filterByLang(p, { lang: 'en', mode: 'local' });
    ContentLang.filterByLang(p, { lang: 'en', mode: 'global' });
    expect(JSON.stringify(p)).toBe(snapshot);
    expect(ContentLang.filterByLang(p, { lang: '' })).toBe(p);
    expect(ContentLang.filterByLang(p, { lang: '<script>' })).toBe(p);
  });
});

describe('Local filter: accented undetermined Latin text', () => {
  const { verdict } = require('../services/ContentLang');
  test('drops foreign text an English visitor would see, keeps plain/short English', () => {
    expect(verdict({ title: "Quelques mois après l'annexion de la Crimée..." }, 'en')).toBe('other');
    expect(verdict({ title: 'Les Républicains veulent voter la loi' }, 'en')).toBe('other');
    expect(verdict({ title: 'Jeju Launches Cedar Tree Removal Project' }, 'en')).toBe('unknown');
    expect(verdict({ title: 'Café opens downtown' }, 'en')).toBe('unknown');
  });
});

describe('Local is strict about YouTube (owner, 2026-12-19: Hindi shows under "Local · EN")', () => {
  const video = (id, title, author, extra = {}) => ({ id, title, author, url: yt(id), ...extra });
  const BBK = 'Stock Market Today | India-US Trade Deal Impact | Nifty & Bank Nifty Analysis | Ankit Avasthi Sir';
  const SASTE = 'Nifty Prediction & Sensex Analysis for Tomorrow & market news | 17th December 2026 | SASTE OPTIONS';

  test('romanized Hindi is caught by the channel name and by a distinctive word', () => {
    expect(ContentLang.verdict(video('aaaaaaaaaaa', BBK, 'Baaten Bazar Ki (BBK)'), 'en')).toBe('other');
    expect(ContentLang.verdict(video('bbbbbbbbbbb', SASTE, 'Marketguide Trading Academy'), 'en')).toBe('other');
    expect(detectLang('Aaj ka bazaar kya hoga').lang).toBe('hi');
  });

  test('a video with no proof of its language is hidden in Local, shown last in Global', () => {
    const vague = video('ccccccccccc', 'Nifty Bank Nifty Sensex Ankit Sir', 'Some Channel');
    expect(ContentLang.verdict(vague, 'en')).toBe('unknown');                    // default: lenient
    expect(ContentLang.verdict(vague, 'en', { strict: true })).toBe('other');    // feed: strict
    const english = video('ddddddddddd', 'Stock market today: Dow rises after Fed says rates will hold', 'CNBC Television');
    const payload = { results: [vague, english], platforms: { YouTube: [vague, english] } };
    expect(ContentLang.filterByLang(payload, { lang: 'en', mode: 'local' }).results).toEqual([english]);
    expect(ContentLang.filterByLang(payload, { lang: 'en', mode: 'global' }).results).toEqual([english, vague]);
  });

  test('a known Hindi audio track beats an English title', () => {
    expect(ContentLang.verdict(video('eeeeeeeeeee', 'Market news today', 'X', { audioLang: 'hi' }), 'en', { strict: true })).toBe('other');
    expect(ContentLang.verdict(video('fffffffffff', 'Nifty Bank Nifty Sensex', 'X', { audioLang: 'en' }), 'en', { strict: true })).toBe('match');
  });

  test('a spoken language learned after caching is used on the next request', async () => {
    const vague = video('ggggggggggg', 'Nifty Bank Nifty Sensex Ankit Sir', 'Some Channel');
    const payload = { results: [vague], platforms: {} };
    expect(ContentLang.filterByLang(payload, { lang: 'en' }).results).toHaveLength(0);
    mockSpoken.ggggggggggg = 'en';
    await AudioLang.lookup(['ggggggggggg']);
    expect(ContentLang.filterByLang(payload, { lang: 'en' }).results).toHaveLength(1);
  });

  test('"no answer" is retried after a while, a real answer is not', async () => {
    const gateway = require('../services/YouTubeGateway');
    gateway.captionList.mockClear();
    await AudioLang.lookup(['hhhhhhhhhhh']); await AudioLang.lookup(['hhhhhhhhhhh']);
    expect(gateway.captionList).toHaveBeenCalledTimes(1);
    const now = Date.now(); const spy = jest.spyOn(Date, 'now').mockReturnValue(now + 11 * 60 * 1000);
    await AudioLang.lookup(['hhhhhhhhhhh']);
    spy.mockRestore();
    expect(gateway.captionList).toHaveBeenCalledTimes(2);
  });

  test('filterItems (landing cards) applies the same rule', async () => {
    mockSpoken.jjjjjjjjjjj = 'hi';
    const items = [video('jjjjjjjjjjj', 'Market news today', 'Chan'), video('kkkkkkkkkkk', 'Why the Fed says rates will hold', 'CNBC Television')];
    const out = await ContentLang.filterItems(items, { lang: 'en', mode: 'local' });
    expect(out.map((v) => v.id)).toEqual(['kkkkkkkkkkk']);
    expect(items).toHaveLength(2); // input untouched
  });
});

describe('blocked channels (English Local, owner 2026-12-22)', () => {
  const mk = (author) => ({ title: 'Live market analysis for today', url: 'https://example.com/v', author });
  const payload = () => {
    const rows = ['Forex Insights', 'Stock Burner', 'NDTV', 'BT Money Talks', 'Marketguide Trading Academy', 'Stock Burner Hindi', 'CNBC', null].map(mk);
    return { results: rows, platforms: { 'Market Analysis': rows } };
  };
  const names = (p) => p.results.map((r) => r.author);

  test('English Local drops exactly the named channels', () => {
    const out = ContentLang.filterByLang(payload(), { lang: 'en', mode: 'local' });
    expect(names(out)).toEqual(['CNBC', null]);
    expect(out.platforms['Market Analysis'].map((r) => r.author)).toEqual(['CNBC', null]);
  });
  test('English Global keeps everything (reordering only)', () => {
    expect(ContentLang.filterByLang(payload(), { lang: 'en', mode: 'global' }).results).toHaveLength(8);
  });
  test('another language is untouched by the English blocklist', () => {
    const hindi = { results: [{ title: 'आज का बाजार विश्लेषण और खबरें', url: 'https://example.com/h', author: 'NDTV' }] };
    expect(ContentLang.filterByLang(hindi, { lang: 'hi', mode: 'local' }).results).toHaveLength(1);
  });
});
