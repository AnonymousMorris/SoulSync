import { createFileRoute, redirect } from '@tanstack/react-router';

import { getProfileHomePath } from '@/platform/shell/bridge';
import { normalizeShellPath, resolveShellPageFromPath } from '@/platform/shell/route-manifest';
import { appURL } from '@/platform/url-base';

export const Route = createFileRoute('/$')({
  beforeLoad: ({ context, location }) => {
    const path = normalizeShellPath(location.pathname);
    // Legacy music pages are activated by the root controller. The video shell
    // handles its own routes; do not translate them into a music dashboard.
    if (resolveShellPageFromPath(location.pathname) || path.startsWith('/video-')) return;
    throw redirect({ href: appURL(getProfileHomePath(context.shell.bridge)), replace: true });
  },
  component: () => null,
});
