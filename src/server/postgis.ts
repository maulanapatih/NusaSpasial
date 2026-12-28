import pg from 'pg';

const { Pool } = pg;

export type OsmTableName =
  | 'planet_osm_point'
  | 'planet_osm_line'
  | 'planet_osm_polygon'
  | 'planet_osm_roads'
  | 'land_polygons';

const OSM_TABLES: Exclude<OsmTableName, 'land_polygons'>[] = [
  'planet_osm_point',
  'planet_osm_line',
  'planet_osm_polygon',
  'planet_osm_roads',
];

const LAND_POLYGON_CANDIDATES = [
  'land_polygons',
  'planet_osm_land_polygon',
  'indonesia_land_polygon',
] as const;

type LandPolygonTableName = (typeof LAND_POLYGON_CANDIDATES)[number];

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
  hasWayArea: boolean;
  estimatedRows: number;
}

export type TileBackendMode = 'postgis' | 'martin' | 'auto';

export interface PostgisStatus {
  configured: boolean;
  connected: boolean;
  version: string | null;
  database: string | null;
  tileBackend: TileBackendMode;
  martinUrl: string | null;
  martinConnected: boolean;
  martinSources: string[];
  hasOsmTables: boolean;
  hasLandPolygons: boolean;
  landPolygonTable: string | null;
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
const RAW_MARTIN_URL = (process.env.MARTIN_URL || '').trim().replace(/\/+$/, '');
const MARTIN_URL = RAW_MARTIN_URL
  ? /^https?:\/\//i.test(RAW_MARTIN_URL)
    ? RAW_MARTIN_URL
    : `http://${RAW_MARTIN_URL}`
  : '';
const RAW_TILE_BACKEND = (process.env.TILE_BACKEND || 'martin').trim().toLowerCase();
const TILE_BACKEND: TileBackendMode =
  RAW_TILE_BACKEND === 'postgis' || RAW_TILE_BACKEND === 'auto' ? RAW_TILE_BACKEND : 'martin';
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
        max: 16,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 4_000,
        statement_timeout: 15_000,
      })
    : new Pool({
        connectionString: DATABASE_URL,
        max: 16,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 4_000,
        statement_timeout: 15_000,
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
    hasWayArea: false,
    estimatedRows: 0,
  };
}

let cachedSchemas: Record<OsmTableName, TableSchemaInfo> = {
  planet_osm_point: emptyTableInfo(),
  planet_osm_line: emptyTableInfo(),
  planet_osm_polygon: emptyTableInfo(),
  planet_osm_roads: emptyTableInfo(),
  land_polygons: emptyTableInfo(),
};
let detectedLandPolyTable: LandPolygonTableName | null = null;

let cachedStatus: PostgisStatus | null = null;
let lastStatusCheck = 0;

export function isOsmTableName(value: string): value is OsmTableName {
  return value === 'land_polygons' || (OSM_TABLES as string[]).includes(value);
}

async function probeMartin(): Promise<{ connected: boolean; sources: string[] }> {
  if (TILE_BACKEND === 'postgis' || !MARTIN_URL) return { connected: false, sources: [] };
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
    land_polygons: { exists: false, geomCol: 'geom', estimatedRows: 0 },
  };

  if (!pool) {
    cachedStatus = {
      configured: false,
      connected: false,
      version: null,
      database: null,
      tileBackend: TILE_BACKEND,
      martinUrl: TILE_BACKEND === 'postgis' ? null : MARTIN_URL || null,
      martinConnected: false,
      martinSources: [],
      hasOsmTables: false,
      hasLandPolygons: false,
      landPolygonTable: null,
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

    const allLookupTables = [...OSM_TABLES, ...LAND_POLYGON_CANDIDATES];
    const colRes = await pool.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])`,
      [allLookupTables]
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
      [allLookupTables]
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
        hasWayArea: cols.has('way_area'),
        estimatedRows,
      };

      tablesSummary[table] = { exists: true, geomCol, estimatedRows };
      totalEstimated += estimatedRows;
      anyTableExists = true;
    }

    // Detect optional precision PostGIS land polygon table (land_polygons / planet_osm_land_polygon / indonesia_land_polygon)
    detectedLandPolyTable = null;
    cachedSchemas.land_polygons = emptyTableInfo();
    for (const candidate of LAND_POLYGON_CANDIDATES) {
      const cols = colsByTable.get(candidate);
      if (!cols || (!cols.has('geom') && !cols.has('way'))) continue;
      const geomCol: 'geom' | 'way' = cols.has('geom') ? 'geom' : 'way';
      const sridRes = await pool.query<{ srid: number }>(
        `SELECT COALESCE(Find_SRID('public', $1, $2), 3857) AS srid`,
        [candidate, geomCol]
      );
      const srid = Number(sridRes.rows[0]?.srid || 3857);
      let estimatedRows = estByTable.get(candidate) || 0;
      if (estimatedRows === 0) {
        const existsRow = await pool.query(`SELECT 1 FROM public.${candidate} LIMIT 1`);
        if (existsRow.rowCount && existsRow.rowCount > 0) {
          estimatedRows = 1;
        }
      }
      if (estimatedRows > 0) {
        detectedLandPolyTable = candidate;
        cachedSchemas.land_polygons = {
          ...emptyTableInfo(),
          exists: true,
          geomCol,
          srid,
          estimatedRows,
        };
        tablesSummary.land_polygons = { exists: true, geomCol, estimatedRows };
        break;
      }
    }

    const martin = await martinPromise;

    cachedStatus = {
      configured: true,
      connected: true,
      version,
      database,
      tileBackend: TILE_BACKEND,
      martinUrl: TILE_BACKEND === 'postgis' ? null : MARTIN_URL || null,
      martinConnected: martin.connected,
      martinSources: martin.sources,
      hasOsmTables: anyTableExists,
      hasLandPolygons: Boolean(detectedLandPolyTable),
      landPolygonTable: detectedLandPolyTable,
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
      tileBackend: TILE_BACKEND,
      martinUrl: TILE_BACKEND === 'postgis' ? null : MARTIN_URL || null,
      martinConnected: martin.connected,
      martinSources: martin.sources,
      hasOsmTables: false,
      hasLandPolygons: false,
      landPolygonTable: null,
      tables: tablesSummary,
      totalEstimatedFeatures: 0,
      error: err instanceof Error ? err.message : 'Gagal terhubung ke PostgreSQL/PostGIS.',
      checkedAt: new Date().toISOString(),
    };
  }

  lastStatusCheck = now;
  return cachedStatus;
}

const TILE_CACHE_MAX = 500;
const TILE_CACHE_TTL_MS = 5 * 60 * 1000;
const tileCache = new Map<
  string,
  { buffer: Buffer | null; contentEncoding?: string; via: 'martin' | 'postgis'; expiresAt: number }
>();

function getCachedTile(key: string) {
  const hit = tileCache.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    tileCache.delete(key);
    return undefined;
  }
  // refresh insertion order for LRU eviction
  tileCache.delete(key);
  tileCache.set(key, hit);
  return hit;
}

function setCachedTile(
  key: string,
  val: { buffer: Buffer | null; contentEncoding?: string; via: 'martin' | 'postgis' }
) {
  if (tileCache.size >= TILE_CACHE_MAX) {
    const oldestKey = tileCache.keys().next().value;
    if (oldestKey !== undefined) tileCache.delete(oldestKey);
  }
  tileCache.set(key, { ...val, expiresAt: Date.now() + TILE_CACHE_TTL_MS });
}

export async function fetchVectorTile(
  source: OsmTableName,
  z: number,
  x: number,
  y: number
): Promise<{
  buffer: Buffer | null;
  contentEncoding?: string;
  via: 'martin' | 'postgis' | 'none';
  cacheHit?: boolean;
}> {
  const cacheKey = `${source}:${z}:${x}:${y}`;
  const cached = getCachedTile(cacheKey);
  if (cached) {
    return {
      buffer: cached.buffer,
      contentEncoding: cached.contentEncoding,
      via: cached.via,
      cacheHit: true,
    };
  }

  const status = await getPostgisStatus();

  // 1) Martin MVT tile server (enabled by default: TILE_BACKEND='martin').
  //    Prefers curated fast SQL function sources (mvt_<source>, no jsonb tags bloat) when present,
  //    then falls back to Martin table source, and finally direct Node PostGIS ST_AsMVT.
  const martinCandidateNames: string[] = [];
  if (source === 'land_polygons' && detectedLandPolyTable) {
    martinCandidateNames.push(`mvt_land_polygons`, detectedLandPolyTable, 'land_polygons');
  } else {
    martinCandidateNames.push(`mvt_${source}`, source);
  }
  const matchedMartinSource = martinCandidateNames.find((name) => status.martinSources.includes(name));

  const shouldUseMartin =
    (TILE_BACKEND === 'martin' || (TILE_BACKEND === 'auto' && z >= 14)) &&
    Boolean(MARTIN_URL) &&
    status.martinConnected &&
    Boolean(matchedMartinSource);

  if (shouldUseMartin && matchedMartinSource) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const resp = await fetch(`${MARTIN_URL}/${matchedMartinSource}/${z}/${x}/${y}`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.status === 204) {
        setCachedTile(cacheKey, { buffer: null, via: 'martin' });
        return { buffer: null, via: 'martin', cacheHit: false };
      }
      if (resp.ok) {
        const arr = await resp.arrayBuffer();
        const encoding = resp.headers.get('content-encoding') || undefined;
        const buf = arr.byteLength > 0 ? Buffer.from(arr) : null;
        setCachedTile(cacheKey, { buffer: buf, contentEncoding: encoding, via: 'martin' });
        return { buffer: buf, contentEncoding: encoding, via: 'martin', cacheHit: false };
      }
    } catch {
      // fall through to direct PostGIS ST_AsMVT
    }
  }

  // 2) Direct zoom-aware PostGIS ST_AsMVT from planet_osm_*
  if (!pool || !status.connected) {
    return { buffer: null, via: 'none', cacheHit: false };
  }

  const info = cachedSchemas[source];
  if (!info.exists) {
    return { buffer: null, via: 'none', cacheHit: false };
  }

  const g = info.geomCol; // allowlisted 'geom' | 'way'
  const geom3857 = info.srid === 3857 ? g : `ST_Transform(${g}, 3857)`;
  const bboxExpr = info.srid === 3857 ? 'bbox' : `ST_Transform(bbox, ${info.srid})`;
  // Very gentle simplification (~1 MVT unit) so road/river curves stay natural & smooth;
  // zero simplification at city zooms (z >= 11 for lines, z >= 13 for polygons).
  const lineSimplifyTol = z < 11 ? Number((40075016.6855785 / Math.pow(2, z) / 4096).toFixed(2)) : 0;
  const polySimplifyTol = z < 13 ? Number((40075016.6855785 / Math.pow(2, z) / 2048).toFixed(2)) : 0;
  const lineGeomExpr = lineSimplifyTol > 0 ? `ST_Simplify(${geom3857}, ${lineSimplifyTol}, true)` : geom3857;
  const polyGeomExpr = polySimplifyTol > 0 ? `ST_Simplify(${geom3857}, ${polySimplifyTol})` : geom3857;

  let sql = '';
  const params: number[] = [z, x, y];

  if (source === 'land_polygons') {
    if (!detectedLandPolyTable) {
      setCachedTile(cacheKey, { buffer: null, via: 'postgis' });
      return { buffer: null, via: 'postgis', cacheHit: false };
    }
    const landSimplify = z < 11 ? Number((40075016.6855785 / Math.pow(2, z) / 4096).toFixed(2)) : 0;
    const landGeom = landSimplify > 0 ? `ST_SimplifyPreserveTopology(${geom3857}, ${landSimplify})` : geom3857;
    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
      mvtgeom AS (
        SELECT
          ST_AsMVTGeom(${landGeom}, bounds.bbox, 4096, 128, true) AS geom
        FROM public.${detectedLandPolyTable}, bounds
        WHERE ${g} && ${bboxExpr}
        LIMIT 8000
      )
      SELECT ST_AsMVT(mvtgeom.*, 'land_polygons', 4096, 'geom') AS tile
      FROM mvtgeom
      WHERE geom IS NOT NULL
    `;
  } else if (source === 'planet_osm_polygon') {
    const natExpr = info.hasNatural ? '"natural"' : 'NULL::text AS "natural"';
    const landExpr = info.hasLanduse ? 'landuse' : 'NULL::text AS landuse';
    const bldExpr = info.hasBuilding ? 'building' : 'NULL::text AS building';
    const watExpr = info.hasWater ? 'water' : 'NULL::text AS water';
    const leiExpr = info.hasLeisure ? 'leisure' : 'NULL::text AS leisure';
    const bndExpr = info.hasBoundary ? 'boundary' : 'NULL::text AS boundary';

    const envParts: string[] = [];
    if (info.hasNatural) envParts.push(`"natural" IN ('water', 'wood', 'forest', 'wetland', 'grassland', 'scrub', 'heath')`);
    if (info.hasLanduse) envParts.push(`landuse IN ('forest', 'residential', 'industrial', 'commercial', 'retail', 'farmland', 'reservoir', 'basin', 'grass', 'meadow', 'orchard', 'cemetery', 'quarry', 'military', 'construction')`);
    if (info.hasWater) envParts.push(`water IS NOT NULL`);
    if (info.hasLeisure) envParts.push(`leisure IN ('park', 'nature_reserve', 'garden', 'recreation_ground', 'golf_course')`);
    if (info.hasBoundary) envParts.push(`boundary = 'national_park'`);
    const envCond = envParts.length > 0 ? `(${envParts.join(' OR ')})` : 'TRUE';
    const noBldCond = info.hasBuilding ? `AND building IS NULL` : '';
    const orderByArea = info.hasWayArea ? 'ORDER BY way_area DESC NULLS LAST' : '';

    if (z >= 14) {
      // Fast single GiST index scan at high zoom (no ORDER BY, no ST_Simplify, no double scan)
      const bldOrEnv = info.hasBuilding
        ? `((building IS NOT NULL AND building <> 'no') OR ${envCond})`
        : envCond;
      sql = `
        WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
        mvtgeom AS (
          SELECT
            osm_id, name, ${natExpr}, ${landExpr}, ${bldExpr}, ${watExpr}, ${leiExpr}, ${bndExpr},
            ST_AsMVTGeom(${geom3857}, bounds.bbox, 4096, 64, true) AS geom
          FROM public.planet_osm_polygon, bounds
          WHERE ${g} && ${bboxExpr}
            AND ${bldOrEnv}
          LIMIT 5000
        )
        SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_polygon', 4096, 'geom') AS tile
        FROM mvtgeom
        WHERE geom IS NOT NULL
      `;
    } else if (z >= 12 && info.hasBuilding) {
      const bldAreaFilter = z === 12 && info.hasWayArea ? 'AND way_area >= 600' : '';
      const envAreaFilter = z === 12 && info.hasWayArea ? 'AND way_area >= 3000' : '';
      const bldLimit = z === 12 ? 3000 : 5000;
      sql = `
        WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
        env_raw AS (
          SELECT osm_id, name, ${natExpr}, ${landExpr}, ${bldExpr}, ${watExpr}, ${leiExpr}, ${bndExpr}, ${g}
          FROM public.planet_osm_polygon, bounds
          WHERE ${g} && ${bboxExpr}
            AND ${envCond}
            ${noBldCond}
            ${envAreaFilter}
          ${orderByArea}
          LIMIT 1500
        ),
        bld_raw AS (
          SELECT osm_id, name, ${natExpr}, ${landExpr}, ${bldExpr}, ${watExpr}, ${leiExpr}, ${bndExpr}, ${g}
          FROM public.planet_osm_polygon, bounds
          WHERE ${g} && ${bboxExpr}
            AND building IS NOT NULL
            AND building <> 'no'
            ${bldAreaFilter}
          ${orderByArea}
          LIMIT ${bldLimit}
        ),
        mvtgeom AS (
          SELECT osm_id, name, "natural", landuse, building, water, leisure, boundary,
            ST_AsMVTGeom(${polyGeomExpr}, bounds.bbox, 4096, 96, true) AS geom
          FROM env_raw, bounds
          UNION ALL
          SELECT osm_id, name, "natural", landuse, building, water, leisure, boundary,
            ST_AsMVTGeom(${polyGeomExpr}, bounds.bbox, 4096, 64, true) AS geom
          FROM bld_raw, bounds
        )
        SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_polygon', 4096, 'geom') AS tile
        FROM mvtgeom
        WHERE geom IS NOT NULL
      `;
    } else if (z < 6) {
      // At z < 6 Indonesia fits in a few tiles; individual landuse/water polygons are sub-pixel
      // and scanning millions of building rows would stall PostGIS.
      setCachedTile(cacheKey, { buffer: null, via: 'postgis' });
      return { buffer: null, via: 'postgis', cacheHit: false };
    } else {
      const areaMin =
        !info.hasWayArea
          ? ''
          : z < 8
            ? 'AND way_area >= 1500000'
            : z < 10
              ? 'AND way_area >= 200000'
              : 'AND way_area >= 15000';
      const limit = z < 8 ? 2000 : z < 10 ? 3000 : 4000;
      const lowZoomOrder = z >= 8 ? orderByArea : '';
      sql = `
        WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
        env_raw AS (
          SELECT osm_id, name, ${natExpr}, ${landExpr}, ${bldExpr}, ${watExpr}, ${leiExpr}, ${bndExpr}, ${g}
          FROM public.planet_osm_polygon, bounds
          WHERE ${g} && ${bboxExpr}
            AND ${envCond}
            ${noBldCond}
            ${areaMin}
          ${lowZoomOrder}
          LIMIT ${limit}
        ),
        mvtgeom AS (
          SELECT osm_id, name, "natural", landuse, building, water, leisure, boundary,
            ST_AsMVTGeom(${polyGeomExpr}, bounds.bbox, 4096, 96, true) AS geom
          FROM env_raw, bounds
        )
        SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_polygon', 4096, 'geom') AS tile
        FROM mvtgeom
        WHERE geom IS NOT NULL
      `;
    }
  } else if (source === 'planet_osm_roads') {
    const refExpr = info.hasRef ? 'ref' : 'NULL::text AS ref';
    const hwExpr = info.hasHighway ? 'highway' : 'NULL::text AS highway';
    const rwExpr = info.hasRailway ? 'railway' : 'NULL::text AS railway';
    const bndExpr = info.hasBoundary ? 'boundary' : 'NULL::text AS boundary';
    const admExpr = info.hasAdminLevel ? 'admin_level::text AS admin_level' : 'NULL::text AS admin_level';

    const ctes: string[] = [];
    const unions: string[] = [];

    // Above z >= 10, planet_osm_line renders all roads cleanly; skip duplicate highways here
    if (info.hasHighway && z < 10) {
      const hwClasses =
        z < 6
          ? `('motorway', 'trunk', 'primary')`
          : z < 9
            ? `('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary')`
            : `('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary')`;
      const orderHw = info.hasZOrder
        ? 'ORDER BY z_order DESC NULLS LAST'
        : `ORDER BY CASE highway WHEN 'motorway' THEN 9 WHEN 'trunk' THEN 8 WHEN 'primary' THEN 7 WHEN 'secondary' THEN 6 WHEN 'tertiary' THEN 5 ELSE 1 END DESC`;

      ctes.push(`hw_raw AS (
        SELECT osm_id, name, ${refExpr}, ${hwExpr}, ${rwExpr}, ${bndExpr}, ${admExpr}, ${g}
        FROM public.planet_osm_roads, bounds
        WHERE ${g} && ${bboxExpr}
          AND highway IN ${hwClasses}
        ${orderHw}
        LIMIT 12000
      )`);
      unions.push(`SELECT osm_id, name, ref, highway, railway, boundary, admin_level,
        ST_AsMVTGeom(${lineGeomExpr}, bounds.bbox, 4096, 128, true) AS geom
        FROM hw_raw, bounds`);
    }

    if (info.hasRailway && z >= 4) {
      ctes.push(`rw_raw AS (
        SELECT osm_id, name, ${refExpr}, ${hwExpr}, ${rwExpr}, ${bndExpr}, ${admExpr}, ${g}
        FROM public.planet_osm_roads, bounds
        WHERE ${g} && ${bboxExpr}
          AND railway = 'rail'
        LIMIT 3000
      )`);
      unions.push(`SELECT osm_id, name, ref, highway, railway, boundary, admin_level,
        ST_AsMVTGeom(${lineGeomExpr}, bounds.bbox, 4096, 128, true) AS geom
        FROM rw_raw, bounds`);
    }

    if (info.hasBoundary && z >= 4) {
      const admFilter =
        info.hasAdminLevel && z < 8
          ? `AND admin_level::text IN ('2', '3', '4')`
          : info.hasAdminLevel && z < 11
            ? `AND admin_level::text IN ('2', '3', '4', '5', '6')`
            : '';
      ctes.push(`bnd_raw AS (
        SELECT osm_id, name, ${refExpr}, ${hwExpr}, ${rwExpr}, ${bndExpr}, ${admExpr}, ${g}
        FROM public.planet_osm_roads, bounds
        WHERE ${g} && ${bboxExpr}
          AND boundary = 'administrative'
          AND highway IS NULL
          ${admFilter}
        LIMIT 2500
      )`);
      unions.push(`SELECT osm_id, name, ref, highway, railway, boundary, admin_level,
        ST_AsMVTGeom(${lineGeomExpr}, bounds.bbox, 4096, 128, true) AS geom
        FROM bnd_raw, bounds`);
    }

    if (unions.length === 0) {
      setCachedTile(cacheKey, { buffer: null, via: 'postgis' });
      return { buffer: null, via: 'postgis', cacheHit: false };
    }

    sql = `
      WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
      ${ctes.join(',\n')},
      mvtgeom AS (${unions.join(' UNION ALL ')})
      SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_roads', 4096, 'geom') AS tile
      FROM mvtgeom
      WHERE geom IS NOT NULL
    `;
  } else if (source === 'planet_osm_line') {
    const hwExpr = info.hasHighway ? 'highway' : 'NULL::text AS highway';
    const rwExpr = info.hasRailway ? 'railway' : 'NULL::text AS railway';
    const wwExpr = info.hasWaterway ? 'waterway' : 'NULL::text AS waterway';
    const natExpr = info.hasNatural ? '"natural"' : 'NULL::text AS "natural"';
    const orderHw = info.hasZOrder ? 'ORDER BY z_order DESC NULLS LAST' : '';

    if (z >= 14) {
      // Fast single GiST index scan at high zoom for streets, rivers & exact OSM coastline
      const lineCond = [
        info.hasHighway ? 'highway IS NOT NULL' : null,
        info.hasWaterway ? 'waterway IS NOT NULL' : null,
        info.hasNatural ? `"natural" = 'coastline'` : null,
      ]
        .filter(Boolean)
        .join(' OR ');
      sql = `
        WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
        mvtgeom AS (
          SELECT
            osm_id, name, ${hwExpr}, ${rwExpr}, ${wwExpr}, ${natExpr},
            ST_AsMVTGeom(${geom3857}, bounds.bbox, 4096, 96, true) AS geom
          FROM public.planet_osm_line, bounds
          WHERE ${g} && ${bboxExpr}
            AND (${lineCond || 'TRUE'})
          LIMIT 6500
        )
        SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_line', 4096, 'geom') AS tile
        FROM mvtgeom
        WHERE geom IS NOT NULL
      `;
    } else {
      const ctes: string[] = [];
      const unions: string[] = [];

      if (info.hasWaterway) {
        const wwFilter = z < 10 ? `waterway = 'river'` : z < 13 ? `waterway IN ('river', 'canal')` : `waterway IS NOT NULL`;
        ctes.push(`ww_raw AS (
          SELECT osm_id, name, ${hwExpr}, ${rwExpr}, ${wwExpr}, ${natExpr}, ${g}
          FROM public.planet_osm_line, bounds
          WHERE ${g} && ${bboxExpr}
            AND ${wwFilter}
          LIMIT 3000
        )`);
        unions.push(`SELECT osm_id, name, highway, railway, waterway, "natural",
          ST_AsMVTGeom(${lineGeomExpr}, bounds.bbox, 4096, 128, true) AS geom
          FROM ww_raw, bounds`);
      }

      if (info.hasHighway && z >= 9) {
        const hwFilter =
          z < 11
            ? `highway IN ('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary')`
            : `highway IN ('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street')`;
        ctes.push(`hw_raw AS (
          SELECT osm_id, name, ${hwExpr}, ${rwExpr}, ${wwExpr}, ${natExpr}, ${g}
          FROM public.planet_osm_line, bounds
          WHERE ${g} && ${bboxExpr}
            AND ${hwFilter}
          ${orderHw}
          LIMIT 9000
        )`);
        unions.push(`SELECT osm_id, name, highway, railway, waterway, "natural",
          ST_AsMVTGeom(${lineGeomExpr}, bounds.bbox, 4096, 128, true) AS geom
          FROM hw_raw, bounds`);
      }

      if (info.hasNatural && z >= 4) {
        ctes.push(`coast_raw AS (
          SELECT osm_id, name, ${hwExpr}, ${rwExpr}, ${wwExpr}, ${natExpr}, ${g}
          FROM public.planet_osm_line, bounds
          WHERE ${g} && ${bboxExpr}
            AND "natural" = 'coastline'
          LIMIT 5000
        )`);
        unions.push(`SELECT osm_id, name, highway, railway, waterway, "natural",
          ST_AsMVTGeom(${lineGeomExpr}, bounds.bbox, 4096, 128, true) AS geom
          FROM coast_raw, bounds`);
      }

      if (unions.length === 0) {
        setCachedTile(cacheKey, { buffer: null, via: 'postgis' });
        return { buffer: null, via: 'postgis', cacheHit: false };
      }

      sql = `
        WITH bounds AS (SELECT ST_TileEnvelope($1, $2, $3) AS bbox),
        ${ctes.join(',\n')},
        mvtgeom AS (${unions.join(' UNION ALL ')})
        SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_line', 4096, 'geom') AS tile
        FROM mvtgeom
        WHERE geom IS NOT NULL
      `;
    }
  } else {
    // planet_osm_point
    const catExpr = info.hasCategory ? 'category' : 'NULL::text AS category';
    const subExpr = info.hasSubcategory ? 'subcategory' : 'NULL::text AS subcategory';
    const placeExpr = info.hasPlace ? 'place' : 'NULL::text AS place';

    const zoomFilter =
      z < 6 && info.hasPlace
        ? `AND place IN ('province', 'state', 'city')`
        : z < 9 && info.hasPlace
          ? `AND place IN ('province', 'state', 'city', 'town')`
          : z < 12 && info.hasCategory
            ? `AND category IN ('wilayah', 'transportasi', 'kesehatan', 'pemerintahan', 'pendidikan')`
            : '';

    const orderPlace = info.hasPlace
      ? `ORDER BY CASE place WHEN 'province' THEN 1 WHEN 'state' THEN 2 WHEN 'city' THEN 3 WHEN 'town' THEN 4 ELSE 5 END ASC, length(name) ASC`
      : 'ORDER BY length(name) ASC';
    const limit = z < 6 ? 120 : z < 9 ? 400 : z < 12 ? 900 : 2200;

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
        ${orderPlace}
        LIMIT ${limit}
      )
      SELECT ST_AsMVT(mvtgeom.*, 'planet_osm_point', 4096, 'geom') AS tile
      FROM mvtgeom
      WHERE geom IS NOT NULL
    `;
  }

  const res = await pool.query<{ tile: Buffer | null }>(sql, params);
  const tile = res.rows[0]?.tile;
  const buf = tile && tile.length > 0 ? tile : null;
  setCachedTile(cacheKey, { buffer: buf, via: 'postgis' });
  return { buffer: buf, via: 'postgis', cacheHit: false };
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
