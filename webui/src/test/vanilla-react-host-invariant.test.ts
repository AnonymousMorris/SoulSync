import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { shellRouteManifest } from '@/platform/shell/route-manifest';

const source = readFileSync(resolve(__dirname, '../../static/shell-bridge.js'), 'utf8');
const activation = source.slice(0, source.indexOf('\nfunction openDownloadMissingAlbumWorkflow'));

function mount() {
  document.body.innerHTML = `
    <a class="nav-button" data-page="library"></a>
    <a class="nav-button" data-page="watchlist"></a>
    <a class="nav-button" data-page="settings"></a>
    <a class="nav-button active" data-video-page="video-library"></a>
    <div id="webui-react-root" class="page"></div>
    <div id="settings-page" class="page"></div>
    <div id="help-page" class="page"></div>`;
  const deferred: Array<() => void> = [];
  const load = vi.fn();
  const activate = new Function(
    'notifyPageWillChange',
    '_scheduleHeavyInit',
    'loadPageData',
    'requestAnimationFrame',
    `
    let currentPage = 'dashboard';
    ${activation}
    return activateShellPage;
  `,
  )(
    vi.fn(),
    (fn: () => void) => {
      let cancelled = false;
      deferred.push(() => {
        if (!cancelled) fn();
      });
      return () => {
        cancelled = true;
      };
    },
    load,
    (fn: () => void) => fn(),
  );
  return { activate, load, deferred };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('committed-route shell activation', () => {
  it('activates only the React host for every migrated route, never a legacy loader', () => {
    const { activate, load, deferred } = mount();
    for (const route of shellRouteManifest.filter((r) => r.kind === 'react')) {
      activate(route);
      expect([...document.querySelectorAll('.page.active')].map((el) => el.id)).toEqual([
        'webui-react-root',
      ]);
    }
    expect(deferred).toHaveLength(0);
    expect(load).not.toHaveBeenCalled();
  });

  it('derives contextual music highlights without touching video navigation', () => {
    const { activate } = mount();
    for (const pageId of ['artist-detail', 'label-detail'] as const) {
      activate(shellRouteManifest.find((route) => route.pageId === pageId));
      expect(document.querySelector('[aria-current="page"]')?.getAttribute('data-page')).toBe(
        pageId === 'artist-detail' ? 'library' : 'watchlist',
      );
      expect(document.querySelector('[data-video-page]')).toHaveClass('active');
    }
  });

  it('initializes legacy content after painting and discards an abandoned activation', () => {
    const { activate, load, deferred } = mount();
    const cancel = activate(shellRouteManifest.find((route) => route.pageId === 'settings'));
    expect(document.getElementById('settings-page')).toHaveClass('active');
    expect(load).not.toHaveBeenCalled();
    cancel();
    activate(shellRouteManifest.find((route) => route.pageId === 'issues'));
    activate(shellRouteManifest.find((route) => route.pageId === 'settings'));
    deferred.shift()?.();
    expect(load).not.toHaveBeenCalled();
    deferred.shift()?.();
    expect(load).toHaveBeenCalledExactlyOnceWith('settings');
  });
});
