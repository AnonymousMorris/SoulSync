import { createFileRoute } from '@tanstack/react-router';

import { musicRequestsQueryOptions } from './-requests.api';
import { requestSearchSchema } from './-requests.types';
import { RequestsPage } from './-ui/requests-page';

export const Route = createFileRoute('/requests')({
  validateSearch: requestSearchSchema,
  loader: async ({ context }) => {
    // warms the cache only, the page renders its own error state
    await Promise.allSettled([
      context.queryClient.ensureQueryData(
        musicRequestsQueryOptions(context.shell.profile.profileId),
      ),
    ]);
  },
  component: RequestsPage,
});
