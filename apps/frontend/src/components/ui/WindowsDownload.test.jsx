import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WindowsDownload, { WINDOWS_URL } from './WindowsDownload';

const FIREFOX_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0';
const as = (ua) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
const at = (path) => render(<MemoryRouter initialEntries={[path]}><WindowsDownload floating /></MemoryRouter>);

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); delete window.__TAURI_INTERNALS__; });

describe('WindowsDownload', () => {
  it('offers the installer on the landing page in Firefox on Windows', () => {
    as(FIREFOX_WIN); at('/');
    expect(screen.getByRole('link', { name: /download for windows/i }).getAttribute('href')).toBe(WINDOWS_URL);
  });
  it('is not shown off Windows, on other pages, or inside the desktop app', () => {
    as(FIREFOX_LINUX); at('/'); expect(screen.queryByRole('link')).toBeNull(); cleanup();
    as(FIREFOX_WIN); at('/search'); expect(screen.queryByRole('link')).toBeNull(); cleanup();
    window.__TAURI_INTERNALS__ = {}; at('/'); expect(screen.queryByRole('link')).toBeNull();
  });
  it('stays dismissed', () => {
    as(FIREFOX_WIN); at('/');
    fireEvent.click(screen.getByRole('button', { name: /hide/i }));
    cleanup(); at('/');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
