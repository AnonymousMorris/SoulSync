import { createFileRoute } from '@tanstack/react-router';

import { PodcastProvider } from './-ui/podcast-context';
import { PodcastsLayout } from './-ui/podcasts-layout';

export const Route = createFileRoute('/podcasts')({
  component: PodcastsRouteComponent,
});

function PodcastsRouteComponent() {
  return (
    <PodcastProvider>
      <PodcastsLayout />
    </PodcastProvider>
  );
}
