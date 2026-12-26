export interface DeployFile {
  id: string;
  filename: string;
  title: string;
  description: string;
  language: string;
  content: string;
}

export const DEPLOY_FILES: DeployFile[] = [
  {
    id: 'docker-compose',
    filename: 'docker-compose.yml',
    title: 'Stack Docker Compose (PostGIS + Redis + NusaSpasial)',
    description: 'Orkestrasi produksi lengkap PostgreSQL 16 + PostGIS 3.4, Redis 7, Martin MVT tile server, dan aplikasi NusaSpasial.',
    language: 'yaml',
    content: `services:
  postgres:
    image: postgis/postgis:16-3.4
    container_name: nusaspasial-postgis
    restart: unless-stopped
    environment:
      POSTGRES_DB: \${POSTGRES_DB:-nusaspasial}
      POSTGRES_USER: \${POSTGRES_USER:-nusaspasial_app}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
      PGDATA: /var/lib/postgresql/data/pgdata
    command:
      - "postgres"
      - "-c"
      - "shared_buffers=2GB"
      - "-c"
      - "effective_cache_size=6GB"
      - "-c"
      - "maintenance_work_mem=512MB"
      - "-c"
      - "work_mem=32MB"
      - "-c"
      - "max_worker_processes=8"
      - "-c"
      - "max_parallel_workers_per_gather=4"
      - "-c"
      - "random_page_cost=1.1"
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./deploy/postgis_tuning.sql:/docker-entrypoint-initdb.d/01_init.sql:ro
      - ./osm-data:/data/osm:ro
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-nusaspasial_app} -d \${POSTGRES_DB:-nusaspasial}"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: nusaspasial-redis
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes", "--maxmemory", "1gb", "--maxmemory-policy", "allkeys-lru"]
    volumes:
      - redisdata:/data
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  tiles:
    image: ghcr.io/maplibre/martin:v0.14.2
    container_name: nusaspasial-tiles
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      DATABASE_URL: postgres://\${POSTGRES_USER:-nusaspasial_app}:\${POSTGRES_PASSWORD}@postgres:5432/\${POSTGRES_DB:-nusaspasial}
    ports:
      - "3001:3000"

  app:
    build:
      context: ..
      dockerfile: Dockerfile
    container_name: nusaspasial-app
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    env_file:
      - ../.env
    environment:
      NODE_ENV: "production"
      PORT: "3000"
      REDIS_URL: "redis://redis:6379"
      POSTGRES_HOST: "postgres"
      POSTGRES_PORT: "5432"
      MARTIN_URL: "http://tiles:3000"
    ports:
      - "3000:3000"

volumes:
  pgdata:
  redisdata:
`,
  },
  {
    id: 'env-prod',
    filename: '.env.production.example',
    title: 'Template Environment Produksi',
    description: 'Variabel lingkungan lengkap untuk database PostGIS, Redis cache, JWT secret, Webhook HMAC, dan CORS.',
    language: 'bash',
    content: `# Database PostgreSQL / PostGIS
POSTGRES_DB=nusaspasial
POSTGRES_USER=nusaspasial_app
POSTGRES_PASSWORD=ganti_dengan_sandi_kuat_32_karakter
POSTGRES_HOST=postgres
POSTGRES_PORT=5432

# Redis Cache
REDIS_URL=redis://redis:6379
CACHE_TTL_SECONDS=120

# Keamanan API & Webhook
JWT_SECRET=ganti_dengan_openssl_rand_hex_32
WEBHOOK_SECRET_PEPPER=ganti_dengan_openssl_rand_hex_32
RATE_LIMIT_DEFAULT_PER_MIN=120

# URL Aplikasi & CORS
APP_URL=https://gis.domainanda.id
CORS_ALLOWED_ORIGINS=https://gis.domainanda.id,https://app.domainanda.id

# Konfigurasi Impor OSM
OSM_PBF_FILE=/data/osm/indonesia-latest.osm.pbf
OSM2PGSQL_CACHE_MB=4096
OSM2PGSQL_PROCS=4
`,
  },
  {
    id: 'osm2pgsql-script',
    filename: 'import_indonesia_osm.sh',
    title: 'Skrip Impor indonesia.osm.pbf (osm2pgsql)',
    description: 'Mengimpor file Geofabrik indonesia-latest.osm.pbf ke PostGIS menggunakan flex output + indeks spasial GiST.',
    language: 'bash',
    content: `#!/usr/bin/env bash
set -euo pipefail

# Muat variabel lingkungan dari .env jika tersedia
CALLER_PG_HOST="\${POSTGRES_HOST:-}"
if [ -f ".env" ]; then
  set -a
  source ".env"
  set +a
fi

# Konfigurasi default
PBF_FILE="\${1:-./osm-data/indonesia-latest.osm.pbf}"
if [ -n "\${CALLER_PG_HOST}" ]; then
  PG_HOST="\${CALLER_PG_HOST}"
elif [ "\${POSTGRES_HOST:-}" = "postgres" ] || [ -z "\${POSTGRES_HOST:-}" ]; then
  PG_HOST="localhost"
else
  PG_HOST="\${POSTGRES_HOST}"
fi
PG_PORT="\${POSTGRES_PORT:-5432}"
PG_DB="\${POSTGRES_DB:-nusaspasial}"
PG_USER="\${POSTGRES_USER:-nusaspasial_app}"
CACHE_MB="\${OSM2PGSQL_CACHE_MB:-4096}"
PROCS="\${OSM2PGSQL_PROCS:-4}"

if [ -z "\${PGPASSWORD:-}" ]; then
  if [ -n "\${POSTGRES_PASSWORD:-}" ]; then
    export PGPASSWORD="\${POSTGRES_PASSWORD}"
  else
    read -r -s -p "Kata sandi PostgreSQL untuk \${PG_USER}: " INPUT_PGPASS
    echo ""
    export PGPASSWORD="\${INPUT_PGPASS}"
    unset INPUT_PGPASS
  fi
fi

echo "==> Memeriksa file PBF: \${PBF_FILE}"
if [ ! -f "\${PBF_FILE}" ]; then
  echo "File belum ditemukan. Mengunduh dari Geofabrik..."
  mkdir -p "$(dirname "\${PBF_FILE}")"
  curl -L -o "\${PBF_FILE}" \\
    "https://download.geofabrik.de/asia/indonesia-latest.osm.pbf"
fi

STYLE_FILE="\${OSM2PGSQL_STYLE:-./deploy/nusaspasial_flex.lua}"
if [ ! -f "\${STYLE_FILE}" ]; then
  echo "ERROR: File gaya flex tidak ditemukan di \${STYLE_FILE}" >&2
  exit 1
fi

echo "==> Memastikan ekstensi PostGIS & pg_trgm aktif..."
psql -h "\${PG_HOST}" -p "\${PG_PORT}" -U "\${PG_USER}" -d "\${PG_DB}" <<'SQL'
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgrouting;
SQL

echo "==> Menjalankan osm2pgsql mode flex (EPSG:3857 + JSONB)..."
osm2pgsql \\
  --create \\
  --slim \\
  --drop \\
  --output=flex \\
  --style="\${STYLE_FILE}" \\
  --cache "\${CACHE_MB}" \\
  --number-processes "\${PROCS}" \\
  --database "\${PG_DB}" \\
  --host "\${PG_HOST}" \\
  --port "\${PG_PORT}" \\
  --user "\${PG_USER}" \\
  "\${PBF_FILE}"

echo "==> Menerapkan indeks spasial GiST & optimasi ANALYZE..."
psql -h "\${PG_HOST}" -p "\${PG_PORT}" -U "\${PG_USER}" -d "\${PG_DB}" -f ./deploy/postgis_tuning.sql

echo "==> Impor selesai. Data siap disajikan melalui Martin MVT & API NusaSpasial."
`,
  },
  {
    id: 'osm2pgsql-flex-lua',
    filename: 'nusaspasial_flex.lua',
    title: 'Konfigurasi Flex Lua (osm2pgsql 2.x)',
    description: 'Pemetaan modern node/way/relation OSM Indonesia ke tabel bertipe PostGIS (EPSG:3857 + JSONB + indeks GiST/GIN).',
    language: 'lua',
    content: `-- Gaya output Flex osm2pgsql 2.x untuk NusaSpasial (Indonesia)
-- Simpan sebagai ./deploy/nusaspasial_flex.lua

local tables = {}
local clean_tags = osm2pgsql.make_clean_tags_func({
    'created_by', 'odbl', 'odbl:note', 'source', 'source:date',
    'source:geometry', 'source:name', 'fixme', 'FIXME', 'note', 'note:id',
})

local function has_area_tags(tags)
    return tags.area == 'yes' or tags.building ~= nil or tags.landuse ~= nil
        or tags.natural ~= nil or tags.water ~= nil or tags.waterway == 'riverbank'
        or tags.leisure ~= nil or tags.amenity ~= nil or tags.tourism ~= nil
        or tags.boundary == 'administrative' or tags.boundary == 'national_park'
        or tags.place == 'island' or tags.place == 'islet'
end

local major_highways = {
    motorway = true, motorway_link = true, trunk = true, trunk_link = true,
    primary = true, primary_link = true, secondary = true, secondary_link = true,
    tertiary = true,
}

tables.points = osm2pgsql.define_table({
    name = 'planet_osm_point',
    ids = { type = 'node', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'category', type = 'text' },
        { column = 'subcategory', type = 'text' },
        { column = 'place', type = 'text' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'point', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'category', method = 'btree' },
        { column = 'tags', method = 'gin' },
    },
})

tables.lines = osm2pgsql.define_table({
    name = 'planet_osm_line',
    ids = { type = 'way', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'highway', type = 'text' },
        { column = 'railway', type = 'text' },
        { column = 'waterway', type = 'text' },
        { column = 'natural', type = 'text' },
        { column = 'boundary', type = 'text' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'linestring', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'highway', method = 'btree' },
        { column = 'waterway', method = 'btree' },
        { column = 'tags', method = 'gin' },
    },
})

tables.roads = osm2pgsql.define_table({
    name = 'planet_osm_roads',
    ids = { type = 'way', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'ref', type = 'text' },
        { column = 'highway', type = 'text' },
        { column = 'railway', type = 'text' },
        { column = 'boundary', type = 'text' },
        { column = 'admin_level', type = 'int4' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'linestring', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'highway', method = 'btree' },
    },
})

tables.polygons = osm2pgsql.define_table({
    name = 'planet_osm_polygon',
    ids = { type = 'area', id_column = 'osm_id' },
    columns = {
        { column = 'name', type = 'text' },
        { column = 'natural', type = 'text' },
        { column = 'landuse', type = 'text' },
        { column = 'building', type = 'text' },
        { column = 'water', type = 'text' },
        { column = 'leisure', type = 'text' },
        { column = 'boundary', type = 'text' },
        { column = 'admin_level', type = 'int4' },
        { column = 'way_area', type = 'real' },
        { column = 'tags', type = 'jsonb' },
        { column = 'geom', type = 'multipolygon', projection = 3857, not_null = true },
    },
    indexes = {
        { column = 'geom', method = 'gist' },
        { column = 'landuse', method = 'btree' },
        { column = 'natural', method = 'btree' },
        { column = 'boundary', method = 'btree' },
        { column = 'tags', method = 'gin' },
    },
})

function osm2pgsql.process_node(object)
    local tags = object.tags
    if clean_tags(tags) then return end
    if not (tags.amenity or tags.shop or tags.healthcare or tags.aeroway or tags.railway or tags.power or tags.place or tags.tourism or tags.name) then return end
    tables.points:insert({
        name = tags.name or tags['name:id'],
        category = tags.amenity or tags.shop or tags.aeroway or tags.railway or tags.power or tags.place or tags.tourism,
        subcategory = tags.healthcare or tags.office or tags.industrial,
        place = tags.place,
        tags = tags,
        geom = object:as_point(),
    })
end

function osm2pgsql.process_way(object)
    local tags = object.tags
    if clean_tags(tags) then return end
    local area_feature = object.is_closed and has_area_tags(tags)
    if tags.highway or tags.railway or tags.waterway or tags.natural == 'coastline' or (tags.boundary and not area_feature) then
        local geom = object:as_linestring()
        tables.lines:insert({ name = tags.name or tags['name:id'], highway = tags.highway, railway = tags.railway, waterway = tags.waterway, natural = tags.natural, boundary = tags.boundary, tags = tags, geom = geom })
        if major_highways[tags.highway] or tags.railway == 'rail' or tags.boundary == 'administrative' then
            tables.roads:insert({ name = tags.name or tags['name:id'], ref = tags.ref, highway = tags.highway, railway = tags.railway, boundary = tags.boundary, admin_level = tonumber(tags.admin_level), tags = tags, geom = geom })
        end
    end
    if area_feature and tags.area ~= 'no' then
        local raw_geom = object:as_polygon()
        if raw_geom then
            local geom = raw_geom:transform(3857)
            tables.polygons:insert({ name = tags.name or tags['name:id'], natural = tags.natural, landuse = tags.landuse, building = tags.building, water = tags.water, leisure = tags.leisure, boundary = tags.boundary, admin_level = tonumber(tags.admin_level), way_area = geom:area(), tags = tags, geom = geom })
        end
    end
end

function osm2pgsql.process_relation(object)
    local tags = object.tags
    if clean_tags(tags) then return end
    if tags.type == 'multipolygon' or tags.type == 'boundary' then
        local raw_geom = object:as_multipolygon()
        if raw_geom then
            local geom = raw_geom:transform(3857)
            tables.polygons:insert({ name = tags.name or tags['name:id'], natural = tags.natural, landuse = tags.landuse, building = tags.building, water = tags.water, leisure = tags.leisure, boundary = tags.boundary, admin_level = tonumber(tags.admin_level), way_area = geom:area(), tags = tags, geom = geom })
        end
    end
end
`,
  },
  {
    id: 'postgis-sql',
    filename: 'postgis_tuning.sql',
    title: 'Optimasi Indeks GiST & Fungsi Vector Tile ST_AsMVT',
    description: 'Skema PostgreSQL/PostGIS, indeks spasial GiST/SP-GiST/GIN, pencarian cepat pg_trgm, serta fungsi MVT native.',
    language: 'sql',
    content: `-- Ekstensi inti geospasial
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Tabel fitur vektor terpadu (opsi non-osm2pgsql)
CREATE TABLE IF NOT EXISTS spatial_features (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  layer_id TEXT NOT NULL,
  city TEXT NOT NULL,
  province TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  geom GEOMETRY(Geometry, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indeks spasial GiST untuk query bbox / ST_DWithin / ST_Intersects
CREATE INDEX IF NOT EXISTS idx_spatial_features_geom_gist
  ON spatial_features USING GIST (geom);

CREATE INDEX IF NOT EXISTS idx_spatial_features_layer_cat
  ON spatial_features (layer_id, category);

CREATE INDEX IF NOT EXISTS idx_spatial_features_name_trgm
  ON spatial_features USING GIN (name gin_trgm_ops);

-- Optimasi tabel hasil osm2pgsql (bila tersedia)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'planet_osm_roads') THEN
    CREATE INDEX IF NOT EXISTS idx_osm_roads_way_gist ON planet_osm_roads USING GIST (way);
    CREATE INDEX IF NOT EXISTS idx_osm_roads_highway ON planet_osm_roads (highway);
    CLUSTER planet_osm_roads USING idx_osm_roads_way_gist;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'planet_osm_point') THEN
    CREATE INDEX IF NOT EXISTS idx_osm_point_way_gist ON planet_osm_point USING GIST (way);
    CREATE INDEX IF NOT EXISTS idx_osm_point_name_trgm ON planet_osm_point USING GIN (name gin_trgm_ops);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'planet_osm_polygon') THEN
    CREATE INDEX IF NOT EXISTS idx_osm_poly_way_gist ON planet_osm_polygon USING GIST (way);
    CREATE INDEX IF NOT EXISTS idx_osm_poly_admin ON planet_osm_polygon (boundary, admin_level);
  END IF;
END $$;

-- Fungsi Mapbox Vector Tile (MVT) native untuk MapLibre GL JS & Martin
CREATE OR REPLACE FUNCTION get_nusaspasial_mvt(z integer, x integer, y integer)
RETURNS bytea AS $$
DECLARE
  bbox geometry := ST_TileEnvelope(z, x, y);
  mvt bytea;
BEGIN
  SELECT INTO mvt ST_AsMVT(tile, 'spatial_features', 4096, 'geom')
  FROM (
    SELECT
      id,
      name,
      category,
      layer_id,
      city,
      province,
      ST_AsMVTGeom(
        ST_Transform(geom, 3857),
        bbox,
        4096,
        256,
        true
      ) AS geom
    FROM spatial_features
    WHERE ST_Transform(geom, 3857) && bbox
  ) AS tile
  WHERE tile.geom IS NOT NULL;

  RETURN COALESCE(mvt, ''::bytea);
END;
$$ LANGUAGE plpgsql STABLE PARALLEL SAFE;

-- Perbarui statistik planner
VACUUM ANALYZE spatial_features;
`,
  },
  {
    id: 'deployment-guide',
    filename: 'DEPLOYMENT_ID.md',
    title: 'Panduan Deployment Lengkap (Bahasa Indonesia)',
    description: 'Langkah demi langkah menjalankan stack PostGIS, Redis, osm2pgsql, TLS reverse proxy, dan pemantauan produksi.',
    language: 'markdown',
    content: `# Panduan Deployment NusaSpasial (Self-Hosted)

## 1. Persyaratan Server
- **CPU**: Minimum 4 vCPU (direkomendasikan 8 vCPU untuk impor \`indonesia-latest.osm.pbf\`).
- **RAM**: Minimum 8 GB (16 GB disarankan agar cache \`osm2pgsql\` dan \`shared_buffers\` optimal).
- **Penyimpanan**: Minimum 80 GB NVMe SSD.
- **Perangkat Lunak**: Docker Engine 24+, Docker Compose v2, \`curl\`, dan \`psql\`.

## 2. Siapkan Variabel Lingkungan
\`\`\`bash
cp .env.production.example .env
# Edit sandi database, JWT_SECRET, dan WEBHOOK_SECRET_PEPPER
openssl rand -hex 32
\`\`\`

## 3. Jalankan PostgreSQL/PostGIS & Redis
\`\`\`bash
docker compose -f deploy/docker-compose.yml --env-file .env up -d postgres redis
docker compose -f deploy/docker-compose.yml --env-file .env ps
\`\`\`

## 4. Impor Data Peta Indonesia (\`indonesia.osm.pbf\`)
\`\`\`bash
chmod +x ./deploy/import_indonesia_osm.sh
./deploy/import_indonesia_osm.sh ./osm-data/indonesia-latest.osm.pbf
\`\`\`
Untuk pengujian cepat wilayah Pulau Jawa saja, gunakan ekstrak regional \`java-latest.osm.pbf\`.

## 5. Jalankan Tile Server & Aplikasi NusaSpasial
\`\`\`bash
docker compose -f deploy/docker-compose.yml --env-file .env up -d --build tiles app
\`\`\`
- Aplikasi Web & API: \`http://localhost:3000\`
- Endpoint Tile Vektor MVT (Martin): \`http://localhost:3001\`
- WebSocket Real-time: \`ws://localhost:3000/ws\`

## 6. Rekomendasi Keamanan Produksi
- Letakkan aplikasi di belakang reverse proxy Nginx/Caddy dengan HTTPS (TLS 1.3).
- Batasi port \`5432\` (PostgreSQL) dan \`6379\` (Redis) hanya di jaringan internal Docker.
- Aktifkan backup harian \`pg_dump -Fc\` dan uji pemulihan berkala.
- Pantau rasio cache HIT Redis dan peringatan error dari dasbor Analitik NusaSpasial.
`,
  },
];
