import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import {
  Compass,
  Database,
  Download,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  Navigation,
  Radar,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DEFAULT_LAYERS,
  POI_CATEGORY_COLORS,
  POI_CATEGORY_LABELS,
  POI_FEATURES,
  PROVINCE_FEATURES,
  RAILWAY_FEATURES,
  RIVER_FEATURES,
  ROAD_FEATURES,
  ROUTE_NODES,
  type LayerDefinition,
} from '../shared/javaSpatialData.ts';
import type { BufferAnalysisResult, RouteResult } from '../shared/geoMath.ts';

type BasemapId = 'osm-bright' | 'studio' | 'topo' | 'contrast' | 'mono';

interface BasemapTheme {
  id: BasemapId;
  name: string;
  water: string;
  land: string;
  neighborLand: string;
  neighborBorder: string;
  coastHalo: string;
  coastLine: string;
  border: string;
  road: string;
  grid: string;
}

const BASEMAPS: BasemapTheme[] = [
  {
    id: 'osm-bright',
    name: 'OSM Bright',
    water: '#a0c8f0',
    land: '#f8f4f0',
    neighborLand: '#efeae3',
    neighborBorder: '#bdb8ae',
    coastHalo: '#b8d7f5',
    coastLine: '#72b0e0',
    border: '#ac9cb4',
    road: '#5b564e',
    grid: '#90bce8',
  },
  {
    id: 'studio',
    name: 'Terang Studio',
    water: '#cfe3f0',
    land: '#ffffff',
    neighborLand: '#e2e8f0',
    neighborBorder: '#94a3b8',
    coastHalo: '#9cc8e0',
    coastLine: '#0f766e',
    border: '#64748b',
    road: '#475569',
    grid: '#bcd6e6',
  },
  {
    id: 'topo',
    name: 'Topografis Nusantara',
    water: '#d4e8f0',
    land: '#f3f5ee',
    neighborLand: '#e3e7de',
    neighborBorder: '#b6bfb0',
    coastHalo: '#a9cedc',
    coastLine: '#335c67',
    border: '#7e8f7c',
    road: '#334155',
    grid: '#bcd6e0',
  },
  {
    id: 'contrast',
    name: 'Kontras Tinggi',
    water: '#d7e7fb',
    land: '#ffffff',
    neighborLand: '#f1f5f9',
    neighborBorder: '#94a3b8',
    coastHalo: '#93c5fd',
    coastLine: '#0f172a',
    border: '#1e293b',
    road: '#0f172a',
    grid: '#bfdbfe',
  },
  {
    id: 'mono',
    name: 'Monokrom Vektor',
    water: '#eceef1',
    land: '#ffffff',
    neighborLand: '#e4e7eb',
    neighborBorder: '#cbd5e1',
    coastHalo: '#d1d5db',
    coastLine: '#27272a',
    border: '#71717a',
    road: '#27272a',
    grid: '#dde0e5',
  },
];

const QUICK_VIEWS = [
  { id: 'indonesia', label: 'Indonesia', center: [117.5, -2.3] as [number, number], zoom: 4.35 },
  { id: 'sumatera', label: 'Sumatera', center: [101.8, -0.5] as [number, number], zoom: 5.5 },
  { id: 'java', label: 'Pulau Jawa', center: [109.9, -7.15] as [number, number], zoom: 6.4 },
  { id: 'jakarta', label: 'Jabodetabek', center: [106.8272, -6.22] as [number, number], zoom: 10.5 },
  { id: 'kalimantan', label: 'Kalimantan', center: [114.2, 0.2] as [number, number], zoom: 5.7 },
  { id: 'sulawesi', label: 'Sulawesi', center: [120.8, -2.2] as [number, number], zoom: 5.8 },
  { id: 'balinusa', label: 'Bali–Nusa', center: [119.5, -8.7] as [number, number], zoom: 6.1 },
  { id: 'papua', label: 'Papua', center: [137.5, -4.2] as [number, number], zoom: 5.6 },
];

const ARCHIPELAGO_ISLAND_LABELS = [
  { name: 'SUMATERA', lng: 101.5, lat: -0.4 },
  { name: 'KALIMANTAN', lng: 114.1, lat: 0.1 },
  { name: 'SULAWESI', lng: 120.2, lat: -2.0 },
  { name: 'JAWA', lng: 109.6, lat: -7.2 },
  { name: 'BALI', lng: 115.2, lat: -8.35 },
  { name: 'MALUKU', lng: 128.8, lat: -3.2 },
  { name: 'PAPUA', lng: 137.2, lat: -4.2 },
];

const ARCHIPELAGO_SEA_LABELS = [
  { name: 'Laut Jawa', lng: 111.5, lat: -5.4 },
  { name: 'Selat Makassar', lng: 118.2, lat: -1.5 },
  { name: 'Laut Banda', lng: 127.0, lat: -6.0 },
  { name: 'Laut Flores', lng: 121.0, lat: -7.2 },
  { name: 'Samudra Hindia', lng: 105.0, lat: -10.5 },
  { name: 'Selat Malaka', lng: 101.0, lat: 2.5 },
];

const MAJOR_CITY_LABELS = [
  { name: 'Banda Aceh', lng: 95.32, lat: 5.55 },
  { name: 'Medan', lng: 98.67, lat: 3.59 },
  { name: 'Padang', lng: 100.35, lat: -0.95 },
  { name: 'Palembang', lng: 104.76, lat: -2.99 },
  { name: 'Pontianak', lng: 109.34, lat: -0.02 },
  { name: 'Balikpapan', lng: 116.85, lat: -1.24 },
  { name: 'Banjarmasin', lng: 114.59, lat: -3.32 },
  { name: 'Makassar', lng: 119.43, lat: -5.14 },
  { name: 'Manado', lng: 124.84, lat: 1.48 },
  { name: 'Denpasar', lng: 115.22, lat: -8.67 },
  { name: 'Mataram', lng: 116.12, lat: -8.58 },
  { name: 'Kupang', lng: 123.61, lat: -10.17 },
  { name: 'Ambon', lng: 128.18, lat: -3.7 },
  { name: 'Sorong', lng: 131.25, lat: -0.88 },
  { name: 'Jayapura', lng: 140.71, lat: -2.53 },
  { name: 'Merauke', lng: 140.4, lat: -8.49 },
];

const COLOR_SWATCHES = ['#0f766e', '#0284c7', '#475569', '#d97706', '#dc2626', '#7c3aed', '#0f172a'];

function buildGraticuleGeoJSON(): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (let lng = 90; lng <= 148; lng += 2) {
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[lng, -15], [lng, 12]] },
      properties: { kind: 'lon', val: lng },
    });
  }
  for (let lat = -14; lat <= 10; lat += 2) {
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[90, lat], [148, lat]] },
      properties: { kind: 'lat', val: lat },
    });
  }
  return { type: 'FeatureCollection', features };
}

interface MapStudioViewProps {
  onNotify: (title: string, message: string, severity?: 'info' | 'warning' | 'error') => void;
  onSaveAnalysis?: (payload: {
    title: string;
    analysisType: 'buffer' | 'route';
    summary: string;
    lat: number;
    lng: number;
    radiusKm: number;
  }) => Promise<void>;
  layers: LayerDefinition[];
  onLayersChange: (next: LayerDefinition[]) => void;
}

export function MapStudioView({ onNotify, onSaveAnalysis, layers, onLayersChange }: MapStudioViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const labelMarkersRef = useRef<maplibregl.Marker[]>([]);
  const bufferModeRef = useRef(false);
  const bufferRadiusRef = useRef(25);
  const bufferCategoryRef = useRef('semua');

  const [panelTab, setPanelTab] = useState<'layers' | 'buffer' | 'routing' | 'search'>('layers');
  const [basemapId, setBasemapId] = useState<BasemapId>('osm-bright');
  const [selectedLayerId, setSelectedLayerId] = useState<LayerDefinition['id']>('pois');
  const [activeZoom, setActiveZoom] = useState(4.35);
  const [cursorCoord, setCursorCoord] = useState<{ lng: number; lat: number }>({ lng: 106.8272, lat: -6.1754 });
  const [mapReady, setMapReady] = useState(false);

  // Buffer state
  const [bufferPickMode, setBufferPickMode] = useState(false);
  const [bufferCenter, setBufferCenter] = useState<{ lng: number; lat: number }>({ lng: 106.8272, lat: -6.1754 });
  const [bufferRadiusKm, setBufferRadiusKm] = useState(25);
  const [bufferCategory, setBufferCategory] = useState('semua');
  const [bufferResult, setBufferResult] = useState<BufferAnalysisResult | null>(null);
  const [bufferLoading, setBufferLoading] = useState(false);

  // Routing state
  const [routeFrom, setRouteFrom] = useState('jakarta');
  const [routeTo, setRouteTo] = useState('surabaya');
  const [routeMode, setRouteMode] = useState<'fastest' | 'shortest'>('fastest');
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState('semua');
  const [searchResults, setSearchResults] = useState<GeoJSON.Feature[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // Export state
  const [exporting, setExporting] = useState(false);

  // Live PostGIS + Martin MVT state
  interface PostgisStatusView {
    configured: boolean;
    connected: boolean;
    version: string | null;
    database: string | null;
    tileBackend?: 'postgis' | 'martin' | 'auto';
    martinConnected: boolean;
    hasOsmTables: boolean;
    hasLandPolygons: boolean;
    landPolygonTable: string | null;
    totalEstimatedFeatures: number;
    tables: Record<string, { exists: boolean; geomCol: string; estimatedRows: number }>;
    error: string | null;
  }
  const [postgisStatus, setPostgisStatus] = useState<PostgisStatusView | null>(null);
  const [postgisLoading, setPostgisLoading] = useState(false);
  const [showPostgisLayers, setShowPostgisLayers] = useState(true);
  const [showDemoLayers, setShowDemoLayers] = useState(true);
  const showDemoLayersRef = useRef(true);
  const postgisMountedRef = useRef(false);

  const postgisActive = Boolean(postgisStatus?.connected && postgisStatus?.hasOsmTables);

  useEffect(() => {
    showDemoLayersRef.current = showDemoLayers;
  }, [showDemoLayers]);

  const checkPostgisStatus = async (forceRefresh = false) => {
    setPostgisLoading(true);
    try {
      const resp = await fetch(forceRefresh ? '/api/v1/postgis/status?refresh=1' : '/api/v1/postgis/status');
      if (!resp.ok) return;
      const data = (await resp.json()) as PostgisStatusView;
      setPostgisStatus(data);
      // Automatically hide demo Java layers once live PostGIS tables are detected
      if (data.connected && data.hasOsmTables && !postgisMountedRef.current) {
        setShowDemoLayers(false);
        showDemoLayersRef.current = false;
      }
    } catch {
      // ignore unreachable status probe
    } finally {
      setPostgisLoading(false);
    }
  };

  const graticule = useMemo(() => buildGraticuleGeoJSON(), []);
  const activeBasemap = BASEMAPS.find((b) => b.id === basemapId) || BASEMAPS[0];
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];

  useEffect(() => {
    bufferModeRef.current = bufferPickMode;
    bufferRadiusRef.current = bufferRadiusKm;
    bufferCategoryRef.current = bufferCategory;
  }, [bufferPickMode, bufferRadiusKm, bufferCategory]);

  const executeBuffer = async (lng: number, lat: number, radiusKm: number, category: string) => {
    setBufferLoading(true);
    try {
      const resp = await fetch('/api/v1/buffer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lng, lat, radiusKm, category }),
      });
      if (!resp.ok) throw new Error('Gagal menjalankan analisis buffer.');
      const data = (await resp.json()) as BufferAnalysisResult;
      setBufferResult(data);
      const map = mapRef.current;
      if (map && map.getSource('buffer-src')) {
        (map.getSource('buffer-src') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: [data.bufferPolygon],
        });
      }
      if (map && map.getSource('buffer-center-src')) {
        (map.getSource('buffer-center-src') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [lng, lat] },
              properties: {},
            },
          ],
        });
      }
    } catch (err) {
      onNotify('Analisis Buffer Gagal', err instanceof Error ? err.message : 'Error tidak diketahui.', 'error');
    } finally {
      setBufferLoading(false);
    }
  };

  // Initialize MapLibre GL JS with 100% offline vector sources (NO online OSM tiles)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    // Ensure MapLibre GL v6 ESM worker resolves deterministically in dev, prod & sandboxed iframes
    const workerUrl = new URL('/maplibre-gl-worker.mjs', window.location.href).href;
    maplibregl.setWorkerUrl(workerUrl);

    const coastLayerCfg = layers.find((l) => l.id === 'coastline') || DEFAULT_LAYERS[0];
    const provLayerCfg = layers.find((l) => l.id === 'provinces') || DEFAULT_LAYERS[1];
    const riverLayerCfg = layers.find((l) => l.id === 'rivers') || DEFAULT_LAYERS[2];
    const roadLayerCfg = layers.find((l) => l.id === 'roads') || DEFAULT_LAYERS[3];
    const railLayerCfg = layers.find((l) => l.id === 'railways') || DEFAULT_LAYERS[4];
    const poiLayerCfg = layers.find((l) => l.id === 'pois') || DEFAULT_LAYERS[5];

    const style: maplibregl.StyleSpecification = {
      version: 8,
      name: 'NusaSpasial Offline Indonesia 1:10m Vector Style',
      sources: {
        graticule: { type: 'geojson', data: graticule, maxzoom: 12 },
        neighbors: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
          maxzoom: 18,
          tolerance: 0.02,
          buffer: 128,
        },
        indonesia: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
          maxzoom: 18,
          tolerance: 0.002,
          buffer: 256,
        },
        provinces: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: PROVINCE_FEATURES },
          maxzoom: 18,
          tolerance: 0.05,
        },
        rivers: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: RIVER_FEATURES },
          maxzoom: 18,
          tolerance: 0.05,
        },
        roads: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: ROAD_FEATURES },
          maxzoom: 18,
          tolerance: 0.05,
        },
        railways: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: RAILWAY_FEATURES },
          maxzoom: 18,
          tolerance: 0.05,
        },
        pois: {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: POI_FEATURES },
          cluster: poiLayerCfg.clustered,
          clusterMaxZoom: 11,
          clusterRadius: 46,
        },
        'buffer-src': {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        },
        'buffer-center-src': {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        },
        'route-src': {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        },
      },
      layers: [
        {
          id: 'bg-water',
          type: 'background',
          paint: { 'background-color': activeBasemap.water },
        },
        {
          id: 'graticule-lines',
          type: 'line',
          source: 'graticule',
          paint: {
            'line-color': activeBasemap.grid,
            'line-width': 0.7,
            'line-dasharray': [2, 3],
          },
        },
        {
          id: 'neighbors-land',
          type: 'fill',
          source: 'neighbors',
          paint: {
            'fill-color': activeBasemap.neighborLand,
            'fill-opacity': 0.95,
          },
        },
        {
          id: 'neighbors-coast',
          type: 'line',
          source: 'neighbors',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': activeBasemap.neighborBorder,
            'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.5, 10, 0.9, 18, 1.4],
          },
        },
        {
          id: 'indonesia-coast-halo',
          type: 'line',
          source: 'indonesia',
          layout: { visibility: coastLayerCfg.visible ? 'visible' : 'none', 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': activeBasemap.coastHalo,
            'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3.2, 8, 5, 14, 7.5, 18, 10],
            'line-opacity': 0.55,
          },
        },
        {
          id: 'indonesia-land',
          type: 'fill',
          source: 'indonesia',
          layout: { visibility: coastLayerCfg.visible ? 'visible' : 'none' },
          paint: {
            'fill-color': activeBasemap.land,
            'fill-opacity': coastLayerCfg.opacity,
          },
        },
        {
          id: 'indonesia-coastline',
          type: 'line',
          source: 'indonesia',
          layout: { visibility: coastLayerCfg.visible ? 'visible' : 'none', 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': coastLayerCfg.color,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              4,
              coastLayerCfg.lineWidth * 0.85,
              8,
              coastLayerCfg.lineWidth * 1.15,
              13,
              coastLayerCfg.lineWidth * 1.6,
              18,
              coastLayerCfg.lineWidth * 2.3,
            ],
            'line-opacity': 0.96,
          },
        },
        {
          id: 'provinces-fill',
          type: 'fill',
          source: 'provinces',
          layout: { visibility: provLayerCfg.visible ? 'visible' : 'none' },
          paint: {
            'fill-color': provLayerCfg.color,
            'fill-opacity': provLayerCfg.opacity,
          },
        },
        {
          id: 'provinces-outline',
          type: 'line',
          source: 'provinces',
          layout: { visibility: provLayerCfg.visible ? 'visible' : 'none' },
          paint: {
            'line-color': provLayerCfg.color,
            'line-width': provLayerCfg.lineWidth,
            'line-dasharray': [3, 2],
          },
        },
        {
          id: 'rivers-line',
          type: 'line',
          source: 'rivers',
          layout: { visibility: riverLayerCfg.visible ? 'visible' : 'none', 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': riverLayerCfg.color,
            'line-width': riverLayerCfg.lineWidth,
            'line-opacity': riverLayerCfg.opacity,
          },
        },
        {
          id: 'roads-line',
          type: 'line',
          source: 'roads',
          layout: { visibility: roadLayerCfg.visible ? 'visible' : 'none', 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': roadLayerCfg.color,
            'line-width': [
              'case',
              ['==', ['get', 'category'], 'jalan_tol'],
              roadLayerCfg.lineWidth * 1.25,
              roadLayerCfg.lineWidth * 0.85,
            ],
            'line-opacity': roadLayerCfg.opacity,
          },
        },
        {
          id: 'railways-line',
          type: 'line',
          source: 'railways',
          layout: { visibility: railLayerCfg.visible ? 'visible' : 'none' },
          paint: {
            'line-color': railLayerCfg.color,
            'line-width': railLayerCfg.lineWidth,
            'line-dasharray': [4, 2],
            'line-opacity': railLayerCfg.opacity,
          },
        },
        {
          id: 'buffer-fill',
          type: 'fill',
          source: 'buffer-src',
          paint: {
            'fill-color': '#0f766e',
            'fill-opacity': 0.14,
          },
        },
        {
          id: 'buffer-outline',
          type: 'line',
          source: 'buffer-src',
          paint: {
            'line-color': '#0f766e',
            'line-width': 2,
            'line-dasharray': [3, 2],
          },
        },
        {
          id: 'route-casing',
          type: 'line',
          source: 'route-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#ffffff',
            'line-width': 7,
          },
        },
        {
          id: 'route-line',
          type: 'line',
          source: 'route-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#0f766e',
            'line-width': 4,
          },
        },
        {
          id: 'pois-clusters',
          type: 'circle',
          source: 'pois',
          filter: ['has', 'point_count'],
          layout: { visibility: poiLayerCfg.visible ? 'visible' : 'none' },
          paint: {
            'circle-color': [
              'step',
              ['get', 'point_count'],
              '#0f766e',
              6,
              '#0284c7',
              15,
              '#0f172a',
            ],
            'circle-radius': ['step', ['get', 'point_count'], 15, 6, 20, 15, 25],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': poiLayerCfg.opacity,
          },
        },
        {
          id: 'pois-points',
          type: 'circle',
          source: 'pois',
          filter: ['!', ['has', 'point_count']],
          layout: { visibility: poiLayerCfg.visible ? 'visible' : 'none' },
          paint: {
            'circle-color': [
              'match',
              ['get', 'category'],
              'transportasi',
              POI_CATEGORY_COLORS.transportasi,
              'kesehatan',
              POI_CATEGORY_COLORS.kesehatan,
              'pendidikan',
              POI_CATEGORY_COLORS.pendidikan,
              'pemerintahan',
              POI_CATEGORY_COLORS.pemerintahan,
              'niaga',
              POI_CATEGORY_COLORS.niaga,
              'energi',
              POI_CATEGORY_COLORS.energi,
              'logistik',
              POI_CATEGORY_COLORS.logistik,
              poiLayerCfg.color,
            ],
            'circle-radius': 6,
            'circle-stroke-width': 1.8,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': poiLayerCfg.opacity,
          },
        },
        {
          id: 'buffer-center',
          type: 'circle',
          source: 'buffer-center-src',
          paint: {
            'circle-color': '#0f766e',
            'circle-radius': 6,
            'circle-stroke-width': 3,
            'circle-stroke-color': '#ffffff',
          },
        },
      ],
    };

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style,
      center: [117.5, -2.3],
      zoom: 4.35,
      minZoom: 3.5,
      maxZoom: 18,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');

    const syncLabels = () => {
      labelMarkersRef.current.forEach((m) => m.remove());
      labelMarkersRef.current = [];

      const zoom = map.getZoom();
      setActiveZoom(Number(zoom.toFixed(1)));

      // Archipelago Island & Sea Labels (offline HTML, zero external glyphs)
      if (zoom <= 6.2) {
        for (const island of ARCHIPELAGO_ISLAND_LABELS) {
          const el = document.createElement('div');
          el.className =
            'pointer-events-none select-none font-display text-[10px] font-semibold tracking-[0.14em] text-slate-600/80';
          el.textContent = island.name;
          labelMarkersRef.current.push(
            new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([island.lng, island.lat]).addTo(map)
          );
        }
        for (const sea of ARCHIPELAGO_SEA_LABELS) {
          const el = document.createElement('div');
          el.className =
            'pointer-events-none select-none text-[10px] italic tracking-wide text-sky-900/55';
          el.textContent = sea.name;
          labelMarkersRef.current.push(
            new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([sea.lng, sea.lat]).addTo(map)
          );
        }
      }

      // Outer-island major city labels
      if (zoom >= 4.6 && zoom <= 9.2) {
        for (const city of MAJOR_CITY_LABELS) {
          const el = document.createElement('div');
          el.className =
            'pointer-events-none select-none flex items-center gap-1 rounded bg-white/75 px-1.5 py-0.5 text-[10px] font-medium text-slate-700';
          const dot = document.createElement('span');
          dot.className = 'inline-block h-1.5 w-1.5 rounded-full bg-slate-500';
          const text = document.createElement('span');
          text.textContent = city.name;
          el.append(dot, text);
          labelMarkersRef.current.push(
            new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([city.lng, city.lat]).addTo(map)
          );
        }
      }

      // Crisp offline HTML labels for major Java cities
      if (zoom >= 5.3 && zoom <= 8.8) {
        for (const city of [
          { name: 'Jakarta', lng: 106.83, lat: -6.08 },
          { name: 'Bandung', lng: 107.61, lat: -7.02 },
          { name: 'Cirebon', lng: 108.55, lat: -6.58 },
          { name: 'Semarang', lng: 110.42, lat: -6.84 },
          { name: 'Yogyakarta', lng: 110.36, lat: -7.95 },
          { name: 'Surabaya', lng: 112.75, lat: -7.12 },
          { name: 'Malang', lng: 112.63, lat: -8.12 },
        ]) {
          const el = document.createElement('div');
          el.className =
            'pointer-events-none select-none rounded bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-800 shadow-xs';
          el.textContent = city.name;
          const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([city.lng, city.lat])
            .addTo(map);
          labelMarkersRef.current.push(marker);
        }
      }

      // Numeric count badges for active demo clusters rendered offline via HTML markers
      if (showDemoLayersRef.current && map.getLayer('pois-clusters') && map.getLayoutProperty('pois-clusters', 'visibility') !== 'none') {
        const clusterFeatures = map.queryRenderedFeatures({ layers: ['pois-clusters'] });
        const seen = new Set<string>();
        for (const cf of clusterFeatures) {
          const cid = String(cf.properties?.cluster_id ?? '');
          if (!cid || seen.has(cid)) continue;
          seen.add(cid);
          const count = Number(cf.properties?.point_count ?? 0);
          const geom = cf.geometry as GeoJSON.Point;
          if (!geom || !Array.isArray(geom.coordinates)) continue;
          const el = document.createElement('div');
          el.className =
            'pointer-events-none select-none font-mono text-[11px] font-semibold text-white tabular-nums';
          el.textContent = String(count);
          const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([geom.coordinates[0], geom.coordinates[1]])
            .addTo(map);
          labelMarkersRef.current.push(marker);
        }
      }
    };

    let disposed = false;
    let mapLoaded = false;
    let pendingIndonesia: GeoJSON.FeatureCollection | null = null;
    let pendingNeighbors: GeoJSON.FeatureCollection | null = null;

    const applyPendingCoastlines = () => {
      if (disposed || !mapLoaded) return;
      if (pendingNeighbors) {
        const src = map.getSource('neighbors') as maplibregl.GeoJSONSource | undefined;
        if (src) {
          src.setData(pendingNeighbors);
          pendingNeighbors = null;
        }
      }
      if (pendingIndonesia) {
        const src = map.getSource('indonesia') as maplibregl.GeoJSONSource | undefined;
        if (src) {
          src.setData(pendingIndonesia);
          pendingIndonesia = null;
        }
      }
    };

    const loadCoastlineGeoJSON = async () => {
      try {
        const [indResp, nbrResp] = await Promise.all([
          fetch('/data/indonesia_coastline.geojson'),
          fetch('/data/neighbors_coastline.geojson'),
        ]);
        if (!indResp.ok) throw new Error(`HTTP ${indResp.status} saat memuat garis pantai Indonesia`);
        const indData = (await indResp.json()) as GeoJSON.FeatureCollection;
        if (disposed) return;
        pendingIndonesia = indData;
        if (nbrResp.ok) {
          pendingNeighbors = (await nbrResp.json()) as GeoJSON.FeatureCollection;
        }
        applyPendingCoastlines();
      } catch (err) {
        if (!disposed) {
          console.error('Gagal memuat GeoJSON garis pantai:', err);
          onNotify(
            'Garis Pantai Gagal Dimuat',
            err instanceof Error ? err.message : 'Tidak dapat membaca berkas GeoJSON lokal.',
            'error'
          );
        }
      }
    };

    void loadCoastlineGeoJSON();

    map.on('load', () => {
      mapLoaded = true;
      map.resize();
      applyPendingCoastlines();
      setMapReady(true);
      syncLabels();
    });

    map.on('error', (ev: maplibregl.ErrorEvent) => {
      console.error('MapLibre error:', ev?.error || ev);
    });

    map.on('idle', syncLabels);
    map.on('moveend', syncLabels);
    map.on('mousemove', (e: maplibregl.MapMouseEvent) => {
      setCursorCoord({ lng: Number(e.lngLat.lng.toFixed(4)), lat: Number(e.lngLat.lat.toFixed(4)) });
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      if (bufferModeRef.current) {
        const lng = Number(e.lngLat.lng.toFixed(4));
        const lat = Number(e.lngLat.lat.toFixed(4));
        setBufferCenter({ lng, lat });
        void executeBuffer(lng, lat, bufferRadiusRef.current, bufferCategoryRef.current);
      }
    });

    // Zoom into cluster on click
    map.on('click', 'pois-clusters', async (e: maplibregl.MapLayerMouseEvent) => {
      if (bufferModeRef.current) return;
      const features = map.queryRenderedFeatures(e.point, { layers: ['pois-clusters'] });
      const f = features[0];
      if (!f) return;
      const clusterId = f.properties?.cluster_id;
      const source = map.getSource('pois') as maplibregl.GeoJSONSource;
      try {
        const zoom = await source.getClusterExpansionZoom(Number(clusterId));
        const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        map.easeTo({ center: coords, zoom });
      } catch {
        // ignore expansion errors
      }
    });

    // Show clean popup for individual POI
    map.on('click', 'pois-points', (e: maplibregl.MapLayerMouseEvent) => {
      if (bufferModeRef.current) return;
      const f = e.features?.[0];
      if (!f) return;
      const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      const props = f.properties || {};
      const catLabel = POI_CATEGORY_LABELS[String(props.category)] || String(props.category || '');
      const wrap = document.createElement('div');
      wrap.className = 'min-w-[180px]';
      const titleEl = document.createElement('div');
      titleEl.className = 'text-xs font-semibold text-slate-900';
      titleEl.textContent = String(props.name || 'POI');
      const metaEl = document.createElement('div');
      metaEl.className = 'mt-1 text-[11px] text-slate-600';
      metaEl.textContent = `${catLabel} · ${props.city || ''}`;
      const capEl = document.createElement('div');
      capEl.className = 'mt-1 text-[11px] text-slate-500';
      capEl.textContent = String(props.capacity || props.province || '');
      const coordEl = document.createElement('div');
      coordEl.className = 'mt-1.5 font-mono text-[10px] text-slate-500 tabular-nums';
      coordEl.textContent = `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
      wrap.append(titleEl, metaEl, capEl, coordEl);

      new maplibregl.Popup({ offset: 12 }).setLngLat(coords).setDOMContent(wrap).addTo(map);
    });

    // Province click popup
    map.on('click', 'provinces-fill', (e: maplibregl.MapLayerMouseEvent) => {
      if (bufferModeRef.current) return;
      const poiHit = map.queryRenderedFeatures(e.point, { layers: ['pois-points', 'pois-clusters'] });
      if (poiHit.length > 0) return;
      const f = e.features?.[0];
      if (!f) return;
      const props = f.properties || {};
      const wrap = document.createElement('div');
      const titleEl = document.createElement('div');
      titleEl.className = 'text-xs font-semibold text-slate-900';
      titleEl.textContent = String(props.name || 'Provinsi');
      const subEl = document.createElement('div');
      subEl.className = 'mt-1 text-[11px] text-slate-600 tabular-nums';
      const pop = Number(props.population || 0).toLocaleString('id-ID');
      const area = Number(props.areaKm2 || 0).toLocaleString('id-ID');
      subEl.textContent = `Ibu kota: ${props.city || '-'} · Populasi: ${pop} · Luas: ${area} km²`;
      wrap.append(titleEl, subEl);
      new maplibregl.Popup({ offset: 8 }).setLngLat(e.lngLat).setDOMContent(wrap).addTo(map);
    });

    map.on('mouseenter', 'pois-points', () => {
      if (!bufferModeRef.current) map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'pois-points', () => {
      if (!bufferModeRef.current) map.getCanvas().style.cursor = '';
    });
    map.on('mouseenter', 'pois-clusters', () => {
      if (!bufferModeRef.current) map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'pois-clusters', () => {
      if (!bufferModeRef.current) map.getCanvas().style.cursor = '';
    });

    mapRef.current = map;
    return () => {
      disposed = true;
      labelMarkersRef.current.forEach((m) => m.remove());
      labelMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update cursor when buffer pick mode toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = bufferPickMode ? 'crosshair' : '';
  }, [bufferPickMode]);

  // Probe live PostGIS status once map initializes
  useEffect(() => {
    if (!mapReady) return;
    void checkPostgisStatus(false);
  }, [mapReady]);

  // Mount real PostGIS / Martin MVT vector layers whenever PostGIS has imported planet_osm_* tables
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !postgisStatus?.connected || !postgisStatus.hasOsmTables) return;
    if (postgisMountedRef.current) return;

    const origin = window.location.origin;
    const beforeId = map.getLayer('buffer-fill') ? 'buffer-fill' : undefined;
    const vis = showPostgisLayers ? 'visible' : 'none';

    const tbl = postgisStatus.tables;
    const hasLandPoly = Boolean(postgisStatus.hasLandPolygons && tbl.land_polygons?.exists);

    // Mount precision PostGIS land polygons (replacing coarse 1:10m GeoJSON coastline completely)
    if (hasLandPoly && !map.getSource('pg-land-src')) {
      map.addSource('pg-land-src', {
        type: 'vector',
        tiles: [`${origin}/api/v1/tiles/land_polygons/{z}/{x}/{y}`],
        minzoom: 3,
        maxzoom: 18,
      });

      const landBeforeId = map.getLayer('provinces-fill') ? 'provinces-fill' : beforeId;
      map.addLayer(
        {
          id: 'pg-land-polygons-fill',
          type: 'fill',
          source: 'pg-land-src',
          'source-layer': 'land_polygons',
          layout: { visibility: vis },
          paint: {
            'fill-color': activeBasemap.land,
            'fill-opacity': 1,
          },
        },
        landBeforeId
      );

      if (!tbl.planet_osm_line?.exists) {
        map.addLayer(
          {
            id: 'pg-land-polygons-outline',
            type: 'line',
            source: 'pg-land-src',
            'source-layer': 'land_polygons',
            layout: { visibility: vis, 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': activeBasemap.coastLine,
              'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.7, 8, 1.0, 14, 1.4],
              'line-opacity': 0.9,
            },
          },
          landBeforeId
        );
      }

      for (const coarseId of [
        'neighbors-land',
        'neighbors-coast',
        'indonesia-land',
        'indonesia-coast-halo',
        'indonesia-coastline',
      ]) {
        if (map.getLayer(coarseId)) {
          map.setLayoutProperty(coarseId, 'visibility', 'none');
        }
      }
    }

    if (tbl.planet_osm_polygon?.exists && !map.getSource('pg-polygon-src')) {
      map.addSource('pg-polygon-src', {
        type: 'vector',
        tiles: [`${origin}/api/v1/tiles/planet_osm_polygon/{z}/{x}/{y}`],
        minzoom: 4,
        maxzoom: 18,
      });

      map.addLayer(
        {
          id: 'pg-landuse-fill',
          type: 'fill',
          source: 'pg-polygon-src',
          'source-layer': 'planet_osm_polygon',
          minzoom: 5,
          filter: [
            'in',
            ['get', 'landuse'],
            ['literal', ['residential', 'industrial', 'commercial', 'retail', 'farmland', 'cemetery', 'quarry', 'military', 'construction']],
          ],
          layout: { visibility: vis },
          paint: {
            'fill-color': [
              'match',
              ['get', 'landuse'],
              'residential',
              '#ede7de',
              'industrial',
              '#e6d8e4',
              'commercial',
              '#f4e1dc',
              'retail',
              '#f1d7d2',
              'farmland',
              '#eef0d5',
              'cemetery',
              '#d7e5c9',
              'military',
              '#f0dede',
              'quarry',
              '#e1ddd6',
              'construction',
              '#e3dfd7',
              '#ede7de',
            ],
            'fill-opacity': 0.85,
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-green-fill',
          type: 'fill',
          source: 'pg-polygon-src',
          'source-layer': 'planet_osm_polygon',
          minzoom: 5,
          filter: [
            'any',
            ['in', ['get', 'natural'], ['literal', ['wood', 'forest', 'grassland', 'wetland', 'scrub', 'heath']]],
            ['in', ['get', 'landuse'], ['literal', ['forest', 'grass', 'meadow', 'orchard']]],
            ['in', ['get', 'leisure'], ['literal', ['park', 'nature_reserve', 'garden', 'recreation_ground', 'golf_course']]],
            ['==', ['get', 'boundary'], 'national_park'],
          ],
          layout: { visibility: vis },
          paint: {
            'fill-color': [
              'match',
              ['get', 'natural'],
              'wetland',
              '#cce3d8',
              'wood',
              '#c8e6a8',
              'forest',
              '#c8e6a8',
              'grassland',
              '#d8ecc0',
              '#cdebb0',
            ],
            'fill-opacity': 0.82,
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-water-fill',
          type: 'fill',
          source: 'pg-polygon-src',
          'source-layer': 'planet_osm_polygon',
          minzoom: 5,
          filter: [
            'any',
            ['==', ['get', 'natural'], 'water'],
            ['has', 'water'],
            ['in', ['get', 'landuse'], ['literal', ['reservoir', 'basin']]],
          ],
          layout: { visibility: vis },
          paint: {
            'fill-color': '#a0c8f0',
            'fill-opacity': 1,
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-buildings-fill',
          type: 'fill',
          source: 'pg-polygon-src',
          'source-layer': 'planet_osm_polygon',
          minzoom: 12,
          filter: ['all', ['has', 'building'], ['!=', ['get', 'building'], 'no']],
          layout: { visibility: vis },
          paint: {
            'fill-color': '#dfd8ce',
            'fill-opacity': 0.92,
            'fill-outline-color': '#c9c0b3',
          },
        },
        beforeId
      );
    }

    if (tbl.planet_osm_line?.exists && !map.getSource('pg-line-src')) {
      map.addSource('pg-line-src', {
        type: 'vector',
        tiles: [`${origin}/api/v1/tiles/planet_osm_line/{z}/{x}/{y}`],
        minzoom: 4,
        maxzoom: 18,
      });

      map.addLayer(
        {
          id: 'pg-waterway-line',
          type: 'line',
          source: 'pg-line-src',
          'source-layer': 'planet_osm_line',
          minzoom: 5,
          filter: ['has', 'waterway'],
          layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#8dc0ed',
            'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.7, 9, 1.4, 13, 2.3, 17, 4.2],
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-streets-casing',
          type: 'line',
          source: 'pg-line-src',
          'source-layer': 'planet_osm_line',
          minzoom: 9.5,
          filter: ['has', 'highway'],
          layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'highway'],
              'motorway',
              '#c9774d',
              'motorway_link',
              '#c9774d',
              'trunk',
              '#c98850',
              'trunk_link',
              '#c98850',
              'primary',
              '#d1a858',
              'primary_link',
              '#d1a858',
              'secondary',
              '#c8c2b6',
              'secondary_link',
              '#c8c2b6',
              'tertiary',
              '#c8c2b6',
              'tertiary_link',
              '#c8c2b6',
              '#d2ccc2',
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              9.5,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                2.0,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                1.5,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                1.0,
                0.7,
              ],
              12,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                4.4,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                3.4,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                2.2,
                1.5,
              ],
              15,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                7.6,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                5.8,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                4.0,
                2.6,
              ],
              17,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                11.6,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                8.8,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                6.4,
                4.0,
              ],
            ],
            'line-opacity': 0.95,
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-streets-line',
          type: 'line',
          source: 'pg-line-src',
          'source-layer': 'planet_osm_line',
          minzoom: 9.5,
          filter: ['has', 'highway'],
          layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'highway'],
              'motorway',
              '#f3b07c',
              'motorway_link',
              '#f6c49a',
              'trunk',
              '#f6c98e',
              'trunk_link',
              '#f9daa8',
              'primary',
              '#f9e08c',
              'primary_link',
              '#fbeaa8',
              'secondary',
              '#fef7d2',
              'secondary_link',
              '#fef7d2',
              'tertiary',
              '#ffffff',
              'tertiary_link',
              '#ffffff',
              'residential',
              '#ffffff',
              'unclassified',
              '#ffffff',
              'living_street',
              '#fcfbfa',
              '#f7f5f2',
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              9.5,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                1.2,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                0.85,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                0.55,
                0.4,
              ],
              12,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                3.0,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                2.2,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                1.2,
                0.85,
              ],
              15,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                5.6,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                4.2,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                2.6,
                1.5,
              ],
              17,
              [
                'match',
                ['get', 'highway'],
                ['motorway', 'motorway_link', 'trunk', 'trunk_link'],
                9.0,
                ['primary', 'primary_link', 'secondary', 'secondary_link'],
                6.8,
                ['tertiary', 'tertiary_link', 'unclassified', 'residential'],
                4.6,
                2.6,
              ],
            ],
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-osm-coastline',
          type: 'line',
          source: 'pg-line-src',
          'source-layer': 'planet_osm_line',
          minzoom: 4,
          filter: ['==', ['get', 'natural'], 'coastline'],
          layout: { visibility: vis, 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#67a4d8',
            'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.8, 8, 1.15, 12, 1.55, 16, 2.0],
          },
        },
        map.getLayer('pg-streets-casing') ? 'pg-streets-casing' : beforeId
      );
    }

    if (tbl.planet_osm_roads?.exists && !map.getSource('pg-roads-src')) {
      map.addSource('pg-roads-src', {
        type: 'vector',
        tiles: [`${origin}/api/v1/tiles/planet_osm_roads/{z}/{x}/{y}`],
        minzoom: 3,
        maxzoom: 18,
      });

      map.addLayer(
        {
          id: 'pg-boundary-line',
          type: 'line',
          source: 'pg-roads-src',
          'source-layer': 'planet_osm_roads',
          minzoom: 4,
          filter: ['==', ['get', 'boundary'], 'administrative'],
          layout: { visibility: vis },
          paint: {
            'line-color': '#ac9cb4',
            'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.65, 8, 1.0, 12, 1.4],
            'line-dasharray': [3, 2],
            'line-opacity': 0.7,
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-roads-casing',
          type: 'line',
          source: 'pg-roads-src',
          'source-layer': 'planet_osm_roads',
          minzoom: 3,
          maxzoom: 10,
          filter: ['has', 'highway'],
          layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'highway'],
              'motorway',
              '#c9774d',
              'trunk',
              '#c98850',
              'primary',
              '#d1a858',
              '#c8c2b6',
            ],
            'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.5, 6, 2.3, 9.5, 3.2],
            'line-opacity': 0.85,
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-roads-line',
          type: 'line',
          source: 'pg-roads-src',
          'source-layer': 'planet_osm_roads',
          minzoom: 3,
          maxzoom: 10,
          filter: ['has', 'highway'],
          layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'highway'],
              'motorway',
              '#f3b07c',
              'motorway_link',
              '#f3b07c',
              'trunk',
              '#f6c98e',
              'trunk_link',
              '#f6c98e',
              'primary',
              '#f9e08c',
              'primary_link',
              '#f9e08c',
              'secondary',
              '#fef7d2',
              'secondary_link',
              '#fef7d2',
              'tertiary',
              '#ffffff',
              '#ffffff',
            ],
            'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 6, 1.4, 9.5, 2.1],
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-railway-line',
          type: 'line',
          source: 'pg-roads-src',
          'source-layer': 'planet_osm_roads',
          minzoom: 4,
          filter: ['==', ['get', 'railway'], 'rail'],
          layout: { visibility: vis },
          paint: {
            'line-color': '#9e9b95',
            'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.8, 9, 1.4, 14, 2.0],
            'line-opacity': 0.9,
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'pg-railway-ties',
          type: 'line',
          source: 'pg-roads-src',
          'source-layer': 'planet_osm_roads',
          minzoom: 8,
          filter: ['==', ['get', 'railway'], 'rail'],
          layout: { visibility: vis },
          paint: {
            'line-color': '#ffffff',
            'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.65, 14, 1.1],
            'line-dasharray': [3, 3],
          },
        },
        beforeId
      );
    }

    if (tbl.planet_osm_point?.exists && !map.getSource('pg-point-src')) {
      map.addSource('pg-point-src', {
        type: 'vector',
        tiles: [`${origin}/api/v1/tiles/planet_osm_point/{z}/{x}/{y}`],
        minzoom: 3,
        maxzoom: 18,
      });

      map.addLayer(
        {
          id: 'pg-points-circle',
          type: 'circle',
          source: 'pg-point-src',
          'source-layer': 'planet_osm_point',
          minzoom: 3,
          layout: { visibility: vis },
          paint: {
            'circle-color': [
              'match',
              ['get', 'category'],
              'kesehatan',
              POI_CATEGORY_COLORS.kesehatan,
              'pendidikan',
              POI_CATEGORY_COLORS.pendidikan,
              'transportasi',
              POI_CATEGORY_COLORS.transportasi,
              'pemerintahan',
              POI_CATEGORY_COLORS.pemerintahan,
              'niaga',
              POI_CATEGORY_COLORS.niaga,
              'energi',
              POI_CATEGORY_COLORS.energi,
              'logistik',
              POI_CATEGORY_COLORS.logistik,
              'wilayah',
              '#5b564e',
              '#0f766e',
            ],
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 1.8, 8, 2.5, 12, 3.2, 16, 4.6],
            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 10, 0.9, 15, 1.2],
            'circle-stroke-color': '#ffffff',
            'circle-opacity': 0.88,
          },
        },
        beforeId
      );

      map.on('click', 'pg-points-circle', (e: maplibregl.MapLayerMouseEvent) => {
        if (bufferModeRef.current) return;
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties || {};
        const wrap = document.createElement('div');
        wrap.className = 'min-w-[180px]';
        const titleEl = document.createElement('div');
        titleEl.className = 'text-xs font-semibold text-slate-900';
        titleEl.textContent = String(props.name || 'Titik OSM');
        const metaEl = document.createElement('div');
        metaEl.className = 'mt-1 text-[11px] text-slate-600';
        metaEl.textContent = String(props.category || props.place || 'PostGIS OSM');
        const idEl = document.createElement('div');
        idEl.className = 'mt-1 font-mono text-[10px] text-slate-500';
        idEl.textContent = `OSM ID: ${props.osm_id || '-'}`;
        wrap.append(titleEl, metaEl, idEl);
        new maplibregl.Popup({ offset: 10 }).setLngLat(e.lngLat).setDOMContent(wrap).addTo(map);
      });
    }

    // When precision land_polygons is absent, cross-fade coarse 1:10m GeoJSON land/outline
    // so coastal roads at z10-z18 (incl. z12) never sit inside misaligned blue ocean polygons.
    if (!hasLandPoly && tbl.planet_osm_line?.exists) {
      if (map.getLayer('indonesia-coastline')) {
        map.setPaintProperty('indonesia-coastline', 'line-opacity', [
          'interpolate',
          ['linear'],
          ['zoom'],
          6.0,
          0.85,
          7.5,
          0,
        ]);
      }
      if (map.getLayer('indonesia-coast-halo')) {
        map.setPaintProperty('indonesia-coast-halo', 'line-opacity', [
          'interpolate',
          ['linear'],
          ['zoom'],
          6.0,
          0.45,
          7.5,
          0,
        ]);
      }
      if (map.getLayer('bg-water')) {
        map.setPaintProperty('bg-water', 'background-color', [
          'interpolate',
          ['linear'],
          ['zoom'],
          8.5,
          activeBasemap.water,
          10.0,
          activeBasemap.land,
        ]);
      }
      if (map.getLayer('indonesia-land')) {
        map.setPaintProperty('indonesia-land', 'fill-opacity', [
          'interpolate',
          ['linear'],
          ['zoom'],
          8.5,
          1,
          10.0,
          0,
        ]);
      }
      if (map.getLayer('neighbors-land')) {
        map.setPaintProperty('neighbors-land', 'fill-opacity', [
          'interpolate',
          ['linear'],
          ['zoom'],
          8.5,
          0.95,
          10.0,
          0,
        ]);
      }
      if (map.getLayer('neighbors-coast')) {
        map.setPaintProperty('neighbors-coast', 'line-opacity', [
          'interpolate',
          ['linear'],
          ['zoom'],
          8.5,
          1,
          10.0,
          0,
        ]);
      }
    }

    const bindFeaturePopup = (layerId: string, fallbackTitle: string, detailKey: string, detailLabel: string) => {
      if (!map.getLayer(layerId)) return;
      map.on('click', layerId, (e: maplibregl.MapLayerMouseEvent) => {
        if (bufferModeRef.current) return;
        if (map.getLayer('pg-points-circle') && map.queryRenderedFeatures(e.point, { layers: ['pg-points-circle'] }).length > 0) {
          return;
        }
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties || {};
        const wrap = document.createElement('div');
        wrap.className = 'min-w-[170px]';
        const titleEl = document.createElement('div');
        titleEl.className = 'text-xs font-semibold text-slate-900';
        titleEl.textContent = String(props.name || fallbackTitle);
        const metaEl = document.createElement('div');
        metaEl.className = 'mt-1 text-[11px] text-slate-600';
        metaEl.textContent = `${detailLabel}: ${String(props[detailKey] || '-')}`;
        const idEl = document.createElement('div');
        idEl.className = 'mt-1 font-mono text-[10px] text-slate-500';
        idEl.textContent = `OSM ID: ${props.osm_id || '-'}`;
        wrap.append(titleEl, metaEl, idEl);
        new maplibregl.Popup({ offset: 8 }).setLngLat(e.lngLat).setDOMContent(wrap).addTo(map);
      });
    };

    bindFeaturePopup('pg-roads-line', 'Jalan OSM', 'highway', 'Kelas');
    bindFeaturePopup('pg-streets-line', 'Jalan Lokal OSM', 'highway', 'Kelas');
    bindFeaturePopup('pg-waterway-line', 'Sungai OSM', 'waterway', 'Tipe');
    bindFeaturePopup('pg-buildings-fill', 'Bangunan OSM', 'building', 'Jenis');

    postgisMountedRef.current = true;
    onNotify(
      'PostGIS Terhubung',
      `Menampilkan vector tile live dari ${postgisStatus.totalEstimatedFeatures.toLocaleString('id-ID')} fitur OSM.`,
      'info'
    );
  }, [mapReady, postgisStatus, showPostgisLayers, onNotify]);

  // Toggle visibility of live PostGIS OSM layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !postgisMountedRef.current) return;
    const vis = showPostgisLayers ? 'visible' : 'none';
    for (const id of [
      'pg-land-polygons-fill',
      'pg-land-polygons-outline',
      'pg-landuse-fill',
      'pg-green-fill',
      'pg-water-fill',
      'pg-buildings-fill',
      'pg-waterway-line',
      'pg-streets-casing',
      'pg-streets-line',
      'pg-osm-coastline',
      'pg-boundary-line',
      'pg-roads-casing',
      'pg-roads-line',
      'pg-railway-line',
      'pg-railway-ties',
      'pg-points-circle',
    ]) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', vis);
      }
    }
  }, [showPostgisLayers, mapReady]);

  // Apply basemap theme dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const useCoarseFade =
      Boolean(postgisStatus?.connected && postgisStatus?.hasOsmTables && !postgisStatus?.hasLandPolygons && postgisStatus?.tables?.planet_osm_line?.exists);
    map.setPaintProperty(
      'bg-water',
      'background-color',
      useCoarseFade
        ? ['interpolate', ['linear'], ['zoom'], 8.5, activeBasemap.water, 10.0, activeBasemap.land]
        : activeBasemap.water
    );
    map.setPaintProperty('graticule-lines', 'line-color', activeBasemap.grid);
    map.setPaintProperty('neighbors-land', 'fill-color', activeBasemap.neighborLand);
    map.setPaintProperty('neighbors-coast', 'line-color', activeBasemap.neighborBorder);
    map.setPaintProperty('indonesia-land', 'fill-color', activeBasemap.land);
    map.setPaintProperty('indonesia-coast-halo', 'line-color', activeBasemap.coastHalo);
    if (map.getLayer('pg-land-polygons-fill')) {
      map.setPaintProperty('pg-land-polygons-fill', 'fill-color', activeBasemap.land);
    }
    if (map.getLayer('pg-land-polygons-outline')) {
      map.setPaintProperty('pg-land-polygons-outline', 'line-color', activeBasemap.coastLine);
    }
  }, [activeBasemap, mapReady, postgisStatus?.connected, postgisStatus?.hasOsmTables, postgisStatus?.hasLandPolygons, postgisStatus?.tables?.planet_osm_line?.exists]);

  // Apply dynamic layer style changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const hasPostgisLand = Boolean(postgisStatus?.hasLandPolygons);
    const useCoarseFade =
      Boolean(postgisStatus?.connected && postgisStatus?.hasOsmTables && !hasPostgisLand && postgisStatus?.tables?.planet_osm_line?.exists);

    for (const l of layers) {
      const vis = l.visible ? 'visible' : 'none';
      const demoVis = l.visible && showDemoLayers ? 'visible' : 'none';
      if (l.id === 'coastline') {
        const coarseVis = hasPostgisLand ? 'none' : vis;
        map.setLayoutProperty('indonesia-land', 'visibility', coarseVis);
        map.setLayoutProperty('indonesia-coast-halo', 'visibility', coarseVis);
        map.setLayoutProperty('indonesia-coastline', 'visibility', coarseVis);
        map.setPaintProperty(
          'indonesia-land',
          'fill-opacity',
          useCoarseFade ? ['interpolate', ['linear'], ['zoom'], 8.5, l.opacity, 10.0, 0] : l.opacity
        );
        if (useCoarseFade) {
          map.setPaintProperty('indonesia-coastline', 'line-opacity', ['interpolate', ['linear'], ['zoom'], 6.0, 0.85, 7.5, 0]);
          map.setPaintProperty('indonesia-coast-halo', 'line-opacity', ['interpolate', ['linear'], ['zoom'], 6.0, 0.45, 7.5, 0]);
          map.setPaintProperty('neighbors-land', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 8.5, 0.95, 10.0, 0]);
          map.setPaintProperty('neighbors-coast', 'line-opacity', ['interpolate', ['linear'], ['zoom'], 8.5, 1, 10.0, 0]);
        }
        map.setPaintProperty('indonesia-coastline', 'line-color', basemapId === 'osm-bright' ? activeBasemap.coastLine : l.color);
        map.setPaintProperty('indonesia-coastline', 'line-width', [
          'interpolate',
          ['linear'],
          ['zoom'],
          4,
          l.lineWidth * 0.85,
          8,
          l.lineWidth * 1.15,
          13,
          l.lineWidth * 1.6,
          18,
          l.lineWidth * 2.3,
        ]);
      } else if (l.id === 'provinces') {
        map.setLayoutProperty('provinces-fill', 'visibility', demoVis);
        map.setLayoutProperty('provinces-outline', 'visibility', demoVis);
        map.setPaintProperty('provinces-fill', 'fill-color', l.color);
        map.setPaintProperty('provinces-fill', 'fill-opacity', l.opacity);
        map.setPaintProperty('provinces-outline', 'line-color', l.color);
        map.setPaintProperty('provinces-outline', 'line-width', l.lineWidth);
      } else if (l.id === 'rivers') {
        map.setLayoutProperty('rivers-line', 'visibility', demoVis);
        map.setPaintProperty('rivers-line', 'line-color', l.color);
        map.setPaintProperty('rivers-line', 'line-opacity', l.opacity);
        map.setPaintProperty('rivers-line', 'line-width', l.lineWidth);
      } else if (l.id === 'roads') {
        map.setLayoutProperty('roads-line', 'visibility', demoVis);
        map.setPaintProperty('roads-line', 'line-color', l.color);
        map.setPaintProperty('roads-line', 'line-opacity', l.opacity);
        map.setPaintProperty('roads-line', 'line-width', [
          'case',
          ['==', ['get', 'category'], 'jalan_tol'],
          l.lineWidth * 1.25,
          l.lineWidth * 0.85,
        ]);
      } else if (l.id === 'railways') {
        map.setLayoutProperty('railways-line', 'visibility', demoVis);
        map.setPaintProperty('railways-line', 'line-color', l.color);
        map.setPaintProperty('railways-line', 'line-opacity', l.opacity);
        map.setPaintProperty('railways-line', 'line-width', l.lineWidth);
      } else if (l.id === 'pois') {
        map.setLayoutProperty('pois-clusters', 'visibility', l.visible && l.clustered && showDemoLayers ? 'visible' : 'none');
        map.setLayoutProperty('pois-points', 'visibility', demoVis);
        map.setPaintProperty('pois-clusters', 'circle-opacity', l.opacity);
        map.setPaintProperty('pois-points', 'circle-opacity', l.opacity);
        // Recreate POI source only if cluster boolean differs
        const src = map.getSource('pois') as maplibregl.GeoJSONSource & { _options?: { cluster?: boolean } };
        if (src && typeof src._options?.cluster === 'boolean' && src._options.cluster !== l.clustered) {
          map.removeLayer('pois-clusters');
          map.removeLayer('pois-points');
          map.removeSource('pois');
          map.addSource('pois', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: POI_FEATURES },
            cluster: l.clustered,
            clusterMaxZoom: 11,
            clusterRadius: 46,
          });
          map.addLayer({
            id: 'pois-clusters',
            type: 'circle',
            source: 'pois',
            filter: ['has', 'point_count'],
            layout: { visibility: l.visible && l.clustered ? 'visible' : 'none' },
            paint: {
              'circle-color': ['step', ['get', 'point_count'], '#0f766e', 6, '#0284c7', 15, '#0f172a'],
              'circle-radius': ['step', ['get', 'point_count'], 15, 6, 20, 15, 25],
              'circle-stroke-width': 2.5,
              'circle-stroke-color': '#ffffff',
              'circle-opacity': l.opacity,
            },
          });
          map.addLayer({
            id: 'pois-points',
            type: 'circle',
            source: 'pois',
            filter: ['!', ['has', 'point_count']],
            layout: { visibility: vis },
            paint: {
              'circle-color': [
                'match',
                ['get', 'category'],
                'transportasi',
                POI_CATEGORY_COLORS.transportasi,
                'kesehatan',
                POI_CATEGORY_COLORS.kesehatan,
                'pendidikan',
                POI_CATEGORY_COLORS.pendidikan,
                'pemerintahan',
                POI_CATEGORY_COLORS.pemerintahan,
                'niaga',
                POI_CATEGORY_COLORS.niaga,
                'energi',
                POI_CATEGORY_COLORS.energi,
                'logistik',
                POI_CATEGORY_COLORS.logistik,
                l.color,
              ],
              'circle-radius': 6,
              'circle-stroke-width': 1.8,
              'circle-stroke-color': '#ffffff',
              'circle-opacity': l.opacity,
            },
          });
        }
      }
    }
    // Re-sync cluster count markers when toggling demo layers
    map.triggerRepaint();
  }, [layers, mapReady, showDemoLayers, basemapId, activeBasemap.coastLine, postgisStatus?.connected, postgisStatus?.hasOsmTables, postgisStatus?.hasLandPolygons, postgisStatus?.tables?.planet_osm_line?.exists]);

  // Run initial buffer quietly once map loads so user sees live capabilities quickly
  const runSearch = async () => {
    setSearchLoading(true);
    try {
      const params = new URLSearchParams({ q: searchQuery, category: searchCategory, limit: '25' });
      const resp = await fetch(`/api/v1/search?${params.toString()}`);
      if (!resp.ok) throw new Error('Pencarian gagal.');
      const data = (await resp.json()) as { features: GeoJSON.Feature[] };
      setSearchResults(data.features);
    } catch (err) {
      onNotify('Pencarian Gagal', err instanceof Error ? err.message : 'Error pencarian.', 'error');
    } finally {
      setSearchLoading(false);
    }
  };

  const runRouting = async () => {
    setRouteLoading(true);
    try {
      const params = new URLSearchParams({ from: routeFrom, to: routeTo, mode: routeMode });
      const resp = await fetch(`/api/v1/routing?${params.toString()}`);
      if (!resp.ok) throw new Error('Rute tidak ditemukan.');
      const data = (await resp.json()) as RouteResult;
      setRouteResult(data);
      const map = mapRef.current;
      if (map && map.getSource('route-src')) {
        (map.getSource('route-src') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: [data.geometry],
        });
        const coords = data.geometry.geometry.coordinates as [number, number][];
        if (coords.length > 0) {
          const bounds = coords.reduce(
            (b, c) => b.extend(c),
            new maplibregl.LngLatBounds(coords[0], coords[0])
          );
          map.fitBounds(bounds, { padding: 80, maxZoom: 11 });
        }
      }
      onNotify(
        'Rute Dihitung',
        `${data.origin.name} → ${data.destination.name}: ${data.distanceKm} km (±${data.estimatedMinutes} menit).`,
        'info'
      );
    } catch (err) {
      onNotify('Routing Gagal', err instanceof Error ? err.message : 'Error routing.', 'error');
    } finally {
      setRouteLoading(false);
    }
  };

  const clearBuffer = () => {
    setBufferResult(null);
    const map = mapRef.current;
    if (map?.getSource('buffer-src')) {
      (map.getSource('buffer-src') as maplibregl.GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: [],
      });
    }
    if (map?.getSource('buffer-center-src')) {
      (map.getSource('buffer-center-src') as maplibregl.GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: [],
      });
    }
  };

  const clearRoute = () => {
    setRouteResult(null);
    const map = mapRef.current;
    if (map?.getSource('route-src')) {
      (map.getSource('route-src') as maplibregl.GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: [],
      });
    }
  };

  const updateLayer = (id: LayerDefinition['id'], patch: Partial<LayerDefinition>) => {
    onLayersChange(layers.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const downloadFile = async (format: 'geojson' | 'shapefile') => {
    setExporting(true);
    try {
      const url =
        format === 'geojson'
          ? selectedLayerId === 'coastline'
            ? '/data/indonesia_coastline.geojson'
            : `/api/v1/export/geojson?layerId=${selectedLayerId}`
          : `/api/v1/export/shapefile?category=semua`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Gagal mengekspor data.');
      const blob = await resp.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download =
        format === 'geojson'
          ? selectedLayerId === 'coastline'
            ? 'indonesia_coastline_10m.geojson'
            : `nusaspasial_${selectedLayerId}.geojson`
          : 'nusaspasial_pois_semua.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
      onNotify(
        'Ekspor Berhasil',
        format === 'geojson'
          ? `Layer ${selectedLayer.name} diunduh sebagai GeoJSON.`
          : 'Paket ESRI Shapefile (.shp, .shx, .dbf, .prj) berhasil diunduh.',
        'info'
      );
    } catch (err) {
      onNotify('Ekspor Gagal', err instanceof Error ? err.message : 'Error ekspor.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const downloadBufferGeoJSON = () => {
    if (!bufferResult) return;
    const fc = {
      type: 'FeatureCollection',
      features: [bufferResult.bufferPolygon, ...bufferResult.features],
    };
    const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `buffer_${bufferResult.radiusKm}km.geojson`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  };

  const flyToFeature = (f: { geometry: GeoJSON.Geometry }) => {
    const map = mapRef.current;
    if (!map) return;
    if (f.geometry.type === 'Point') {
      const [lng, lat] = f.geometry.coordinates as [number, number];
      map.flyTo({ center: [lng, lat], zoom: 12 });
    } else if (f.geometry.type === 'LineString') {
      const coords = f.geometry.coordinates as [number, number][];
      if (coords.length > 0) {
        const bounds = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
        map.fitBounds(bounds, { padding: 70 });
      }
    } else if (f.geometry.type === 'Polygon') {
      const coords = (f.geometry.coordinates as [number, number][][])[0];
      if (coords.length > 0) {
        const bounds = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
        map.fitBounds(bounds, { padding: 60 });
      }
    }
  };

  return (
    <div className="flex h-[calc(100vh-118px)] min-h-[600px] flex-col gap-4 lg:flex-row">
      {/* Main Interactive Vector Map Viewport */}
      <div className="relative flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* Top-left Quick Region Jump */}
        <div className="pointer-events-auto absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-xs backdrop-blur-xs">
          {QUICK_VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => mapRef.current?.flyTo({ center: v.center, zoom: v.zoom })}
              className="whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              {v.label}
            </button>
          ))}
        </div>

        {/* Bottom-right Map Coordinate & Mode Bar */}
        <div className="pointer-events-auto absolute right-3 bottom-3 z-10 flex items-center gap-3 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] text-slate-600 shadow-xs backdrop-blur-xs">
          <span className="font-mono tabular-nums">
            {cursorCoord.lat.toFixed(4)}, {cursorCoord.lng.toFixed(4)}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-mono tabular-nums">Zoom {activeZoom}/18</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-slate-700">
            {postgisActive
              ? postgisStatus?.hasLandPolygons
                ? 'PostGIS Poligon Pantai · OSM Bright'
                : 'PostGIS Live · OSM Bright'
              : 'OSM Bright Offline 1:10m'}
          </span>
        </div>

        {/* Dynamic Legend: PostGIS OSM Bright when live, or Java Demo when offline */}
        <div className="pointer-events-auto absolute bottom-10 left-3 z-10 hidden max-w-xs rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-[11px] shadow-xs backdrop-blur-xs sm:block">
          {postgisActive && !showDemoLayers ? (
            <>
              <div className="mb-1.5 font-medium text-slate-800">Legenda OSM Bright (PostGIS)</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-3 rounded-xs border border-[#c9774d] bg-[#f3b07c]" />
                  <span>Jalan Tol / Trunk</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-3 rounded-xs border border-[#d1a858] bg-[#f9e08c]" />
                  <span>Jalan Utama</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-3 rounded-xs border border-[#c8c2b6] bg-[#fef7d2]" />
                  <span>Jalan Sekunder</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-1 w-3 border-y border-dashed border-[#9e9b95] bg-white" />
                  <span>Rel Kereta</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-3 rounded-xs bg-[#a0c8f0]" />
                  <span>Air / Sungai</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#c8e6a8]" />
                  <span>Hutan / Taman</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#ede7de]" />
                  <span>Pemukiman</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-xs border border-[#c9c0b3] bg-[#dfd8ce]" />
                  <span>Bangunan (z12+)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-3 border-t border-dashed border-[#ac9cb4]" />
                  <span>Batas Wilayah</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#5b564e]" />
                  <span>Kota / Wilayah</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="mb-1.5 font-medium text-slate-800">Legenda POI Jawa (Uji Coba)</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                {Object.entries(POI_CATEGORY_LABELS).map(([k, label]) => (
                  <div key={k} className="flex items-center gap-1.5 text-slate-600">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white"
                      style={{ backgroundColor: POI_CATEGORY_COLORS[k] }}
                    />
                    <span className="truncate">{label}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {bufferPickMode && (
          <div className="pointer-events-auto absolute top-14 left-3 z-10 flex items-center gap-2 rounded-lg border border-teal-700/25 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900 shadow-xs">
            <Radar className="h-3.5 w-3.5" />
            Klik titik mana pun di peta untuk analisis buffer {bufferRadiusKm} km
            <button
              type="button"
              onClick={() => setBufferPickMode(false)}
              className="ml-1 rounded p-0.5 hover:bg-teal-100"
              aria-label="Tutup mode pilih titik"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Right Technical GIS Inspector Panel */}
      <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:w-[340px]">
        {/* Panel Tabs */}
        <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50/70 p-1">
          {[
            { id: 'layers' as const, label: 'Layer', icon: Layers },
            { id: 'buffer' as const, label: 'Buffer', icon: Radar },
            { id: 'routing' as const, label: 'Rute', icon: Navigation },
            { id: 'search' as const, label: 'Cari', icon: Search },
          ].map((t) => {
            const Icon = t.icon;
            const active = panelTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setPanelTab(t.id)}
                className={`flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-2 text-xs font-medium transition-colors ${
                  active ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {panelTab === 'layers' && (
            <div className="space-y-5">
              {/* Live PostGIS / Martin Vector Tile Source Card */}
              <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Database
                      className={`h-3.5 w-3.5 ${
                        postgisStatus?.connected && postgisStatus?.hasOsmTables ? 'text-teal-700' : 'text-slate-400'
                      }`}
                    />
                    <span>
                      {postgisStatus?.connected && postgisStatus?.hasOsmTables
                        ? 'PostGIS Live Aktif'
                        : postgisStatus?.connected
                          ? 'PostGIS Kosong'
                          : 'Mode Offline 1:10m'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void checkPostgisStatus(true)}
                    title="Periksa ulang koneksi PostGIS"
                    className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${postgisLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {postgisStatus?.connected && postgisStatus?.hasOsmTables ? (
                  <div className="mt-2 space-y-2">
                    <div className="text-[11px] text-slate-600 tabular-nums">
                      {postgisStatus.totalEstimatedFeatures.toLocaleString('id-ID')} fitur OSM ·{' '}
                      {postgisStatus.tileBackend === 'postgis' || !postgisStatus.martinConnected
                        ? 'PostGIS ST_AsMVT'
                        : 'Martin MVT'}
                    </div>
                    <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-slate-500 tabular-nums">
                      <div>point: {(postgisStatus.tables.planet_osm_point?.estimatedRows || 0).toLocaleString('id-ID')}</div>
                      <div>line: {(postgisStatus.tables.planet_osm_line?.estimatedRows || 0).toLocaleString('id-ID')}</div>
                      <div>polygon: {(postgisStatus.tables.planet_osm_polygon?.estimatedRows || 0).toLocaleString('id-ID')}</div>
                      <div>roads: {(postgisStatus.tables.planet_osm_roads?.estimatedRows || 0).toLocaleString('id-ID')}</div>
                      {postgisStatus.hasLandPolygons && (
                        <div className="col-span-2 text-teal-800">
                          land_polygons ({postgisStatus.landPolygonTable}):{' '}
                          {(postgisStatus.tables.land_polygons?.estimatedRows || 0).toLocaleString('id-ID')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => mapRef.current?.flyTo({ center: [106.8272, -6.2088], zoom: 13.2 })}
                      className="w-full rounded-md border border-teal-700/30 bg-teal-50/70 px-2.5 py-1.5 text-[11px] font-medium text-teal-900 transition-colors hover:bg-teal-100/70"
                    >
                      Lihat Jalan & Bangunan (Jakarta z13)
                    </button>
                    <p className="text-[10px] text-slate-500">
                      {postgisStatus.hasLandPolygons
                        ? 'Poligon garis pantai presisi PostGIS aktif (1:10m otomatis dinonaktifkan).'
                        : 'Garis pantai OSM aktif mulai z4. Untuk poligon daratan presisi penuh, jalankan deploy/build_postgis_land_polygons.sh.'}
                    </p>
                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                      <span>Tampilkan Vector Tile OSM</span>
                      <input
                        type="checkbox"
                        checked={showPostgisLayers}
                        onChange={(e) => setShowPostgisLayers(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600">
                      <span>Tampilkan data uji coba Jawa</span>
                      <input
                        type="checkbox"
                        checked={showDemoLayers}
                        onChange={(e) => setShowDemoLayers(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-slate-700 focus:ring-slate-500"
                      />
                    </label>
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {postgisStatus?.error
                      ? `Gagal terhubung ke PostGIS: ${postgisStatus.error}`
                      : postgisStatus?.connected
                        ? 'Tabel planet_osm_* belum berisi data impor.'
                        : 'Atur POSTGRES_HOST & MARTIN_URL di container app untuk merender tile langsung dari PostGIS.'}
                  </p>
                )}
              </section>

              {/* Custom Basemap Selector */}
              <section>
                <h3 className="mb-2 text-xs font-semibold text-slate-900">Basemap Kustom Mandiri</h3>
                <div className="grid grid-cols-2 gap-2">
                  {BASEMAPS.map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => setBasemapId(bm.id)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                        basemapId === bm.id
                          ? 'border-teal-700 bg-teal-50/70 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded border border-slate-300"
                        style={{ backgroundColor: bm.water }}
                      />
                      <span className="truncate">{bm.name}</span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Layer Visibility List */}
              <section className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-xs font-semibold text-slate-900">Lapisan Vektor</h3>
                <div className="space-y-1.5">
                  {layers.map((layer) => (
                    <div
                      key={layer.id}
                      onClick={() => setSelectedLayerId(layer.id)}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 transition-colors ${
                        selectedLayerId === layer.id
                          ? 'border-teal-700/40 bg-teal-50/40'
                          : 'border-slate-200/80 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: layer.color }}
                          />
                          <span className="truncate text-xs font-medium text-slate-900">{layer.name}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          {layer.geometryType} · {layer.count} fitur
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayer(layer.id, { visible: !layer.visible });
                        }}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        aria-label={layer.visible ? 'Sembunyikan layer' : 'Tampilkan layer'}
                      >
                        {layer.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 text-slate-400" />}
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* Dynamic Styling Controls */}
              <section className="border-t border-slate-100 pt-4">
                <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" />
                  Gaya Dinamis: {selectedLayer.name}
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 text-[11px] font-medium text-slate-600">Warna Layer</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateLayer(selectedLayer.id, { color: hex })}
                          className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
                            selectedLayer.color === hex ? 'border-slate-900' : 'border-white shadow-xs'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Pilih warna ${hex}`}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-slate-600">
                      <span>Opasitas</span>
                      <span className="font-mono tabular-nums">{Math.round(selectedLayer.opacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedLayer.opacity}
                      onChange={(e) => updateLayer(selectedLayer.id, { opacity: Number(e.target.value) })}
                      className="w-full accent-teal-700"
                    />
                  </div>

                  {selectedLayer.geometryType !== 'Point' && (
                    <div>
                      <div className="mb-1 flex justify-between text-[11px] text-slate-600">
                        <span>Ketebalan Garis</span>
                        <span className="font-mono tabular-nums">{selectedLayer.lineWidth.toFixed(1)} px</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={6}
                        step={0.2}
                        value={selectedLayer.lineWidth}
                        onChange={(e) => updateLayer(selectedLayer.id, { lineWidth: Number(e.target.value) })}
                        className="w-full accent-teal-700"
                      />
                    </div>
                  )}

                  {selectedLayer.id === 'pois' && (
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                      <span className="font-medium text-slate-700">Clustering Titik Real-Time</span>
                      <input
                        type="checkbox"
                        checked={selectedLayer.clustered}
                        onChange={(e) => updateLayer('pois', { clustered: e.target.checked })}
                        className="h-4 w-4 accent-teal-700"
                      />
                    </label>
                  )}
                </div>
              </section>

              {/* Export Section */}
              <section className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 text-xs font-semibold text-slate-900">Ekspor Data Spasial</h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => downloadFile('geojson')}
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    GeoJSON
                  </button>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => downloadFile('shapefile')}
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Shapefile
                  </button>
                </div>
              </section>
            </div>
          )}

          {panelTab === 'buffer' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Analisis Jangkauan Buffer</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Hitung jumlah infrastruktur di dalam radius geodesic dari koordinat pilihan.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBufferPickMode((v) => !v)}
                  className={`flex-1 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    bufferPickMode
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {bufferPickMode ? 'Sedang Memilih Titik…' : 'Pilih Titik di Peta'}
                </button>
                {bufferResult && (
                  <button
                    type="button"
                    onClick={clearBuffer}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    Hapus
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-slate-600">Lintang (Lat)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={bufferCenter.lat}
                    onChange={(e) => setBufferCenter((c) => ({ ...c, lat: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-teal-700 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-slate-600">Bujur (Lng)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={bufferCenter.lng}
                    onChange={(e) => setBufferCenter((c) => ({ ...c, lng: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-teal-700 focus:outline-none"
                  />
                </label>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs text-slate-600">
                  <span>Radius Buffer</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">{bufferRadiusKm} km</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={100}
                  step={1}
                  value={bufferRadiusKm}
                  onChange={(e) => setBufferRadiusKm(Number(e.target.value))}
                  className="w-full accent-teal-700"
                />
              </div>

              <label className="block text-xs">
                <span className="mb-1 block text-[11px] text-slate-600">Filter Kategori POI</span>
                <select
                  value={bufferCategory}
                  onChange={(e) => setBufferCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-teal-700 focus:outline-none"
                >
                  <option value="semua">Semua Kategori</option>
                  {Object.entries(POI_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                disabled={bufferLoading}
                onClick={() => executeBuffer(bufferCenter.lng, bufferCenter.lat, bufferRadiusKm, bufferCategory)}
                className="w-full rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {bufferLoading ? 'Menghitung Buffer…' : 'Jalankan Analisis Buffer'}
              </button>

              {bufferResult && (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[11px] text-slate-500">POI Tertangkap</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                        {bufferResult.matchedCount}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[11px] text-slate-500">Luas Zona</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                        {bufferResult.areaKm2.toLocaleString('id-ID')} km²
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={downloadBufferGeoJSON}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unduh GeoJSON
                    </button>
                    {onSaveAnalysis && (
                      <button
                        type="button"
                        onClick={() =>
                          onSaveAnalysis({
                            title: `Buffer ${bufferResult.radiusKm} km (${bufferResult.center.lat.toFixed(2)}, ${bufferResult.center.lng.toFixed(2)})`,
                            analysisType: 'buffer',
                            summary: `${bufferResult.matchedCount} titik POI di area seluas ${bufferResult.areaKm2} km².`,
                            lat: bufferResult.center.lat,
                            lng: bufferResult.center.lng,
                            radiusKm: bufferResult.radiusKm,
                          })
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-teal-700/40 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Simpan
                      </button>
                    )}
                  </div>

                  <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {bufferResult.features.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-500">
                        Tidak ada POI pada radius {bufferResult.radiusKm} km. Perbesar radius untuk hasil lebih luas.
                      </div>
                    ) : (
                      bufferResult.features.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => flyToFeature(f)}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-medium text-slate-900">{f.properties.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {POI_CATEGORY_LABELS[f.properties.category]} · {f.properties.city}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-teal-700 tabular-nums">
                            {f.distanceKm} km
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {panelTab === 'routing' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Routing Jaringan Jalan Jawa</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Hitung rute tercepat atau terpendek antarkota menggunakan algoritma Dijkstra.
                </p>
              </div>

              <label className="block text-xs">
                <span className="mb-1 block text-[11px] text-slate-600">Titik Asal</span>
                <select
                  value={routeFrom}
                  onChange={(e) => setRouteFrom(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-teal-700 focus:outline-none"
                >
                  {ROUTE_NODES.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ({n.province})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs">
                <span className="mb-1 block text-[11px] text-slate-600">Titik Tujuan</span>
                <select
                  value={routeTo}
                  onChange={(e) => setRouteTo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-teal-700 focus:outline-none"
                >
                  {ROUTE_NODES.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ({n.province})
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setRouteMode('fastest')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    routeMode === 'fastest' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Tercepat
                </button>
                <button
                  type="button"
                  onClick={() => setRouteMode('shortest')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    routeMode === 'shortest' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Terpendek
                </button>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={routeLoading}
                  onClick={runRouting}
                  className="flex-1 rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {routeLoading ? 'Menghitung…' : 'Hitung Rute'}
                </button>
                {routeResult && (
                  <button
                    type="button"
                    onClick={clearRoute}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
              </div>

              {routeResult && (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[11px] text-slate-500">Total Jarak</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                        {routeResult.distanceKm} km
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[11px] text-slate-500">Estimasi Waktu</div>
                      <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                        {Math.floor(routeResult.estimatedMinutes / 60)}j {routeResult.estimatedMinutes % 60}m
                      </div>
                    </div>
                  </div>

                  <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {routeResult.steps.map((s, idx) => (
                      <div key={idx} className="px-3 py-2 text-xs">
                        <div className="flex items-center gap-1.5 font-medium text-slate-900">
                          <Compass className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                          <span className="truncate">
                            {s.from} → {s.to}
                          </span>
                        </div>
                        <div className="mt-0.5 pl-5 font-mono text-[11px] text-slate-500 tabular-nums">
                          {s.distanceKm} km · rata-rata {s.speedKmh} km/jam
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {panelTab === 'search' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Pencarian Spasial Offline</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Cari nama kota, pelabuhan, stasiun, rumah sakit, kampus, atau jalan tol di Jawa.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runSearch();
                  }}
                  placeholder="Contoh: Pelabuhan, Tol, Bandung…"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void runSearch()}
                  className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800"
                >
                  Cari
                </button>
              </div>

              <select
                value={searchCategory}
                onChange={(e) => setSearchCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-teal-700 focus:outline-none"
              >
                <option value="semua">Semua Kategori</option>
                {Object.entries(POI_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
                <option value="jalan_tol">Jalan Tol</option>
                <option value="jalan_arteri">Jalan Arteri</option>
                <option value="rel">Jalur Kereta</option>
                <option value="sungai">Sungai</option>
                <option value="provinsi">Provinsi</option>
              </select>

              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {searchLoading ? (
                  <div className="p-4 text-center text-xs text-slate-500">Mencari indeks spasial…</div>
                ) : searchResults.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    Masukkan kata kunci lalu tekan Cari untuk menemukan fitur geospasial.
                  </div>
                ) : (
                  searchResults.map((f, idx) => {
                    const p = f.properties || {};
                    return (
                      <button
                        key={String(p.id || idx)}
                        type="button"
                        onClick={() => flyToFeature(f)}
                        className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-xs hover:bg-slate-50"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900">{String(p.name || '-')}</div>
                          <div className="text-[11px] text-slate-500">
                            {POI_CATEGORY_LABELS[String(p.category)] || String(p.category || '')} · {String(p.city || '')},{' '}
                            {String(p.province || '')}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
