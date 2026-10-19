import { createFileRoute } from '@tanstack/react-router';

import { artistDetailSearchSchema } from '../-artist-detail.types';
import { ArtistDetailPage } from '../-ui/artist-detail-page';

export const Route = createFileRoute('/artist-detail/$source/$id')({
  validateSearch: artistDetailSearchSchema,
  component: ArtistDetailPage,
});
