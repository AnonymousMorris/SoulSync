import { createFileRoute } from '@tanstack/react-router';

import { SampleStudioPage } from './-ui/sample-studio-page';

export const Route = createFileRoute('/sample-studio')({
  component: SampleStudioPage,
});
