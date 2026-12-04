/**
 * Production had both map providers returning 401, so every place lookup
 * failed and the map never opened. Place lookup needs no key: when Mapbox has no
 * token, rejects it, or is down, the answer now comes from OpenStreetMap in the
 * same shape, and nothing downstream can tell.
 *
 * axios is mocked: these tests never touch the network.
 */
jest.mock('axios');
const axios = require('axios');
const OsmGeocodeService = require('../services/OsmGeocodeService');
const MapboxService = require('../services/MapboxService');

const SACRAMENTO = [{
  lat: '38.5810606',
  lon: '-121.4938950',
  display_name: 'Sacramento, Sacramento County, California, United States',
  addresstype: 'city',
  importance: 0.68,
  address: { city: 'Sacramento', state: 'California' },
}];

const isNominatim = (url) => String(url).startsWith('https://nominatim.openstreetmap.org');

beforeEach(() => {
  jest.resetAllMocks();
  OsmGeocodeService._resetForTests();
  MapboxService.accessToken = 'test-token';
});

describe('OsmGeocodeService.geocode', () => {
  it('returns the same shape Mapbox does', async () => {
    axios.get.mockResolvedValue({ data: SACRAMENTO });
    const out = await OsmGeocodeService.geocode('Sacramento, CA');
    expect(out).toEqual([{
      address: 'Sacramento, Sacramento County, California, United States',
      position: { lon: -121.493895, lat: 38.5810606 },
      type: 'place',
      relevance: 0.68,
      context: [{ type: 'place', text: 'Sacramento' }, { type: 'region', text: 'California' }],
    }]);
  });

  it('identifies the project, restricts to the US, and carries no personal data', async () => {
    axios.get.mockResolvedValue({ data: SACRAMENTO });
    await OsmGeocodeService.geocode('95814');
    const [url, cfg] = axios.get.mock.calls[0];
    expect(url).toBe('https://nominatim.openstreetmap.org/search');
    expect(cfg.params.countrycodes).toBe('us');
    expect(cfg.headers['User-Agent']).toBe(OsmGeocodeService.USER_AGENT);
    expect(cfg.headers['User-Agent']).not.toMatch(/@/);
  });

  it('turns proximity into a bias box, not a filter', async () => {
    axios.get.mockResolvedValue({ data: SACRAMENTO });
    await OsmGeocodeService.geocode('walmart', { proximity: [-121.49, 38.58] });
    const { params } = axios.get.mock.calls[0][1];
    expect(params.viewbox).toBe('-121.99,39.08,-120.99,38.08');
    expect(params.bounded).toBe(0);
  });

  it('returns [] for no match and for an empty query without calling out', async () => {
    axios.get.mockResolvedValue({ data: [] });
    expect(await OsmGeocodeService.geocode('zzzzzz nowhere')).toEqual([]);
    expect(await OsmGeocodeService.geocode('   ')).toEqual([]);
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it('caches an identical lookup so one search is one request', async () => {
    axios.get.mockResolvedValue({ data: SACRAMENTO });
    await OsmGeocodeService.geocode('Sacramento, CA');
    await OsmGeocodeService.geocode('Sacramento, CA');
    expect(axios.get).toHaveBeenCalledTimes(1);
  });
});

describe('OsmGeocodeService.reverseGeocode', () => {
  it('returns the Mapbox reverse shape', async () => {
    axios.get.mockResolvedValue({ data: { ...SACRAMENTO[0], addresstype: 'road' } });
    const out = await OsmGeocodeService.reverseGeocode(-121.49, 38.58);
    expect(out.address).toMatch(/Sacramento/);
    expect(out.type).toBe('address');
  });

  it('returns null when OSM has nothing there', async () => {
    axios.get.mockResolvedValue({ data: { error: 'Unable to geocode' } });
    expect(await OsmGeocodeService.reverseGeocode(0, 0)).toBeNull();
  });
});

describe('MapboxService falls back to OpenStreetMap', () => {
  const asMapbox401 = () => {
    const e = new Error('Request failed with status code 401');
    e.response = { status: 401, data: { message: 'Not Authorized - Invalid Token' } };
    return e;
  };

  it('answers from OSM when Mapbox rejects the token (the production bug)', async () => {
    axios.get.mockImplementation((url) => (isNominatim(url)
      ? Promise.resolve({ data: SACRAMENTO })
      : Promise.reject(asMapbox401())));
    const out = await MapboxService.geocode('Sacramento, CA');
    expect(out[0].position.lat).toBeCloseTo(38.58, 1);
    expect(out[0].type).toBe('place');
  });

  it('answers from OSM when no token is configured at all', async () => {
    MapboxService.accessToken = undefined;
    axios.get.mockResolvedValue({ data: SACRAMENTO });
    const out = await MapboxService.geocode('Sacramento, CA');
    expect(out).toHaveLength(1);
    expect(axios.get.mock.calls.every(([u]) => isNominatim(u))).toBe(true);
  });

  it('does NOT call OSM when Mapbox works', async () => {
    axios.get.mockResolvedValue({
      data: { features: [{ place_name: 'Sacramento, California', center: [-121.49, 38.58], place_type: ['place'], relevance: 1 }] },
    });
    const out = await MapboxService.geocode('Sacramento, CA');
    expect(out[0].relevance).toBe(1);
    expect(axios.get.mock.calls.every(([u]) => !isNominatim(u))).toBe(true);
  });

  it('still throws the original error when BOTH providers fail', async () => {
    axios.get.mockRejectedValue(asMapbox401());
    await expect(MapboxService.geocode('Sacramento, CA')).rejects.toThrow('Invalid Mapbox access token');
  });

  it('reverse geocode falls back the same way', async () => {
    axios.get.mockImplementation((url) => (isNominatim(url)
      ? Promise.resolve({ data: { ...SACRAMENTO[0], addresstype: 'road' } })
      : Promise.reject(asMapbox401())));
    const out = await MapboxService.reverseGeocode(-121.49, 38.58);
    expect(out.address).toMatch(/Sacramento/);
  });
});
