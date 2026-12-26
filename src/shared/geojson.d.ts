declare namespace GeoJSON {
  type Position = [number, number] | [number, number, number];

  interface Point {
    type: 'Point';
    coordinates: [number, number];
  }

  interface LineString {
    type: 'LineString';
    coordinates: [number, number][];
  }

  interface Polygon {
    type: 'Polygon';
    coordinates: [number, number][][];
  }

  type Geometry = Point | LineString | Polygon;

  interface Feature<G extends Geometry = Geometry, P = Record<string, unknown>> {
    type: 'Feature';
    id?: string | number;
    geometry: G;
    properties: P;
  }

  interface FeatureCollection<G extends Geometry = Geometry, P = Record<string, unknown>> {
    type: 'FeatureCollection';
    features: Feature<G, P>[];
  }
}
