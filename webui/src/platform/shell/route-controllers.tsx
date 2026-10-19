import { useRouteContext, useRouterState } from '@tanstack/react-router';
import { useLayoutEffect } from 'react';

import type { ShellContext } from './bridge';

import { getShellRouteByPath } from './route-manifest';

export const ROUTER_ROOT_ID = 'webui-react-root';

export function useShellContext(): ShellContext {
  return useRouteContext({
    from: '__root__',
    select: (routeContext) => routeContext.shell,
  });
}

export function useShellBridge() {
  return useShellContext().bridge;
}

export function useProfile() {
  return useShellContext().profile;
}

export function useShellStatus() {
  return useShellContext().status ?? null;
}

/** One activation path for direct loads, links, redirects and Back/Forward. */
export function ShellRouteController() {
  const { bridge, profile } = useShellContext();
  // Matches change when a route commits, not when navigation starts. Never
  // reveal a pending/denied destination while its beforeLoad gate is running.
  const pathname = useRouterState({ select: (state) => state.matches.at(-1)?.pathname });
  const route = pathname ? getShellRouteByPath(pathname) : undefined;

  useLayoutEffect(() => {
    // Video URLs are deliberately not music routes; their shell owns activation.
    if (route) return bridge.activatePage(route);
  }, [bridge, profile.profileId, route]);

  return null;
}
