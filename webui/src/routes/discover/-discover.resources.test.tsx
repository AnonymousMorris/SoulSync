import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '@/test/msw';
import { createTestQueryClient } from '@/test/query-client';

import {
  albumQueryOptions,
  artistBrowseQueryOptions,
  artistInfoQueryOptions,
  inboxQueryOptions,
  seasonalPlaylistQueryOptions,
} from './-discover.queries';
import {
  useDiscoverFilters,
  useDiscoverRefresh,
  useDiscoverSources,
} from './-discover.use-resource';
import { INITIAL_GRID } from './-discover.use-your-albums';
import { INITIAL_ARTISTS_MODAL_STATE } from './-discover.your-artists-actions';

afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});

describe('Discover query identity', () => {
  it('shares the initial album read with refresh, but not filtered results', () => {
    const client = createTestQueryClient();
    const data = { albums: [], total: 0 };
    client.setQueryData(albumQueryOptions(1, INITIAL_GRID).queryKey, data);
    expect(client.getQueryData(albumQueryOptions(1).queryKey)).toEqual(data);
    expect(client.getQueryData(albumQueryOptions(1, { status: 'owned' }).queryKey)).toBeUndefined();
  });

  it('isolates personal data by profile, page, artist, season and inbox view', () => {
    const keys = (profile: number) => [
      albumQueryOptions(profile).queryKey,
      artistBrowseQueryOptions(profile, INITIAL_ARTISTS_MODAL_STATE).queryKey,
      artistBrowseQueryOptions(profile, { ...INITIAL_ARTISTS_MODAL_STATE, page: 2 }).queryKey,
      artistInfoQueryOptions(profile, '1', 'One').queryKey,
      artistInfoQueryOptions(profile, '2', 'Two').queryKey,
      seasonalPlaylistQueryOptions(profile, 'spring').queryKey,
      seasonalPlaylistQueryOptions(profile, 'summer').queryKey,
      inboxQueryOptions(profile, 'new').queryKey,
      inboxQueryOptions(profile, 'saved').queryKey,
    ];
    const all = [...keys(1), ...keys(2)];
    const client = createTestQueryClient();
    all.forEach((key) => client.setQueryData(key, { success: true }));
    expect(client.getQueryCache().getAll()).toHaveLength(all.length);
  });
});

describe('Discover interactions', () => {
  it('an immediate filter change cancels the pending search instead of reverting it later', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useDiscoverFilters(INITIAL_GRID, 400));
    act(() => result.current.update({ ...INITIAL_GRID, search: 'air' }, true));
    expect(result.current.applied.search).toBe('');
    act(() => result.current.update({ ...result.current.draft, status: 'owned' }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.applied).toMatchObject({ search: 'air', status: 'owned' });
  });

  it('keeps the album source draft open when saving fails', async () => {
    server.use(
      http.get('/api/discover/your-albums/sources', () =>
        HttpResponse.json({ enabled: ['spotify'], connected: ['spotify'] }),
      ),
      http.post('/api/settings', () => HttpResponse.error()),
    );
    const onToast = vi.fn();
    const client = createTestQueryClient();
    const { result } = renderHook(() => useDiscoverSources('albums', onToast), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    act(() => result.current.openModal());
    await waitFor(() => expect(result.current.state.spotify).toBe(true));
    await act(() => result.current.save());
    expect(result.current.open).toBe(true);
    expect(result.current.savedEnabled).toBeNull();
    expect(onToast).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));
  });

  it('refreshes the album grid once and expires only this profile’s filtered pages', async () => {
    vi.useFakeTimers();
    const client = createTestQueryClient();
    const filtered = albumQueryOptions(null, { page: 2 }).queryKey;
    const other = albumQueryOptions(2, { page: 2 }).queryKey;
    client.setQueryData(filtered, { total: 1 });
    client.setQueryData(other, { total: 2 });
    const onReady = vi.fn();
    let reads = 0;
    server.use(
      http.post('/api/discover/your-albums/refresh', () => HttpResponse.json({ success: true })),
      http.get('/api/discover/your-albums', () => {
        reads++;
        return HttpResponse.json({ success: true, stats: { total: 5 } });
      }),
    );
    const { result } = renderHook(() => useDiscoverRefresh('albums', vi.fn(), onReady), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await act(() => result.current.start());
    await act(() => vi.advanceTimersByTimeAsync(4100));
    // Flush Query's notification after the effect enables polling.
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(result.current.refreshing).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(onReady).toHaveBeenCalledOnce();
    expect(reads).toBe(1);
    expect(client.getQueryState(filtered)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
    expect(client.getQueryData(albumQueryOptions(null, INITIAL_GRID).queryKey)).toMatchObject({
      stats: { total: 5 },
    });
  });
});
