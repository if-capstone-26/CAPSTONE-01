#!/usr/bin/env bash
# Keeps the ml/data CSVs the dashboard serves on the last data that worked.
#
#   /opt/capstone/ml/data            inbox: the deploy writes the repository CSVs here, and CSVs may be replaced
#                                    here directly on the server
#   /opt/capstone/ml-live/data       the data in use, mounted read-only into migrate and the backend: only CSVs
#                                    that passed the checks and loaded in the backend stay here
#   /opt/capstone/ml-live/data.prev  the data in use before the last change, for the rollback
#
# Commands:
#   data-watch.sh            cron, every 5 minutes (the deploy workflow installs the entry): when the inbox changed
#                            on the server, apply it (check, back up, reseed, reload, verify, and roll back to the
#                            last good data on any failure), then ask GitHub to rerun EWS, clustering, forecast and
#                            LLM on it
#   data-watch.sh stage      deploy: copy the inbox to ml-live/data.next and check it (exit 3 when refused)
#   data-watch.sh promote    deploy: make the staged data the data in use (the previous one becomes data.prev)
#   data-watch.sh rollback   deploy: put data.prev back in use after the new data failed in the backend
#   data-watch.sh record SOURCE VERSION   deploy: remember the data in use as applied
#   data-watch.sh latest     print the latest DPK date of the data in use
set -Euo pipefail

ROOT="${CAPSTONE_DIR:-/opt/capstone}"
cd "$ROOT"

INBOX="$ROOT/ml/data"
LIVE="$ROOT/ml-live/data"
NEXT="$ROOT/ml-live/data.next"
PREV="$ROOT/ml-live/data.prev"
STATE_FILE="$ROOT/ml-data.state"
DISPATCH_FILE="$ROOT/github-dispatch.env"
SETTLE_SECONDS="${SETTLE_SECONDS:-30}"
DPK_FILE=dpk/dpk_dpk_iws_harian.csv
# Files the seed and the backend cannot work without, with a column each must have.
REQUIRED=(
	"meta/uko_profile.csv:Kode uker"
	"$DPK_FILE:TANGGAL"
)
# A file that keeps fewer rows than this share of the same file in use is taken for a cut-off upload.
MIN_ROW_SHARE_PERCENT=50

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
say() { printf '%s %s\n' "$(now)" "$*"; }

# Content hash of every CSV of a folder, independent of file times.
data_hash() {
	(cd "$1" && find . -type f -name '*.csv' -print0 | sort -z | xargs -0 -r sha256sum) |
		sha256sum | cut -d' ' -f1
}

# Latest TANGGAL of the DPK file of a folder: the date /api/health/data reports.
latest_date() {
	awk -F, 'NR > 1 && $2 > max { max = $2 } END { print max }' "$1/$DPK_FILE" 2>/dev/null | tr -d '\r'
}

state() { grep -m 1 "^$1=" "$STATE_FILE" 2>/dev/null | cut -d= -f2-; }

set_state() {
	{ grep -v "^$1=" "$STATE_FILE" 2>/dev/null || true; echo "$1=$2"; } > "$STATE_FILE.new"
	mv "$STATE_FILE.new" "$STATE_FILE"
}

# Checks a candidate folder against the data in use; prints every problem and fails when there is one.
# Format: the required files and columns, the same header as the file in use, no file of the data in use
# missing, every row with as many fields as its header, dates as YYYY-MM-DD (BULAN as YYYY-MM), numeric values
# (NaN and empty allowed), and no file that lost more than half of its rows.
validate() {
	local dir="$1" problems=0 entry file column report
	for entry in "${REQUIRED[@]}"; do
		file="${entry%%:*}" column="${entry#*:}"
		if [[ ! -s "$dir/$file" ]] || ! head -n 1 "$dir/$file" | tr -d '\r' | tr ',' '\n' | grep -qxF "$column"; then
			echo "  $file is missing, empty or has no '$column' column"
			problems=$((problems + 1))
		fi
	done
	if [[ -d "$LIVE" ]]; then
		while IFS= read -r file; do
			if [[ ! -f "$dir/$file" ]]; then
				echo "  $file is missing (the data in use has it)"
				problems=$((problems + 1))
			elif [[ "$(head -n 1 "$dir/$file" | tr -d '\r')" != "$(head -n 1 "$LIVE/$file" | tr -d '\r')" ]]; then
				echo "  $file has other columns than the data in use: $(head -n 1 "$dir/$file" | tr -d '\r' | cut -c1-120)"
				problems=$((problems + 1))
			fi
		done < <(cd "$LIVE" && find . -type f -name '*.csv' | sed 's|^\./||' | sort)
	fi
	# meta/uko_profile.csv has quoted fields with commas, so only the long time-series files are checked by field.
	report="$(cd "$dir" && find . -type f -name '*.csv' ! -path ./meta/uko_profile.csv -print0 | sort -z |
		xargs -0 -r awk -F, -v live="$LIVE" -v share="$MIN_ROW_SHARE_PERCENT" '
			function problem(kind) { if (!(kind in bad)) first[kind] = FNR; bad[kind]++ }
			function done_file(   k) {
				if (name == "") return
				if (rows == 0) print "  " name " has no data rows"
				for (k in bad) print "  " name ": " bad[k] " rows with " k " (first at line " first[k] ")"
				if (rows > 0 && (live_rows[name] + 0) * share / 100 > rows)
					print "  " name " has " rows " rows where the data in use has " live_rows[name] " (cut-off upload?)"
				delete bad; delete first
			}
			BEGIN {
				command = "cd \"" live "\" 2>/dev/null && find . -type f -name \"*.csv\" -exec wc -l {} +"
				while ((command | getline line) > 0) {
					split(line, part, " ")
					if (part[2] != "total") live_rows[substr(part[2], 3)] = part[1] - 1
				}
				close(command)
			}
			FNR == 1 {
				done_file()
				name = substr(FILENAME, 3); rows = 0; d = 0; m = 0; v = 0
				sub(/\r$/, ""); n = split($0, header, ",")
				for (i = 1; i <= n; i++) {
					if (header[i] == "TANGGAL") d = i
					if (header[i] == "BULAN") m = i
					if (header[i] == "NILAI" || header[i] == "TARGET") v = i
				}
				next
			}
			{
				sub(/\r$/, ""); $0 = $0; rows++
				if (NF != n) problem("a wrong number of fields")
				else {
					if (d && $d !~ /^[0-9][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]$/) problem("a date that is not YYYY-MM-DD")
					if (m && $m !~ /^[0-9][0-9][0-9][0-9]-[01][0-9]$/) problem("a month that is not YYYY-MM")
					if (v && $v != "" && $v != "NaN" && $v !~ /^-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?$/) problem("a value that is not a number")
				}
			}
			END { done_file() }')"
	if [[ -n "$report" ]]; then
		echo "$report"
		problems=$((problems + $(wc -l <<< "$report")))
	fi
	if [[ -s "$dir/meta/uko_profile.csv" ]] &&
		! awk -F, 'NR > 1 && $1 ~ /^[0-9]+$/ { ok = 1 } END { exit !ok }' "$dir/meta/uko_profile.csv"; then
		echo "  meta/uko_profile.csv has no row with a numeric Kode uker"
		problems=$((problems + 1))
	fi
	(( problems == 0 ))
}

# Copies the inbox to data.next and checks it. Refused data is remembered, so the cron reports it only once.
stage() {
	rm -rf "$NEXT" "$NEXT.sha"
	mkdir -p "$ROOT/ml-live"
	cp -a "$INBOX" "$NEXT"
	chmod -R a+rX "$ROOT/ml-live"
	local sha problems
	sha="$(data_hash "$NEXT")"
	if ! problems="$(validate "$NEXT")"; then
		rm -rf "$NEXT"
		set_state rejected "$sha"
		say "REFUSED the CSVs in ml/data (${sha:0:12}); the dashboard keeps the last good data:"
		echo "$problems"
		return 3
	fi
	echo "$sha" > "$NEXT.sha"
	say "ml/data (${sha:0:12}, data up to $(latest_date "$NEXT")) passed the checks"
}

promote() {
	[[ -d "$NEXT" ]] || { say "PROBLEM nothing staged to promote"; return 1; }
	rm -rf "$PREV"
	if [[ -d "$LIVE" ]]; then mv "$LIVE" "$PREV"; fi
	mv "$NEXT" "$LIVE"
}

rollback() {
	[[ -d "$PREV" ]] || { say "PROBLEM no previous data to roll back to"; return 1; }
	rm -rf "$LIVE.bad"
	if [[ -d "$LIVE" ]]; then mv "$LIVE" "$LIVE.bad"; fi
	mv "$PREV" "$LIVE"
	rm -rf "$LIVE.bad" "$NEXT.sha"
}

# Remembers the data in use as applied. The sha is that of the inbox copy, so an unchanged inbox is left alone.
record() {
	local sha
	sha="$(cat "$NEXT.sha" 2>/dev/null || data_hash "$LIVE")"
	rm -f "$NEXT.sha"
	printf 'sha=%s\nversion=%s\nsource=%s\napplied=%s\n' "$sha" "$2" "$1" "$(now)" > "$STATE_FILE"
}

# Waits until the backend serves the given latest date with status ok.
backend_serves() {
	local expected="$1" data=""
	for _ in $(seq 1 30); do
		data="$(docker compose exec -T backend wget -qO- http://127.0.0.1:3000/api/health/data </dev/null 2>/dev/null || true)"
		if [[ "$data" == *'"status":"ok"'* && "$data" == *"\"dataAsOf\":\"$expected\""* ]]; then
			say "the backend serves $data"
			return 0
		fi
		sleep 10
	done
	say "the backend did not serve data up to $expected within 5 minutes (last answer: ${data:-none})"
	return 1
}

# Asks GitHub to rerun EWS, clustering, forecast and LLM on the data in use (repository_dispatch). Optional:
# without /opt/capstone/github-dispatch.env only the dashboard KPI follow the new CSVs.
dispatch_ml() {
	local repo token code
	repo="$(grep -m 1 '^GITHUB_REPOSITORY=' "$DISPATCH_FILE" 2>/dev/null | cut -d= -f2-)"
	token="$(grep -m 1 '^GITHUB_DISPATCH_TOKEN=' "$DISPATCH_FILE" 2>/dev/null | cut -d= -f2-)"
	if [[ -z "$repo" || -z "$token" ]]; then
		say "WARNING no $DISPATCH_FILE: EWS, clustering, forecast and LLM are not rerun on this data"
		return 0
	fi
	# The token goes through stdin, so it never shows in the process list.
	code="$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
		curl --silent --max-time 30 --output /dev/null --write-out '%{http_code}' --config - \
			--header 'Accept: application/vnd.github+json' --header 'X-GitHub-Api-Version: 2022-11-28' \
			--data "{\"event_type\":\"staging-data-changed\",\"client_payload\":{\"version\":\"$1\"}}" \
			"https://api.github.com/repos/$repo/dispatches" || true)"
	if [[ "$code" == 204 ]]; then
		say "asked GitHub to rerun EWS, clustering, forecast and LLM on $1"
	else
		say "PROBLEM GitHub refused the rerun request (HTTP ${code:-none}); check the token in $DISPATCH_FILE"
	fi
}

# The cron run: apply CSVs replaced directly in the inbox.
watch() {
	# Shares the deploy lock: never apply data while a deploy runs, and never twice at once.
	exec 8>"$ROOT/deploy.lock"
	flock -n 8 || exit 0
	# The deploy swaps the inbox before it takes the lock: wait until it is done (or gave up an hour ago).
	[[ -z "$(find "$ROOT/deploy-in-progress" -mmin -60 2>/dev/null)" ]] || exit 0
	# Nothing in use yet: the next deploy sets it up.
	[[ -d "$INBOX" && -d "$LIVE" && -f "$STATE_FILE" ]] || exit 0

	local current
	current="$(data_hash "$INBOX")"
	[[ "$current" != "$(state sha)" && "$current" != "$(state rejected)" ]] || exit 0
	sleep "$SETTLE_SECONDS"
	if [[ "$(data_hash "$INBOX")" != "$current" ]]; then
		say "ml/data is still changing; waiting for the next run"
		exit 0
	fi

	say "ml/data changed on the server (${current:0:12}); checking it"
	stage || exit 1

	local image_tag previous version expected
	image_tag="$(tail -n 1 "$ROOT/release-history" 2>/dev/null || true)"
	if [[ "$image_tag" != sha-* ]]; then
		rm -rf "$NEXT" "$NEXT.sha"
		say "PROBLEM no deployed release in $ROOT/release-history; run Deploy staging once"
		exit 1
	fi
	if ! ./backup.sh; then
		rm -rf "$NEXT" "$NEXT.sha"
		say "PROBLEM the database backup failed; the data is not applied"
		exit 1
	fi

	previous="$(state version)"
	version="server-${current:0:12}"
	expected="$(latest_date "$NEXT")"
	promote
	say "applying $version (data up to $expected) with release $image_tag: reseed and reload the backend"
	if IMAGE_TAG="$image_tag" ML_DATA_VERSION="$version" docker compose up -d migrate backend &&
		backend_serves "$expected"; then
		record server "$version"
		dispatch_ml "$version"
		exit 0
	fi

	say "PROBLEM the seed or the backend failed on these CSVs (docker compose logs migrate backend); rolling back"
	rollback
	set_state rejected "$current"
	if IMAGE_TAG="$image_tag" ML_DATA_VERSION="${previous:-unknown}" docker compose up -d migrate backend &&
		backend_serves "$(latest_date "$LIVE")"; then
		say "back on the last good data; the refused CSVs stay in ml/data until they are replaced"
	else
		say "PROBLEM the rollback did not bring the backend back; check docker compose ps and logs"
	fi
	exit 1
}

case "${1:-watch}" in
	watch) watch ;;
	stage) stage ;;
	promote) promote ;;
	rollback) rollback ;;
	record) record "${2:?source}" "${3:?version}" ;;
	latest) latest_date "$LIVE" ;;
	*) echo "usage: $0 [watch|stage|promote|rollback|record SOURCE VERSION|latest]" >&2; exit 2 ;;
esac
