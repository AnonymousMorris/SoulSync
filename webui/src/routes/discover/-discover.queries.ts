import { queryOptions } from '@tanstack/react-query';

import * as api from './-discover.api';
import { discoverLimiter } from './-discover.limiter';
import { profileKey } from './-discover.profile-scope';
import { fetchRecipes } from './-discover.recipes';
import { fetchStations } from './-discover.stations';
import { YOUR_ALBUMS_PAGE_SIZE } from './-discover.types';
import { YOUR_ALBUMS_DEFAULT_SORT, YOUR_ALBUMS_DEFAULT_STATUS } from './-discover.your-albums';
import { artistsModalQuery, type ArtistsModalState } from './-discover.your-artists-actions';

const reads = {
  hero: api.fetchHero,
  adventurousness: api.fetchAdventurousness,
  'listening-recs': api.fetchListeningRecommendations,
  'similar-artists': api.fetchSimilarArtists,
  'recent-releases': api.fetchRecentReleases,
  'genre-explorer': api.fetchGenreExplorer,
  'genre-new-releases': api.fetchGenreNewReleases,
  seasonal: api.fetchSeasonalCurrent,
  undiscovered: api.fetchUndiscoveredAlbums,
  'label-explorer': api.fetchLabelExplorer,
  'your-artists': api.fetchYourArtists,
  'deep-cuts': api.fetchDeepCuts,
  decades: api.fetchAvailableDecades,
  'popular-picks': api.fetchPopularPicks,
  'hidden-gems': api.fetchHiddenGems,
  'discovery-shuffle': api.fetchDiscoveryShuffle,
  'listening-mix': api.fetchListeningMix,
  'release-radar': api.fetchReleaseRadar,
  'daily-mixes': api.fetchDailyMixes,
  'for-you': api.fetchForYouMixes,
  moods: api.fetchMoodMixes,
  recipes: fetchRecipes,
  'discovery-weekly': api.fetchDiscoveryWeekly,
  bylt: api.fetchBecauseYouListenTo,
  stations: fetchStations,
  'week-stats': api.fetchWeekStats,
  'album-sources': api.fetchYourAlbumsSources,
  'artist-sources': api.fetchYourArtistsSources,
};

/** One cache policy and server request budget for the page and its interactions. */
function readOptions<T>(
  profileId: number | null,
  resource: string,
  read: (signal: AbortSignal) => Promise<T>,
  parameters?: unknown,
) {
  return queryOptions({
    queryKey: [
      'discover',
      resource,
      profileKey(profileId),
      ...(parameters === undefined ? [] : [parameters]),
    ],
    queryFn: ({ signal }) =>
      discoverLimiter.run(() => {
        // A queued request must not leave under a different profile's session.
        signal.throwIfAborted();
        return read(signal);
      }),
    staleTime: Infinity,
    // Keep fixed shelves across visits, but let abandoned searches and detail pages expire.
    gcTime: parameters === undefined ? Infinity : 5 * 60_000,
    retry: false,
  });
}

export function discoverQueryOptions<K extends keyof typeof reads>(
  profileId: number | null,
  resource: K,
) {
  type Data = Awaited<ReturnType<(typeof reads)[K]>>;
  return readOptions(
    profileId,
    resource,
    reads[resource] as (signal: AbortSignal) => Promise<Data>,
  );
}

export function albumQueryOptions(profileId: number | null, filters: api.YourAlbumsQuery = {}) {
  const params = {
    page: filters.page ?? 1,
    per_page: filters.per_page ?? YOUR_ALBUMS_PAGE_SIZE,
    status: filters.status || YOUR_ALBUMS_DEFAULT_STATUS,
    sort: filters.sort || YOUR_ALBUMS_DEFAULT_SORT,
    search: filters.search || '',
  };
  return readOptions(
    profileId,
    'your-albums',
    (signal) => api.fetchYourAlbums(params, signal),
    params,
  );
}

export function artistBrowseQueryOptions(profileId: number | null, state: ArtistsModalState) {
  const params = artistsModalQuery(state);
  return readOptions(
    profileId,
    'your-artists-all',
    (signal) => api.fetchAllYourArtists(params, signal),
    params,
  );
}

export function artistInfoQueryOptions(profileId: number | null, id: string, name: string) {
  return readOptions(profileId, 'artist-info', (signal) => api.fetchArtistInfo(id, name, signal), {
    id,
    name,
  });
}

export function seasonalPlaylistQueryOptions(profileId: number | null, season: string) {
  return readOptions(
    profileId,
    'seasonal-playlist',
    (signal) => api.fetchSeasonalPlaylist(season, signal),
    season,
  );
}

export function inboxQueryOptions(
  profileId: number | null,
  view: Parameters<typeof api.fetchInbox>[0],
) {
  return readOptions(profileId, 'inbox', (signal) => api.fetchInbox(view, signal), view);
}
