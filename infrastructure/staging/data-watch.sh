#!/usr/bin/env bash
# Applies CSVs replaced directly on the VPS, without a push, run by cron every 5 minutes (the deploy workflow
# installs the entry):
#   */5 * * * * /opt/capstone/data-watch.sh >> /opt/capstone/data-watch.log 2>&1
# When the content of /opt/capstone/ml/data differs from the data last applied, and stays the same for a short
# while (an upload may still be running), it checks the required files, backs up the database, then recreates
# migrate (reseed) and the backend (reread) with the same release image. The dashboard and the database follow the
# new CSVs; the clustering, forecast and LLM jobs still read ml/data from the repository, and the next deploy puts
# the repository's CSVs back after keeping a copy of these (docs/staging-deployment.md, Memperbarui data CSV).
set -Euo pipefail

ROOT="${CAPSTONE_DIR:-/opt/capstone}"
cd "$ROOT"

DATA_DIR="$ROOT/ml/data"
STATE_FILE="$ROOT/ml-data.state"
SETTLE_SECONDS="${SETTLE_SECONDS:-30}"
# Files the backend and the seed cannot work without, with a column each must have.
REQUIRED=(
	"meta/uko_profile.csv:Kode uker"
	"dpk/dpk_dpk_iws_harian.csv:TANGGAL"
)

# Shares the deploy lock: never apply data while a deploy recreates the stack, and never twice at once.
exec 8>"$ROOT/deploy.lock"
if ! flock -n 8; then
	exit 0
fi
# The deploy swaps the CSVs before it takes the lock: wait until it is done (or gave up an hour ago).
if [[ -n "$(find "$ROOT/deploy-in-progress" -mmin -60 2>/dev/null)" ]]; then
	exit 0
fi

say() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

# Content hash of every CSV, independent of file times (about a second for the 80 MB of ml/data).
data_hash() {
	(cd "$DATA_DIR" && find . -type f -name '*.csv' -print0 | sort -z | xargs -0 -r sha256sum) |
		sha256sum | cut -d' ' -f1
}

state() { grep -m 1 "^$1=" "$STATE_FILE" 2>/dev/null | cut -d= -f2-; }

# Refuses this data: logs why and remembers its hash next to the applied state.
refuse() {
	say "PROBLEM $*; the data is not applied and the dashboard keeps the previous data"
	{ grep -v '^rejected=' "$STATE_FILE" 2>/dev/null || true; echo "rejected=$current"; } > "${STATE_FILE}.new"
	mv "${STATE_FILE}.new" "$STATE_FILE"
	exit 1
}

[[ -d "$DATA_DIR" ]] || exit 0
current="$(data_hash)"

# First run after this script is installed: the deploy has not recorded a state yet, so take the data as applied.
if [[ ! -f "$STATE_FILE" ]]; then
	printf 'sha=%s\nversion=unknown\nsource=initial\napplied=%s\n' "$current" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STATE_FILE"
	exit 0
fi

[[ "$current" != "$(state sha)" ]] || exit 0
# Data that was already refused stays refused until the CSVs change again, so the log is not repeated every run.
[[ "$current" != "$(state rejected)" ]] || exit 0

sleep "$SETTLE_SECONDS"
if [[ "$(data_hash)" != "$current" ]]; then
	say "ml/data is still changing; waiting for the next run"
	exit 0
fi

say "ml/data changed on the server (${current:0:12}); checking it"
for entry in "${REQUIRED[@]}"; do
	file="${entry%%:*}" column="${entry#*:}"
	if [[ ! -s "$DATA_DIR/$file" ]] || ! head -n 1 "$DATA_DIR/$file" | tr -d '\r' | tr ',' '\n' | grep -qxF "$column"; then
		refuse "$file is missing, empty or has no '$column' column"
	fi
done

image_tag="$(tail -n 1 "$ROOT/release-history" 2>/dev/null || true)"
if [[ "$image_tag" != sha-* ]]; then
	say "PROBLEM no deployed release in $ROOT/release-history; run Deploy staging once"
	exit 1
fi

if ! ./backup.sh; then
	say "PROBLEM the database backup failed; the data is not applied"
	exit 1
fi

version="server-${current:0:12}"
say "applying ${version} with release ${image_tag}: reseed and reload the backend"
# migrate must finish before the backend is recreated: when the seed refuses the CSVs, the running backend stays.
if ! IMAGE_TAG="$image_tag" ML_DATA_VERSION="$version" docker compose up -d migrate backend; then
	refuse "migrate (the seed) or the backend failed with these CSVs, see docker compose logs migrate"
fi

for attempt in $(seq 1 30); do
	data="$(docker compose exec -T backend wget -qO- http://127.0.0.1:3000/api/health/data 2>/dev/null || true)"
	if [[ "$data" == *'"status":"ok"'* ]]; then
		printf 'sha=%s\nversion=%s\nsource=server\napplied=%s\n' "$current" "$version" \
			"$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STATE_FILE"
		say "applied; the backend serves $data"
		exit 0
	fi
	sleep 10
done
say "PROBLEM the backend did not report the new data within 5 minutes; check docker compose logs migrate backend"
exit 1
