# Backend

NestJS (TypeScript) API for the UKO dashboard. Users, access control, recommendations and selection history are served from PostgreSQL via Prisma (see [Database](#database)). The KPI dashboard (`/api/uko`) still serves **dummy data** because KPIs, trends, alerts and product groups are not in the schema yet.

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
| `INGEST_API_KEY` | —                     | Key the ML service sends as `X-Api-Key`; ingestion is disabled when unset |

## Endpoints

| Method | Path                     | Auth   | Description                                           |
| ------ | ------------------------ | ------ | ----------------------------------------------------- |
| GET    | `/api/health`            | —      | Health check                                          |
| GET    | `/api/me`                | user   | Caller profile, role label, UKO / area / region       |
| GET    | `/api/uko`               | user   | UKO summaries within the caller's jurisdiction        |
| GET    | `/api/uko/:code?period=` | user   | Dashboard detail (`403` outside jurisdiction, `404` unknown) |
| GET    | `/api/recommendations/current` | UKO | Latest LLM (ingested) run, else latest `rules-v1` run (`404` if none yet) |
| POST   | `/api/recommendations/runs` | UKO | Generate a run from the latest KPI period |
| GET    | `/api/recommendations/runs/:runId` | UKO | One of the caller's runs |
| POST   | `/api/recommendations/runs/:runId/selections` | UKO | Save picks once per run: `{ itemIds: string[], note? }` (max 3; `409` if already saved) |
| GET    | `/api/selections` | user | Selection history in the caller's jurisdiction. Filters: `ukoCode`, `areaCode`, `userId`, `from`, `to` (`YYYY-MM-DD`, WIB), `page`, `pageSize` (≤ 100) |
| GET    | `/api/selections/stats` | user | Total selections + top 10 recommendations, same filters |
| POST   | `/api/ingest/runs` | `X-Api-Key` | Store a run produced by the ML service (see `dto/ingest-run.dto.ts`); an optional `inputSignature` (sha256) records the check results it was generated from |
| GET    | `/api/ingest/runs/signatures` | `X-Api-Key` | `[{ukoCode, inputSignature, periodEnd}]` for every UKO with an active operational user: the run it is currently shown (newest completed non-rule run), nulls before the first. `ml/scripts/run_llm.py` skips UKO whose signature is unchanged in the same month |
| GET    | `/api/anomaly-clusters` | area, regional | Latest anomaly clustering run over the caller's jurisdiction: UKO count per urgency, and per cluster the count by urgency, area and office type |
| GET    | `/api/anomaly-clusters/:id` | area, regional | One cluster (label, urgency, anomaly metrics, centroid, median) and its members in the jurisdiction, most urgent first |
| GET    | `/api/areas/:code/anomaly-clusters` | area, regional | One area's UKOs grouped by cluster (`403` outside jurisdiction, `404` unknown) |
| GET    | `/api/uko/:code/cluster` | user | The cluster, anomalies, metric values and scores of one UKO (`403` outside jurisdiction, `404` unknown or not clustered) |
| POST   | `/api/ingest/clusters` | `X-Api-Key` | Store a clustering run from `ml/scripts/post_clustering.py` (see `anomaly-clusters/dto/ingest-clusters.dto.ts`) |
| POST   | `/api/ingest/forecasts` | `X-Api-Key` | Store t+1 forecasts from `ml/scripts/run_forecast.py` (see `forecasts/dto/ingest-forecasts.dto.ts`); a `reset` batch replaces all stored forecasts. `GET /api/uko/:code` returns them as `forecasts` keyed by series id |
| GET    | `/api/ingest/fingerprints/:job` | `X-Api-Key` | Input hash (`inputHash`) of the last complete `clusters` or `forecasts` delivery; `404` before one exists. The staging workflows compare it with the hash of their inputs and skip unchanged reruns |

"UKO" = `operational` role: only UKO users can generate and choose recommendations; area and regional heads review the history. IDs are returned as strings.

## Access control

`POST /api/auth/login` (`{ email, password }`) returns `{ token, user }`; send the token as `Authorization: Bearer <token>`. Tokens are opaque, stored only as SHA-256 hashes in `sessions`, expire after `SESSION_TTL_HOURS` (default 12) and are revoked by `POST /api/auth/logout`. Passwords are scrypt-hashed. Wrong email and wrong password give the same `401`; an inactive account gives `403`; 5 failures per email within 15 minutes give `429`.

For dev, a request without a bearer token may still identify the caller with an **`X-User-Id`** header (a `users.id`). Set `AUTH_ALLOW_USER_HEADER=false` to disable it on any shared deployment. Either way `AuthGuard` loads the active user with their UKO, area and region; missing, invalid or expired → `401`.

Demo accounts (`npm run db:seed`, password `Demo1234!` or `SEED_PASSWORD`):

| Email | Role | Scope |
| --- | --- | --- |
| `regional.sumut@example.com` | regional | Region 1 (Sumatera Utara) |
| `regional.sumsel@example.com` | regional | Region 2 (Sumatera Selatan) |
| `area.medan1@example.com` | area | Area MEDAN-1 |
| `area.medan2@example.com` | area | Area MEDAN-2 |
| `ops.medan1.unit@example.com` | operational | UKO 1005 · UNIT (MEDAN-1) |
| `ops.medan1.kk@example.com` | operational | UKO 1007 · KK (MEDAN-1) |
| `ops.medan2.kcp@example.com` | operational | UKO 1027 · KCP (MEDAN-2) |
| `ops.palembang1.kcp@example.com` | operational | UKO 1074 · KCP (PALEMBANG-1) |
| `ops.medan1.kc@example.com` | operational | UKO 1001 · KC (MEDAN-1) |

Log in as `area.medan1` and open `/api/areas/MEDAN-2` (or the reverse) to see the `403` that keeps one area out of another.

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

Input that can never match a row is refused before it reaches the database: ids (the `X-User-Id` header, `:runId`) must be digits within the bigint range (`401` / `400`), and `:code` params of `/api/uko` and `/api/areas` must match `[A-Za-z0-9_-]{1,32}` (`404`).

Every served drill-down `GET /api/uko/:code` writes one row to `audit_logs` (actor, `uko.view`, UKO code, time) through `AuditService` (SC-03). Refused requests (`401`/`403`/`404`) and area aggregates write none. A future report download endpoint should record `AuditAction.reportDownload` the same way.

`/api/uko` serves real DPK figures from the CSVs in `ML_DATA_DIR` (default `../ml/data`) for every office, and alerts from `ews_alerts`, filled by the EWS job through `POST /api/ingest/ews`. Credit, CIR and CKPN KPIs, products and analysis are still placeholders from `uko.dummy.ts`. Jurisdiction is checked against the `ukos` table.

## Anomaly clustering

The clustering job (`ml/scripts/post_clustering.py`, compose service `clustering`) assigns every UKO to a cluster of the committed model `ml/models/anomaly_clustering.json` and posts the run to `POST /api/ingest/clusters`. Each ingest adds one row to `clustering_runs` (model version, position date, cluster definitions as JSON) and one row per UKO to `cluster_assignments`; the read endpoints always use the latest run and return `404` until one exists. The payload is rejected with `400` when a UKO code is unknown, a UKO is in a cluster the run does not define, or a metric map does not cover exactly the run's metrics. Metric values are `null` where a ratio does not apply (e.g. CoC at a Kantor Kas).

Both ingests accept an optional `inputHash` (64 hex characters) and keep it in `ingest_fingerprints`, in the same transaction as the data: a clustering run stores it (or forgets the old one when it has none), a forecast `reset` batch forgets it and the batch carrying it, the last one, stores it. So the stored hash always describes data that fully arrived.

## Recommendation flow

1. **Summarize:** the rule engine (`recommendations/rules.ts`) compares the user's latest `metric_values` with targets (direction-aware) and writes `summary_runs.summary_text` + a metrics snapshot.
2. **Cluster:** cluster templates linked (via `cluster_template_metrics`) to underperforming KPIs are picked, worst gap first; templates with no linked metrics fill the remaining slots. Max 3 clusters.
3. **Rank:** each cluster's catalog recommendations are ranked by `display_score = base_score + 1.0·user + 0.5·area + 0.25·region + 0.1·global` (weights in `recommendations.constants.ts`), top 3 kept.
4. **Select:** saving picks fires `trg_selection_score`, which bumps all four score scopes, so chosen recommendations rank higher in later runs.

The ML service can replace steps 1–2 by `POST /api/ingest/runs`; ranking (step 3) still applies. Clusters may reference catalog templates (`templateCode`) and existing (`recommendationId`) or new (`title`/`body`) recommendations.

`GET /api/recommendations/current` prefers ingested runs (the LLM job of `ml/scripts/run_llm.py --post`, any `modelVersion` other than `rules-v1`) over rule-based ones, even when a rule-based run is newer; a UKO without an LLM run still gets its latest `rules-v1` run. Each run item carries `details`: for LLM runs, the recommendation's `urgency` and the `metrics` it relates to (`key`, `label`, `urgency`, `trend`, `insight`), read from the LLM `output` stored in the run's `metrics` (`src/recommendations/llm-details.ts`); `null` for rule-based items, whose `body` is the catalog text. The UKO dashboard shows them behind the ⓘ button of each recommendation.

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
├── auth/                       # login/logout, sessions, bearer + X-User-Id guard, @Roles, @CurrentUser, jurisdiction, GET /me
├── anomaly-clusters/           # clustering ingest, aggregation and grouping per jurisdiction / area / UKO
├── audit/                      # AuditService: audit_logs records for sensitive reads (SC-03)
├── common/                     # serialization helpers, int64 id parsing, ParseBigIntPipe, ParseCodePipe
├── recommendations/            # runs, selections, history, ingest, rules + scoring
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
- `bump_recommendation_score()` + `trg_selection_score` (replaced in `20261010000000_recommendation_scoring`): rejects selections by non-operational users and upserts the user, area, region and global scores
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
