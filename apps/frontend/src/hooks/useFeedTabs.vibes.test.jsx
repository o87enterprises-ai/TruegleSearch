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
  test('eleven social networks do not outweigh the one fun lane', () => {
    const bySource = lanes({ reddit: 3, x: 3, tiktok: 3, bluesky: 3, funvideo: 3 });
    const out = roundRobinGroups(bySource, topGroupOf, { shuffle: false });
    expect(new Set(out.slice(0, 2).map((p) => topGroupOf(p.platform)))).toEqual(new Set(['social', 'fun']));
    expect(new Set(out.slice(2, 4).map((p) => topGroupOf(p.platform)))).toEqual(new Set(['social', 'fun']));
  });

  test('a group that runs dry just stops contributing; nothing is lost or repeated', () => {
    const bySource = lanes({ reddit: 4, creators: 1, newsvideo: 0, marketsvideo: 2 });
    const out = roundRobinGroups(bySource, topGroupOf, { shuffle: false });
    expect(out).toHaveLength(7);
    expect(new Set(out.map((p) => `${p.platform}:${p.id}`)).size).toBe(7);
  });
});

describe('the Top tab', () => {
  test('is the social networks plus Fun Clips, with no talking-head lanes', () => {
    const top = TABS.find((t) => t.id === 'top').platforms;
    for (const n of TOP_NETWORKS) expect(top).toContain(n);
    expect(top).toContain('funvideo');
    for (const lane of ['creators', 'newsvideo', 'marketsvideo']) expect(top).not.toContain(lane);
    expect(topGroupOf('reddit')).toBe('social');
    expect(topGroupOf('funvideo')).toBe('fun');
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
  const available = [...TOP_NETWORKS, 'creators', 'newsvideo', 'marketsvideo', 'funvideo'];

  test('landing (lockVibes): Top asks for the whole aggregate with vibes on', async () => {
    renderHook(() => useFeedTabs({ available, lockVibes: true }));
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    const b = bodies[0];
    expect(b.vibes).toBe(true);
    expect(b.platforms).toEqual(expect.arrayContaining([...TOP_NETWORKS, 'funvideo']));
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
