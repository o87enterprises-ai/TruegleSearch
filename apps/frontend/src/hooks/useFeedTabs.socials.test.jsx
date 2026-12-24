/** /feed Home: Socials replaces the mixed Top tab (owner, 2026-12-24). Landing keeps Top. */
import { describe, test, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('./useSocialFeed', () => ({ useSocialFeed: () => ({ items: [], loading: true }) }));

import { useFeedTabs, FEED_PAGE_TABS, TOP_NETWORKS } from './useFeedTabs';

const available = [...TOP_NETWORKS, 'creators', 'newsvideo', 'marketsvideo'];

describe('the /feed Socials tab', () => {
  test('is the default, holds social networks only, and there is no Top', () => {
    const { result } = renderHook(() => useFeedTabs({ available, tabs: FEED_PAGE_TABS }));
    expect(result.current.tabs.map((t) => t.id)).toEqual(['socials', 'creators', 'news', 'markets']);
    expect(result.current.tab).toBe('socials');
    expect(result.current.platforms).toEqual(TOP_NETWORKS);
    act(() => result.current.setServer('reddit'));
    expect(result.current.platforms).toEqual(['reddit']);
  });

  test('the landing default is still the mixed Top tab', () => {
    const { result } = renderHook(() => useFeedTabs({ available }));
    expect(result.current.tab).toBe('top');
    expect(result.current.platforms).toEqual(available);
  });
});
