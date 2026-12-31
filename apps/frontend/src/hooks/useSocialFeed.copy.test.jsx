/**
 * The landing feed's saved copy, and what happens when the server gives no answer (2026-12-30).
 * Real hooks; only fetch and the settings context are stubbed.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: { safeSearch: globalThis.__safe, language: 'en' } }) }));

import { useFeedTabs, TABS, FALLBACK_SEEDS } from './useFeedTabs';

const available = TABS[0].platforms;
const page = (tag, n = 3) => {
  const reddit = Array.from({ length: n }, (_, i) => ({ platform: 'Reddit', id: `${tag}${i}`, title: `${tag} ${i}` }));
  return { ok: true, status: 200, json: async () => ({ results: reddit, platforms: { reddit }, nextCursor: { reddit: 'n' }, errors: {} }) };
};
const mount = () => renderHook(() => useFeedTabs({ available, lockVibes: true }));
const ids = (r) => r.result.current.feed.items.map((i) => i.id).sort();
const ageCopy = (ms) => {
  const c = JSON.parse(localStorage.getItem('truegle_feed_copy_v1'));
  localStorage.setItem('truegle_feed_copy_v1', JSON.stringify({ ...c, at: c.at - ms }));
};
const HOUR = 36e5;
const firstVisit = async () => {
  global.fetch.mockResolvedValueOnce(page('old'));
  const v = mount();
  await waitFor(() => expect(ids(v)).toHaveLength(3));
  v.unmount();
  global.fetch.mockClear();
};

beforeEach(() => { localStorage.clear(); globalThis.__safe = 'safe'; global.fetch = vi.fn(); });
afterEach(() => { vi.useRealTimers(); });

describe('the saved copy', () => {
  test('a second visit within two hours shows the feed with no request at all', async () => {
    await firstVisit();
    const v = mount();
    expect(ids(v)).toEqual(['old0', 'old1', 'old2']);
    expect(v.result.current.feed.loading).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('an older copy is shown at once, then replaced by the new feed', async () => {
    await firstVisit(); ageCopy(5 * HOUR);
    let answer; global.fetch.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    const v = mount();
    expect(ids(v)).toEqual(['old0', 'old1', 'old2']);
    await act(async () => { answer(page('new')); });
    await waitFor(() => expect(ids(v)).toEqual(['new0', 'new1', 'new2']));
  });

  test('a feed the reader is using is not replaced; the new one waits for the next visit', async () => {
    await firstVisit(); ageCopy(5 * HOUR);
    let answer; global.fetch.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    const v = mount();
    const frame = document.createElement('div'); frame.setAttribute('data-landing-feed-frame', ''); document.body.append(frame);
    frame.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await act(async () => { answer(page('new')); });
    expect(ids(v)).toEqual(['old0', 'old1', 'old2']);
    v.unmount(); frame.remove();
    expect(ids(mount())).toEqual(['new0', 'new1', 'new2']);
  });

  test('an unreachable server leaves the older copy up, with no error', async () => {
    await firstVisit(); ageCopy(5 * HOUR);
    global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    const v = mount();
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
    expect(ids(v)).toHaveLength(3);
    expect(v.result.current.feed.error).toBe('');
  });

  test('older than two days is not shown; the landing asks for Safe Search even when the setting is off', async () => {
    await firstVisit(); ageCopy(49 * HOUR);
    global.fetch.mockReturnValue(new Promise(() => {}));
    expect(ids(mount())).toEqual([]);
    localStorage.clear(); globalThis.__safe = 'off';
    global.fetch.mockReset().mockResolvedValue(page('clean'));
    const v = mount();
    await waitFor(() => expect(ids(v)).toHaveLength(3));
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).safeSearch).toBe('safe');
  });
});

describe('no answer from the server', () => {
  test('the first page is asked for again and loads', async () => {
    vi.useFakeTimers();
    global.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(page('ok'));
    const v = mount();
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(ids(v)).toHaveLength(3);
    expect(v.result.current.usingFallback).toBe(false);
  });

  test('three tries, then a plain error: the backup words are not walked', async () => {
    vi.useFakeTimers();
    global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    const v = mount();
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(v.result.current.feed.error).toMatch(/no answer/);
    expect(v.result.current.query).toBe('');
  });

  test('a server that answers with nothing still gets the backup words', async () => {
    const none = { ok: true, status: 200, json: async () => ({ results: [], platforms: {}, nextCursor: {}, errors: {} }) };
    global.fetch.mockResolvedValueOnce(none).mockResolvedValue(page('seeded'));
    const v = mount();
    await waitFor(() => expect(ids(v)).toHaveLength(3));
    expect(v.result.current.query).toBe(FALLBACK_SEEDS[0]);
  });
});
