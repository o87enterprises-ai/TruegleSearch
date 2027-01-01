import { describe, test, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BrandBar from './BrandBar';
import { APK_URL } from '../../utils/apk';

describe('menu', () => {
  test('always offers the newest Android app, whatever the browser says it is', async () => {
    render(<MemoryRouter><BrandBar /></MemoryRouter>);
    fireEvent.click(screen.getByLabelText('Open menu'));
    const link = await screen.findByRole('link', { name: /get or update the android app/i });
    expect(link.getAttribute('href')).toBe(APK_URL);
  });
});
