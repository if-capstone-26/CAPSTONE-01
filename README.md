# CAPSTONE-01

KPI dashboard with a NestJS backend, a Vite frontend, and a PostgreSQL database, all run with Docker Compose.

## Requirements

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) — open it and wait until the engine is running before using any command below.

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

## Common commands

| Task                       | Command                                              |
| -------------------------- | ---------------------------------------------------- |
| See running services       | `docker compose ps`                                  |
| View logs                  | `docker compose logs -f backend`                     |
| Seed the database          | `docker compose run --rm migrate npx prisma db seed` |
| Stop everything            | `docker compose down`                                |
| Stop and wipe the database | `docker compose down -v`                             |

## Troubleshooting

- **`failed to connect to the docker API`** — Docker Desktop isn't running. Start it and retry.
- **`port is already allocated`** — another app is using the port. Stop it, or override the port, e.g. `FRONTEND_PORT=8081 docker compose up --build -d` (also `BACKEND_PORT`, `DB_PORT`).
- **Backend keeps restarting** — check `docker compose logs migrate backend`; usually a failed migration.
