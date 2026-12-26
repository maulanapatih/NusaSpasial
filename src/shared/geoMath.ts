import {
  ALL_SPATIAL_FEATURES,
  POI_FEATURES,
  ROUTE_EDGES,
  ROUTE_NODES,
  type GeoFeature,
  type RouteNode,
} from './javaSpatialData.ts';

const EARTH_RADIUS_KM = 6371;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineKm(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Generate geodesic circle polygon (WGS84 lon/lat) suitable for MapLibre & PostGIS ST_Buffer output */
export function buildBufferPolygon(
  lng: number,
  lat: number,
  radiusKm: number,
  steps = 64
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const d = radiusKm / EARTH_RADIUS_KM;
  const lat1 = toRad(lat);
  const lng1 = toRad(lng);

  for (let i = 0; i <= steps; i++) {
    const brng = (i * 2 * Math.PI) / steps;
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
    );
    const lng2 =
      lng1 +
      Math.atan2(
        Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
        Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
      );
    coords.push([Number(toDeg(lng2).toFixed(6)), Number(toDeg(lat2).toFixed(6))]);
  }

  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
    properties: {
      centerLng: lng,
      centerLat: lat,
      radiusKm,
      areaKm2: Number((Math.PI * radiusKm * radiusKm).toFixed(2)),
    },
  };
}

export interface BufferAnalysisResult {
  center: { lng: number; lat: number };
  radiusKm: number;
  areaKm2: number;
  bufferPolygon: GeoJSON.Feature<GeoJSON.Polygon>;
  matchedCount: number;
  categoryCounts: Record<string, number>;
  features: Array<GeoFeature<GeoJSON.Point> & { distanceKm: number }>;
}

export function runBufferAnalysis(
  lng: number,
  lat: number,
  radiusKm: number,
  category?: string
): BufferAnalysisResult {
  const safeRadius = Math.max(0.5, Math.min(250, radiusKm));
  const bufferPolygon = buildBufferPolygon(lng, lat, safeRadius);
  const matched: Array<GeoFeature<GeoJSON.Point> & { distanceKm: number }> = [];
  const categoryCounts: Record<string, number> = {};

  for (const poi of POI_FEATURES) {
    if (category && category !== 'semua' && poi.properties.category !== category) {
      continue;
    }
    const [pLng, pLat] = poi.geometry.coordinates;
    const dist = haversineKm(lng, lat, pLng, pLat);
    if (dist <= safeRadius) {
      matched.push({
        ...poi,
        distanceKm: Number(dist.toFixed(2)),
      });
      const cat = poi.properties.category;
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    }
  }

  matched.sort((a, b) => a.distanceKm - b.distanceKm);

  return {
    center: { lng, lat },
    radiusKm: safeRadius,
    areaKm2: Number((Math.PI * safeRadius * safeRadius).toFixed(2)),
    bufferPolygon,
    matchedCount: matched.length,
    categoryCounts,
    features: matched,
  };
}

/** Real-time spatial grid clustering for API consumers & server-side testing */
export interface ClusterItem {
  id: string;
  lng: number;
  lat: number;
  count: number;
  categories: Record<string, number>;
  sampleNames: string[];
}

export function computePointClusters(zoom: number, bbox?: [number, number, number, number]): ClusterItem[] {
  const cellSizeDeg = zoom >= 12 ? 0.02 : zoom >= 10 ? 0.06 : zoom >= 8 ? 0.22 : zoom >= 6 ? 0.55 : 1.0;
  const buckets = new Map<
    string,
    { sumLng: number; sumLat: number; count: number; categories: Record<string, number>; names: string[] }
  >();

  for (const poi of POI_FEATURES) {
    const [lng, lat] = poi.geometry.coordinates;
    if (bbox && (lng < bbox[0] || lat < bbox[1] || lng > bbox[2] || lat > bbox[3])) {
      continue;
    }
    const key = `${Math.floor(lng / cellSizeDeg)}_${Math.floor(lat / cellSizeDeg)}`;
    const bucket = buckets.get(key) ?? { sumLng: 0, sumLat: 0, count: 0, categories: {}, names: [] };
    bucket.sumLng += lng;
    bucket.sumLat += lat;
    bucket.count += 1;
    const cat = poi.properties.category;
    bucket.categories[cat] = (bucket.categories[cat] || 0) + 1;
    if (bucket.names.length < 3) {
      bucket.names.push(poi.properties.name);
    }
    buckets.set(key, bucket);
  }

  return Array.from(buckets.entries()).map(([key, b]) => ({
    id: `cluster-${key}`,
    lng: Number((b.sumLng / b.count).toFixed(5)),
    lat: Number((b.sumLat / b.count).toFixed(5)),
    count: b.count,
    categories: b.categories,
    sampleNames: b.names,
  }));
}

/** Spatial search over POIs, roads, provinces, rivers, and railways */
export function searchSpatialFeatures(queryText: string, category?: string, limit = 20): GeoFeature[] {
  const q = queryText.trim().toLowerCase();
  const filtered = ALL_SPATIAL_FEATURES.filter((f) => {
    if (category && category !== 'semua' && f.properties.category !== category) {
      return false;
    }
    if (!q) return true;
    const haystack = `${f.properties.name} ${f.properties.city} ${f.properties.province} ${f.properties.category}`.toLowerCase();
    return haystack.includes(q);
  });
  return filtered.slice(0, Math.max(1, Math.min(100, limit)));
}

/** Dijkstra shortest-path routing across the Java road network graph */
export interface RouteResult {
  origin: RouteNode;
  destination: RouteNode;
  distanceKm: number;
  estimatedMinutes: number;
  steps: Array<{ from: string; to: string; distanceKm: number; speedKmh: number }>;
  waypoints: RouteNode[];
  geometry: GeoJSON.Feature<GeoJSON.LineString>;
}

const NODE_MAP = new Map<string, RouteNode>(ROUTE_NODES.map((n) => [n.id, n]));

function buildAdjacency() {
  const adj = new Map<string, Array<{ to: string; distanceKm: number; speedKmh: number; costHours: number }>>();
  for (const n of ROUTE_NODES) adj.set(n.id, []);

  for (const [a, b, speed] of ROUTE_EDGES) {
    const na = NODE_MAP.get(a);
    const nb = NODE_MAP.get(b);
    if (!na || !nb) continue;
    // Slight road curvature multiplier (1.18x) over straight-line Haversine
    const dist = Number((haversineKm(na.lng, na.lat, nb.lng, nb.lat) * 1.18).toFixed(2));
    const costHours = dist / speed;
    adj.get(a)!.push({ to: b, distanceKm: dist, speedKmh: speed, costHours });
    adj.get(b)!.push({ to: a, distanceKm: dist, speedKmh: speed, costHours });
  }
  return adj;
}

const ADJACENCY = buildAdjacency();

export function calculateShortestRoute(
  fromId: string,
  toId: string,
  mode: 'fastest' | 'shortest' = 'fastest'
): RouteResult | null {
  const origin = NODE_MAP.get(fromId);
  const destination = NODE_MAP.get(toId);
  if (!origin || !destination) return null;

  if (fromId === toId) {
    return {
      origin,
      destination,
      distanceKm: 0,
      estimatedMinutes: 0,
      steps: [],
      waypoints: [origin],
      geometry: {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [[origin.lng, origin.lat], [origin.lng, origin.lat]],
        },
        properties: { mode, distanceKm: 0, estimatedMinutes: 0 },
      },
    };
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; edgeDist: number; speed: number }>();
  const unvisited = new Set<string>(ROUTE_NODES.map((n) => n.id));

  for (const n of ROUTE_NODES) dist.set(n.id, Infinity);
  dist.set(fromId, 0);

  while (unvisited.size > 0) {
    let curr: string | null = null;
    let best = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        curr = id;
      }
    }
    if (!curr || best === Infinity) break;
    if (curr === toId) break;
    unvisited.delete(curr);

    for (const edge of ADJACENCY.get(curr) ?? []) {
      if (!unvisited.has(edge.to)) continue;
      const weight = mode === 'shortest' ? edge.distanceKm : edge.costHours;
      const alt = best + weight;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, { node: curr, edgeDist: edge.distanceKm, speed: edge.speedKmh });
      }
    }
  }

  if (!prev.has(toId)) return null;

  const pathIds: string[] = [];
  const steps: RouteResult['steps'] = [];
  let cursor = toId;
  let totalKm = 0;
  let totalHours = 0;

  while (cursor !== fromId) {
    pathIds.unshift(cursor);
    const p = prev.get(cursor);
    if (!p) break;
    const fromNode = NODE_MAP.get(p.node)!;
    const toNode = NODE_MAP.get(cursor)!;
    steps.unshift({
      from: fromNode.name,
      to: toNode.name,
      distanceKm: p.edgeDist,
      speedKmh: p.speed,
    });
    totalKm += p.edgeDist;
    totalHours += p.edgeDist / p.speed;
    cursor = p.node;
  }
  pathIds.unshift(fromId);

  const waypoints = pathIds.map((id) => NODE_MAP.get(id)!);
  const roundedKm = Number(totalKm.toFixed(1));
  const estMin = Math.max(1, Math.round(totalHours * 60));

  return {
    origin,
    destination,
    distanceKm: roundedKm,
    estimatedMinutes: estMin,
    steps,
    waypoints,
    geometry: {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: waypoints.map((w) => [w.lng, w.lat]),
      },
      properties: {
        origin: origin.name,
        destination: destination.name,
        distanceKm: roundedKm,
        estimatedMinutes: estMin,
        mode,
      },
    },
  };
}
