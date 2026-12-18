#!/usr/bin/env bash
set -Eeuo pipefail

cd /opt/capstone

backup_dir="${BACKUP_DIR:-/opt/capstone/backups}"
mkdir -p -- "$backup_dir"
chmod 700 "$backup_dir"
umask 077

exec 9>/opt/capstone/backup.lock
if ! flock -n 9; then
	printf '%s\n' 'A staging database backup is already running.' >&2
	exit 0
fi

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
filename="capstone-db-${timestamp}.sql.gz"
temporary_file="${backup_dir}/.${filename}.tmp"
trap 'rm -f -- "$temporary_file"' EXIT

# </dev/null: docker compose exec reads stdin even with -T, and would swallow the script of a caller that
# is fed through stdin (the deploy over SSH).
docker compose exec -T db sh -c \
	'pg_dump --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null \
	| gzip -c > "$temporary_file"
mv -- "$temporary_file" "${backup_dir}/${filename}"
trap - EXIT

mapfile -t backups < <(
	find "$backup_dir" -maxdepth 1 -type f -name 'capstone-db-*.sql.gz' -printf '%f\n' \
		| sort -r
)

for ((index = 7; index < ${#backups[@]}; index++)); do
	case "${backups[$index]}" in
		capstone-db-*.sql.gz)
			rm -f -- "${backup_dir}/${backups[$index]}"
			;;
esac
done

printf 'Created %s/%s\n' "$backup_dir" "$filename"
