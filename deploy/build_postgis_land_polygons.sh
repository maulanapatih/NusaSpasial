#!/usr/bin/env bash
set -euo pipefail

# Membangun tabel poligon daratan/garis pantai presisi tinggi di PostGIS untuk NusaSpasial.
# Mode 1 (default): Unduh OSMData land-polygons-split-3857 lalu potong ke bbox Indonesia & sekitar (termasuk Kalimantan & Papua).
# Mode 2 (--from-osm): Offline murni, polygonize garis pantai yang sudah ada di public.planet_osm_line (tanpa unduh).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ROOT_DIR}/.env"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

PGHOST="${POSTGRES_HOST_LOCAL:-localhost}"
if [[ "${POSTGRES_HOST:-}" != "" && "${POSTGRES_HOST}" != "postgres" ]]; then
  PGHOST="${POSTGRES_HOST}"
fi
PGPORT="${POSTGRES_PORT:-5432}"
PGDATABASE="${POSTGRES_DB:-nusaspasial}"
PGUSER="${POSTGRES_USER:-nusaspasial_app}"
export PGPASSWORD="${POSTGRES_PASSWORD:-}"

if [[ -z "${PGPASSWORD}" ]]; then
  read -r -s -p "Password untuk user ${PGUSER}: " PGPASSWORD
  echo ""
  export PGPASSWORD
fi

MODE="${1:-osmdata}"

if [[ "${MODE}" == "--from-osm" ]]; then
  echo "[1/2] Membentuk public.planet_osm_land_polygon dari planet_osm_line (ST_Polygonize)..."
  psql -h "${PGHOST}" -p "${PGPORT}" -U "${PGUSER}" -d "${PGDATABASE}" -v ON_ERROR_STOP=1 <<'SQL'
DROP TABLE IF EXISTS public.planet_osm_land_polygon;

CREATE TABLE public.planet_osm_land_polygon AS
WITH coast AS (
  SELECT CASE
    WHEN ST_SRID(geom) = 3857 THEN geom
    ELSE ST_Transform(geom, 3857)
  END AS g
  FROM public.planet_osm_line
  WHERE "natural" = 'coastline'
),
merged AS (
  SELECT (ST_Dump(ST_Polygonize(ST_UnaryUnion(ST_Collect(g))))).geom AS geom
  FROM coast
)
SELECT
  row_number() OVER () AS gid,
  ST_MakeValid(geom)::geometry(Polygon, 3857) AS geom
FROM merged
WHERE ST_Area(geom) > 500;

CREATE INDEX idx_planet_osm_land_polygon_geom
  ON public.planet_osm_land_polygon USING GIST (geom);

ANALYZE public.planet_osm_land_polygon;
SQL
  echo "[2/2] Selesai! Tabel public.planet_osm_land_polygon siap dipakai otomatis oleh NusaSpasial."
  exit 0
fi

# Mode default: OSMData land-polygons-split-3857 (presisi penuh, mencakup perbatasan darat Kalimantan & Papua)
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

URL="https://osmdata.openstreetmap.de/download/land-polygons-split-3857.zip"
ZIP_FILE="${TMP_DIR}/land-polygons-split-3857.zip"

echo "[1/4] Mengunduh OSMData land-polygons-split-3857..."
if command -v curl >/dev/null 2>&1; then
  curl -fL "${URL}" -o "${ZIP_FILE}"
elif command -v wget >/dev/null 2>&1; then
  wget -O "${ZIP_FILE}" "${URL}"
else
  echo "ERROR: curl atau wget diperlukan. Atau jalankan: $0 --from-osm" >&2
  exit 1
fi

echo "[2/4] Mengekstrak shapefile..."
unzip -q "${ZIP_FILE}" -d "${TMP_DIR}"
SHP_FILE="${TMP_DIR}/land-polygons-split-3857/land_polygons.shp"

if ! command -v shp2pgsql >/dev/null 2>&1; then
  echo "ERROR: shp2pgsql tidak ditemukan (install paket postgis). Atau jalankan: $0 --from-osm" >&2
  exit 1
fi

echo "[3/4] Mengimpor ke public.land_polygons_raw (EPSG:3857)..."
shp2pgsql -I -s 3857 -d "${SHP_FILE}" public.land_polygons_raw \
  | psql -h "${PGHOST}" -p "${PGPORT}" -U "${PGUSER}" -d "${PGDATABASE}" -q -v ON_ERROR_STOP=1

echo "[4/4] Memotong ke wilayah Asia Tenggara / Indonesia & membuat indeks GiST..."
psql -h "${PGHOST}" -p "${PGPORT}" -U "${PGUSER}" -d "${PGDATABASE}" -v ON_ERROR_STOP=1 <<'SQL'
DROP TABLE IF EXISTS public.land_polygons;

CREATE TABLE public.land_polygons AS
WITH bbox AS (
  SELECT ST_Transform(ST_MakeEnvelope(90, -16, 148, 12, 4326), 3857) AS env
)
SELECT
  row_number() OVER () AS gid,
  ST_Multi(ST_MakeValid(ST_Intersection(r.geom, bbox.env)))::geometry(MultiPolygon, 3857) AS geom
FROM public.land_polygons_raw r, bbox
WHERE r.geom && bbox.env;

DROP TABLE IF EXISTS public.land_polygons_raw;

CREATE INDEX idx_land_polygons_geom
  ON public.land_polygons USING GIST (geom);

ANALYZE public.land_polygons;
SQL

echo "Selesai! NusaSpasial akan otomatis mendeteksi dan memakai public.land_polygons."
