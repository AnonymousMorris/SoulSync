import {
  hashKey,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { YourAlbumsResponse } from './-discover.types';

import {
  refreshYourAlbums,
  refreshYourArtists,
  saveDiscoverSettings,
  type YourArtistsResponse,
} from './-discover.api';
import { profileKey, useProfileScope } from './-discover.profile-scope';
import { albumQueryOptions, discoverQueryOptions } from './-discover.queries';
import {
  enabledSources,
  initialSourcesState,
  sourcesSavePayload,
  toggleSource,
  YOUR_ALBUMS_DEFAULT_SOURCES,
  SOURCES_NONE_SELECTED,
  SOURCES_SAVE_FAILED,
  SOURCES_SAVED,
  YOUR_ALBUMS_REFRESH_POLL_MS,
  YOUR_ALBUMS_REFRESH_TIMEOUT_MS,
} from './-discover.your-albums-actions';
import {
  ARTISTS_DEFAULT_SOURCES,
  ARTISTS_REFRESH_MAX_ATTEMPTS,
  ARTISTS_REFRESH_POLL_MS,
  artistSourcesSavePayload,
  artistsRefreshSettled,
  artistsRefreshToast,
  initialArtistSourcesState,
} from './-discover.your-artists-actions';

export interface DiscoverToast {
  message: string;
  level: 'success' | 'error' | 'warning' | 'info';
}

/** Draft input changes immediately; only typing delays the applied query. */
export function useDiscoverFilters<T>(initial: T, delay: number) {
  const [draft, setDraft] = useState(initial);
  const [applied, setApplied] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const update = useCallback(
    (next: T, debounce = false) => {
      if (timer.current) clearTimeout(timer.current);
      setDraft(next);
      if (debounce) timer.current = setTimeout(() => setApplied(next), delay);
      else setApplied(next);
    },
    [delay],
  );
  return { draft, applied, update };
}

/** One implementation of the album/artist source preferences, with different defaults. */
export function useDiscoverSources(
  kind: 'albums' | 'artists',
  onToast: (toast: DiscoverToast) => void,
) {
  const client = useQueryClient();
  const profileId = useProfileScope();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Record<string, boolean>>({});
  const [connected, setConnected] = useState<string[]>([]);
  const [savedEnabled, setSavedEnabled] = useState<string[] | null>(null);
  const artist = kind === 'artists';
  const openModal = async () => {
    setOpen(true);
    const data = await client
      .fetchQuery({
        ...discoverQueryOptions(profileId, artist ? 'artist-sources' : 'album-sources'),
        staleTime: 0,
      })
      .catch(() => undefined);
    const enabled =
      data?.enabled ?? (artist ? ARTISTS_DEFAULT_SOURCES : YOUR_ALBUMS_DEFAULT_SOURCES);
    setState((artist ? initialArtistSourcesState : initialSourcesState)(enabled));
    setConnected(data?.connected ?? []);
  };
  const save = async () => {
    const enabled = enabledSources(state);
    if (!enabled.length) {
      onToast({ message: SOURCES_NONE_SELECTED, level: 'error' });
      return;
    }
    try {
      await saveDiscoverSettings((artist ? artistSourcesSavePayload : sourcesSavePayload)(enabled));
      setSavedEnabled(enabled);
      setOpen(false);
      onToast({ message: SOURCES_SAVED, level: 'success' });
    } catch {
      onToast({ message: SOURCES_SAVE_FAILED, level: 'error' });
    }
  };
  return {
    open,
    state,
    connected,
    savedEnabled,
    openModal: () => {
      void openModal();
    },
    closeModal: () => setOpen(false),
    save,
    toggle: (id: string) => {
      const next = toggleSource(state, id, connected);
      if (next.hint) onToast({ message: next.hint, level: 'warning' });
      setState(next.state);
    },
  };
}

/** Background rebuilds poll the same query the shelf renders, never a second snapshot. */
export function useDiscoverRefresh(
  kind: 'albums' | 'artists',
  onToast: (toast: DiscoverToast) => void,
  onReady?: () => void,
) {
  const client = useQueryClient();
  const profileId = useProfileScope();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [polling, setPolling] = useState(false);
  const callbacks = useRef({ onToast, onReady });
  callbacks.current = { onToast, onReady };
  const artist = kind === 'artists';
  const interval = artist ? ARTISTS_REFRESH_POLL_MS : YOUR_ALBUMS_REFRESH_POLL_MS;
  const timeout = artist
    ? (ARTISTS_REFRESH_MAX_ATTEMPTS + 1) * interval
    : YOUR_ALBUMS_REFRESH_TIMEOUT_MS;
  const options = artist
    ? discoverQueryOptions(profileId, 'your-artists')
    : albumQueryOptions(profileId);
  const query = useQuery<YourAlbumsResponse | YourArtistsResponse>({
    ...(options as UseQueryOptions<YourAlbumsResponse | YourArtistsResponse>),
    enabled: polling,
    staleTime: polling ? 0 : Infinity,
    refetchInterval: polling ? interval : false,
  });
  const start = useMutation({
    mutationFn: () => (artist ? refreshYourArtists() : refreshYourAlbums()),
    onSuccess: () => {
      setStartedAt(Date.now());
      if (!artist)
        callbacks.current.onToast({
          message: 'Refresh started - checking for new albums...',
          level: 'info',
        });
    },
    onError: () =>
      callbacks.current.onToast({ message: 'Failed to start refresh', level: 'error' }),
  });
  useEffect(() => {
    if (startedAt === null) return;
    const begin = setTimeout(() => setPolling(true), interval);
    const stop = setTimeout(() => {
      setPolling(false);
      setStartedAt(null);
    }, timeout);
    return () => {
      clearTimeout(begin);
      clearTimeout(stop);
    };
  }, [startedAt, interval, timeout]);
  useEffect(() => {
    if (
      !polling ||
      startedAt === null ||
      query.isFetching ||
      query.isError ||
      query.dataUpdatedAt <= startedAt
    )
      return;
    const data = query.data as (YourAlbumsResponse & YourArtistsResponse) | undefined;
    const settled = artist
      ? artistsRefreshSettled(data)
      : Boolean(data?.success && (data.stats?.total ?? 0) > 0);
    if (!settled) return;
    setPolling(false);
    setStartedAt(null);
    // The shelf is fresh; expire cached browse pages without fetching it twice.
    void client.invalidateQueries({
      queryKey: ['discover', artist ? 'your-artists-all' : 'your-albums', profileKey(profileId)],
      // The album grid returns to page one; don't reload a filter we're leaving.
      refetchType: artist ? 'active' : 'none',
      predicate: (q) => q.queryHash !== hashKey(options.queryKey),
    });
    callbacks.current.onReady?.();
    if (artist)
      callbacks.current.onToast({
        message: artistsRefreshToast(data?.total ?? 0),
        level: 'success',
      });
  }, [
    client,
    profileId,
    options.queryKey,
    artist,
    polling,
    startedAt,
    query.data,
    query.dataUpdatedAt,
    query.isFetching,
    query.isError,
  ]);
  return {
    refreshing: start.isPending || startedAt !== null,
    start: async () => {
      await start.mutateAsync().catch(() => {});
    },
  };
}
