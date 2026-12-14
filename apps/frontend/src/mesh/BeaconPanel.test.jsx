import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

// Owner, 2026-12-13: the share-location flow is "a Pair button and a Share location button.
// Nothing else. No time frame, no share via text."
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const state = { pairs: {}, pending: {}, mine: [], error: '' };
const beacon = { invite: vi.fn(() => Promise.resolve()), accept: vi.fn(() => Promise.resolve()), confirm: vi.fn(), cancel: vi.fn(),
  share: vi.fn(), unpair: vi.fn(), clearTrails: vi.fn() };
let keep = null;
vi.mock('./useBeacon', () => ({ default: () => state, beacon }));
vi.mock('./keepAlive', () => ({ useKeepAliveStatus: () => keep, requestBatteryExemption: vi.fn(() => Promise.resolve()) }));

const { default: BeaconPanel, SHARE_HOURS } = await import('./BeaconPanel');

let host; let root;
const render = (people, on = true) => act(() => root.render(<MemoryRouter><BeaconPanel people={people} on={on} /></MemoryRouter>));
const buttons = () => [...host.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean);
const press = (label) => act(() => { [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === label).click(); });
const near = [{ fp: 'AAAA1111', label: 'Sam', near: true }];

beforeEach(() => {
  Object.assign(state, { pairs: {}, pending: {}, mine: [], error: '' });
  keep = null;
  Object.values(beacon).forEach((f) => f.mockClear());
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('BeaconPanel — two buttons', () => {
  it('an unpaired phone in range offers exactly one button: Pair', () => {
    render(near);
    expect(buttons()).toEqual(['Pair']);
    press('Pair');
    expect(beacon.invite).toHaveBeenCalledWith('AAAA1111');
  });

  it('once paired the one button is Share location, with no time choice, and one press shares', () => {
    state.pairs = { AAAA1111: { trail: [], until: 0 } };
    render(near);
    expect(buttons()).toContain('Share location');
    expect(buttons().some((t) => /^\d+ h$/.test(t))).toBe(false);          // no 1 h / 8 h / 24 h
    expect(host.textContent).not.toMatch(/by text|time/i);                  // no SMS button, no time frame
    press('Share location');
    expect(beacon.share).toHaveBeenCalledWith('AAAA1111', SHARE_HOURS);
  });

  it('while sharing the one button is Stop sharing', () => {
    state.pairs = { AAAA1111: { trail: [], until: Date.now() + 3600000 } };
    render(near);
    expect(buttons()).toContain('Stop sharing');
    expect(buttons()).not.toContain('Share location');
    press('Stop sharing');
    expect(beacon.share).toHaveBeenCalledWith('AAAA1111', 0);
  });

  it('the pairing code check is still there, and short', () => {
    state.pending = { AAAA1111: { stage: 'code', code: '123456' } };
    render(near);
    expect(host.querySelector('[data-beacon-code]').textContent).toBe('123456');
    expect(buttons()).toEqual(['Yes', 'No']);
    press('Yes');
    expect(beacon.confirm).toHaveBeenCalledWith('AAAA1111');
  });

  it('rare actions are tucked behind … and still work', () => {
    state.pairs = { AAAA1111: { trail: [], until: 0 } };
    render(near);
    expect(buttons()).not.toContain('Unpair');
    act(() => host.querySelector('[aria-label="More"]').click());
    press('Unpair');
    expect(beacon.unpair).toHaveBeenCalledWith('AAAA1111');
  });

  it('a map pin appears only once their location has arrived', () => {
    state.pairs = { AAAA1111: { trail: [], until: 0 } };
    render(near);
    expect(host.querySelector('a[title="Show on map"]')).toBeNull();
    state.pairs = { AAAA1111: { trail: [[Date.now(), 1, 2]], until: 0 } };
    render(near);
    expect(host.querySelector('a[title="Show on map"]')).not.toBeNull();
  });

  it('the background-use button shows only while sharing and only if needed', () => {
    keep = { ignoringBattery: false };
    state.pairs = { AAAA1111: { trail: [], until: 0 } };
    render(near);
    expect(buttons()).not.toContain('Allow background use');
    state.pairs = { AAAA1111: { trail: [], until: Date.now() + 1000000 } };
    render(near);
    expect(buttons()).toContain('Allow background use');
  });

  it('nothing in range and nothing paired renders nothing at all', () => {
    render([{ fp: 'BBBB', label: 'Far', near: false }]);
    expect(host.innerHTML).toBe('');
  });
});
