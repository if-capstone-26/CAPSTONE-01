# CAPSTONE-01


## Requirements

- [Docker Desktop](https://www.docker.com/products/docker-desktop/)

## Deployment

- [Panduan deployment staging ke VPS](docs/staging-deployment.md)

## Root environment file

For Docker Compose, copy `.env.example` to `.env` in the repository root if `.env` does not already exist, then set local values there. Compose uses this file for build arguments and container environment variables. Do not commit `.env` or share secret values.

In PowerShell, create it without overwriting an existing local file:

```powershell
if (-not (Test-Path '.env')) { Copy-Item '.env.example' '.env' }
```

`VITE_API_URL` and `VITE_USER_ID` are frontend build arguments; Vite embeds them in the browser bundle during image build, so rebuild the frontend after changing them. `VITE_USER_ID` selects a development/demo identity sent through `X-User-Id`; it is not production authentication. Leave it empty to always open the login page (demo password `Demo1234!`, accounts listed in `backend/README.md`). Never put secrets in `VITE_*` variables because bundle contents are public.

`INGEST_API_KEY` is a backend runtime environment variable for `POST /api/ingest/runs`, `POST /api/ingest/ews`, `POST /api/ingest/clusters` and `POST /api/ingest/forecasts`. Set its value in the local root `.env` to enable ingestion, which the EWS, clustering and forecast jobs need; leave it unset/empty to keep ingestion disabled. Do not commit or share the key.

`ML_DATA_DIR` points the backend and seed at the CSVs in `ml/data`. Compose mounts that folder at `/ml-data`, so leave it empty unless you run the backend from another folder.

Seed the database before using flows that depend on demo users and data. To reset the local database and seed it:

```powershell
docker compose down -v
docker compose up --build -d
docker compose run --rm migrate npx prisma db seed
docker compose --profile jobs run --rm --build ews
docker compose --profile jobs run --rm --build clustering
docker compose --profile jobs run --rm --build forecast
```

`docker compose down -v` deletes the local database volume. The last two commands run the EWS job and the anomaly clustering job; re-run them whenever the data in `ml/data` changes, for example from a daily scheduler on the host.

## Run the app

From the repo root:

```bash
docker compose up --build -d
```

| Service  | URL                              |
| -------- | -------------------------------- |
| Frontend | http://localhost:8080            |
| Backend  | http://localhost:3000/api/health |
| Database | `localhost:5432` (user `caps01`, password `caps01_dev`, db `caps01`) |

`--build` always rebuilds from the code currently in the repo, and database migrations are applied automatically before the backend starts. Run the same command again after pulling or switching branches.

### Auto-rebuild while coding (optional)

```bash
docker compose up --build --watch
```

Rebuilds the backend or frontend whenever a file in that folder changes. Stop with `Ctrl+C`.

### Run only the database in Docker (local development)

Run Postgres in Docker and the backend/frontend directly on your machine (requires Node.js 24):

```bash
docker compose up -d db
```

In `backend/.env` set (use `127.0.0.1`, not `localhost` — the port is published on IPv4 only):

```
DATABASE_URL=postgresql://caps01:caps01_dev@127.0.0.1:5432/caps01
```

Then:

```bash
cd backend
npm install
npm run db:deploy   # apply migrations
npm run db:seed     # sample data; prints the seeded user ids
npm run start:dev   # http://localhost:3000/api
```

In another terminal, create `frontend/.env` with `VITE_USER_ID=<a seeded user id>` (e.g. `4` for a UKO user), then:

```bash
cd frontend
npm install
npm run dev         # http://localhost:5173
```

If the full stack is already running, stop the app containers first so ports 3000/8080 are free: `docker compose stop backend frontend`.

## Common commands

| Task                       | Command                                              |
| -------------------------- | ---------------------------------------------------- |
| See running services       | `docker compose ps`                                  |
| View logs                  | `docker compose logs -f backend`                     |
| Seed the database          | `docker compose run --rm migrate npx prisma db seed` |
| Run the EWS job            | `docker compose --profile jobs run --rm --build ews` |
| Run the clustering job     | `docker compose --profile jobs run --rm --build clustering` |
| Stop everything            | `docker compose down`                                |
| Stop and wipe the database | `docker compose down -v`                             |

## Troubleshooting

- **`failed to connect to the docker API`** — Docker Desktop isn't running. Start it and retry.
- **`port is already allocated`** — another app is using the port. Stop it, or override the port, e.g. `FRONTEND_PORT=8081 docker compose up --build -d` (also `BACKEND_PORT`, `DB_PORT`).
- **Backend keeps restarting** — check `docker compose logs migrate backend`; usually a failed migration.
