#!/usr/bin/env bash
set -euo pipefail

PBF_FILE="${1:-./osm-data/indonesia-latest.osm.pbf}"
PG_HOST="${POSTGRES_HOST:-localhost}"
PG_PORT="${POSTGRES_PORT:-5432}"
PG_DB="${POSTGRES_DB:-nusaspasial}"
PG_USER="${POSTGRES_USER:-nusaspasial_app}"
CACHE_MB="${OSM2PGSQL_CACHE_MB:-4096}"
PROCS="${OSM2PGSQL_PROCS:-4}"

if [ ! -f "${PBF_FILE}" ]; then
  mkdir -p "$(dirname "${PBF_FILE}")"
  curl -L -o "${PBF_FILE}" "https://download.geofabrik.de/asia/indonesia-latest.osm.pbf"
fi

psql -h "${PG_HOST}" -p "${PG_PORT}" -U "${PG_USER}" -d "${PG_DB}" -c "CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS hstore; CREATE EXTENSION IF NOT EXISTS pg_trgm;"

osm2pgsql \
  --create --slim --drop --hstore --multi-geometry --merc \
  --cache "${CACHE_MB}" \
  --number-processes "${PROCS}" \
  --database "${PG_DB}" \
  --host "${PG_HOST}" \
  --port "${PG_PORT}" \
  --user "${PG_USER}" \
  --prefix "planet_osm" \
  "${PBF_FILE}"

psql -h "${PG_HOST}" -p "${PG_PORT}" -U "${PG_USER}" -d "${PG_DB}" -f ./deploy/postgis_tuning.sql
