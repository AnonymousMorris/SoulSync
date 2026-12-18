import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const init = readFileSync(resolve(__dirname, '../../../static/init.js'), 'utf8');
const start = init.indexOf('function navigateToPage(');
const end = init.indexOf('\n}', start) + 2;
const compatibilityEntry = new Function(
  'window',
  `${init.slice(start, end)}; return navigateToPage;`,
);

describe('the legacy navigation entry is only a router adapter', () => {
  it('forwards the complete options without activating or writing history itself', async () => {
    const result = Promise.resolve(true);
    const navigate = vi.fn(() => result);
    const entry = compatibilityEntry({ SoulSyncWebRouter: { navigateToPage: navigate } });
    const options = { query: { media: 'video' }, replace: true };
    expect(entry('active-downloads', options)).toBe(result);
    await result;
    expect(navigate).toHaveBeenCalledExactlyOnceWith('active-downloads', options);
  });

  it('does not invent a second navigator while the router is unavailable', () => {
    const entry = compatibilityEntry({});
    expect(entry('issues')).toBe(false);
  });
});
