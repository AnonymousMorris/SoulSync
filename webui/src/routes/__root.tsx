import { Outlet, createRootRouteWithContext } from '@tanstack/react-router';

import type { AppRouterContext } from '@/app/router';

import { waitForShellContext } from '@/platform/shell/bridge';
import { ShellRouteController } from '@/platform/shell/route-controllers';
import { guardPageAccess } from '@/platform/shell/route-guard';
import { resolveShellPageFromPath } from '@/platform/shell/route-manifest';
import { shellStatusQueryOptions } from '@/platform/shell/status';

import { VideoDownloadsBadgePoller } from './active-downloads/-vdl.use-downloads';
import { IssueDomainHost } from './issues/-ui/issue-domain-host';
import { AutoSyncHost } from './sync/-ui/autosync-host';

export const Route = createRootRouteWithContext<AppRouterContext>()({
  beforeLoad: async ({ context, location }) => {
    const [shell, status] = await Promise.all([
      waitForShellContext(),
      context.queryClient.fetchQuery(shellStatusQueryOptions()).catch(() => undefined),
    ]);

    const pageId = resolveShellPageFromPath(location.pathname);
    if (pageId) guardPageAccess(shell.bridge, pageId);
    return { shell: { ...shell, status } };
  },
  component: () => (
    <>
      <ShellRouteController />
      <Outlet />
      <IssueDomainHost />
      {/* the dashboard opens auto-sync through a window global, this makes
          it the same react manager the playlists page uses */}
      <AutoSyncHost />
      {/* keeps the video sidebar's downloads badge live while the unified
          page's video view isn't mounted (its own poll owns the badge then) */}
      <VideoDownloadsBadgePoller />
    </>
  ),
});
