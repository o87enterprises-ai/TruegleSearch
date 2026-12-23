// @vitest-environment jsdom
import { useState } from 'react';
import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { newCode, normalizeCode, deriveRoom, seal, open, fillField, submitField } from './tvType';

describe('tv typing codes', () => {
  it('accepts its own codes, however they are typed', () => {
    const code = newCode();
    expect(normalizeCode(` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `)).toBe(code);
    expect(normalizeCode('ABC')).toBe('');
    expect(normalizeCode('OOOOOOOO')).toBe('');
  });

  it('round-trips between two devices that share a code, and no other', async () => {
    const tv = await deriveRoom('ABCDEFGH');
    const phone = await deriveRoom('ABCDEFGH');
    const other = await deriveRoom('ABCDEFGJ');
    expect(phone.room).toBe(tv.room);
    expect(tv.room).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const blob = await seal(phone.key, { n: 1, text: 'héllo' });
    expect(await open(tv.key, blob)).toEqual({ n: 1, text: 'héllo' });
    expect(await open(other.key, blob)).toBeNull();
  });
});

describe('filling a TV field', () => {
  it('updates React state and submits its form', () => {
    const sent = vi.fn();
    function Box() {
      const [v, setV] = useState('');
      return (
        <form onSubmit={(e) => { e.preventDefault(); sent(v); }}>
          <input aria-label="q" value={v} onChange={(e) => setV(e.target.value)} />
        </form>
      );
    }
    render(<Box />);
    const el = screen.getByLabelText('q');
    act(() => fillField(el, 'cats'));
    act(() => submitField(el));
    expect(sent).toHaveBeenCalledWith('cats');
  });
});
