import { describe, expect, it } from 'vitest';

import {
  buildArtistDetailPath,
  buildLabelDetailPath,
  buildShellPageHref,
  getShellRouteByPageId,
  legacyShellRoutes,
  normalizeShellPath,
  reactShellRoutes,
  resolveShellNavPage,
  resolveShellPageFromPath,
  shellRouteManifest,
} from './route-manifest';

describe('shellRouteManifest', () => {
  it('resolves page ids from explicit paths', () => {
    expect(resolveShellPageFromPath('/issues')).toBe('issues');
    expect(resolveShellPageFromPath('/discover')).toBe('discover');
    expect(resolveShellPageFromPath('/watchlist')).toBe('watchlist');
    expect(resolveShellPageFromPath('/active-downloads')).toBe('active-downloads');
    expect(resolveShellPageFromPath('/artist-detail')).toBeNull();
    expect(resolveShellPageFromPath('/artist-detail/spotify/2YZyLoL8N0Wb9xBt1NhZWg')).toBe(
      'artist-detail',
    );
    expect(resolveShellPageFromPath('/artists')).toBeNull();
  });

  it('treats the root path as unresolved so the shell can redirect to the profile home', () => {
    expect(resolveShellPageFromPath('/')).toBeNull();
  });

  it('strips a deployment prefix only once, even when it matches a page name', () => {
    const meta = document.createElement('meta');
    meta.name = 'soulsync-url-base';
    meta.content = '/help';
    document.head.append(meta);
    try {
      expect(resolveShellPageFromPath('/help/help')).toBe('help');
      expect(resolveShellPageFromPath('/help/artist-detail/library/42')).toBe('artist-detail');
    } finally {
      meta.remove();
    }
  });

  it('normalizes trailing slashes before resolving', () => {
    expect(normalizeShellPath('/issues/')).toBe('/issues');
    expect(resolveShellPageFromPath('/issues/')).toBe('issues');
  });

  it('resolves nested React route paths to their shell page', () => {
    expect(resolveShellPageFromPath('/import/album')).toBe('import');
    expect(resolveShellPageFromPath('/import/auto')).toBe('import');
    expect(resolveShellPageFromPath('/import/singles')).toBe('import');
  });

  it('keeps a route entry for every manifest page id', () => {
    expect(shellRouteManifest).not.toHaveLength(0);
    expect(getShellRouteByPageId('dashboard')?.path).toBe('/dashboard');
    expect(getShellRouteByPageId('hydrabase')?.path).toBe('/hydrabase');
    expect(getShellRouteByPageId('watchlist')?.path).toBe('/watchlist');
    expect(getShellRouteByPageId('tools')?.path).toBe('/tools');
    expect(getShellRouteByPageId('artist-detail')?.path).toBe('/artist-detail');
  });

  it('tracks whether a route is rendered by React or the legacy shell', () => {
    expect(getShellRouteByPageId('dashboard')?.kind).toBe('react');
    expect(getShellRouteByPageId('issues')?.kind).toBe('react');
    expect(getShellRouteByPageId('stats')?.kind).toBe('react');
    expect(getShellRouteByPageId('import')?.kind).toBe('react');
    expect(getShellRouteByPageId('discover')?.kind).toBe('react');
    expect(getShellRouteByPageId('watchlist')?.kind).toBe('react');
    // Order follows the manifest array, not the migration order.
    expect(getShellRouteByPageId('wishlist')?.kind).toBe('react');
    expect(getShellRouteByPageId('automations')?.kind).toBe('react');
    expect(getShellRouteByPageId('library')?.kind).toBe('react');
    expect(getShellRouteByPageId('artist-detail')?.kind).toBe('react');
    expect(getShellRouteByPageId('label-detail')?.kind).toBe('react');
    expect(getShellRouteByPageId('active-downloads')?.kind).toBe('react');
    expect(getShellRouteByPageId('playlist-explorer')?.kind).toBe('react');
    expect(getShellRouteByPageId('tools')?.kind).toBe('react');
    expect(getShellRouteByPageId('sync')?.kind).toBe('react');
    expect(reactShellRoutes.map((route) => route.pageId)).toEqual([
      'dashboard',
      'sync',
      'search',
      'discover',
      'playlist-explorer',
      'watchlist',
      'wishlist',
      'automations',
      'active-downloads',
      'import',
      'library',
      'tools',
      'artist-detail',
      'label-detail',
      'stats',
      'issues',
      'requests',
      'podcasts',
      'audiobooks',
      'sample-studio',
    ]);
    // Sync was the 13th and last big music page; nothing in the music nav is
    // legacy now. `settings` stands in as a route that genuinely still is.
    expect(legacyShellRoutes.map((route) => route.pageId)).toEqual([
      'settings',
      'help',
      'hydrabase',
      'chat',
    ]);
  });

  it('builds canonical URLs for every ordinary page', () => {
    for (const route of shellRouteManifest) {
      if (route.pageId === 'artist-detail' || route.pageId === 'label-detail') continue;
      expect(buildShellPageHref(route.pageId)).toBe(route.path);
    }
    expect(buildShellPageHref('missing')).toBeNull();
    expect(buildShellPageHref('artist-detail')).toBeNull();
    expect(buildShellPageHref('label-detail')).toBeNull();
  });

  it('shares encoded detail URLs between native links and programmatic navigation', () => {
    expect(buildArtistDetailPath('a/b', ' Bandcamp ', 'AC/DC', '12')).toBe(
      '/artist-detail/bandcamp/a%2Fb?name=AC%2FDC&album=12',
    );
    expect(buildArtistDetailPath(42)).toBe('/artist-detail/library/42');
    expect(buildLabelDetailPath('a/b', 'Warp Records')).toBe(
      '/label-detail/a%2Fb?name=Warp%20Records',
    );
    expect(
      buildShellPageHref('artist-detail', {
        artistId: 42,
        query: { custom: true },
        artistName: '311',
        focusAlbumId: 12,
      }),
    ).toBe('/artist-detail/library/42?custom=true&name=311&album=12');
    expect(
      buildShellPageHref('active-downloads', {
        query: { media: 'video', page: 0, empty: '', omit: null, absent: undefined },
      }),
    ).toBe('/active-downloads?media=video&page=0&empty=');
  });

  it('maps contextual pages to the nav chrome they belong under', () => {
    expect(resolveShellNavPage('artist-detail')).toBe('library');
    expect(resolveShellNavPage('label-detail')).toBe('watchlist');
    expect(resolveShellNavPage('stats')).toBe('stats');
  });
});
