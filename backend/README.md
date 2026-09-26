# Backend

NestJS (TypeScript) API for the UKO dashboard. Currently serves **dummy data** from memory; a database (likely PostgreSQL) will be added once real data is available.

## Setup

```bash
npm install
cp .env.example .env
npm run start:dev
```

The API runs on `http://localhost:3000/api` by default.

## Environment

| Variable      | Default                 | Description                  |
| ------------- | ----------------------- | ---------------------------- |
| `PORT`        | `3000`                  | HTTP port                    |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed origin (Vite dev)    |

## Endpoints

| Method | Path              | Description                          |
| ------ | ----------------- | ------------------------------------ |
| GET    | `/api/health`     | Health check                         |
| GET    | `/api/uko`        | List UKO summaries                   |
| GET    | `/api/uko/:code`  | Full dashboard detail for one UKO    |

## Structure

```
src/
├── main.ts                     # bootstrap, /api prefix, CORS
├── app.module.ts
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

### Switching to a database

Controllers and services depend only on the abstract `UkoRepository`. To move to PostgreSQL, add an ORM (e.g. Prisma or TypeORM), implement `UkoRepository` against it, and change the provider in `uko.module.ts`:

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
```
