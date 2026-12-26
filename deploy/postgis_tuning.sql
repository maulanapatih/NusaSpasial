CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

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

CREATE INDEX IF NOT EXISTS idx_spatial_features_geom_gist ON spatial_features USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_spatial_features_layer_cat ON spatial_features (layer_id, category);
CREATE INDEX IF NOT EXISTS idx_spatial_features_name_trgm ON spatial_features USING GIN (name gin_trgm_ops);

CREATE OR REPLACE FUNCTION get_nusaspasial_mvt(z integer, x integer, y integer)
RETURNS bytea AS $$
DECLARE
  bbox geometry := ST_TileEnvelope(z, x, y);
  mvt bytea;
BEGIN
  SELECT INTO mvt ST_AsMVT(tile, 'spatial_features', 4096, 'geom')
  FROM (
    SELECT id, name, category, layer_id, city, province,
      ST_AsMVTGeom(ST_Transform(geom, 3857), bbox, 4096, 256, true) AS geom
    FROM spatial_features
    WHERE ST_Transform(geom, 3857) && bbox
  ) AS tile
  WHERE tile.geom IS NOT NULL;
  RETURN COALESCE(mvt, ''::bytea);
END;
$$ LANGUAGE plpgsql STABLE PARALLEL SAFE;
