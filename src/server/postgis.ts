import pg from 'pg';

const { Pool } = pg;

export type OsmTableName =
  | 'planet_osm_point'
  | 'planet_osm_line'
  | 'planet_osm_polygon'
  | 'planet_osm_roads';

const OSM_TABLES: OsmTableName[] = [
  'planet_osm_point',
  'planet_osm_line',
  'planet_osm_polygon',
  'planet_osm_roads',
];

interface TableSchemaInfo {
  exists: boolean;
  geomCol: 'geom' | 'way';
  srid: number;
  hasCategory: boolean;
  hasSubcategory: boolean;
  hasPlace: boolean;
  hasZOrder: boolean;
  hasRef: boolean;
  hasNatural: boolean;
  hasLanduse: boolean;
  hasBuilding: boolean;
  hasWater: boolean;
  hasLeisure: boolean;
  hasBoundary: boolean;
  hasHighway: boolean;
  hasRailway: boolean;
  hasWaterway: boolean;
  hasAdminLevel: boolean;
  estimatedRows: number;
}

export interface PostgisStatus {
  configured: boolean;
  connected: boolean;
  version: string | null;
  database: string | null;
  martinUrl: string | null;
  martinConnected: boolean;
  martinSources: string[];
  hasOsmTables: boolean;
  tables: Record<OsmTableName, { exists: boolean; geomCol: string; estimatedRows: number }>;
  totalEstimatedFeatures: number;
  error: string | null;
  checkedAt: string;
}

const PG_HOST = (process.env.POSTGRES_HOST || '').trim();
const PG_PORT = Number(process.env.POSTGRES_PORT || 5432);
const PG_DB = (process.env.POSTGRES_DB || 'nusaspasial').trim();
const PG_USER = (process.env.POSTGRES_USER || 'nusaspasial_app').trim();
const PG_PASSWORD = process.env.POSTGRES_PASSWORD || '';
const MARTIN_URL = (process.env.MARTIN_URL || '').trim().replace(/\/+$/, '');
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();

const useExplicitHost = Boolean(PG_HOST && PG_PASSWORD);
const isConfigured = Boolean(useExplicitHost || DATABASE_URL);

let pool: pg.Pool | null = null;
if (isConfigured) {
  // Prefer explicit POSTGRES_HOST/PASSWORD so Docker Compose overrides any localhost DATABASE_URL in .env
  pool = useExplicitHost
    ? new Pool({
        host: PG_HOST,
        port: PG_PORT,
        database: PG_DB,
        user: PG_USER,
        password: PG_PASSWORD,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 4_000,
      })
    : new Pool({
        connectionString: DATABASE_URL,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 4_000,
      });

  pool.on('error', (err) => {
    console.error('PostGIS pool error:', err.message);
  });
}

function emptyTableInfo(): TableSchemaInfo {
  return {
    exists: false,
    geomCol: 'geom',
    srid: 3857,
    hasCategory: false,
    hasSubcategory: false,
    hasPlace: false,
    hasZOrder: false,
    hasRef: false,
    hasNatural: false,
    hasLanduse: false,
    hasBuilding: false,
    hasWater: false,
    hasLeisure: false,
    hasBoundary: false,
    hasHighway: false,
    hasRailway: false,
    hasWaterway: false,
    hasAdminLevel: false,
    estimatedRows: 0,
  };
}

let cachedSchemas: Record<OsmTableName, TableSchemaInfo> = {
  planet_osm_point: emptyTableInfo(),
  planet_osm_line: emptyTableInfo(),
  planet_osm_polygon: emptyTableInfo(),
  planet_osm_roads: emptyTableInfo(),
};

let cachedStatus: PostgisStatus | null = null;
let lastStatusCheck = 0;

export function isOsmTableName(value: string): value is OsmTableName {
  return (OSM_TABLES as string[]).includes(value);
}

async function probeMartin(): Promise<{ connected: boolean; sources: string[] }> {
  if (!MARTIN_URL) return { connected: false, sources: [] };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const resp = await fetch(`${MARTIN_URL}/catalog`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return { connected: false, sources: [] };
    const data = (await resp.json()) as { tiles?: Record<string, unknown> };
    const sources = data && data.tiles && typeof data.tiles === 'object' ? Object.keys(data.tiles) : [];
    return { connected: true, sources };
  } catch {
    return { connected: false, sources: [] };
  }
}

export async function getPostgisStatus(forceRefresh = false): Promise<PostgisStatus> {
  const now = Date.now();
  if (!forceRefresh && cachedStatus && now - lastStatusCheck < 15_000) {
    return cachedStatus;
  }

  const tablesSummary: PostgisStatus['tables'] = {
    planet_osm_point: { exists: false, geomCol: 'geom', estimatedRows: 0 },
    planet_osm_line: { exists: false, geomCol: 'geom', estimatedRows: 0 },
    planet_osm_polygon: { exists: false, geomCol: 'geom', estimatedRows: 0 },
    planet_osm_roads: { exists: false, geomCol: 'geom', estimatedRows: 0 },
  };

  if (!pool) {
    cachedStatus = {
      configured: false,
      connected: false,
      version: null,
      database: null,
      martinUrl: MARTIN_URL || null,
      martinConnected: false,
      martinSources: [],
      hasOsmTables: false,
      tables: tablesSummary,
      totalEstimatedFeatures: 0,
      error: null,
      checkedAt: new Date().toISOString(),
    };
    lastStatusCheck = now;
    return cachedStatus;
  }

  const martinPromise = probeMartin();

  try {
    const verRes = await pool.query<{ version: string; db: string }>(
      'SELECT PostGIS_Lib_Version() AS version, current_database() AS db'
    );
    const version = verRes.rows[0]?.version || null;
    const database = verRes.rows[0]?.db || PG_DB;

    const colRes = await pool.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])`,
      [OSM_TABLES]
    );

    const colsByTable = new Map<string, Set<string>>();
    for (const row of colRes.rows) {
      let set = colsByTable.get(row.table_name);
      if (!set) {
        set = new Set();
        colsByTable.set(row.table_name, set);
      }
      set.add(row.column_name);
    }

    const rowEstRes = await pool.query<{ relname: string; est: string }>(
      `SELECT
         c.relname,
         GREATEST(COALESCE(c.reltuples::bigint, 0), COALESCE(s.n_live_tup, 0), 0)::text AS est
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
       WHERE n.nspname = 'public'
         AND c.relname = ANY($1::text[])`,
      [OSM_TABLES]
    );

    const estByTable = new Map<string, number>();
    for (const row of rowEstRes.rows) {
      estByTable.set(row.relname, Number(row.est || 0));
    }

    let totalEstimated = 0;
    let anyTableExists = false;

    for (const table of OSM_TABLES) {
      const cols = colsByTable.get(table);
      if (!cols || (!cols.has('geom') && !cols.has('way'))) {
        cachedSchemas[table] = emptyTableInfo();
        continue;
      }

      const geomCol: 'geom' | 'way' = cols.has('geom') ? 'geom' : 'way';
      const sridRes = await pool.query<{ srid: number }>(
        `SELECT COALESCE(Find_SRID('public', $1, $2), 3857) AS srid`,
        [table, geomCol]
      );
      const srid = Number(sridRes.rows[0]?.srid || 3857);
      let estimatedRows = estByTable.get(table) || 0;
      // If table was freshly imported without ANALYZE, verify it actually has rows quickly
      if (estimatedRows === 0) {
        const existsRow = await pool.query(`SELECT 1 FROM public.${table} LIMIT 1`);
        if (existsRow.rowCount && existsRow.rowCount > 0) {
          estimatedRows = 1;
        }
      }

      cachedSchemas[table] = {
        exists: true,
        geomCol,
        srid,
        hasCategory: cols.has('category'),
        hasSubcategory: cols.has('subcategory'),
        hasPlace: cols.has('place'),
        hasZOrder: cols.has('z_order'),
        hasRef: cols.has('ref'),
        hasNatural: cols.has('natural'),
        hasLanduse: cols.has('landuse'),
        hasBuilding: cols.has('building'),
        hasWater: cols.has('water'),
        hasLeisure: cols.has('leisure'),
        hasBoundary: cols.has('boundary'),
        hasHighway: cols.has('highway'),
        hasRailway: cols.has('railway'),
        hasWaterway: cols.has('waterway'),
        hasAdminLevel: cols.has('admin_level'),
        estimatedRows,
      };

      tablesSummary[table] = { exists: true, geomCol, estimatedRows };
      totalEstimated += estimatedRows;
      anyTableExists = true;
    }

    const martin = await martinPromise;

    cachedStatus = {
      configured: true,
      connected: true,
      version,
      database,
      martinUrl: MARTIN_URL || null,
      martinConnected: martin.connected,
      martinSources: martin.sources,
      hasOsmTables: anyTableExists,
      tables: tablesSummary,
      totalEstimatedFeatures: totalEstimated,
      error: null,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    const martin = await martinPromise;
    cachedStatus = {
      configured: true,
      connected: false,
      version: null,
      database: PG_DB,
      martinUrl: MARTIN_URL || null,
      martinConnected: martin.connected,
      martinSources: martin.sources,
      hasOsmTables: false,
      tables: tablesSummary,
      totalEstimatedFeatures: 0,
      error: err instanceof Error ? err.message : 'Gagal terhubung ke PostgreSQL/PostGIS.',
      checkedAt: new Date().toISOString(),
    };
  }

  lastStatusCheck = now;
  return cachedStatus;
}

export async function fetchVectorTile(
  source: OsmTableName,
  z: number,
  x: number,
  y: number
): Promise<{ buffer: Buffer | null; contentEncoding?: string; via: 'martin' | 'postgis' | 'none' }> {
  const status = await getPostgisStatus();

  // 1) Try Martin MVT tile server first if reachable and advertising this table
  if (MARTIN_URL && status.martinConnected && status.martinSources.includes(source)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(`${MARTIN_URL}/${source}/${z}/${x}/${y}`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.status === 204) {
        return { buffer: null, via: 'martin' };
      }
      if (resp.ok) {
        const arr = await resp.arrayBuffer();
        const encoding = resp.headers.get('content-encoding') || undefined;
        return {
          buffer: arr.byteLength > 0 ? Buffer.from(arr) : null,
          contentEncoding: encoding,
          via: 'martin',
        };
      }
    } catch {
      // fall through to direct PostGIS ST_AsMVT
    }
  }

  // 2) Fallback: Direct PostGIS ST_AsMVT right from planet_osm_*
  if (!pool || !status.connected) {
    return { buffer: null, via: 'none' };
  }

  const info = cachedSchemas[source];
  if (!info.exists) {
    return { buffer: null, via: 'none' };
  }

  const g = info.geomCol; // allowlisted 'geom' | 'way'
  const geom3857 = info.srid === 3857 ? g : `ST_Transform(${g}, 3857)`;
  const bboxExpr = info.srid === 3857 ? 'bbox' : `ST_Transform(bbox, ${info.srid})`;

  let sql = '';
  let params: number[] = [z, x, y];

  if (source === 'planet_osm_polygon') {
    const natExpr = info.hasNatural ? '"natural"' : 'NULL::text AS "natural"';
    const landExpr = info.hasLanduse ? 'landuse' : 'NULL::text AS landuse';
    const bldExpr = info.hasBuilding ? 'building' : 'NULL::text AS building';
    const watExpr = info.hasWater ? 'water' : 'NULL::text AS water';
    const leiExpr = info.hasLeisure ? 'leisure' : 'NULL::text AS leisure';
    const bndExpr = info.hasBoundary ? 'boundary' : 'NULL::text AS boundary';

    const zoomFilter =
      z < 10
        ? info.hasNatural || info.hasLanduse || info.hasWater || info.hasBoundary
          ? `AND (${[
              info.hasNatural ? `"natural" IN ('water', 'wood', 'forest', 'wetland')` : null,
              info.hasLanduse ? `landuse IN ('forest', 'residential', 'industrial', 'commercial', 'farmland', 'reservoir')` : null,
              info.hasWater ? 'water IS NOT NULL' : null,
              info.hasBoundary ? `boundary IN ('national_park', 'administrative')` : null,
            ]
              .filter(Boolean)
              .join(' OR ')})`
          : ''
        : z < 13 && info.hasBuilding
          ? 'AND building IS NULL'
          : '';

    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
      mvtgeom AS (
        SELECT
          osm_id,
          name,
          ${natExpr},
          ${landExpr},
          ${bldExpr},
          ${watExpr},
          ${leiExpr},
          ${bndExpr},
          ST_AsMVTGeom(${geom3857}, bounds.bbox, 4096, 128, true) AS geom
        FROM public.planet_osm_polygon, bounds
        WHERE ${g} && ${bboxExpr}
          ${zoomFilter}
        LIMIT 2500
      )
      SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_polygon', 4096, 'geom') AS tile
      FROM mvtgeom
      WHERE geom IS NOT NULL
    `;
  } else if (source === 'planet_osm_roads') {
    const refExpr = info.hasRef ? 'ref' : 'NULL::text AS ref';
    const hwExpr = info.hasHighway ? 'highway' : 'NULL::text AS highway';
    const rwExpr = info.hasRailway ? 'railway' : 'NULL::text AS railway';
    const bndExpr = info.hasBoundary ? 'boundary' : 'NULL::text AS boundary';
    const admExpr = info.hasAdminLevel ? 'admin_level' : 'NULL::int AS admin_level';

    const zoomFilter =
      z < 7 && info.hasHighway
        ? `AND (highway IN ('motorway', 'trunk', 'primary')${info.hasBoundary ? " OR boundary = 'administrative'" : ''})`
        : z < 9 && info.hasHighway
          ? `AND (highway IN ('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'secondary')${info.hasRailway ? " OR railway = 'rail'" : ''})`
          : '';

    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
      mvtgeom AS (
        SELECT
          osm_id,
          name,
          ${refExpr},
          ${hwExpr},
          ${rwExpr},
          ${bndExpr},
          ${admExpr},
          ST_AsMVTGeom(${geom3857}, bounds.bbox, 4096, 128, true) AS geom
        FROM public.planet_osm_roads, bounds
        WHERE ${g} && ${bboxExpr}
          ${zoomFilter}
        LIMIT 6000
      )
      SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_roads', 4096, 'geom') AS tile
      FROM mvtgeom
      WHERE geom IS NOT NULL
    `;
  } else if (source === 'planet_osm_line') {
    const hwExpr = info.hasHighway ? 'highway' : 'NULL::text AS highway';
    const rwExpr = info.hasRailway ? 'railway' : 'NULL::text AS railway';
    const wwExpr = info.hasWaterway ? 'waterway' : 'NULL::text AS waterway';
    const natExpr = info.hasNatural ? '"natural"' : 'NULL::text AS "natural"';

    const zoomFilter =
      z < 12
        ? `AND (${[
            info.hasNatural ? `"natural" = 'coastline'` : null,
            info.hasWaterway ? `waterway IN ('river', 'canal')` : null,
            info.hasRailway ? `railway = 'rail'` : null,
            info.hasHighway ? `highway IN ('motorway', 'trunk', 'primary', 'secondary', 'tertiary')` : null,
          ]
            .filter(Boolean)
            .join(' OR ') || 'TRUE'})`
        : '';

    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
      mvtgeom AS (
        SELECT
          osm_id,
          name,
          ${hwExpr},
          ${rwExpr},
          ${wwExpr},
          ${natExpr},
          ST_AsMVTGeom(${geom3857}, bounds.bbox, 4096, 128, true) AS geom
        FROM public.planet_osm_line, bounds
        WHERE ${g} && ${bboxExpr}
          ${zoomFilter}
        LIMIT 3500
      )
      SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_line', 4096, 'geom') AS tile
      FROM mvtgeom
      WHERE geom IS NOT NULL
    `;
  } else {
    // planet_osm_point
    const catExpr = info.hasCategory ? 'category' : 'NULL::text AS category';
    const subExpr = info.hasSubcategory ? 'subcategory' : 'NULL::text AS subcategory';
    const placeExpr = info.hasPlace ? 'place' : 'NULL::text AS place';

    const zoomFilter =
      z < 9 && info.hasPlace
        ? `AND place IN ('city', 'town', 'province', 'state', 'island')`
        : z < 11 && info.hasCategory
          ? `AND category IN ('wilayah', 'transportasi', 'kesehatan', 'pemerintahan', 'pendidikan')`
          : '';

    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
      mvtgeom AS (
        SELECT
          osm_id,
          name,
          ${catExpr},
          ${subExpr},
          ${placeExpr},
          ST_AsMVTGeom(${geom3857}, bounds.bbox, 4096, 64, true) AS geom
        FROM public.planet_osm_point, bounds
        WHERE ${g} && ${bboxExpr}
          AND name IS NOT NULL
          ${zoomFilter}
        LIMIT 2000
      )
      SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_point', 4096, 'geom') AS tile
      FROM mvtgeom
      WHERE geom IS NOT NULL
    `;
  }

  const res = await pool.query<{ tile: Buffer | null }>(sql, params);
  const tile = res.rows[0]?.tile;
  if (!tile || tile.length === 0) {
    return { buffer: null, via: 'postgis' };
  }
  return { buffer: tile, via: 'postgis' };
}

export async function searchPostgisPoints(
  q: string,
  category: string,
  limit: number
): Promise<Array<{
  type: 'Feature';
  id: string;
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: Record<string, unknown>;
}> | null> {
  const status = await getPostgisStatus();
  if (!pool || !status.connected || !cachedSchemas.planet_osm_point.exists) {
    return null;
  }

  const info = cachedSchemas.planet_osm_point;
  const g = info.geomCol;
  const geom4326 = info.srid === 4326 ? g : `ST_Transform(${g}, 4326)`;

  const conditions: string[] = ['name IS NOT NULL'];
  const values: unknown[] = [];

  if (q.trim().length > 0) {
    values.push(`%${q.trim()}%`);
    conditions.push(`name ILIKE $${values.length}`);
  }
  if (category && category !== 'semua' && info.hasCategory) {
    values.push(category);
    conditions.push(`category = $${values.length}`);
  }
  values.push(limit);

  const catCol = info.hasCategory ? 'category' : 'NULL::text AS category';
  const subCol = info.hasSubcategory ? 'subcategory' : 'NULL::text AS subcategory';
  const placeCol = info.hasPlace ? 'place' : 'NULL::text AS place';

  const sql = `
    SELECT
      osm_id::text AS id,
      name,
      ${catCol},
      ${subCol},
      ${placeCol},
      ST_X(${geom4326}) AS lng,
      ST_Y(${geom4326}) AS lat
    FROM public.planet_osm_point
    WHERE ${conditions.join(' AND ')}
    ORDER BY length(name) ASC
    LIMIT $${values.length}
  `;

  const res = await pool.query<{
    id: string;
    name: string;
    category: string | null;
    subcategory: string | null;
    place: string | null;
    lng: number;
    lat: number;
  }>(sql, values);

  return res.rows.map((r) => ({
    type: 'Feature',
    id: `osm-${r.id}`,
    geometry: { type: 'Point', coordinates: [Number(r.lng), Number(r.lat)] },
    properties: {
      id: `osm-${r.id}`,
      osm_id: r.id,
      name: r.name,
      category: r.category || r.place || 'umum',
      subcategory: r.subcategory || '',
      city: r.place || 'Indonesia (PostGIS)',
      province: 'OSM PostGIS',
      source: 'postgis',
    },
  }));
}

export async function queryPostgisPointsInBuffer(
  lng: number,
  lat: number,
  radiusKm: number,
  category?: string
): Promise<Array<{
  id: string;
  name: string;
  category: string;
  city: string;
  distanceKm: number;
}> | null> {
  const status = await getPostgisStatus();
  if (!pool || !status.connected || !cachedSchemas.planet_osm_point.exists) {
    return null;
  }

  const info = cachedSchemas.planet_osm_point;
  const g = info.geomCol;
  const geom4326 = info.srid === 4326 ? g : `ST_Transform(${g}, 4326)`;
  const radiusMeters = radiusKm * 1000;
  // Approximate mercator expansion factor for fast GiST bbox pre-filter
  const expandDist = info.srid === 3857 ? radiusMeters * 1.15 : radiusKm / 100;

  const values: unknown[] = [lng, lat, radiusMeters, expandDist];
  let catFilter = '';
  if (category && category !== 'semua' && info.hasCategory) {
    values.push(category);
    catFilter = `AND category = $${values.length}`;
  }

  const catCol = info.hasCategory ? 'category' : 'NULL::text AS category';
  const placeCol = info.hasPlace ? 'place' : 'NULL::text AS place';
  const refPointExpr =
    info.srid === 3857
      ? 'ST_Transform(ST_SetSRID(ST_MakePoint($1, $2), 4326), 3857)'
      : 'ST_SetSRID(ST_MakePoint($1, $2), 4326)';

  const sql = `
    SELECT
      osm_id::text AS id,
      name,
      ${catCol},
      ${placeCol},
      ROUND((ST_Distance(${geom4326}::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) / 1000.0)::numeric, 2) AS distance_km
    FROM public.planet_osm_point
    WHERE name IS NOT NULL
      AND ${g} && ST_Expand(${refPointExpr}, $4)
      AND ST_DWithin(${geom4326}::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
      ${catFilter}
    ORDER BY distance_km ASC
    LIMIT 60
  `;

  const res = await pool.query<{
    id: string;
    name: string;
    category: string | null;
    place: string | null;
    distance_km: string;
  }>(sql, values);

  return res.rows.map((r) => ({
    id: `osm-${r.id}`,
    name: r.name,
    category: r.category || r.place || 'umum',
    city: r.place || 'PostGIS OSM',
    distanceKm: Number(r.distance_km),
  }));
}
