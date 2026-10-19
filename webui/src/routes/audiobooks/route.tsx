import { createFileRoute } from '@tanstack/react-router';

import { AudiobookProvider } from './-ui/audiobook-context';
import { AudiobooksLayout } from './-ui/audiobooks-layout';

export const Route = createFileRoute('/audiobooks')({
  component: AudiobooksRouteComponent,
});

function AudiobooksRouteComponent() {
  return (
    <AudiobookProvider>
      <AudiobooksLayout />
    </AudiobookProvider>
  );
}
