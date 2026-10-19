export type ShellRouteKind = 'legacy' | 'react';

// Music route identity, rendering ownership and contextual navigation live here.
export const shellRouteManifest = [
  { pageId: 'dashboard', path: '/dashboard', kind: 'react' },
  { pageId: 'sync', path: '/sync', kind: 'react' },
  { pageId: 'search', path: '/search', kind: 'react' },
  { pageId: 'discover', path: '/discover', kind: 'react' },
  { pageId: 'playlist-explorer', path: '/playlist-explorer', kind: 'react' },
  { pageId: 'watchlist', path: '/watchlist', kind: 'react' },
  { pageId: 'wishlist', path: '/wishlist', kind: 'react' },
  { pageId: 'automations', path: '/automations', kind: 'react' },
  { pageId: 'active-downloads', path: '/active-downloads', kind: 'react' },
  { pageId: 'import', path: '/import', kind: 'react' },
  { pageId: 'library', path: '/library', kind: 'react' },
  { pageId: 'tools', path: '/tools', kind: 'react' },
  { pageId: 'artist-detail', path: '/artist-detail', kind: 'react', navPageId: 'library' },
  { pageId: 'label-detail', path: '/label-detail', kind: 'react', navPageId: 'watchlist' },
  { pageId: 'stats', path: '/stats', kind: 'react' },
  { pageId: 'settings', path: '/settings', kind: 'legacy' },
  { pageId: 'issues', path: '/issues', kind: 'react' },
  { pageId: 'requests', path: '/requests', kind: 'react' },
  { pageId: 'help', path: '/help', kind: 'legacy' },
  { pageId: 'hydrabase', path: '/hydrabase', kind: 'legacy' },
  { pageId: 'chat', path: '/chat', kind: 'legacy' },
  { pageId: 'podcasts', path: '/podcasts', kind: 'react' },
  { pageId: 'audiobooks', path: '/audiobooks', kind: 'react' },
  { pageId: 'sample-studio', path: '/sample-studio', kind: 'react' },
] as const;

export type ShellPageId = (typeof shellRouteManifest)[number]['pageId'];

export interface ShellRouteDefinition {
  pageId: ShellPageId;
  path: `/${string}`;
  kind: ShellRouteKind;
  navPageId?: ShellPageId;
}

export interface ShellNavigationOptions {
  replace?: boolean;
  query?: Record<string, string | number | boolean | null | undefined>;
  artistId?: string | number;
  artistSource?: string | null;
  artistName?: string | null;
  focusAlbumId?: string | number | null;
  labelId?: string | number;
  labelName?: string | null;
}

const routeByPageId = new Map<string, ShellRouteDefinition>(
  shellRouteManifest.map((route) => [route.pageId, route]),
);

export const reactShellRoutes = shellRouteManifest.filter((route) => route.kind === 'react');
export const legacyShellRoutes = shellRouteManifest.filter((route) => route.kind === 'legacy');

export function normalizeShellPath(pathname: string): string {
  const base =
    document.querySelector<HTMLMetaElement>('meta[name="soulsync-url-base"]')?.content || '';
  if (base && (pathname === base || pathname.startsWith(base + '/')))
    pathname = pathname.slice(base.length) || '/';
  return pathname.replace(/\/$/, '') || '/';
}

export function getShellRouteByPageId(pageId: string): ShellRouteDefinition | undefined {
  return routeByPageId.get(pageId);
}

export function getShellRouteByPath(pathname: string): ShellRouteDefinition | undefined {
  const path = normalizeShellPath(pathname);
  return shellRouteManifest.find(
    (route) => path === route.path || (route.kind === 'react' && path.startsWith(`${route.path}/`)),
  );
}

export function resolveShellPageFromPath(pathname: string): ShellPageId | null {
  const path = normalizeShellPath(pathname);
  if (path === '/artist-detail' || path === '/label-detail') return null;
  return getShellRouteByPath(pathname)?.pageId ?? null;
}

export function resolveShellNavPage(pageId: ShellPageId): ShellPageId {
  return getShellRouteByPageId(pageId)?.navPageId ?? pageId;
}

/** Logical URL, before applying the installation's URL prefix. */
export function buildShellPageHref(
  pageId: string,
  options: ShellNavigationOptions = {},
): `/${string}` | null {
  const route = getShellRouteByPageId(pageId);
  if (!route) return null;
  let path: string = route.path;
  const query = { ...options.query };
  if (pageId === 'artist-detail') {
    if (!options.artistId) return null;
    const source =
      String(options.artistSource ?? '')
        .trim()
        .toLowerCase() || 'library';
    path += `/${encodeURIComponent(source)}/${encodeURIComponent(String(options.artistId))}`;
    if (options.artistName) query.name = options.artistName;
    if (options.focusAlbumId) query.album = options.focusAlbumId;
  } else if (pageId === 'label-detail') {
    if (!options.labelId) return null;
    path += `/${encodeURIComponent(String(options.labelId))}`;
    if (options.labelName) query.name = options.labelName;
  }
  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  return `${path}${params ? `?${params}` : ''}` as `/${string}`;
}

export function buildArtistDetailPath(
  artistId: string | number,
  source?: string | null,
  name?: string | null,
  focusAlbumId?: string | number | null,
): string {
  const path = buildShellPageHref('artist-detail', {
    artistId,
    artistSource: source,
    artistName: name,
    focusAlbumId,
  });
  if (!path) throw new Error('artistId is required for artist-detail navigation');
  return path;
}

export function buildLabelDetailPath(labelId: string | number, name?: string | null): string {
  const path = buildShellPageHref('label-detail', { labelId, labelName: name });
  if (!path) throw new Error('labelId is required for label-detail navigation');
  return path;
}
