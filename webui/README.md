# WebUI architecture

The music UI uses React and TanStack Router. Four pages still render legacy
content: Settings, Help, Hydrabase, and Chat. They use the same router as the
React pages, not a parallel navigation system. The video shell owns its own
navigation and shares selected legacy content with music.

## Routing and shell ownership

`src/platform/shell/route-manifest.ts` defines music page IDs, paths, rendering
ownership, contextual sidebar targets, and URL builders. Artist and label links
use those builders in both React and classic scripts.

The navigation flow is:

1. A link, React navigation, or the classic `navigateToPage` compatibility entry
   requests a router navigation.
2. `src/routes/__root.tsx` waits for profile context and checks access before
   child loaders run. The index route redirects to the profile home.
3. `ShellRouteController` observes committed route matches and activates the
   corresponding shell host. Direct loads, redirects, and Back/Forward follow
   this same path. Query-only changes do not reinitialize legacy pages.
4. `static/shell-bridge.js` applies the supplied route to the DOM: host visibility,
   sidebar highlighting, `currentPage`, and shared visual effects. For legacy
   pages it schedules content initialization after paint and returns cleanup
   that cancels pending work on navigation.

The bridge does not resolve URLs, check permissions, redirect, or write history.
`static/init.js` still initializes profiles and shared services, but download
snapshot hydration no longer chooses or activates a music landing page.

Video URLs are not interpreted as music pages. The music catch-all leaves
`/video-*` to the video shell; unknown music URLs redirect to the profile home.

### Adding a music page

- Add its identity, path, rendering kind, and optional contextual `navPageId` to
  the manifest.
- Add its TanStack route under `src/routes/`. Do not add another permission gate
  or page-activation effect: the root already handles both.
- For legacy content, add its container and initialization to `index.html` and
  `static/init.js`; the root controller activates it through the same adapter.
- Keep URL-prefix handling at the boundary using `appURL`; route IDs and shared
  URL builders remain logical, unprefixed paths.

## Bootstrap and load order

`index.html` loads `url-base.js` before either runtime. Classic scripts provide
shared playback, settings, profiles, and other legacy services. The synchronous
`static/dist/shell.js` bundle publishes typed shell globals, including the shared
artist/label URL builders. `init.js` and then `shell-bridge.js` install the shell.

The deferred React module in `src/app/main.tsx` binds `window.SoulSyncWebRouter`
and mounts the router. The React bundle is required for music routing, including
legacy-rendered pages. There is no shell-only history fallback.

Run the full `npm run build`, not just `vite build`: the second build produces
`static/dist/shell.js`, which the app also needs.

## Source layout

```text
src/
  app/         React bootstrap, router, query client, API client
  components/  Shared UI primitives
  features/    Shared domain workflows
  platform/    Shell contracts, route manifest, browser integration
  routes/      Route-local data, UI, and TanStack routing entries
  shell/       Typed implementations exposed to remaining classic scripts
  test/        Shared test utilities and legacy integration tests
```

Keep route-specific code inside its route slice: `route.tsx` for routing,
`-ui/` for UI, and `-`-prefixed files for local APIs, types, and helpers.
Move code into shared folders only when it is genuinely shared. Prefer a few
cohesive files over many tiny files with overlapping responsibilities.

Older page-migration planning documents live in `docs/migration/`. Their
historical wave lists are not the current ownership inventory; use the manifest.

## Development and validation

See [the root README](../README.md#local-development) for backend and frontend
startup.

```sh
npm run check
npm test
npm run build
```

The built-shell navigation tests run the actual HTML, classic scripts, and React
bundle in Chromium with stubbed API responses, without a backend:

```sh
npx playwright test tests/shell-routes.smoke.spec.ts -g 'music navigation'
```

They cover all declared music pages, history, permissions, native links,
query-only navigation, startup hydration, URL prefixes, video handoffs, and
mobile drawer gestures. The other E2E tests may require a running backend.

Use unit tests for pure rules, component/route tests for UI behavior, and MSW
where request/response contracts matter. Use the existing visual suite for
appearance checks; do not update baselines for behavior-preserving refactors.
See [tests/visual/README.md](tests/visual/README.md).
