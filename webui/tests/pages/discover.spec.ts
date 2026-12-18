import { expect, test } from '@playwright/test';
import { http, HttpResponse } from 'msw';

import { routeHandlers, shellHandlers } from '../visual/fixtures';
import { installShell, ORIGIN } from '../visual/harness';

test.describe('Discover data ownership', () => {
  test('loads the initial album grid once and preserves filter behavior', async ({ page }) => {
    const requests: URL[] = [];
    await installShell(page, [
      http.get('*/api/discover/your-albums', ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        if (url.searchParams.get('search') === 'No matches') {
          return HttpResponse.json({ success: true, albums: [], total: 0, stats: { total: 0 } });
        }
        return HttpResponse.json({
          success: true,
          albums: [
            {
              album_name: url.searchParams.get('search') || 'First album',
              artist_name: 'Artist',
              spotify_album_id: 'a1',
            },
          ],
          total: 1,
          stats: { total: 2, owned: 1, missing: 1 },
        });
      }),
      ...shellHandlers,
      ...routeHandlers.discover,
    ]);
    await page.goto(`${ORIGIN}/discover`);
    const grid = page.locator('#your-albums-grid');
    await expect(grid).toContainText('First album');
    await page.waitForLoadState('networkidle');
    expect(requests).toHaveLength(1);
    await page.locator('#your-albums-status-filter').selectOption('owned');
    await expect.poll(() => requests.at(-1)?.searchParams.get('status')).toBe('owned');
    const search = page.locator('#your-albums-search');
    await search.fill('No matches');
    await expect(grid).toContainText('No albums found');
    await search.fill('Filtered album');
    await expect(grid).toContainText('Filtered album');
    expect(requests.at(-1)?.searchParams.get('page')).toBe('1');
    expect(requests.at(-1)?.searchParams.get('status')).toBe('owned');
  });

  test('artist refresh updates the visible shelf rather than hiding it', async ({ page }) => {
    let refreshed = false;
    let polls = 0;
    await installShell(page, [
      http.post('*/api/discover/your-artists/refresh', () => {
        refreshed = true;
        return HttpResponse.json({ success: true });
      }),
      http.get('*/api/discover/your-artists', () => {
        if (refreshed && ++polls === 1) {
          return HttpResponse.json({ success: true, stale: true, total: 0, artists: [] });
        }
        return HttpResponse.json({
          success: true,
          stale: false,
          total: 1,
          artists: [
            {
              id: 1,
              artist_name: refreshed ? 'Refreshed artist' : 'Original artist',
              active_source_id: 'sp1',
              active_source: 'spotify',
            },
          ],
        });
      }),
      ...shellHandlers,
      ...routeHandlers.discover,
    ]);
    await page.goto(`${ORIGIN}/discover`);
    const shelf = page.locator('#your-artists-section');
    await expect(shelf).toContainText('Original artist');
    await shelf.getByRole('button', { name: 'Refresh from services' }).click();
    await expect(shelf).not.toContainText('Original artist', { timeout: 10000 });
    await expect(shelf).toContainText('Refreshing from your services');
    await expect(shelf).toContainText('Refreshed artist', { timeout: 10000 });
    await expect(shelf.getByRole('button', { name: 'Refresh from services' })).toBeEnabled();
  });

  test('a watch toggle updates the artist card immediately', async ({ page }) => {
    await installShell(page, [
      http.get('*/api/discover/your-artists', () =>
        HttpResponse.json({
          success: true,
          artists: [
            {
              id: 1,
              artist_name: 'Artist',
              active_source_id: 'sp1',
              active_source: 'spotify',
              on_watchlist: false,
            },
          ],
          total: 1,
        }),
      ),
      http.post('*/api/watchlist/add', () => HttpResponse.json({ success: true })),
      ...shellHandlers,
      ...routeHandlers.discover,
    ]);
    await page.goto(`${ORIGIN}/discover`);
    const button = page.locator('#your-artists-section .ya-watchlist-btn');
    await expect(button).not.toHaveClass(/active/);
    await button.click();
    await expect(button).toHaveClass(/active/);
  });

  test('keeps a rebuilding album shelf visible until its cache is ready', async ({ page }) => {
    let ready = false;
    await installShell(page, [
      http.get('*/api/discover/your-albums', () =>
        HttpResponse.json({
          success: true,
          stale: !ready,
          albums: ready
            ? [{ album_name: 'Ready album', artist_name: 'Artist', spotify_album_id: 'a1' }]
            : [],
          total: ready ? 1 : 0,
          stats: { total: ready ? 1 : 0 },
        }),
      ),
      ...shellHandlers,
      ...routeHandlers.discover,
    ]);
    await page.goto(`${ORIGIN}/discover`);
    const shelf = page.locator('#your-albums-section');
    await expect(shelf).toBeVisible();
    await expect(shelf).toContainText('Fetching your albums from connected services...');
    ready = true;
    await expect(shelf).toContainText('Ready album', { timeout: 12000 });
  });

  test('changing profile replaces personal shelves without reloading the app', async ({ page }) => {
    let profile = 'First';
    await installShell(page, [
      http.get('*/api/discover/your-albums', () =>
        HttpResponse.json({
          success: true,
          albums: [
            { album_name: `${profile} album`, artist_name: 'Artist', spotify_album_id: 'a1' },
          ],
          total: 1,
          stats: { total: 1, owned: 1, missing: 0 },
        }),
      ),
      ...shellHandlers,
      ...routeHandlers.discover,
    ]);
    await page.goto(`${ORIGIN}/discover`);
    await expect(page.locator('#your-albums-grid')).toContainText('First album');
    profile = 'Second';
    await page.evaluate(() =>
      Reflect.get(window, 'setCurrentProfile')({ id: 2, name: 'Second', is_admin: true }),
    );
    await expect(page.locator('#your-albums-grid')).toContainText('Second album');
    await expect(page.locator('#your-albums-grid')).not.toContainText('First album');
  });
});
