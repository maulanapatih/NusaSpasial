#!/usr/bin/env bash
set -euo pipefail

CALLER_PG_HOST="${POSTGRES_HOST:-}"
if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

PBF_FILE="${1:-./osm-data/indonesia-latest.osm.pbf}"
if [ -n "${CALLER_PG_HOST}" ]; then
  PG_HOST="${CALLER_PG_HOST}"
elif [ "${POSTGRES_HOST:-}" = "postgres" ] || [ -z "${POSTGRES_HOST:-}" ]; then
  PG_HOST="localhost"
else
  PG_HOST="${POSTGRES_HOST}"
fi
PG_PORT="${POSTGRES_PORT:-5432}"
PG_DB="${POSTGRES_DB:-nusaspasial}"
PG_USER="${POSTGRES_USER:-nusaspasial_app}"
CACHE_MB="${OSM2PGSQL_CACHE_MB:-4096}"
PROCS="${OSM2PGSQL_PROCS:-4}"

if [ -z "${PGPASSWORD:-}" ]; then
  if [ -n "${POSTGRES_PASSWORD:-}" ]; then
    export PGPASSWORD="${POSTGRES_PASSWORD}"
  else
    read -r -s -p "Kata sandi PostgreSQL untuk ${PG_USER}: " INPUT_PGPASS
    echo ""
    export PGPASSWORD="${INPUT_PGPASS}"
    unset INPUT_PGPASS
  fi
fi

if [ ! -f "${PBF_FILE}" ]; then
  mkdir -p "$(dirname "${PBF_FILE}")"
  curl -L -o "${PBF_FILE}" "https://download.geofabrik.de/asia/indonesia-latest.osm.pbf"
fi

STYLE_FILE="${OSM2PGSQL_STYLE:-./deploy/nusaspasial_flex.lua}"
if [ ! -f "${STYLE_FILE}" ]; then
  echo "ERROR: File gaya flex tidak ditemukan di ${STYLE_FILE}" >&2
  exit 1
fi

psql -h "${PG_HOST}" -p "${PG_PORT}" -U "${PG_USER}" -d "${PG_DB}" -c "CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pg_trgm;"

osm2pgsql \
  --create \
  --slim \
  --drop \
  --output=flex \
  --style="${STYLE_FILE}" \
  --cache "${CACHE_MB}" \
  --number-processes "${PROCS}" \
  --database "${PG_DB}" \
  --host "${PG_HOST}" \
  --port "${PG_PORT}" \
  --user "${PG_USER}" \
  "${PBF_FILE}"

psql -h "${PG_HOST}" -p "${PG_PORT}" -U "${PG_USER}" -d "${PG_DB}" -f ./deploy/postgis_tuning.sql
