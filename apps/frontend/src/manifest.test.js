import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

// vitest runs from apps/frontend; import.meta.url is not a file URL in the jsdom environment
const pub = (f) => resolve(process.cwd(), 'public', f.replace(/^\//, ''));
const manifest = JSON.parse(readFileSync(pub('manifest.webmanifest'), 'utf8'));

describe('web app manifest fits every device', () => {
  it('does not lock orientation (tablets, laptops and TVs must rotate and resize)', () => {
    expect(manifest.orientation).toBeUndefined();
  });

  it('has a stable id so installs keep their identity if start_url changes', () => {
    expect(manifest.id).toBe('/');
  });

  it('offers wide and narrow screenshots for the desktop and phone install dialogs', () => {
    const forms = (manifest.screenshots || []).map((s) => s.form_factor).sort();
    expect(forms).toEqual(['narrow', 'wide']);
    for (const s of manifest.screenshots) {
      expect(() => readFileSync(pub(s.src))).not.toThrow();
    }
  });

  it('uses dedicated padded maskable icons, not the full-bleed logo (circle crops clip the wordmark)', () => {
    const maskable = manifest.icons.filter((i) => i.purpose === 'maskable');
    expect(maskable.length).toBeGreaterThan(0);
    for (const i of maskable) {
      expect(i.src).not.toBe('/truegle.png');
      expect(() => readFileSync(pub(i.src))).not.toThrow();
    }
  });
});
