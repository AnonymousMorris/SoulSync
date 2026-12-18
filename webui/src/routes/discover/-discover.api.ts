/** Discover HTTP contracts. Reads return payloads; transport failures reject. */
import { apiClient, readJson } from '@/app/api-client';

import type { InboxPayload, InboxView } from './-discover.inbox';
import type { DiscoverLayoutSection } from './-discover.layout';
import type { WeekStats } from './-discover.pulse';
import type {
  DiscoverAlbum,
  DiscoverArtist,
  DiscoverHeroResponse,
  DiscoverTrack,
  SeasonalResponse,
  SourcesResponse,
  YourAlbumsResponse,
} from './-discover.types';
import type { YourArtist } from './-discover.your-artists';

import { DISCOVERY_SHUFFLE_LIMIT, YOUR_ALBUMS_PAGE_SIZE } from './-discover.types';

export interface DiscoverResult {
  success?: boolean;
  error?: string;
}

function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return readJson<T>(apiClient.get(path, { signal }));
}

const shelf = (path: string) => (signal?: AbortSignal) =>
  get<Record<string, unknown>>(path, signal);

/** An absent success flag is valid; an explicit false remains an empty-state answer. */
export function isSuccess(data: Record<string, unknown> | null | undefined): boolean {
  return Boolean(data && (!Object.hasOwn(data, 'success') || data.success));
}

/** Keep the hero's quiet fallback, including its watchlist provenance. */
export async function fetchHero(signal?: AbortSignal): Promise<DiscoverHeroResponse> {
  try {
    const data = await get<DiscoverHeroResponse>('discover/hero', signal);
    return data?.success ? data : { success: false, artists: [] };
  } catch {
    return { success: false, artists: [] };
  }
}

export interface YourAlbumsQuery {
  page?: number;
  per_page?: number;
  status?: 'all' | 'missing' | 'owned';
  search?: string;
  sort?: string;
}

/** Both totals respect search; only total also respects the ownership filter. */
export function fetchYourAlbums(
  query: YourAlbumsQuery = {},
  signal?: AbortSignal,
): Promise<YourAlbumsResponse> {
  const searchParams: Record<string, string | number> = {
    page: query.page ?? 1,
    per_page: query.per_page ?? YOUR_ALBUMS_PAGE_SIZE,
  };
  if (query.status) searchParams.status = query.status;
  if (query.search) searchParams.search = query.search;
  if (query.sort) searchParams.sort = query.sort;
  return readJson(apiClient.get('discover/your-albums', { searchParams, signal }));
}

export function refreshYourAlbums(clear = true): Promise<DiscoverResult & { message?: string }> {
  return readJson(
    apiClient.post('discover/your-albums/refresh', { searchParams: { clear: String(clear) } }),
  );
}

export function fetchYourAlbumsSources(signal?: AbortSignal): Promise<SourcesResponse> {
  return get('discover/your-albums/sources', signal);
}

export interface YourArtistsResponse extends DiscoverResult {
  artists?: YourArtist[];
  total?: number;
  stale?: boolean;
}

export function fetchYourArtists(signal?: AbortSignal): Promise<YourArtistsResponse> {
  return get('discover/your-artists', signal);
}

export function fetchAllYourArtists(
  query: Record<string, string | number> = {},
  signal?: AbortSignal,
): Promise<YourArtistsResponse> {
  return readJson(apiClient.get('discover/your-artists/all', { searchParams: query, signal }));
}

export function refreshYourArtists(clear = true): Promise<DiscoverResult & { message?: string }> {
  return readJson(
    apiClient.post('discover/your-artists/refresh', { searchParams: { clear: String(clear) } }),
  );
}

export function fetchYourArtistsSources(signal?: AbortSignal): Promise<SourcesResponse> {
  return get('discover/your-artists/sources', signal);
}

/** Source preferences are saved through general settings, not a Discover endpoint. */
export function saveDiscoverSettings(
  body: Record<string, unknown>,
): Promise<DiscoverResult & Record<string, unknown>> {
  return readJson(apiClient.post('settings', { json: body }));
}

/** Name is required for source changes and providers without ID lookup. */
export function fetchArtistInfo(
  artistId: string,
  name: string,
  signal?: AbortSignal,
): Promise<DiscoverResult & Record<string, unknown>> {
  return readJson(
    apiClient.get(`discover/your-artists/info/${encodeURIComponent(artistId)}`, {
      searchParams: { name },
      signal,
      timeout: 8000,
    }),
  );
}

export function fetchSimilarArtists(
  signal?: AbortSignal,
): Promise<DiscoverResult & { artists?: DiscoverArtist[]; count?: number; source?: string }> {
  return get('discover/similar-artists', signal);
}

export function enrichSimilarArtists(
  artists: unknown[],
): Promise<DiscoverResult & { artists?: DiscoverArtist[] }> {
  return readJson(apiClient.post('discover/similar-artists/enrich', { json: { artists } }));
}

export function fetchListeningRecommendations(
  signal?: AbortSignal,
): Promise<DiscoverResult & { artists?: DiscoverArtist[]; count?: number; source?: string }> {
  return get('discover/listening-recommendations', signal);
}

export const fetchListeningMix = shelf('discover/personalized/listening-mix');
export const fetchPopularPicks = shelf('discover/personalized/popular-picks');
export const fetchDailyMixes = shelf('discover/personalized/daily-mixes');
export const fetchForYouMixes = shelf('discover/for-you');
export const fetchMoodMixes = shelf('discover/moods');
export const fetchHiddenGems = shelf('discover/personalized/hidden-gems');
export const fetchDiscoveryShuffle = shelf(
  `discover/personalized/discovery-shuffle?limit=${DISCOVERY_SHUFFLE_LIMIT}`,
);
export const fetchBecauseYouListenTo = shelf('discover/because-you-listen-to');
export const fetchUndiscoveredAlbums = shelf('discover/undiscovered-albums');
export const fetchGenreNewReleases = shelf('discover/genre-new-releases');
export const fetchDeepCuts = shelf('discover/deep-cuts');
export const fetchGenreExplorer = shelf('discover/genre-explorer');
export const fetchRecentReleases = shelf('discover/recent-releases');
export const fetchLabelExplorer = shelf('discover/label-explorer');
export const fetchReleaseRadar = shelf('discover/release-radar');
export const fetchDiscoveryWeekly = shelf('discover/weekly');
export const fetchAvailableDecades = shelf('discover/decades/available');

export function fetchFlow(): Promise<DiscoverResult & { tracks?: unknown[] }> {
  return get('discover/flow');
}

/** Cold deep dives take 30-60 seconds; ordinary reads retain the short default timeout. */
export function fetchGenreDeepDive(
  genre: string,
): Promise<DiscoverResult & { albums?: DiscoverAlbum[] }> {
  return readJson(
    apiClient.get('discover/genre-deep-dive', { searchParams: { genre }, timeout: 120000 }),
  );
}

/** Both name and artist are required by the resolver, even for cache-only cards. */
export function resolveCacheAlbum(
  name: string,
  artist: string,
): Promise<DiscoverResult & { entity_id?: string; source?: string }> {
  return readJson(
    apiClient.get('discover/resolve-cache-album', { searchParams: { name, artist } }),
  );
}

export function fetchSeasonalCurrent(signal?: AbortSignal): Promise<SeasonalResponse> {
  return get('discover/seasonal/current', signal);
}

export function fetchSeasonalPlaylist(
  seasonKey: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  return get(`discover/seasonal/${encodeURIComponent(seasonKey)}/playlist`, signal);
}

export function fetchDecadeTracks(
  decade: number,
  signal?: AbortSignal,
): Promise<DiscoverResult & { tracks?: DiscoverTrack[]; decade?: number; message?: string }> {
  return get(`discover/decade/${decade}`, signal);
}

export function fetchAdventurousness(
  signal?: AbortSignal,
): Promise<DiscoverResult & { value?: number }> {
  return get('discover/adventurousness', signal);
}

export function setAdventurousness(value: number): Promise<DiscoverResult & { value?: number }> {
  return readJson(apiClient.post('discover/adventurousness', { json: { value } }));
}

export interface DiscoverLayoutResponse extends DiscoverResult {
  sections?: DiscoverLayoutSection[];
}

export function fetchDiscoverLayout(): Promise<DiscoverLayoutResponse> {
  return get('discover/layout');
}

export function saveDiscoverLayout(
  sections: DiscoverLayoutSection[],
): Promise<DiscoverLayoutResponse> {
  return readJson(apiClient.put('discover/layout', { json: { sections } }));
}

export function fetchArtistBlacklist(): Promise<DiscoverResult & { entries?: unknown[] }> {
  return get('discover/artist-blacklist');
}

export function blacklistArtist(payload: Record<string, unknown>): Promise<DiscoverResult> {
  return readJson(apiClient.post('discover/artist-blacklist', { json: payload }));
}

export function unblacklistArtist(blacklistId: number): Promise<DiscoverResult> {
  return readJson(apiClient.delete(`discover/artist-blacklist/${blacklistId}`));
}

export type FeedbackAction = 'more' | 'less' | 'not_now' | 'block' | 'save';
export interface FeedbackEntity {
  type: 'artist' | 'album' | 'track';
  name: string;
  artist_name?: string;
  ids?: Record<string, string>;
}

export function postDiscoverFeedback(body: {
  action: FeedbackAction;
  entity: FeedbackEntity;
  explanation?: unknown;
}): Promise<DiscoverResult & { id?: number }> {
  return readJson(apiClient.post('discover/feedback', { json: body }));
}

export function resetDiscoverTaste(): Promise<DiscoverResult & { cleared?: number }> {
  return readJson(apiClient.delete('discover/feedback'));
}

export function fetchWeekStats(signal?: AbortSignal): Promise<WeekStats> {
  return readJson(apiClient.get('stats/cached', { searchParams: { range: '7d' }, signal }));
}

export function fetchInbox(view: InboxView, signal?: AbortSignal): Promise<InboxPayload> {
  return readJson(apiClient.get('discover/inbox', { searchParams: { view }, signal }));
}

export function setInboxState(
  itemId: number,
  state: 'unread' | 'saved' | 'dismissed',
): Promise<DiscoverResult> {
  return readJson(apiClient.post(`discover/inbox/${itemId}/state`, { json: { state } }));
}

export function dismissAllInbox(): Promise<DiscoverResult & { dismissed?: number }> {
  return readJson(apiClient.post('discover/inbox/dismiss-all'));
}

export function searchBuildPlaylistArtists(
  query: string,
): Promise<DiscoverResult & { artists?: DiscoverArtist[] }> {
  return readJson(
    apiClient.get('discover/build-playlist/search-artists', { searchParams: { query } }),
  );
}

export function generateBuildPlaylist(
  payload: Record<string, unknown>,
): Promise<DiscoverResult & { playlist?: unknown }> {
  return readJson(apiClient.post('discover/build-playlist/generate', { json: payload }));
}

export const fetchLbCreatedFor = shelf('discover/listenbrainz/created-for');
export const fetchLbUserPlaylists = shelf('discover/listenbrainz/user-playlists');
export const fetchLbCollaborative = shelf('discover/listenbrainz/collaborative');

export function fetchLbPlaylist(
  mbid: string,
  signal?: AbortSignal,
): Promise<DiscoverResult & { tracks?: DiscoverTrack[]; track_count?: number }> {
  return get(`discover/listenbrainz/playlist/${encodeURIComponent(mbid)}`, signal);
}

export function refreshListenBrainz(): Promise<DiscoverResult & Record<string, unknown>> {
  return readJson(apiClient.post('discover/listenbrainz/refresh'));
}

/** Shared with the remaining classic download workflows. */
export function snapshotDiscoverDownloads(payload: unknown): Promise<DiscoverResult> {
  return readJson(apiClient.post('discover_downloads/snapshot', { json: payload }));
}

export function hydrateDiscoverDownloads(): Promise<DiscoverResult & Record<string, unknown>> {
  return get('discover_downloads/hydrate');
}
