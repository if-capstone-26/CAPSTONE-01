# Backend

NestJS (TypeScript) API for the UKO dashboard. Endpoints currently serve **dummy data** from memory. The PostgreSQL schema is managed with Prisma (see [Database](#database)); repositories will move to it as APIs are built.

## Setup

```bash
npm install            # also runs prisma generate
cp .env.example .env   # set DATABASE_URL
npm run db:deploy      # apply migrations
npm run db:seed        # optional sample data
npm run start:dev
```

The API runs on `http://localhost:3000/api` by default.

## Environment

| Variable       | Default                 | Description                                 |
| -------------- | ----------------------- | ------------------------------------------- |
| `PORT`         | `3000`                  | HTTP port                                   |
| `CORS_ORIGIN`  | `http://localhost:5173` | Allowed origin (Vite dev)                   |
| `DATABASE_URL` | —                       | PostgreSQL 15+ connection string (required) |

## Endpoints

| Method | Path                     | Auth   | Description                                           |
| ------ | ------------------------ | ------ | ----------------------------------------------------- |
| GET    | `/api/health`            | —      | Health check                                          |
| GET    | `/api/me`                | user   | Caller profile, role label, UKO / area / region       |
| GET    | `/api/uko`               | user   | UKO summaries within the caller's jurisdiction        |
| GET    | `/api/uko/:code?period=` | user   | Dashboard detail (`403` outside jurisdiction, `404` unknown) |

## Access control

There is no real login yet. Requests identify the caller with an **`X-User-Id`** header (a `users.id`); `AuthGuard` loads the active user with their UKO, area and region. Missing, malformed or unknown → `401`. Replace the guard with real auth (e.g. JWT) before production. `npm run db:seed` prints the seeded user ids.

Roles form a hierarchy, each seeing everything within its jurisdiction:

| Role          | Label             | Jurisdiction            |
| ------------- | ----------------- | ----------------------- |
| `operational` | Pimpinan UKO      | own UKO                 |
| `area`        | Pimpinan Area     | every UKO in its area   |
| `regional`    | Pimpinan Regional | every UKO in its region |

Building blocks in `src/auth/`:

- `@UseGuards(AuthGuard)` on a controller or route requires a user; `@CurrentUser()` injects it.
- `@Roles([UserRole.operational])` restricts a route to specific roles (`403` otherwise).
- `ukoJurisdiction(user)` (`jurisdiction.ts`) returns a Prisma `where` limiting UKOs to the caller's jurisdiction.

KPI data behind `/api/uko` is still dummy (only `UKO001` has data); jurisdiction is checked against the `ukos` table.

## Structure

```
prisma/
├── schema.prisma               # database schema
├── migrations/                 # SQL migrations (includes hand-written parts)
└── seed.ts                     # idempotent sample data
src/
├── main.ts                     # bootstrap, /api prefix, CORS
├── app.module.ts
├── generated/prisma/           # generated Prisma client (gitignored)
├── prisma/                     # global PrismaModule / PrismaService
├── auth/                       # X-User-Id guard, @Roles, @CurrentUser, jurisdiction, GET /me
├── common/                     # serialization helpers
├── health/                     # health check
└── uko/
    ├── uko.controller.ts       # HTTP routes
    ├── uko.service.ts          # business logic
    ├── uko.types.ts            # response types (match frontend mock)
    ├── repositories/
    │   ├── uko.repository.ts        # abstract data-access contract
    │   └── dummy-uko.repository.ts  # in-memory implementation
    └── data/uko.dummy.ts       # dummy dataset
```

## Database

PostgreSQL **15+** is required (`NULLS NOT DISTINCT`). `PrismaModule` is global, so `PrismaService` can be injected anywhere. IDs are `bigint` and numeric columns are `Decimal`, so convert them before JSON serialization.

Prisma can't express some constructs, so they are hand-written at the end of each `prisma/migrations/*/migration.sql`. Prisma won't generate them or detect drift on them, so carry them over by hand when changing related tables (use `npm run db:migrate -- --create-only` to edit a migration before applying):

- CHECK constraints: `ck_users_role_scope`, `ck_metric_values_period`, `ck_summary_runs_period`, `ck_recommendations_origin`, `ck_run_clusters_template`, `ck_scores_scope`
- `uq_scores_scope` is `NULLS NOT DISTINCT`
- Partial indexes: `ix_recommendations_cluster` (`WHERE is_active`), `ix_scores_user_rank` (`WHERE scope = 'user'`)
- `bump_recommendation_score()` + `trg_selection_score`: inserting a selection upserts the user-scope score
- `ck_users_uko_scope` (in `20261009000000_ukos`): operational users must have a `uko_id`, others must not. Added `NOT VALID`, so pre-existing rows aren't checked; run `ALTER TABLE users VALIDATE CONSTRAINT ck_users_uko_scope;` once they are backfilled

### Switching repositories to the database

Controllers and services depend only on the abstract `UkoRepository`. Implement it with `PrismaService` and change the provider in `uko.module.ts`:

```ts
{ provide: UkoRepository, useClass: PostgresUkoRepository }
```

## Scripts

```bash
npm run start:dev   # watch mode
npm run build       # compile to dist/
npm run start:prod  # run compiled build
npm test            # unit tests
npm run test:e2e    # e2e tests
npm run lint
npm run db:migrate  # create/apply a migration (dev)
npm run db:deploy   # apply pending migrations (CI/prod)
npm run db:seed     # seed sample data
npm run db:studio   # browse data
```
