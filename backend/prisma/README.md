# Prisma integration and migration safety

The active Express runtime is `backend/server.js`. Prisma is introduced first for
authentication user reads and OTP/password updates; the other active API routes
continue using the existing `mysql2` pool until each is migrated and contract-tested.
The inactive `backend/src` service is not the runtime entry point.

`schema.prisma` maps the existing MySQL tables, column names, defaults, indexes,
decimal types, foreign keys, and discrepancy photo/blob fields. It is a model of
the current database; it is not permission to change a deployed database.

## Connection setup

- The runtime adapter uses the existing `DB_HOST`, `DB_PORT`, `DB_USER`,
  `DB_PASSWORD`, `DB_NAME`, and `DB_SSL`/`DB_SSL_CA` settings. It is a
  process-wide `PrismaClient` singleton backed by a MariaDB driver pool limited
  to 10 connections; the existing `mysql2` pool remains in place for unmigrated
  routes.
- OTP expiry is calculated using the application clock; keep application and
  database clocks synchronized (for example with NTP).
- Prisma CLI reads `DATABASE_URL` when set, otherwise `prisma.config.ts`
  derives the URL from the same `DB_*` values. For CLI operations that need a
  custom CA, set `DATABASE_URL` with Prisma's `sslcert` parameter pointing to a
  protected CA file; the runtime adapter continues to use `DB_SSL_CA`.
- Generate and validate the client with `npm run prisma:generate` and
  `npm run prisma:validate`.
- Prisma generates the standard `@prisma/client` package in `node_modules`.
  The runtime imports that package rather than compiling generated client source
  into a separate module, avoiding a Vercel serverless bundling failure.
- From the repository root, run `npm run prisma:generate`. When the Vercel root
  directory is `backend`, its package also provides `npm run prisma:generate`.
- The root and backend package build scripts both generate the client. The root
  build then runs Next.js; the backend build prepares the API runtime only.
- Vercel's explicit `buildCommand` in `vercel.json` runs `npm run build`, which
  resolves to the correct build script for either configured root directory.
- Vercel runtime skips the local database bootstrap, which can create/alter tables
  and seed sample records. Provision and verify the database schema separately
  before using data/auth routes; the Vercel health endpoint does not require DB
  access.
- Run `npm run prisma:generate` after dependency installation and before starting
  the backend. Generated client code is intentionally not committed.

## Dependency audit status

Prisma ORM and its MariaDB adapter are pinned to 7.10.1 in both package manifests.
Prisma 7.10.1 depends on
`effect@3.20.0`, which is affected by an upstream ReDoS advisory. The root manifest
overrides that dependency to the compatible patched `effect@3.22.1`; Prisma
validation, generation, and the complete `npm audit` pass with this override.
Recheck the override when upgrading Prisma and remove it once the Prisma dependency
tree includes a patched Effect release directly.

## Verification and remaining scope

- `npm test`: 12 passed, 0 failed.
- `npm run build`: passed.
- `npm run lint`: passed with one existing Fast Refresh warning in
  `src/app/layout.jsx`.
- TypeScript check of the auth identity and adapter wrapper: passed.
- `npm run prisma:generate` and `npm run prisma:validate`: passed.
- API contract tests ran the active auth router over a local ephemeral HTTP
  server with fake persistence and SMTP. The actual Express server was not
  started because its startup bootstrap can create/seed a database, and no
  disposable database was provided.
- Live schema drift, migration SQL, and runtime behavior against MySQL remain
  unverified. All non-auth API routes still use `mysql2`; move them to Prisma in
  separately contract-tested slices before claiming a full ORM migration.

## Existing database / migration procedure

No migration has been generated or applied here. Do not run `prisma migrate dev`,
`prisma migrate deploy`, `prisma db push`, or `prisma db pull` against production
or another live database as part of this change.

Before managing an existing database with Prisma Migrate:

1. Obtain a verified backup and a schema-only dump from the database owner.
2. Compare the dump with `schema.prisma`, including actual column nullability,
   character sets/collations, indexes, foreign-key names/actions, timestamp
   precision, and the deployed `discrepancies` shape.
3. Run Prisma introspection against a disposable, isolated copy and review every
   generated model and native type. No data migration is implied by this schema.
4. Create an initial baseline migration from the reviewed live schema. Review its
   SQL and record it as already applied (`prisma migrate resolve --applied ...`)
   only after backup, owner approval, and drift validation. Never apply the
   create-all baseline SQL to a populated database.
5. Apply later schema changes first to a restored staging copy, verify row counts,
   OTP flows, role behavior, web/mobile response contracts, and discrepancy photos,
   and obtain an explicit operational approval before a production rollout.

This repository session had no approved database endpoint or disposable copy.
Database connectivity, schema drift, generated SQL against the live schema, and
runtime API behavior therefore remain unverified. The current schema is based on
`backend/database/schema.sql`; validate it against the actual deployed database
before enabling Prisma authentication in production.
