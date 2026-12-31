/**
 * The aggregate Top tab and the Vibes switch (owner, 2026-12-15).
 * Real hooks; only fetch and the settings context are stubbed.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { roundRobinGroups } from '../utils/roundRobin';

vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: { safeSearch: 'safe', language: 'en' } }) }));

import { useFeedTabs, TABS, TOP_NETWORKS, topGroupOf } from './useFeedTabs';

const card = (platform, id) => ({ platform, id, title: `${platform} ${id}`, date: '2026-12-01T00:00:00Z' });
const lanes = (counts) => Object.fromEntries(Object.entries(counts).map(([lane, n]) => [lane, Array.from({ length: n }, (_, i) => card(lane, i))]));

describe('roundRobinGroups: one card per GROUP in turn', () => {
  test('eleven social networks do not outweigh one creator, news and markets lane', () => {
    const bySource = lanes({ reddit: 3, x: 3, tiktok: 3, bluesky: 3, creators: 3, newsvideo: 3, marketsvideo: 3 });
    const out = roundRobinGroups(bySource, topGroupOf, { shuffle: false });
    const groups = out.slice(0, 4).map((p) => topGroupOf(p.platform));
    expect(new Set(groups)).toEqual(new Set(['social', 'creators', 'news', 'markets'])); // first screen has all four
    // And the same in every following round while each group still has cards.
    const second = out.slice(4, 8).map((p) => topGroupOf(p.platform));
    expect(new Set(second)).toEqual(new Set(['social', 'creators', 'news', 'markets']));
  });

  test('a group that runs dry just stops contributing; nothing is lost or repeated', () => {
    const bySource = lanes({ reddit: 4, creators: 1, newsvideo: 0, marketsvideo: 2 });
    const out = roundRobinGroups(bySource, topGroupOf, { shuffle: false });
    expect(out).toHaveLength(7);
    expect(new Set(out.map((p) => `${p.platform}:${p.id}`)).size).toBe(7);
  });
});

describe('the Top tab', () => {
  test('is the social networks plus Creators, News and Markets', () => {
    const top = TABS.find((t) => t.id === 'top').platforms;
    for (const n of TOP_NETWORKS) expect(top).toContain(n);
    for (const lane of ['creators', 'newsvideo', 'marketsvideo']) expect(top).toContain(lane);
    expect(topGroupOf('reddit')).toBe('social');
    expect(topGroupOf('creators')).toBe('creators');
    expect(topGroupOf('newsvideo')).toBe('news');
    expect(topGroupOf('marketsvideo')).toBe('markets');
  });
});

describe('the feed request', () => {
  let bodies;
  beforeEach(() => {
    bodies = [];
    localStorage.clear(); // no saved copy from the test before (utils/feedCopy.js)
    globalThis.fetch = vi.fn(async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ results: [card('reddit', 1)], platforms: { reddit: [card('reddit', 1)] }, nextCursor: {}, errors: {} }) };
    });
  });
  const available = [...TOP_NETWORKS, 'creators', 'newsvideo', 'marketsvideo'];

  test('landing (lockVibes): Top asks for the whole aggregate with vibes on', async () => {
    renderHook(() => useFeedTabs({ available, lockVibes: true }));
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    const b = bodies[0];
    expect(b.vibes).toBe(true);
    expect(b.platforms).toEqual(expect.arrayContaining([...TOP_NETWORKS, 'creators', 'newsvideo', 'marketsvideo']));
  });

  test('/feed: Vibes is ON by default; switching it off reloads without it', async () => {
    const { result } = renderHook(() => useFeedTabs({ available, defaultTab: 'socials' }));
    await waitFor(() => expect(bodies.length).toBe(1));
    expect(bodies[0].vibes).toBe(true);
    act(() => result.current.setVibesOn(false));
    await waitFor(() => expect(bodies.length).toBe(2));
    expect(bodies[1].vibes).toBeUndefined();
  });

  test('Vibes is never sent for the Creators, News or Markets tabs', async () => {
    const { result } = renderHook(() => useFeedTabs({ available, lockVibes: true }));
    await waitFor(() => expect(bodies.length).toBe(1));
    act(() => result.current.setTab('news'));
    await waitFor(() => expect(bodies.length).toBe(2));
    expect(bodies[1].vibes).toBeUndefined();
    expect(bodies[1].platforms).toEqual(['newsvideo']);
  });

  test('picking one network narrows Top to that network alone', async () => {
    const { result } = renderHook(() => useFeedTabs({ available, lockVibes: true }));
    await waitFor(() => expect(bodies.length).toBe(1));
    act(() => result.current.setServer('tiktok'));
    await waitFor(() => expect(bodies.length).toBe(2));
    expect(bodies[1].platforms).toEqual(['tiktok']);
    expect(bodies[1].vibes).toBe(true);
  });
});
