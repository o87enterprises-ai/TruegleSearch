import { describe, it, expect } from 'vitest';
import { OBTAINIUM_URL, REPO_URL } from './apk';

describe('Obtainium link', () => {
  it('adds this repository, without a third-party redirect', () => {
    expect(OBTAINIUM_URL.startsWith('obtainium://app/')).toBe(true);
    const app = JSON.parse(decodeURIComponent(OBTAINIUM_URL.slice('obtainium://app/'.length)));
    expect(app).toMatchObject({ id: 'info.truegle.app', url: REPO_URL, name: 'Truegle' });
  });
});
