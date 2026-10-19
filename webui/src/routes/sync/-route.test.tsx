/** Sync's rendering contract. Shared permission coverage lives in router.test.tsx. */

import { describe, expect, it } from 'vitest';

import { SyncPage } from './-ui/sync-page';
import { Route } from './route';

describe('the sync route', () => {
  it('renders the page component', () => {
    // The PATH is not asserted here: createFileRoute takes it from the file
    // location and the router plugin writes it into routeTree.gen.ts, so it is
    // undefined on the route object itself. The build regenerating that tree
    // with a /sync entry is what proves the binding.
    expect(Route.options.component).toBe(SyncPage);
  });

  it('declares no loader — every panel fetches on mount', () => {
    // A loader would gate the whole page on a backend the vanilla rendered
    // around, and only the open tab mounts anything at all.
    expect(Route.options.loader).toBeUndefined();
  });
});
