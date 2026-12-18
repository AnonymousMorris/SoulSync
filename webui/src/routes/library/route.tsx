import { createFileRoute } from '@tanstack/react-router';

import { libraryAlbumsQueryOptions, libraryArtistsQueryOptions } from './-library.api';
import { librarySearchSchema } from './-library.types';
import { LibraryPage } from './-ui/library-page';

export const Route = createFileRoute('/library')({
  validateSearch: librarySearchSchema,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const { profile } = context.shell;
    // Warming the cache for the first paint — NOT a gate. Letting this reject
    // would hand the route to defaultErrorComponent and replace the whole page
    // with "Something went wrong" on any backend hiccup, where the vanilla page
    // toasted and stayed usable (filters and the alphabet still work, and the
    // next click retries). The component's useQuery reads the same failure and
    // renders the error state itself.
    // Whichever grid is about to paint — warming the other one would fetch 75
    // rows nothing is going to render.
    await (
      deps.view === 'albums'
        ? context.queryClient.ensureQueryData(libraryAlbumsQueryOptions(profile.profileId, deps))
        : context.queryClient.ensureQueryData(libraryArtistsQueryOptions(profile.profileId, deps))
    ).catch(() => undefined);
  },
  component: LibraryPage,
});
