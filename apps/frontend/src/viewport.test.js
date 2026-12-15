import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

// vitest runs from apps/frontend; import.meta.url is not a file URL in the jsdom environment
const read = (f) => readFileSync(resolve(process.cwd(), f), 'utf8');

describe('zoom stays available (WCAG 1.4.4)', () => {
  const html = read('index.html');
  const viewport = html.match(/<meta name="viewport" content="([^"]+)"/)?.[1] ?? '';

  it('has a viewport tag', () => {
    expect(viewport).toContain('width=device-width');
  });

  it('does not block pinch-zoom', () => {
    expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)/i);
    expect(viewport).not.toMatch(/maximum-scale/i);
    expect(viewport).not.toMatch(/minimum-scale/i);
  });

  it('keeps touch text fields at 16px so iOS does not zoom into them', () => {
    const css = read('src/index.css');
    const rule = css.match(/@media \(pointer: coarse\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(rule).toMatch(/textarea/);
    expect(rule).toMatch(/select/);
    expect(rule).toMatch(/font-size:\s*16px\s*!important/);
  });
});
