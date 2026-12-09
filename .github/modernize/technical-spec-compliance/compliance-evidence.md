# Technical specification compliance evidence

This is a workspace-only implementation snapshot, not evidence of an external
deployment. Checklist item 19 is excluded by request. Findings from the original plan
were rechecked against the current source; statuses below reflect this implementation.

| # | Status | Current evidence and exact remaining gap |
|---|---|---|
| 1 | Partial | Next App Router pages are server-rendered wrappers, but `src/app/AppPage.jsx` mounts the client-only `src/app/components/App.jsx`, which owns all screen data and interaction. Screens are therefore predominantly CSR; no server-fetched screen data or deliberate RSC/SSR split has been implemented. |
| 2 | Complete (documented) | The route-to-component hierarchy is mapped below; feature UI remains in `src/app/*/components`. |
| 3 | Complete | App Router is the sole frontend router. Explicit route pages replace the former optional catch-all page. |
| 4 | Partial | Root `layout.jsx`, `loading.jsx`, `error.jsx`, and `not-found.jsx` now exist and production route generation succeeded. Feature-level loading/error boundaries and runtime error/404 behavior have not been integration-tested. |
| 5 | Complete | `(auth)` and `(workspace)` route groups organize routes without changing URLs. `/monitoring/[id]` and `/discrepancy/[id]` represent existing detail paths. |
| 6 | Partial | `App.jsx` uses local React state for interaction; `useStoredState` retains the non-secret user display profile in browser storage. The browser now authenticates with the HTTP-only session cookie and removes the legacy local-storage token. There is no cross-route session context. |
| 7 | Complete (documented) | The custom and built-in hook responsibilities are mapped below. More hook extraction may be useful but is not required for this inventory. |
| 8 | Partial | Active Express `/api` responses now use `Cache-Control: no-store`; no personalized API response is intentionally cached. No shared reference-data cache with a 60-second revalidation/invalidation policy has been implemented. |
| 9 | Partial | The active path is Next.js → Express → MySQL. Authentication, session user lookup, OTP, and password reset now use Prisma; other feature routes still use parameterized `mysql2` queries. |
| 10 | Partial | `src/proxy.js` follows the installed Next 16 Proxy convention and performs cookie-presence redirects only. JWT verification and authorization remain in Express. Proxy redirects are optimistic and are not an authorization boundary. |
| 11 | Partial | Express feature routers exist under `backend/routes`, but `backend/routes/data.js` still combines validation, SQL access, and business logic. A consistent route/service/data-access split is incomplete. |
| 12 | Partial | `AuthenticatedIdentity`/role contracts and Express `Request.user`/`requestId` augmentation now exist. The active auth middleware and Prisma auth repository are checked with strict JavaScript type-checking; the remaining active JavaScript routes are not fully type-checked, and the dormant TypeScript service is not the canonical runtime. |
| 13 | Partial | Existing endpoints use success/error status fields and HTTP status codes. `GET /api/data` now adds `status: "success"` while preserving its flat legacy keys; there is no single `{status,data,error}` envelope across every response. |
| 14 | Partial | Database, network, password-hash, and email work is asynchronous; simple format checks and transformations are synchronous. This mapping is documented here but not enforced as a separate service-layer contract. |
| 15 | Partial | Both drivers use process-wide singletons with bounded 10-connection pools: Prisma's MariaDB adapter for auth and `mysql2` for remaining routes. Consolidation to one ORM/pool is incomplete. |
| 16 | Partial | JWT authentication accepts the HTTP-only `ab_session` cookie or mobile Bearer token. Manager/Admin password and master-data changes are server-guarded; receipt mutations allow Admin/Manager/Staff Gudang. Full live mobile-client and per-operation role verification remains outstanding. |
| 17 | Partial | PO receipt validation restricts items to the selected PO and PO creation restricts products to the selected supplier. The web data endpoint returns the full user collection to any authenticated user; broader row-level ownership filters are absent. |
| 18 | Partial | Existing server-side field checks remain in place, with explicit input rejection on affected workflows. React Hook Form and Zod have not been adopted, and end-to-end CRUD input/response tests against MySQL are unavailable. |
| 19 | Excluded | File-upload management/cloud storage was explicitly excluded. Existing upload flow is retained. |
| 20 | Implemented (unit tested) | Existing JPEG/JPG, PNG, and WEBP allowlist and 3 MiB limit are retained. Empty/malformed/non-canonical/oversized payloads and MIME-signature mismatches now return 422. Positive and negative cases are in `backend/tests/security-and-upload.test.cjs`. |
| 21 | Partial | Active Express errors use 4xx/5xx status codes, safe generic 5xx messages, and request IDs for server errors. Proxy/UI and database integration error behavior has not been tested end-to-end. |
| 22 | Partial; online uncheckable | Production config now refuses missing/short `JWT_SECRET` and `DEFAULT_USER_PASSWORD`; default credentials are no longer shown in the login or user-creation UI. Next.js is upgraded to 16.5.1 and the production build passes. No safe test database was provided, so production API startup/smoke could not be verified. No deployment URL, hosting evidence, credentials, or live health evidence was provided; public deployment and online availability are **uncheckable**. |

## Rendering, hierarchy, state, and hooks map

The default App Router files and layouts are Server Components. Route pages render
`AppPage` on the server, which mounts the interactive `App` Client Component. The
current UI therefore gets server-generated route shells, but dashboard and feature
data, navigation, and screen interactions still run within the client-side app.
No database data is fetched from a Server Component.

```text
src/app/layout.jsx (root document + global CSS; Server Component)
├── page.jsx (/) ─────────────────────────┐
├── (auth)/login/page.jsx ────────────────┤
└── (workspace)/layout.jsx                │
    ├── dashboard/page.jsx ───────────────┤
    ├── monitoring/page.jsx               ├── AppPage.jsx (Server wrapper)
    │   └── monitoring/[id]/page.jsx      │   └── components/App.jsx (Client app shell)
    ├── discrepancy/page.jsx              │       ├── dashboard/components/Dashboard.jsx
    │   └── discrepancy/[id]/page.jsx     │       ├── monitoring/components/Monitoring.jsx
    ├── master/page.jsx                   │       ├── discrepancy/components/Discrepancy.jsx
    └── users/page.jsx ───────────────────┘       ├── master/components/MasterData.jsx
                                                  ├── users/components/Users.jsx
                                                  └── components/crud/Crud.jsx + components/ui
```

`src/app/error.jsx` is a Client Component as required for an error boundary.
`src/app/loading.jsx` and `src/app/not-found.jsx` are server-rendered UI. `src/proxy.js`
is request-time routing logic only; the Express API remains the session and
authorization authority.

State and hook responsibilities:

- `App.jsx`: `useState` owns screen data, search query, notifications, and transient
  application UI; `useRef` tracks pending writes and temporary IDs; `useEffect`
  synchronizes API data and toast expiry; `usePathname`/`useRouter` handle navigation.
- `src/hooks/useStoredState.js`: custom browser-storage hook for the current client-side
  user display profile. The browser uses the HTTP-only session cookie and no longer
  stores or sends the bearer token. The hook is not React context.
- Feature forms/modals such as `Crud.jsx`, `Users.jsx`, `Monitoring.jsx`, and
  `Discrepancy.jsx` use local `useState`; no cross-route React context is currently
  required or implemented.

## Runtime and data findings

- Root `dev:api`, `start:backend`, and production `start` launch
  `backend/server.js`. `backend/api/index.ts` now forwards to that same request handler
  instead of exposing the narrower TypeScript Express app. The older `backend/src`
  service remains in the tree but is not the selected production/API entrypoint; the
  planned cutover to `backend/src/server.ts` is **not complete** because endpoint,
  authentication, and mobile-client parity has not been proven.
- `backend/src/models/discrepancyModel.ts` previously defined a different set of
  discrepancy columns and issued `DELETE FROM discrepancies` before writes. It now
  uses the active `backend/database/schema.sql` contract, reads through PO/item
  relations, updates only existing discrepancy records, and never bulk-deletes them.
  Migration version 2 archives an incompatible legacy-shaped table as
  `discrepancies_legacy_v1` before creating the active table. The legacy archive
  preserves raw rows, but those rows are not automatically translated into active
  discrepancy records; manual mapping review remains required if this branch is used
  against a database containing the old prototype schema. No live database migration
  was run.
- The workspace declares `next: ^16.5.1`, and the installed build reports Next.js
  16.5.1. `next.config.mjs` enables the security upgrade flag.

## Validation evidence

- `npm test`: passed, 12 tests, 0 failures.
- `npm run lint`: exit 0; one existing Fast Refresh warning remains in
  `src/app/layout.jsx`.
- `npm run build`: passed on Next.js 16.5.1 and generated all explicit routes.
- Local `next start` smoke against the generated output: `/` and `/login` returned
  200, `/dashboard` redirected to `/login` with 307 when no session cookie was
  present, and an unknown path returned 404. This did not start or validate Express
  or MySQL.
- `npm run prisma:validate`, `npm run prisma:generate`, and
  `npm run typecheck:backend` (including strict checks for the active auth middleware
  and Prisma auth repository): passed. Prisma's generated runtime client can be
  initialized; no database connection was opened.
- `npm audit`: passed with 0 vulnerabilities.
- No safe MySQL test database or deployment evidence was supplied. Database-backed
  smoke tests, external deployment, public URL, and online availability remain
  unverified/uncheckable.


## Update 2026-12-09 (perubahan kompatibel ke belakang)

- **#18** Zod (`backend/validation/schemas.js`, `src/lib/schemas.js`) dan React Hook Form (`Crud.jsx`, `Login.jsx`, `Users.jsx`) dipakai untuk validasi form dan input API (422 bila tidak valid).
- **#13** `backend/utils/response.js` menambahkan `success`, `data`, `error` ke semua JSON `/api`; key lama (`status`, `message`, `items`, ...) tetap ada.
- **#17** `GET /api/data`: Staff/Staff Gudang hanya menerima akunnya sendiri; Manager/Admin menerima semua. Query baca dipisah ke `backend/dal/dataAccess.js`.
- **#8** Daftar supplier di-cache in-memory 60 detik (per instance) dan dihapus saat supplier diubah. Respons `/api` tetap `no-store` di level HTTP. Ini bukan `revalidate` Next.js.
- **Belum dikerjakan:** #1 (data fetching Server Component), #11 sisa pemecahan service, #12 migrasi runtime ke TypeScript, #19 upload cloud (dikecualikan).
- Verifikasi: 20 test lolos, `next build` lolos, smoke browser dengan API palsu. Belum diuji terhadap MySQL asli.
