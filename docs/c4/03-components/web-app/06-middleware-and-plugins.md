# Component: middleware and plugins

> [C4 index](../../README.md) / Level 3: Components / Web app

Nuxt route guards and client plugins. Nothing imports them; Nuxt loads them by folder, and pages attach the
middleware by name. Part of [web-app/00-overview.md](00-overview.md).

Legend: solid = runtime import, thick = runtime link with no import (Nuxt middleware by name, plugin injection).
Blue = this component, grey = other components, brown = external.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef near fill:#4a5568,stroke:#2d3748,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  pages["<b>pages</b><br/>index, courses, admin, lecturer,<br/>about, sign-in, sign-up"]:::near
  studentId["<b>shared/student-id.ts</b>"]:::near
  layout["<b>workspace/layout.ts</b>"]:::near
  auth["<b>Supabase Auth</b>"]:::ext
  router["<b>vue-router</b>"]:::ext

  subgraph mw["middleware and plugins"]
    direction TB
    signed["<b>middleware/signed-in.ts</b><br/>Sends signed-out users to /home"]:::comp
    wl["<b>middleware/workspace-layout.ts</b><br/>Adds the remembered ?layout="]:::comp
    sl["<b>middleware/staff-landing.ts</b><br/>Sends staff from / and /courses<br/>to their page"]:::comp
    sb["<b>plugins/supabase.client.ts</b><br/>Provides $supabase"]:::comp
    lt["<b>plugins/layout-transition.client.ts</b><br/>Crossfade on layout switch"]:::comp
    after["<b>utils/after-navigation.ts</b><br/>Redirects once the page has landed"]:::comp
  end

  pages ==>|"index, courses, lecturer, admin: by name"| signed
  pages ==>|"index: by name"| wl
  pages ==>|"index, courses: by name"| sl
  sb ==>|"$supabase"| pages
  sb ==>|"$supabase"| signed
  signed -->|"sessionStudentId (server),<br/>studentIdFromAuth (client)"| studentId
  wl -->|"resolveWorkspaceLayout, cookie"| layout
  sb ==>|"createBrowserClient<br/>@supabase/ssr"| auth
  lt ==>|"beforeResolve, afterEach"| router
  signed -->|"whenStillOn (client)"| after
  sl -->|"whenStillOn (client)"| after
  after ==>|"afterEach, replace"| router

  style mw fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Files

| File | Responsibility (from the code) |
|---|---|
| `middleware/signed-in.ts` | On the server: no session in the request cookies leads to `/home`, before the page renders. In the browser it does not hold the navigation: the page changes at once (showing its loading screen) and the `$supabase` check runs beside it; no signed-in user then replaces the route with `/home` through `whenStillOn`. The server refuses a signed-out request either way. |
| `middleware/workspace-layout.ts` | On `/` without `?layout=` in the browser, replaces the route with one that carries the remembered layout, so Back returns to the layout that was showing. The server renders `/` from the cookie without a redirect. |
| `middleware/staff-landing.ts` | On `/` and `/courses` (`opensStudentPage` in `staff/landing`), asks one role check through `staff/landing` (`GET /api/staff-role`, which answers `{productOwner, lecturer}` with 200 for a student too, so a student's page load leaves no 403 in the server log) and redirects an administrator to `/admin` and a lecturer to `/lecturer`. A move within `/` (a layout switch) is left alone. On the server the redirect happens before the page renders; in the browser the check runs beside the navigation and redirects through `whenStillOn`, so a student never waits on it. |
| `utils/after-navigation.ts` | `whenStillOn(router, to, check)`: waits for both the background check and the navigation to land (`afterEach`), then replaces the route with the check's destination only if the page checked is still showing (by path, since `workspace-layout` may add `?layout=`). |
| `plugins/supabase.client.ts` | Creates the browser Supabase client with the URL and publishable key from the public runtime config, and provides it as `$supabase`. |
| `plugins/layout-transition.client.ts` | Uses the View Transitions API to crossfade the switch between Study and Mindmap on the same page without remounting the panels. Skipped when reduced motion is requested or the API is missing. |

## Verified

- Imports from this repo: `signed-in.ts` imports `shared/student-id` and `utils/after-navigation`; `staff-landing.ts` imports `staff/landing` (`staffLanding`, `opensStudentPage`) and `utils/after-navigation`; `workspace-layout.ts` imports `workspace/layout`. The two plugins import nothing from this repo.
- Who reads `$supabase` (search for `$supabase`): `pages/sign-in.vue`, `pages/sign-up.vue`, `pages/index.vue`, `pages/home.vue`, `middleware/signed-in.ts`.
- Middleware use (search for `definePageMeta`): `pages/index.vue`, `pages/courses.vue`, `pages/lecturer.vue`, `pages/profile.vue`, `pages/help.vue`, `pages/review/*` and the six admin pages, which also set `layout: 'admin'`.
- No test imports these files; the pages `staff-landing` acts on are tested through `opensStudentPage` in `tests/staff/staff-landing.test.ts`.
