#!/usr/bin/env bash
# Health monitor for the staging stack, run by cron every 5 minutes (the deploy workflow installs the entry):
#   */5 * * * * /opt/capstone/monitor.sh >> /opt/capstone/monitor.log 2>&1
# Checks every long-running service, the backend health and data endpoints, free disk space and the age of the
# newest database backup. A stopped or unhealthy service is started again once. Prints one line per problem or
# action (nothing when all is well, so the log only grows on trouble) and exits 1 when a problem remains.
set -Euo pipefail

cd /opt/capstone

MIN_FREE_MB="${MIN_FREE_MB:-1024}"
MAX_BACKUP_AGE_HOURS="${MAX_BACKUP_AGE_HOURS:-26}"
LOG_FILE="${LOG_FILE:-/opt/capstone/monitor.log}"
LOG_LINES="${LOG_LINES:-2000}"
SERVICES=(db backend frontend proxy)

# A deploy holds this lock while it recreates the stack; restarting services then would fight it.
exec 8>/opt/capstone/deploy.lock
if ! flock -n 8; then
	exit 0
fi
# A deploy in progress (or one that failed within the last hour) is handled by the deploy workflow.
if [[ -n "$(find /opt/capstone/deploy-in-progress -mmin -60 2>/dev/null)" ]]; then
	exit 0
fi

problems=0
say() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
problem() { say "PROBLEM $*"; problems=$((problems + 1)); }

# Container state of a service: running/healthy, running/unhealthy, exited/..., or missing.
state_of() {
	local id
	id="$(docker compose ps --all --quiet "$1" 2>/dev/null | head -n 1)"
	[[ -n "$id" ]] || { echo missing; return; }
	docker inspect --format '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$id"
}

for service in "${SERVICES[@]}"; do
	state="$(state_of "$service")"
	case "$state" in
		running/healthy | running/none | running/starting) ;;
		*)
			say "ACTION $service is $state; starting it again"
			if [[ "$state" == missing ]]; then
				# Recreate with the deployed release and data version, never the compose defaults (tag staging).
				IMAGE_TAG="$(tail -n 1 /opt/capstone/release-history 2>/dev/null || echo staging)" \
					ML_DATA_VERSION="$(grep -m 1 '^version=' /opt/capstone/ml-data.state 2>/dev/null | cut -d= -f2-)" \
					docker compose up -d --no-deps "$service" >/dev/null 2>&1 || true
			else
				docker compose restart "$service" >/dev/null 2>&1 || true
			fi
			sleep 20
			state="$(state_of "$service")"
			case "$state" in
				running/healthy | running/none | running/starting) say "RECOVERED $service is $state" ;;
				*) problem "$service is still $state after a restart" ;;
			esac
			;;
	esac
done

# Inside the backend container, so a DNS or proxy problem does not hide the backend's own state.
backend_get() {
	docker compose exec -T backend wget -qO- "http://127.0.0.1:3000/api/$1" </dev/null 2>/dev/null
}
if ! backend_get health | grep -q '"status":"ok"'; then
	problem "backend /api/health does not answer ok"
fi
data="$(backend_get health/data || true)"
if ! grep -q '"status":"ok"' <<<"$data"; then
	problem "backend /api/health/data reports no UKO data: ${data:-no answer}"
fi

free_mb="$(df --output=avail -m /opt/capstone "$(docker info --format '{{.DockerRootDir}}' 2>/dev/null || echo /)" |
	tail -n +2 | sort -n | head -n 1 | tr -d ' ')"
if (( free_mb < MIN_FREE_MB )); then
	problem "only ${free_mb} MB disk free (minimum ${MIN_FREE_MB} MB); see docs/staging-deployment.md, Disk penuh"
fi

newest_backup="$(find /opt/capstone/backups -maxdepth 1 -type f -name 'capstone-db-*.sql.gz' -printf '%T@\n' 2>/dev/null |
	sort -n | tail -n 1)"
if [[ -z "$newest_backup" ]]; then
	problem "no database backup in /opt/capstone/backups"
elif (( ($(date +%s) - ${newest_backup%.*}) / 3600 >= MAX_BACKUP_AGE_HOURS )); then
	problem "newest database backup is older than ${MAX_BACKUP_AGE_HOURS} hours"
fi

# Keep the log short: cron appends to it every 5 minutes.
if [[ -f "$LOG_FILE" ]] && (( $(wc -l < "$LOG_FILE") > LOG_LINES * 2 )); then
	tail -n "$LOG_LINES" "$LOG_FILE" > "${LOG_FILE}.new" && mv "${LOG_FILE}.new" "$LOG_FILE"
fi

(( problems == 0 ))
