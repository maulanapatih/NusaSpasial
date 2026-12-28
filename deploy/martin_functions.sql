-- Fungsi SQL ST_AsMVT cepat untuk Martin v0.14+ (otomatis terdeteksi di schema public).
-- Tujuan: menghindari pengiriman kolom `tags` (jsonb) yang sangat besar, menerapkan filter zoom,
-- dan menjaga presisi garis pantai serta kelancaran graf jalan di semua level zoom.
-- Jalankan setelah import osm2pgsql selesai:
--   docker exec -i nusaspasial-postgis sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < deploy/martin_functions.sql

-- Partial GiST indexes agar tile zoom rendah (z4-z11) tidak memindai jutaan poligon bangunan
CREATE INDEX IF NOT EXISTS idx_pg_poly_env_z10_geom
  ON public.planet_osm_polygon USING GIST (geom)
  WHERE building IS NULL AND way_area >= 200000;

CREATE INDEX IF NOT EXISTS idx_pg_poly_env_z12_geom
  ON public.planet_osm_polygon USING GIST (geom)
  WHERE building IS NULL AND way_area >= 15000;

CREATE INDEX IF NOT EXISTS idx_pg_line_coastline_geom
  ON public.planet_osm_line USING GIST (geom)
  WHERE "natural" = 'coastline';

ANALYZE public.planet_osm_polygon;
ANALYZE public.planet_osm_line;

CREATE OR REPLACE FUNCTION public.mvt_planet_osm_polygon(z integer, x integer, y integer)
RETURNS bytea AS $$
DECLARE
  bbox geometry := ST_TileEnvelope(z, x, y);
  tol double precision := CASE WHEN z < 13 THEN (40075016.6855785 / power(2, z) / 2048.0) ELSE 0 END;
  mvt bytea;
BEGIN
  IF z >= 14 THEN
    SELECT ST_AsMVT(q.*, 'planet_osm_polygon', 4096, 'geom') INTO mvt
    FROM (
      SELECT
        osm_id, name, "natural", landuse, building, water, leisure, boundary,
        ST_AsMVTGeom(geom, bbox, 4096, 64, true) AS geom
      FROM public.planet_osm_polygon
      WHERE geom && bbox
        AND (
          (building IS NOT NULL AND building <> 'no')
          OR "natural" IN ('water', 'wood', 'forest', 'wetland', 'grassland', 'scrub', 'heath')
          OR landuse IN ('forest', 'residential', 'industrial', 'commercial', 'retail', 'farmland', 'reservoir', 'basin', 'grass', 'meadow', 'orchard', 'cemetery', 'quarry', 'military', 'construction')
          OR water IS NOT NULL
          OR leisure IN ('park', 'nature_reserve', 'garden', 'recreation_ground', 'golf_course')
          OR boundary = 'national_park'
        )
      LIMIT 6000
    ) q
    WHERE q.geom IS NOT NULL;
  ELSIF z >= 12 THEN
    SELECT ST_AsMVT(q.*, 'planet_osm_polygon', 4096, 'geom') INTO mvt
    FROM (
      SELECT
        osm_id, name, "natural", landuse, building, water, leisure, boundary,
        ST_AsMVTGeom(
          CASE WHEN tol > 0 THEN ST_Simplify(geom, tol) ELSE geom END,
          bbox, 4096, 64, true
        ) AS geom
      FROM public.planet_osm_polygon
      WHERE geom && bbox
        AND (
          (building IS NOT NULL AND building <> 'no' AND (z >= 13 OR COALESCE(way_area, 0) >= 600))
          OR (
            building IS NULL
            AND (z >= 13 OR COALESCE(way_area, 0) >= 2500)
            AND (
              "natural" IN ('water', 'wood', 'forest', 'wetland', 'grassland', 'scrub', 'heath')
              OR landuse IN ('forest', 'residential', 'industrial', 'commercial', 'retail', 'farmland', 'reservoir', 'basin', 'grass', 'meadow', 'orchard', 'cemetery', 'quarry', 'military', 'construction')
              OR water IS NOT NULL
              OR leisure IN ('park', 'nature_reserve', 'garden', 'recreation_ground', 'golf_course')
              OR boundary = 'national_park'
            )
          )
        )
      LIMIT 5500
    ) q
    WHERE q.geom IS NOT NULL;
  ELSIF z < 6 THEN
    RETURN ''::bytea;
  ELSIF z < 10 THEN
    SELECT ST_AsMVT(q.*, 'planet_osm_polygon', 4096, 'geom') INTO mvt
    FROM (
      SELECT
        osm_id, name, "natural", landuse, building, water, leisure, boundary,
        ST_AsMVTGeom(ST_Simplify(geom, tol), bbox, 4096, 96, true) AS geom
      FROM public.planet_osm_polygon
      WHERE geom && bbox
        AND building IS NULL
        AND way_area >= 200000
        AND (z >= 8 OR way_area >= 1500000)
        AND (
          "natural" IN ('water', 'wood', 'forest', 'wetland', 'grassland', 'scrub', 'heath')
          OR landuse IN ('forest', 'residential', 'industrial', 'commercial', 'retail', 'farmland', 'reservoir', 'basin', 'grass', 'meadow', 'orchard', 'cemetery', 'quarry', 'military', 'construction')
          OR water IS NOT NULL
          OR leisure IN ('park', 'nature_reserve', 'garden', 'recreation_ground', 'golf_course')
          OR boundary = 'national_park'
        )
      LIMIT 3000
    ) q
    WHERE q.geom IS NOT NULL;
  ELSE
    SELECT ST_AsMVT(q.*, 'planet_osm_polygon', 4096, 'geom') INTO mvt
    FROM (
      SELECT
        osm_id, name, "natural", landuse, building, water, leisure, boundary,
        ST_AsMVTGeom(ST_Simplify(geom, tol), bbox, 4096, 96, true) AS geom
      FROM public.planet_osm_polygon
      WHERE geom && bbox
        AND building IS NULL
        AND way_area >= 15000
        AND (
          "natural" IN ('water', 'wood', 'forest', 'wetland', 'grassland', 'scrub', 'heath')
          OR landuse IN ('forest', 'residential', 'industrial', 'commercial', 'retail', 'farmland', 'reservoir', 'basin', 'grass', 'meadow', 'orchard', 'cemetery', 'quarry', 'military', 'construction')
          OR water IS NOT NULL
          OR leisure IN ('park', 'nature_reserve', 'garden', 'recreation_ground', 'golf_course')
          OR boundary = 'national_park'
        )
      ORDER BY way_area DESC NULLS LAST
      LIMIT 3500
    ) q
    WHERE q.geom IS NOT NULL;
  END IF;
  RETURN COALESCE(mvt, ''::bytea);
END;
$$ LANGUAGE plpgsql STABLE PARALLEL SAFE;

CREATE OR REPLACE FUNCTION public.mvt_planet_osm_line(z integer, x integer, y integer)
RETURNS bytea AS $$
DECLARE
  bbox geometry := ST_TileEnvelope(z, x, y);
  tol double precision := CASE WHEN z < 11 THEN (40075016.6855785 / power(2, z) / 4096.0) ELSE 0 END;
  mvt bytea;
BEGIN
  IF z >= 14 THEN
    SELECT ST_AsMVT(q.*, 'planet_osm_line', 4096, 'geom') INTO mvt
    FROM (
      SELECT
        osm_id, name, highway, railway, waterway, "natural",
        ST_AsMVTGeom(geom, bbox, 4096, 96, true) AS geom
      FROM public.planet_osm_line
      WHERE geom && bbox
        AND (highway IS NOT NULL OR waterway IS NOT NULL OR "natural" = 'coastline')
      LIMIT 7000
    ) q
    WHERE q.geom IS NOT NULL;
  ELSE
    SELECT ST_AsMVT(q.*, 'planet_osm_line', 4096, 'geom') INTO mvt
    FROM (
      SELECT
        osm_id, name, highway, railway, waterway, "natural",
        ST_AsMVTGeom(
          CASE WHEN tol > 0 THEN ST_Simplify(geom, tol, true) ELSE geom END,
          bbox, 4096, 128, true
        ) AS geom
      FROM public.planet_osm_line
      WHERE geom && bbox
        AND (
          "natural" = 'coastline'
          OR (z < 10 AND waterway = 'river')
          OR (z >= 10 AND z < 13 AND waterway IN ('river', 'canal'))
          OR (z >= 13 AND waterway IS NOT NULL)
          OR (z >= 9 AND z < 11 AND highway IN ('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary'))
          OR (z >= 11 AND highway IN ('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street'))
        )
      LIMIT 12000
    ) q
    WHERE q.geom IS NOT NULL;
  END IF;
  RETURN COALESCE(mvt, ''::bytea);
END;
$$ LANGUAGE plpgsql STABLE PARALLEL SAFE;

CREATE OR REPLACE FUNCTION public.mvt_planet_osm_roads(z integer, x integer, y integer)
RETURNS bytea AS $$
DECLARE
  bbox geometry := ST_TileEnvelope(z, x, y);
  tol double precision := CASE WHEN z < 11 THEN (40075016.6855785 / power(2, z) / 4096.0) ELSE 0 END;
  mvt bytea;
BEGIN
  SELECT ST_AsMVT(q.*, 'planet_osm_roads', 4096, 'geom') INTO mvt
  FROM (
    SELECT
      osm_id, name, ref, highway, railway, boundary, admin_level::text AS admin_level,
      ST_AsMVTGeom(
        CASE WHEN tol > 0 THEN ST_Simplify(geom, tol, true) ELSE geom END,
        bbox, 4096, 128, true
      ) AS geom
    FROM public.planet_osm_roads
    WHERE geom && bbox
      AND (
        (z < 6 AND highway IN ('motorway', 'trunk', 'primary'))
        OR (z >= 6 AND z < 9 AND highway IN ('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary'))
        OR (z = 9 AND highway IN ('motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary'))
        OR (z >= 4 AND railway = 'rail')
        OR (z >= 4 AND boundary = 'administrative' AND highway IS NULL AND (
          z >= 11
          OR (z < 8 AND admin_level::text IN ('2', '3', '4'))
          OR (z >= 8 AND admin_level::text IN ('2', '3', '4', '5', '6'))
        ))
      )
    LIMIT 14000
  ) q
  WHERE q.geom IS NOT NULL;
  RETURN COALESCE(mvt, ''::bytea);
END;
$$ LANGUAGE plpgsql STABLE PARALLEL SAFE;

CREATE OR REPLACE FUNCTION public.mvt_planet_osm_point(z integer, x integer, y integer)
RETURNS bytea AS $$
DECLARE
  bbox geometry := ST_TileEnvelope(z, x, y);
  mvt bytea;
BEGIN
  SELECT ST_AsMVT(q.*, 'planet_osm_point', 4096, 'geom') INTO mvt
  FROM (
    SELECT
      osm_id, name, category, subcategory, place,
      ST_AsMVTGeom(geom, bbox, 4096, 64, true) AS geom
    FROM public.planet_osm_point
    WHERE geom && bbox
      AND name IS NOT NULL
      AND (
        (z < 6 AND place IN ('province', 'state', 'city'))
        OR (z >= 6 AND z < 9 AND place IN ('province', 'state', 'city', 'town'))
        OR (z >= 9 AND z < 12 AND category IN ('wilayah', 'transportasi', 'kesehatan', 'pemerintahan', 'pendidikan'))
        OR (z >= 12)
      )
    ORDER BY CASE place WHEN 'province' THEN 1 WHEN 'state' THEN 2 WHEN 'city' THEN 3 WHEN 'town' THEN 4 ELSE 5 END ASC, length(name) ASC
    LIMIT CASE WHEN z < 6 THEN 120 WHEN z < 9 THEN 400 WHEN z < 12 THEN 900 ELSE 2200 END
  ) q
  WHERE q.geom IS NOT NULL;
  RETURN COALESCE(mvt, ''::bytea);
END;
$$ LANGUAGE plpgsql STABLE PARALLEL SAFE;

-- Opsional: jalankan blok di bawah hanya setelah tabel public.land_polygons sudah ada.
DO $$
BEGIN
  IF to_regclass('public.land_polygons') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.mvt_land_polygons(z integer, x integer, y integer)
      RETURNS bytea AS $inner$
      DECLARE
        bbox geometry := ST_TileEnvelope(z, x, y);
        tol double precision := CASE WHEN z < 11 THEN (40075016.6855785 / power(2, z) / 4096.0) ELSE 0 END;
        mvt bytea;
      BEGIN
        SELECT ST_AsMVT(q.*, 'land_polygons', 4096, 'geom') INTO mvt
        FROM (
          SELECT
            ST_AsMVTGeom(
              CASE WHEN tol > 0 THEN ST_SimplifyPreserveTopology(geom, tol) ELSE geom END,
              bbox, 4096, 128, true
            ) AS geom
          FROM public.land_polygons
          WHERE geom && bbox
          LIMIT 8000
        ) q
        WHERE q.geom IS NOT NULL;
        RETURN COALESCE(mvt, ''::bytea);
      END;
      $inner$ LANGUAGE plpgsql STABLE PARALLEL SAFE;
    $fn$;
  END IF;
END $$;
