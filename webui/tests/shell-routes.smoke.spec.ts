import { expect, test, type Page } from '@playwright/test';
import { http, HttpResponse } from 'msw';

import {
  buildShellPageHref,
  getShellRouteByPageId,
  resolveShellNavPage,
  shellRouteManifest,
  type ShellPageId,
} from '../src/platform/shell/route-manifest';
import { routeHandlers, shellHandlers } from './visual/fixtures';
import { installShell, ORIGIN } from './visual/harness';

async function selectProfile(page: Page, baseURL: string, profileId = 1) {
  const response = await page.request.post(new URL('/api/profiles/select', baseURL).toString(), {
    data: { profile_id: profileId },
  });

  expect(response.ok()).toBe(true);
}

async function waitForShellRoute(page: Page, pageId: string) {
  const route = getShellRouteByPageId(pageId as ShellPageId);

  if (route?.kind === 'react') {
    await expect
      .poll(async () => page.evaluate(() => document.querySelector('.page.active')?.id ?? ''), {
        timeout: 15000,
      })
      .toBe('webui-react-root');
    return;
  }

  await expect
    .poll(async () => page.evaluate(() => document.querySelector('.page.active')?.id ?? ''))
    .toBe(`${pageId}-page`);
}

function getExpectedNavPage(pageId: ShellPageId): string {
  return resolveShellNavPage(pageId);
}

async function expectNavHighlight(page: Page, pageId: ShellPageId) {
  const navPage = getExpectedNavPage(pageId);
  await expect
    .poll(() =>
      page.evaluate(() => {
        return (
          document.querySelector('.nav-button[data-page].active')?.getAttribute('data-page') ?? ''
        );
      }),
    )
    .toBe(navPage);
}

async function verifyIssuesRoute(page: Page) {
  const appRoot = page.locator('#webui-react-root');
  await expect(appRoot).toBeVisible();
  await expect(page.getByTestId('issues-board')).toContainText('Issues');
}

function expectedUrlPattern(path: string, pageId: ShellPageId): RegExp {
  if (pageId === 'issues') {
    return /\/issues(?:\?status=open&category=all)?$/;
  }

  if (pageId === 'stats') {
    return /\/stats(?:\?range=7d)?$/;
  }

  if (pageId === 'import') {
    return /\/import\/album$/;
  }

  return new RegExp(`${path.replace('/', '\\/')}$`);
}

test('direct load activates all known shell routes', async ({ page, baseURL }) => {
  if (!baseURL) {
    test.skip();
    return;
  }

  await selectProfile(page, baseURL);

  for (const route of shellRouteManifest) {
    const routePage = await page.context().newPage();
    try {
      await routePage.goto(new URL(route.path, baseURL).toString(), {
        waitUntil: 'domcontentloaded',
      });
      await waitForShellRoute(routePage, route.pageId);
      await expect(routePage).toHaveURL(expectedUrlPattern(route.path, route.pageId));
      await expectNavHighlight(routePage, route.pageId);

      if (route.pageId === 'issues') {
        await verifyIssuesRoute(routePage);
      }
    } finally {
      await routePage.close();
    }
  }
});

const invariantViewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 375, height: 667 },
] as const;

// Known-noisy failures that predate this suite and don't indicate a broken
// page. Keep each entry narrow and commented; an empty list is the goal.
const allowedConsoleErrors: RegExp[] = [];
const allowedFailedRequests: RegExp[] = [];

interface RouteProblems {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
}

// Network assertions are same-origin only: third-party fetches (brand icons,
// cover art) depend on outside network state and ORB policy, so they'd make
// the suite flaky without saying anything about the app. Console assertions
// skip "Failed to load resource" reports for the same reason — JS-emitted
// errors are what that channel is for, and same-origin request failures are
// already caught by the network listeners.
function watchForProblems(page: Page, baseURL: string): RouteProblems {
  const problems: RouteProblems = { consoleErrors: [], pageErrors: [], failedRequests: [] };
  const origin = new URL(baseURL).origin;
  const sameOrigin = (url: string) => URL.parse(url)?.origin === origin;

  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (text.startsWith('Failed to load resource')) return;
    if (allowedConsoleErrors.some((pattern) => pattern.test(text))) return;
    const location = message.location();
    problems.consoleErrors.push(`${text} (${location.url}:${location.lineNumber})`);
  });

  page.on('pageerror', (error) => {
    problems.pageErrors.push(error.message);
  });

  page.on('response', async (response) => {
    if (response.status() < 500 || !sameOrigin(response.url())) return;
    const body = await response.text().catch(() => '<body unavailable>');
    const label = `${response.status()} ${response.request().method()} ${response.url()} — ${body.slice(0, 300)}`;
    if (allowedFailedRequests.some((pattern) => pattern.test(label))) return;
    problems.failedRequests.push(label);
  });

  page.on('requestfailed', (request) => {
    if (!sameOrigin(request.url())) return;
    const label = `FAILED ${request.method()} ${request.url()} (${request.failure()?.errorText})`;
    if (allowedFailedRequests.some((pattern) => pattern.test(label))) return;
    problems.failedRequests.push(label);
  });

  return problems;
}

for (const viewport of invariantViewports) {
  test(`every shell route loads clean at ${viewport.name} (${viewport.width}px)`, async ({
    page,
    baseURL,
  }) => {
    if (!baseURL) {
      test.skip();
      return;
    }

    await selectProfile(page, baseURL);

    for (const route of shellRouteManifest) {
      const routePage = await page.context().newPage();
      await routePage.setViewportSize({ width: viewport.width, height: viewport.height });
      const problems = watchForProblems(routePage, baseURL);

      try {
        await routePage.goto(new URL(route.path, baseURL).toString(), {
          waitUntil: 'domcontentloaded',
        });
        await waitForShellRoute(routePage, route.pageId);
        // Continuous status polling keeps some pages from ever reaching
        // networkidle, so give async content a bounded window and move on.
        await routePage.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});

        const overflow = await routePage.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect
          .soft(overflow.scrollWidth, `${route.path} overflows horizontally at ${viewport.name}`)
          .toBeLessThanOrEqual(overflow.clientWidth + 1);

        expect.soft(problems.pageErrors, `${route.path} threw at ${viewport.name}`).toEqual([]);
        expect
          .soft(problems.consoleErrors, `${route.path} logged errors at ${viewport.name}`)
          .toEqual([]);
        expect
          .soft(problems.failedRequests, `${route.path} had failed requests at ${viewport.name}`)
          .toEqual([]);
      } finally {
        await routePage.close();
      }
    }
  });
}

test('browser history restores shell routes', async ({ page, baseURL }) => {
  if (!baseURL) {
    test.skip();
    return;
  }

  await selectProfile(page, baseURL);

  await page.goto(new URL('/discover', baseURL).toString(), { waitUntil: 'domcontentloaded' });
  await waitForShellRoute(page, 'discover');

  await page.evaluate(() => {
    (window as typeof window & { __spaNavMarker?: string }).__spaNavMarker = 'persist';
  });
  await page.getByRole('link', { name: 'Issues' }).click();
  await expect
    .poll(async () =>
      page.evaluate(
        () => (window as typeof window & { __spaNavMarker?: string }).__spaNavMarker ?? null,
      ),
    )
    .toBe('persist');
  await waitForShellRoute(page, 'issues');
  await expect(page).toHaveURL(/\/issues(?:\?status=open&category=all)?$/);

  await page.goBack();
  await waitForShellRoute(page, 'discover');
  await expect(page).toHaveURL(/\/discover$/);

  await page.goForward();
  await waitForShellRoute(page, 'issues');
  await expect(page).toHaveURL(/\/issues(?:\?status=open&category=all)?$/);
});

test('browser history leaves artist detail when going back to library', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) {
    test.skip();
    return;
  }

  await selectProfile(page, baseURL);

  await page.goto(new URL('/library', baseURL).toString(), { waitUntil: 'domcontentloaded' });
  await waitForShellRoute(page, 'library');
  await expect.poll(async () => page.locator('.library-artist-card').count()).toBeGreaterThan(0);

  await page.locator('.library-artist-card').first().click();
  await waitForShellRoute(page, 'artist-detail');
  await expect(page).toHaveURL(/\/artist-detail\/library\/[^/]+$/);

  await page.goBack();
  await waitForShellRoute(page, 'library');
  await expect(page).toHaveURL(/\/library$/);
});

// Exercise the shipped shell and React bundle together. Only server responses
// are stubbed, using the same fixtures as the existing visual tests.
test.describe('music navigation', () => {
  test.beforeEach(async ({ page }) => {
    await installShell(page, [...shellHandlers, ...Object.values(routeHandlers).flat()]);
  });

  for (const route of shellRouteManifest) {
    test(`direct load of ${route.pageId} activates its declared host and sidebar`, async ({
      page,
    }) => {
      const href = buildShellPageHref(route.pageId, { artistId: 42, labelId: 'warp' });
      await page.goto(`${ORIGIN}${href}`, { waitUntil: 'domcontentloaded' });
      await waitForShellRoute(page, route.pageId);
      await expectNavHighlight(page, route.pageId);
    });
  }

  test('crosses React and legacy pages without reloading or duplicating history', async ({
    page,
  }) => {
    await page.goto(`${ORIGIN}/issues`);
    await expect(page.getByTestId('issues-board')).toBeVisible();
    const initialHistory = await page.evaluate(() => {
      Reflect.set(window, 'navigationSession', 'persist');
      return history.length;
    });

    await page.locator('.nav-button[data-page="help"]').click();
    await expect(page.locator('#help-page')).toBeVisible();
    await expectNavHighlight(page, 'help');
    await expect.poll(() => page.evaluate(() => history.length)).toBe(initialHistory + 1);
    await page.goBack();
    await expect(page.getByTestId('issues-board')).toBeVisible();
    await expectNavHighlight(page, 'issues');
    await page.goForward();
    await expect(page.locator('#help-page')).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, 'navigationSession'))).toBe('persist');
  });

  test('the sidebar returns from a nested route to its section home', async ({ page }) => {
    await page.goto(`${ORIGIN}/import/singles`);
    await expect(page.locator('#webui-react-root')).toBeVisible();
    await page.locator('.nav-button[data-page="import"]').click();
    await expect(page).toHaveURL(/\/import(?:\?filter=attention)?$/);
    await expectNavHighlight(page, 'import');
  });

  test('programmatic navigation preserves queries, including same-page changes', async ({
    page,
  }) => {
    await page.goto(`${ORIGIN}/issues`);
    await expect(page.getByTestId('issues-board')).toBeVisible();
    await page.evaluate(() =>
      window.navigateToPage?.('active-downloads', {
        query: { media: 'video' },
      }),
    );
    await expect(page).toHaveURL(`${ORIGIN}/active-downloads?media=video`);
    await expectNavHighlight(page, 'active-downloads');
    await page.evaluate(() =>
      window.navigateToPage?.('active-downloads', {
        query: { media: 'music' },
      }),
    );
    await expect(page).toHaveURL(`${ORIGIN}/active-downloads?media=music`);
  });

  test('artist and label links retain their parameters and contextual sidebar', async ({
    page,
  }) => {
    await page.goto(`${ORIGIN}/issues`);
    await expect(page.getByTestId('issues-board')).toBeVisible();
    await page.evaluate(() =>
      window.navigateToPage?.('artist-detail', {
        artistId: '42',
        artistSource: 'library',
        artistName: 'Aphex Twin',
        focusAlbumId: '123',
      }),
    );
    await expect(page).toHaveURL(/\/artist-detail\/library\/42\?/);
    const artistParams = new URL(page.url()).searchParams;
    expect(artistParams.get('name')).toBe('Aphex Twin');
    expect(artistParams.get('album')?.replace(/^"|"$/g, '')).toBe('123');
    await expectNavHighlight(page, 'artist-detail');
    await page.evaluate(() =>
      window.navigateToPage?.('label-detail', {
        labelId: 'warp',
        labelName: 'Warp Records',
      }),
    );
    await expect(page).toHaveURL(/\/label-detail\/warp\?name=Warp(?:\+|%20)Records$/);
    await expectNavHighlight(page, 'label-detail');
  });

  test('native artist and label cards stay in-app and preserve their return flow', async ({
    page,
  }) => {
    await installShell(page, [
      ...shellHandlers,
      ...routeHandlers.search,
      ...routeHandlers.library,
      ...routeHandlers['artist-detail'],
    ]);
    await page.goto(`${ORIGIN}/library`);
    await page.evaluate(() => Reflect.set(window, 'navigationSession', 'persist'));
    await page.locator('.library-artist-card').first().click();
    await expect(page).toHaveURL(/\/artist-detail\/library\/1(?:\?.*)?$/);
    await expectNavHighlight(page, 'artist-detail');
    await page.locator('.nav-button[data-page="search"]').click();
    await page.locator('#enhanced-search-input').fill('Warp');
    await page.locator('#enhanced-search-input').press('Enter');
    await page.locator('a[href^="/label-detail/"]').first().click();
    await expect(page).toHaveURL(/\/label-detail\/lbl-1\?/);
    await expectNavHighlight(page, 'label-detail');
    await page.locator('#label-detail-back-btn').click();
    await expect(page).toHaveURL(/\/search(?:\?.*)?$/);
    await expectNavHighlight(page, 'search');
    expect(await page.evaluate(() => Reflect.get(window, 'navigationSession'))).toBe('persist');
  });

  for (const homePage of ['help', 'issues', 'video-calendar']) {
    test(`the bare address honors the profile home ${homePage}`, async ({ page }) => {
      await installShell(page, [
        http.get('*/api/profiles/current', () =>
          HttpResponse.json({
            success: true,
            profile: {
              id: 1,
              name: 'Admin',
              is_admin: true,
              allowed_sides: 'both',
              home_page: homePage,
            },
          }),
        ),
        ...shellHandlers,
        ...Object.values(routeHandlers).flat(),
      ]);
      await page.goto(`${ORIGIN}/`);
      await expect(page).toHaveURL(new RegExp(`/${homePage}(?:\\?.*)?$`));
      if (homePage.startsWith('video-')) {
        await expect(page.locator('body')).toHaveAttribute('data-side', 'video');
        await expect(page.locator('body')).toHaveAttribute('data-video-page', homePage);
      } else {
        await waitForShellRoute(page, homePage);
        await expectNavHighlight(page, homePage as ShellPageId);
      }
    });
  }

  test('permission redirects also protect direct legacy links', async ({ page }) => {
    await installShell(page, [
      http.get('*/api/profiles/current', () =>
        HttpResponse.json({
          success: true,
          profile: {
            id: 2,
            name: 'Listener',
            is_admin: false,
            allowed_pages: ['issues'],
            home_page: 'issues',
          },
        }),
      ),
      ...shellHandlers,
      ...routeHandlers.issues,
    ]);
    await page.goto(`${ORIGIN}/settings`);
    await expect(page.getByTestId('issues-board')).toBeVisible();
    await expect(page).toHaveURL(/\/issues(?:\?.*)?$/);
    await expect(page.locator('#settings-page')).not.toBeVisible();
    await expectNavHighlight(page, 'issues');
  });

  test('slow snapshot hydration cannot gate startup or override later navigation', async ({
    page,
  }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/artist_bubbles/hydrate', async (route) => {
      await gate;
      await route.fulfill({ json: { success: true, bubbles: {} } });
    });
    try {
      await page.goto(`${ORIGIN}/issues`);
      await expect(page.getByTestId('issues-board')).toBeVisible();
      await page.locator('.nav-button[data-page="help"]').click();
      await expect(page.locator('#help-page')).toBeVisible();
      const hydrated = page.waitForResponse('**/api/search_bubbles/hydrate');
      release();
      await hydrated;
      await expect(page).toHaveURL(/\/help(?:#.*)?$/);
      await expect(page.locator('#help-page')).toBeVisible();
    } finally {
      release();
    }
  });

  test('initializes a legacy page once per committed visit', async ({ page }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const shell = window as typeof window & {
          loadPageData: (id: string) => unknown;
          legacyLoads: string[];
        };
        const original = shell.loadPageData;
        shell.legacyLoads = [];
        shell.loadPageData = (id) => {
          shell.legacyLoads.push(id);
          return original(id);
        };
      });
    });
    await page.goto(`${ORIGIN}/settings`);
    const loads = () =>
      page.evaluate(() => (window as typeof window & { legacyLoads: string[] }).legacyLoads);
    await expect.poll(loads).toEqual(['settings']);
    await page.locator('.nav-button[data-page="issues"]').click();
    await expect(page.getByTestId('issues-board')).toBeVisible();
    await page.goBack();
    await expect.poll(loads).toEqual(['settings', 'settings']);
  });

  for (const urlBase of ['/soulsync', '/media/soulsync']) {
    test(`keeps navigation inside the installation prefix ${urlBase}`, async ({ page }) => {
      const missing = await installShell(
        page,
        [...shellHandlers, ...Object.values(routeHandlers).flat()],
        urlBase,
      );
      await page.goto(`${ORIGIN}${urlBase}/issues`);
      await expect(page.getByTestId('issues-board')).toBeVisible();
      await page.locator('.nav-button[data-page="help"]').click();
      await expect(page).toHaveURL(new RegExp(`${urlBase}/help(?:#.*)?$`));
      await expect(page.locator('#help-page')).toBeVisible();
      await page.goBack();
      await expect(page.getByTestId('issues-board')).toBeVisible();
      await page.evaluate(() =>
        window.navigateToPage?.('active-downloads', { query: { media: 'video' } }),
      );
      await expect(page).toHaveURL(`${ORIGIN}${urlBase}/active-downloads?media=video`);
      await expectNavHighlight(page, 'active-downloads');
      expect(missing).toEqual([]);
    });
  }

  test.describe('mobile', () => {
    test.use({ viewport: { width: 375, height: 667 }, hasTouch: true });
    test('drawer scrolling does not navigate, but a tap does', async ({ page }) => {
      await page.goto(`${ORIGIN}/issues`);
      await expect(page.getByTestId('issues-board')).toBeVisible();
      await page.locator('#hamburger-btn').tap();
      await expect(page.locator('.sidebar')).toHaveClass(/mobile-open/);
      const box = await page.locator('.nav-button[data-page="search"]').boundingBox();
      expect(box).not.toBeNull();
      const session = await page.context().newCDPSession(page);
      const x = box!.x + box!.width / 2;
      const y = box!.y + box!.height / 2;
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y }],
      });
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - 80 }],
      });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page).toHaveURL(/\/issues(?:\?.*)?$/);
      await page.locator('.nav-button[data-page="help"]').tap();
      await expect(page.locator('#help-page')).toBeVisible();
      await expect(page.locator('.sidebar')).not.toHaveClass(/mobile-open/);
    });
  });

  test('switching to video and back leaves a visible music page', async ({ page }) => {
    await page.goto(`${ORIGIN}/issues`);
    await expect(page.getByTestId('issues-board')).toBeVisible();
    await page.locator('[data-side-target="video"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-side', 'video');
    await page.locator('[data-side-target="music"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-side', 'music');
    await expect(page.locator('#webui-react-root')).toBeVisible();
    await expect(page.locator('.nav-button[data-page].active')).toHaveCount(1);
  });
});
