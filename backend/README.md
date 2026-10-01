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

| Method | Path              | Description                          |
| ------ | ----------------- | ------------------------------------ |
| GET    | `/api/health`     | Health check                         |
| GET    | `/api/uko`        | List UKO summaries                   |
| GET    | `/api/uko/:code`  | Full dashboard detail for one UKO    |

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

Prisma can't express some constructs, so they are hand-written at the end of `prisma/migrations/20261001000000_init/migration.sql`. Prisma won't generate them or detect drift on them, so carry them over by hand when changing related tables (use `npm run db:migrate -- --create-only` to edit a migration before applying):

- CHECK constraints: `ck_users_role_scope`, `ck_metric_values_period`, `ck_summary_runs_period`, `ck_recommendations_origin`, `ck_run_clusters_template`, `ck_scores_scope`
- `uq_scores_scope` is `NULLS NOT DISTINCT`
- Partial indexes: `ix_recommendations_cluster` (`WHERE is_active`), `ix_scores_user_rank` (`WHERE scope = 'user'`)
- `bump_recommendation_score()` + `trg_selection_score`: inserting a selection upserts the user-scope score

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
