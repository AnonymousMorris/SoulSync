import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import type { YourAlbumsQuery } from './-discover.api';
import type { BatchProgressState, BatchRow, YourAlbum } from './-discover.your-albums-actions';

import { fetchYourAlbums } from './-discover.api';
import { useProfileScope } from './-discover.profile-scope';
import { albumQueryOptions } from './-discover.queries';
import { SECTION_CONFIG } from './-discover.section-state';
import {
  useDiscoverFilters,
  useDiscoverRefresh,
  useDiscoverSources,
  type DiscoverToast,
} from './-discover.use-resource';
import {
  YOUR_ALBUMS_DEFAULT_SORT,
  YOUR_ALBUMS_DEFAULT_STATUS,
  yourAlbumsSubtitle,
} from './-discover.your-albums';
import {
  BATCH_ENDPOINT,
  BATCH_NO_SOURCES,
  batchRequestBody,
  batchSummary,
  initialBatchProgress,
  missingAlbumsOutcome,
  prepareBatchRows,
  reduceBatchEvent,
  selectedBatchRows,
  splitNdjson,
  YOUR_ALBUMS_SEARCH_DEBOUNCE_MS,
} from './-discover.your-albums-actions';

export type AlbumsToast = DiscoverToast;
export interface GridState {
  page: number;
  search: string;
  status: NonNullable<YourAlbumsQuery['status']>;
  sort: string;
}
export const INITIAL_GRID: GridState = {
  page: 1,
  search: '',
  status: YOUR_ALBUMS_DEFAULT_STATUS,
  sort: YOUR_ALBUMS_DEFAULT_SORT,
};

export function useYourAlbums(onToast: (toast: AlbumsToast) => void, enabled = true) {
  const profileId = useProfileScope();
  const toastRef = useRef(onToast);
  toastRef.current = onToast;
  const filters = useDiscoverFilters(INITIAL_GRID, YOUR_ALBUMS_SEARCH_DEBOUNCE_MS);
  // The server applies search before computing stats. Zero matches does not
  // mean the library is empty, and the search box must stay available to clear.
  const searching = Boolean(filters.applied.search || filters.draft.search);
  const query = useQuery({
    ...albumQueryOptions(profileId, filters.applied),
    enabled,
    // At most 12 rebuild probes. Query owns scheduling, cancellation and data.
    refetchInterval: (q) =>
      !filters.applied.search &&
      q.state.data?.stale &&
      (q.state.data.stats?.total ?? 0) === 0 &&
      q.state.dataUpdateCount + q.state.errorUpdateCount < 13
        ? 5000
        : false,
  });
  const data = query.data;
  const stats = data?.stats;
  const phase = query.isPending
    ? 'loading'
    : query.isError || data?.success === false
      ? 'error'
      : !filters.applied.search && data?.stale && (stats?.total ?? 0) === 0
        ? 'stale'
        : 'ready';
  const refresh = useDiscoverRefresh('albums', onToast, () => filters.update(INITIAL_GRID));
  const sources = useDiscoverSources('albums', onToast);

  // Streaming acquisition is a workflow, not a second cache of album reads.
  const [batchOpen, setBatchOpen] = useState(false);
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [batchPhase, setBatchPhase] = useState<'select' | 'running' | 'done'>('select');
  const [progress, setProgress] = useState<BatchProgressState | null>(null);

  const openForMissing = useCallback(async () => {
    let missing: YourAlbum[];
    try {
      const data = await fetchYourAlbums({ page: 1, per_page: 1000, status: 'missing' });
      const outcome = missingAlbumsOutcome(data as Parameters<typeof missingAlbumsOutcome>[0]);
      if (outcome.kind !== 'open') {
        toastRef.current({ message: outcome.message, level: outcome.toast });
        return;
      }
      missing = outcome.missing;
    } catch (e) {
      toastRef.current({ message: `Error: ${(e as Error).message}`, level: 'error' });
      return;
    }
    const prepared = prepareBatchRows(missing);
    if (!prepared.length) {
      toastRef.current({ message: BATCH_NO_SOURCES, level: 'warning' });
      return;
    }
    setRows(prepared);
    setSelected(prepared.map((r) => r._index));
    setBatchPhase('select');
    setProgress(null);
    setBatchOpen(true);
  }, []);

  const submitBatch = useCallback(async () => {
    const chosen = selectedBatchRows(rows, selected);
    if (!chosen.length) return;
    setBatchPhase('running');
    let state = initialBatchProgress(chosen);
    setProgress(state);
    try {
      const res = await fetch(BATCH_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(batchRequestBody(chosen)),
      });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { lines, rest } = splitNdjson(buffer);
        buffer = rest;
        for (const line of lines) {
          try {
            state = reduceBatchEvent(state, JSON.parse(line), chosen);
            setProgress(state);
          } catch {
            /* a malformed line never aborts the stream */
          }
        }
      }
      const summary = batchSummary(state);
      toastRef.current({ message: summary.toast, level: summary.toastLevel });
      setBatchPhase('done');
    } catch (e) {
      toastRef.current({ message: `Error: ${(e as Error).message}`, level: 'error' });
      setBatchPhase('done');
    }
  }, [rows, selected]);

  return {
    grid: {
      state: filters.draft,
      albums: (data?.albums ?? []) as YourAlbum[],
      total: data?.total ?? 0,
      message:
        phase === 'stale'
          ? SECTION_CONFIG['your-albums-section']?.staleMessage
          : phase === 'error'
            ? SECTION_CONFIG['your-albums-section']?.errorMessage
            : undefined,
      subtitle: yourAlbumsSubtitle(stats) ?? '',
      phase,
      canDownloadMissing: (stats?.missing ?? 0) > 0,
      hidden: !searching && !refresh.refreshing && phase === 'ready' && (stats?.total ?? 0) === 0,
      filter: (change: Partial<Omit<GridState, 'page'>>) =>
        filters.update({ ...filters.draft, ...change, page: 1 }, 'search' in change),
      page: (page: number) => filters.update({ ...filters.draft, page }),
    },
    refresh,
    sources,
    batch: {
      open: batchOpen,
      rows,
      selected,
      phase: batchPhase,
      progress,
      openForMissing,
      close: () => setBatchOpen(false),
      toggleRow: (index: number, checked: boolean) =>
        setSelected((prev) => (checked ? [...prev, index] : prev.filter((i) => i !== index))),
      selectAll: (select: boolean) => setSelected(select ? rows.map((r) => r._index) : []),
      submit: submitBatch,
    },
  };
}
