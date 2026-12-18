import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import type { YourArtistsResponse } from './-discover.api';
import type { ArtistPool, ArtistsModalSort } from './-discover.your-artists-actions';
import type { ArtistInfo } from './-ui/artist-info-modal';

import { profileKey, useProfileScope } from './-discover.profile-scope';
import { artistBrowseQueryOptions, artistInfoQueryOptions } from './-discover.queries';
import {
  useDiscoverFilters,
  useDiscoverRefresh,
  useDiscoverSources,
  type DiscoverToast,
} from './-discover.use-resource';
import {
  applyArtistsModalFilter,
  ARTISTS_MODAL_SEARCH_DEBOUNCE_MS,
  INITIAL_ARTISTS_MODAL_STATE,
  infoLookupId,
  setArtistsModalPage,
  WATCHLIST_TOGGLE_FAILED,
  watchlistRequest,
  watchlistToast,
} from './-discover.your-artists-actions';

export type ArtistsToast = DiscoverToast;

function sameArtist(a: ArtistPool, b: ArtistPool): boolean {
  if (a.id != null && b.id != null) return String(a.id) === String(b.id);
  return Boolean(
    a.active_source_id &&
    a.active_source_id === b.active_source_id &&
    a.active_source === b.active_source,
  );
}

export function useYourArtists(onToast: (toast: ArtistsToast) => void) {
  const client = useQueryClient();
  const profileId = useProfileScope();
  const sources = useDiscoverSources('artists', onToast);
  const refresh = useDiscoverRefresh('artists', onToast);
  const [browseOpen, setBrowseOpen] = useState(false);
  const filters = useDiscoverFilters(INITIAL_ARTISTS_MODAL_STATE, ARTISTS_MODAL_SEARCH_DEBOUNCE_MS);
  const browse = useQuery({
    ...artistBrowseQueryOptions(profileId, filters.applied),
    enabled: browseOpen,
    staleTime: 0,
    placeholderData: (previous, query) =>
      query?.queryKey[2] === profileKey(profileId) ? previous : undefined,
  });
  const [infoPool, setInfoPool] = useState<ArtistPool | null>(null);
  const info = useQuery({
    ...artistInfoQueryOptions(
      profileId,
      infoLookupId(infoPool?.active_source_id, infoPool?.artist_name ?? ''),
      infoPool?.artist_name ?? '',
    ),
    enabled: infoPool !== null,
    staleTime: 0,
  });
  const toggleWatch = async (pool: ArtistPool) => {
    const keys = ['your-artists', 'your-artists-all'].map((resource) => [
      'discover',
      resource,
      profileKey(profileId),
    ]);
    const cached = keys
      .flatMap((queryKey) => client.getQueriesData<YourArtistsResponse>({ queryKey }))
      .flatMap(([, data]) => data?.artists ?? [])
      .find((row) => sameArtist(row, pool));
    const currently = Boolean(
      cached?.on_watchlist ??
      (infoPool && sameArtist(infoPool, pool) ? infoPool.on_watchlist : pool.on_watchlist),
    );
    const request = watchlistRequest(currently, {
      sourceId: pool.active_source_id ?? '',
      artistName: pool.artist_name ?? '',
      source: pool.active_source ?? '',
    });
    try {
      const response = await fetch(request.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request.body),
      });
      if (!response.ok) return;
      const toast = watchlistToast(currently, pool.artist_name ?? '');
      onToast({ message: toast.message, level: toast.level });
      for (const queryKey of keys)
        client.setQueriesData<YourArtistsResponse>({ queryKey }, (data) =>
          data
            ? {
                ...data,
                artists: data.artists?.map((row) =>
                  sameArtist(row, pool) ? { ...row, on_watchlist: !currently } : row,
                ),
              }
            : data,
        );
      setInfoPool((current) =>
        current && sameArtist(current, pool) ? { ...current, on_watchlist: !currently } : current,
      );
    } catch {
      onToast({ message: WATCHLIST_TOGGLE_FAILED, level: 'error' });
    }
  };

  return {
    sources,
    refresh,
    browse: {
      open: browseOpen,
      state: filters.draft,
      total: browse.data?.total ?? null,
      artists: browse.data?.artists ?? [],
      phase:
        browse.isFetching || browse.isPending
          ? ('loading' as const)
          : browse.isError
            ? ('error' as const)
            : ('ready' as const),
      openModal: () => {
        filters.update(INITIAL_ARTISTS_MODAL_STATE);
        setBrowseOpen(true);
      },
      closeModal: () => setBrowseOpen(false),
      filter: (change: Partial<{ source: string; sort: ArtistsModalSort; search: string }>) =>
        filters.update(applyArtistsModalFilter(filters.draft, change), 'search' in change),
      page: (page: number) => filters.update(setArtistsModalPage(filters.draft, page)),
    },
    info: {
      pool: infoPool,
      data: (info.data as ArtistInfo | undefined) ?? null,
      phase:
        info.isFetching || info.isPending
          ? ('loading' as const)
          : info.isError
            ? ('error' as const)
            : ('ready' as const),
      open: (pool: ArtistPool) => setInfoPool(pool),
      close: () => setInfoPool(null),
      toggleWatch,
    },
  };
}
