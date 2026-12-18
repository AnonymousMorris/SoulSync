import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { DiscoverSectionId } from './-discover.layout';
import type { DiscoverHeroResponse } from './-discover.types';

import { useProfileScope } from './-discover.profile-scope';
import { discoverQueryOptions } from './-discover.queries';
import { resolveSection } from './-discover.section-state';

// Each shelf declares its resource, layout identity and item field together.
// Interactive albums and mixes own their reads, not a second page registry.
const ABOVE = [
  ['adventurousness', 'adventurousness', 'adv-wave', ''],
  ['listeningRecs', 'listening-recs', 'listening-recs-section', 'artists'],
  ['recommendedArtists', 'similar-artists', 'recommended-artists-section', 'artists'],
  ['recentReleases', 'recent-releases', 'recent-releases', 'albums'],
] as const;
const BELOW = [
  ['genreExplorer', 'genre-explorer', 'cache-genre-explorer', 'genres'],
  ['genreNewReleases', 'genre-new-releases', 'cache-genre-releases', 'albums'],
  ['seasonal', 'seasonal', 'seasonal-albums-section', 'albums'],
  ['undiscovered', 'undiscovered', 'cache-undiscovered', 'albums'],
  ['labelExplorer', 'label-explorer', 'cache-label-explorer', 'albums'],
  ['yourArtists', 'your-artists', 'your-artists-section', 'artists'],
  ['deepCuts', 'deep-cuts', 'cache-deep-cuts', 'tracks'],
] as const;
const SHELVES = [...ABOVE, ...BELOW];

export interface DiscoverPageController {
  hero: UseQueryResult<DiscoverHeroResponse>;
  aboveFoldSettled: boolean;
  hasContent: (id: DiscoverSectionId) => boolean;
  sectionState: (id: DiscoverSectionId) => ReturnType<typeof resolveSection>;
  sections: Record<string, UseQueryResult<unknown>>;
}

export function useDiscoverPage(): DiscoverPageController {
  const profileId = useProfileScope();
  const hero = useQuery(discoverQueryOptions(profileId, 'hero'));
  const above = useQueries({
    queries: ABOVE.map(([, resource]) => discoverQueryOptions(profileId, resource)),
  });
  // Settled, not successful: one failed shelf must not strand the lower page.
  const aboveFoldSettled = !hero.isPending && above.every((q) => !q.isPending);
  const below = useQueries({
    queries: BELOW.map(([, resource]) => ({
      ...discoverQueryOptions(profileId, resource),
      enabled: aboveFoldSettled,
    })),
  });
  const results = [...above, ...below];
  const sections = Object.fromEntries(SHELVES.map(([name], i) => [name, results[i]]));

  const sectionState = (id: DiscoverSectionId) => {
    const index = SHELVES.findIndex(([, , sectionId]) => sectionId === id);
    const query = results[index];
    const field = SHELVES[index]?.[3];
    return resolveSection(
      id,
      query?.isError
        ? { kind: 'error', error: query.error }
        : query?.data === undefined
          ? undefined
          : { kind: 'ok', data: query.data },
      (data) => {
        const items = field ? (data as Record<string, unknown> | null)?.[field] : null;
        return Array.isArray(items) ? items : [];
      },
      Boolean(query?.isPending),
    );
  };

  return {
    hero,
    aboveFoldSettled,
    sections,
    sectionState,
    hasContent: (id) => {
      if (id === 'adv-wave') return true;
      if (!SHELVES.some(([, , sectionId]) => sectionId === id)) return false;
      return !sectionState(id).hidden;
    },
  };
}
