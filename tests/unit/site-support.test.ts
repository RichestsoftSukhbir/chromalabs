import { afterEach, describe, expect, it, vi } from 'vitest';
import { supportConfig } from '@/lib/site-support';

describe('site support settings', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps direct ads and sponsors on independent placements', () => {
    vi.stubEnv('CHROMALAB_AD_NAME', 'Print lab');
    vi.stubEnv('CHROMALAB_AD_URL', 'https://prints.example');
    vi.stubEnv('CHROMALAB_AD_PLACEMENTS', undefined);
    vi.stubEnv('CHROMALAB_SPONSOR_NAME', 'Camera club');
    vi.stubEnv('CHROMALAB_SPONSOR_URL', 'https://camera.example');
    vi.stubEnv('CHROMALAB_SPONSOR_PLACEMENTS', 'Home, Support');
    expect(supportConfig().ad?.slots).toEqual(['tools']);
    expect(supportConfig().sponsor?.slots).toEqual(['home', 'support']);
  });

  it('requires a public HTTPS destination for each configured card or donation', () => {
    vi.stubEnv('CHROMALAB_AD_NAME', 'Example');
    vi.stubEnv('CHROMALAB_AD_URL', 'http://example.com');
    vi.stubEnv('CHROMALAB_SPONSOR_NAME', ' ');
    vi.stubEnv('CHROMALAB_SPONSOR_URL', 'https://example.com');
    vi.stubEnv('CHROMALAB_DONATION_URL', 'https://user:password@example.com/give');
    expect(supportConfig()).toMatchObject({ ad: null, sponsor: null, donation: null });
    vi.stubEnv('CHROMALAB_DONATION_URL', 'https://example.com/give');
    expect(supportConfig().donation).toBe('https://example.com/give');
  });
});
