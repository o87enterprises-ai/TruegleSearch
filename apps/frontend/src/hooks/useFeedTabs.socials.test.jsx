/** Top (mixed) and Socials: landing opens on Top, /feed on Socials (owner, 2026-12-24). */
import { describe, test, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('./useSocialFeed', () => ({ useSocialFeed: () => ({ items: [], loading: true }) }));

import { useFeedTabs, TOP_NETWORKS } from './useFeedTabs';

const available = [...TOP_NETWORKS, 'creators', 'newsvideo', 'marketsvideo', 'funvideo'];

describe('Top and Socials tabs', () => {
  test('landing opens on the mixed Top, with Vibes locked', () => {
    const { result } = renderHook(() => useFeedTabs({ available }));
    expect(result.current.tabs.map((t) => t.id)).toEqual(['top', 'socials', 'creators', 'news', 'markets']);
    expect(result.current.tab).toBe('top');
    expect(result.current.platforms).toEqual([...TOP_NETWORKS, 'funvideo']);
    expect(result.current.lockVibes).toBe(true);
  });

  test('/feed opens on Socials with Vibes on, and Top there stays Vibes', () => {
    const { result } = renderHook(() => useFeedTabs({ available, defaultTab: 'socials' }));
    expect(result.current.tab).toBe('socials');
    expect(result.current.platforms).toEqual([...TOP_NETWORKS, 'funvideo']);
    expect(result.current.lockVibes).toBe(false);
    act(() => result.current.setVibesOn(false));
    expect(result.current.vibes).toBe(false);
    act(() => result.current.setTab('top'));
    expect(result.current.vibes).toBe(true);
    expect(result.current.lead).toBe(true);
    act(() => result.current.setServer('reddit'));
    expect(result.current.platforms).toEqual(['reddit']);
  });
});
