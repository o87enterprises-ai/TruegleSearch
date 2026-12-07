import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import IosDownload from './IosDownload';
import { isIos, showIosLink } from '../../utils/ios';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const setUa = (ua) => Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
const setStandalone = (v) => Object.defineProperty(window.navigator, 'standalone', { value: v, configurable: true });

afterEach(() => { cleanup(); delete window.Capacitor; setStandalone(undefined); });

describe('iOS download', () => {
  it('detects iPhone and not Android', () => {
    setUa(IPHONE); expect(isIos()).toBe(true);
    setUa(ANDROID); expect(isIos()).toBe(false);
  });

  it('shows the three steps on iPhone Safari', () => {
    setUa(IPHONE);
    render(<IosDownload />);
    expect(screen.getByText(/Get Truegle on iPhone/)).toBeInTheDocument();
    expect(screen.getByText(/Tap “Add to Home Screen”/)).toBeInTheDocument();
  });

  it('hides on Android, in the installed app and in the native shell', () => {
    setUa(ANDROID);
    expect(showIosLink()).toBe(false);
    setUa(IPHONE); setStandalone(true);
    expect(showIosLink()).toBe(false);
    setStandalone(false); window.Capacitor = { isNativePlatform: () => true };
    expect(showIosLink()).toBe(false);
    const { container } = render(<IosDownload />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('iOS landing offer', () => {
  it('swaps in the Home Screen steps for the APK button', async () => {
    const { MemoryRouter } = await import('react-router-dom');
    const { default: AppOffer } = await import('./AppOffer');
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    setUa(IPHONE);
    render(<MemoryRouter initialEntries={['/']}><AppOffer /></MemoryRouter>);
    await vi.advanceTimersByTimeAsync(6100);
    expect(screen.getByText('Get Truegle on your iPhone')).toBeInTheDocument();
    expect(screen.getByText(/Tap “Add to Home Screen”/)).toBeInTheDocument();
    expect(document.querySelector('[data-app-offer-download]')).toBeNull();
    vi.useRealTimers();
  });
});
