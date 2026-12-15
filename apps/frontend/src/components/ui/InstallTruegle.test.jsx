import { describe, test, expect } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import InstallTruegle, { OPEN_INSTALL_EVENT } from './InstallTruegle';
import { APK_URL } from '../../utils/apk';

const open = () => act(() => { window.dispatchEvent(new Event(OPEN_INSTALL_EVENT)); });

describe('Get Truegle dialog', () => {
  test('offers the Fire TV / Android TV install on every device, with the real download address', async () => {
    render(<InstallTruegle />);   // jsdom is a desktop browser: no Android link, the TV section must still be there
    await open();
    const tv = screen.getByRole('button', { name: /Fire Stick, Fire TV & Android TV/ });
    fireEvent.click(tv);
    expect(screen.getAllByText(/Downloader/, { selector: 'li' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Copy the Truegle app download address/i })).toBeTruthy();
    expect(screen.getByText(APK_URL)).toBeTruthy();
  });
});
