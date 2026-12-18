import { useQueries, useQuery } from '@tanstack/react-query';

import type { DiscoverMix } from './-discover.mixes';
import type { SeasonData } from './-discover.seasonal';

import { decadeMix, type AvailableDecade } from './-discover.decade-shelf';
import { type Explanation, explanationLine } from './-discover.explanation';
import { useProfileScope } from './-discover.profile-scope';
import { discoverQueryOptions, seasonalPlaylistQueryOptions } from './-discover.queries';
import { recipeMix, type RecipeMixCard } from './-discover.recipes';
import { seasonalHasPlaylist, seasonalMixTitles } from './-discover.seasonal';

// Stable declaration order, independent of network completion order.
const FEEDERS = [
  {
    resource: 'release-radar',
    key: 'release_radar',
    title: 'Fresh Tape',
    subtitle: 'New releases from artists you follow',
    external: true,
  },
  {
    resource: 'discovery-weekly',
    key: 'discovery_weekly',
    title: 'The Archives',
    subtitle: 'A weekly dig through artists across your library',
    external: true,
  },
  {
    resource: 'popular-picks',
    key: 'popular_picks',
    title: 'Popular Picks',
    subtitle: 'Popular tracks from artists you love',
  },
  {
    resource: 'hidden-gems',
    key: 'hidden_gems',
    title: 'Hidden Gems',
    subtitle: 'Deeper cuts you might have missed',
  },
  {
    resource: 'listening-mix',
    key: 'listening_mix',
    title: 'Your Listening Mix',
    subtitle: 'From artists matched to your listening',
  },
  {
    resource: 'discovery-shuffle',
    key: 'discovery_shuffle',
    title: 'Discovery Shuffle',
    subtitle: 'A shuffle across everything we discovered for you',
  },
] as const;

export interface DiscoverMixesController {
  mixes: DiscoverMix[];
  decadeMixes: DiscoverMix[];
  registry: Record<string, DiscoverMix>;
  recipes: RecipeMixCard[];
  moodMixes: DiscoverMix[];
}

/** Play-only cards from owned tracks: moods, on repeat, rewind and blends. */
export function mixCardsFrom(payload: Record<string, unknown> | undefined): DiscoverMix[] {
  if (!Array.isArray(payload?.mixes)) return [];
  return (payload.mixes as Record<string, unknown>[]).flatMap((raw) => {
    const tracks = Array.isArray(raw.tracks) ? raw.tracks : [];
    if (!tracks.length || typeof raw.key !== 'string') return [];
    const subtitle = typeof raw.subtitle === 'string' ? raw.subtitle : undefined;
    return [
      { key: raw.key, title: String(raw.name || raw.key), subtitle, blurb: subtitle, tracks },
    ];
  });
}

/** The page and interaction hooks all observe the same raw-payload queries. */
export function useDiscoverMixes(belowFoldReady = true): DiscoverMixesController {
  const profileId = useProfileScope();
  const feeders = useQueries({
    queries: FEEDERS.map((feeder) => ({
      ...discoverQueryOptions(profileId, feeder.resource),
      enabled: ('external' in feeder && feeder.external) || belowFoldReady,
    })),
  });
  const seasonal = useQuery({
    ...discoverQueryOptions(profileId, 'seasonal'),
    enabled: belowFoldReady,
  });
  const decades = useQuery({
    ...discoverQueryOptions(profileId, 'decades'),
    enabled: belowFoldReady,
  });
  const daily = useQuery(discoverQueryOptions(profileId, 'daily-mixes'));
  const forYou = useQuery(discoverQueryOptions(profileId, 'for-you'));
  const moods = useQuery({ ...discoverQueryOptions(profileId, 'moods'), enabled: belowFoldReady });
  const recipesQuery = useQuery(discoverQueryOptions(profileId, 'recipes'));
  const season = seasonal.data as SeasonData | undefined;
  const seasonKey = season?.season || '';
  const playlist = useQuery({
    ...seasonalPlaylistQueryOptions(profileId, seasonKey),
    enabled: Boolean(seasonKey && seasonalHasPlaylist(season)),
  });

  const mixes: DiscoverMix[] = [];
  if (Array.isArray(daily.data?.mixes)) {
    for (const raw of daily.data.mixes as Record<string, unknown>[]) {
      if (!Array.isArray(raw.tracks) || !raw.tracks.length || typeof raw.key !== 'string') continue;
      mixes.push({
        key: raw.key,
        title: String(raw.name || raw.key),
        tracks: raw.tracks,
        subtitle:
          explanationLine(raw.explanation as Explanation | undefined) || String(raw.subtitle || ''),
        blurb: typeof raw.subtitle === 'string' && raw.subtitle ? raw.subtitle : undefined,
      });
    }
  }
  mixes.push(...mixCardsFrom(forYou.data));
  for (const [i, feeder] of FEEDERS.entries()) {
    const tracks = feeders[i].data?.tracks;
    if (Array.isArray(tracks) && tracks.length)
      mixes.push({
        key: feeder.key,
        title: feeder.title,
        subtitle: feeder.subtitle,
        tracks,
        syncKey: feeder.key,
      });
    // The seasonal card belongs between the external and personalized mixes.
    if (i === 1 && season && Array.isArray(playlist.data?.tracks) && playlist.data.tracks.length) {
      mixes.push({
        key: 'seasonal_playlist',
        ...seasonalMixTitles(season),
        tracks: playlist.data.tracks,
        syncKey: 'seasonal_playlist',
      });
    }
  }
  const recipes = recipesQuery.data?.mixes ?? [];
  mixes.push(...recipes.map(recipeMix));
  const decadeMixes = Array.isArray(decades.data?.decades)
    ? (decades.data.decades as AvailableDecade[]).map((d) => decadeMix(d))
    : [];
  const moodMixes = mixCardsFrom(moods.data);
  return {
    mixes,
    decadeMixes,
    recipes,
    moodMixes,
    registry: Object.fromEntries(
      [...mixes, ...decadeMixes, ...moodMixes].map((mix) => [mix.key, mix]),
    ),
  };
}
