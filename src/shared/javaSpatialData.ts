export interface SpatialFeatureProps {
  id: string;
  name: string;
  category:
    | 'provinsi'
    | 'jalan_tol'
    | 'jalan_arteri'
    | 'sungai'
    | 'rel'
    | 'transportasi'
    | 'kesehatan'
    | 'pendidikan'
    | 'pemerintahan'
    | 'niaga'
    | 'energi'
    | 'logistik';
  layerId: 'provinces' | 'roads' | 'railways' | 'rivers' | 'pois';
  city: string;
  province: string;
  population?: number;
  areaKm2?: number;
  roadClass?: string;
  capacity?: string;
  elevationM?: number;
  status?: string;
}

export interface GeoFeature<G = GeoJSON.Geometry, P = SpatialFeatureProps> {
  type: 'Feature';
  id: string;
  geometry: G;
  properties: P;
}

export interface GeoCollection<G = GeoJSON.Geometry, P = SpatialFeatureProps> {
  type: 'FeatureCollection';
  features: GeoFeature<G, P>[];
}

// Simplified, geographically accurate provincial polygons for Java & Madura (WGS84 lon, lat)
export const PROVINCE_FEATURES: GeoFeature<GeoJSON.Polygon>[] = [
  {
    type: 'Feature',
    id: 'prov-banten',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [105.28, -6.78],
          [105.42, -6.48],
          [105.78, -6.32],
          [105.92, -6.08],
          [105.99, -5.92],
          [106.16, -5.95],
          [106.38, -5.99],
          [106.56, -6.03],
          [106.72, -6.09],
          [106.72, -6.28],
          [106.64, -6.44],
          [106.46, -6.58],
          [106.42, -6.82],
          [106.12, -6.96],
          [105.76, -6.85],
          [105.28, -6.78],
        ],
      ],
    },
    properties: {
      id: 'prov-banten',
      name: 'Banten',
      category: 'provinsi',
      layerId: 'provinces',
      city: 'Serang',
      province: 'Banten',
      population: 12431000,
      areaKm2: 9662,
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'prov-dki',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [106.69, -6.1],
          [106.79, -6.1],
          [106.88, -6.09],
          [106.97, -6.11],
          [106.97, -6.35],
          [106.88, -6.37],
          [106.78, -6.34],
          [106.72, -6.28],
          [106.69, -6.1],
        ],
      ],
    },
    properties: {
      id: 'prov-dki',
      name: 'DKI Jakarta',
      category: 'provinsi',
      layerId: 'provinces',
      city: 'Jakarta Pusat',
      province: 'DKI Jakarta',
      population: 10684000,
      areaKm2: 664,
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'prov-jabar',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [106.42, -6.82],
          [106.46, -6.58],
          [106.64, -6.44],
          [106.72, -6.28],
          [106.78, -6.34],
          [106.88, -6.37],
          [106.97, -6.35],
          [106.97, -6.11],
          [107.12, -5.94],
          [107.46, -6.18],
          [107.88, -6.22],
          [108.35, -6.32],
          [108.57, -6.71],
          [108.84, -6.79],
          [108.76, -7.25],
          [108.79, -7.68],
          [108.32, -7.72],
          [107.68, -7.65],
          [106.95, -7.42],
          [106.42, -7.28],
          [106.42, -6.82],
        ],
      ],
    },
    properties: {
      id: 'prov-jabar',
      name: 'Jawa Barat',
      category: 'provinsi',
      layerId: 'provinces',
      city: 'Bandung',
      province: 'Jawa Barat',
      population: 49860000,
      areaKm2: 35377,
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'prov-jateng',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [108.84, -6.79],
          [109.16, -6.85],
          [109.68, -6.87],
          [110.22, -6.92],
          [110.42, -6.94],
          [110.67, -6.58],
          [111.02, -6.46],
          [111.42, -6.66],
          [111.68, -6.76],
          [111.62, -7.22],
          [111.24, -7.65],
          [110.92, -8.14],
          [110.48, -7.95],
          [110.35, -7.74],
          [110.02, -7.86],
          [109.42, -7.78],
          [108.79, -7.68],
          [108.76, -7.25],
          [108.84, -6.79],
        ],
      ],
    },
    properties: {
      id: 'prov-jateng',
      name: 'Jawa Tengah',
      category: 'provinsi',
      layerId: 'provinces',
      city: 'Semarang',
      province: 'Jawa Tengah',
      population: 37540000,
      areaKm2: 32800,
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'prov-diy',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [110.02, -7.86],
          [110.35, -7.74],
          [110.48, -7.95],
          [110.82, -8.19],
          [110.46, -8.15],
          [110.04, -7.98],
          [110.02, -7.86],
        ],
      ],
    },
    properties: {
      id: 'prov-diy',
      name: 'DI Yogyakarta',
      category: 'provinsi',
      layerId: 'provinces',
      city: 'Yogyakarta',
      province: 'DI Yogyakarta',
      population: 3759000,
      areaKm2: 3133,
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'prov-jatim',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [111.68, -6.76],
          [112.08, -6.88],
          [112.56, -6.96],
          [112.75, -7.2],
          [113.02, -7.56],
          [113.52, -7.76],
          [114.08, -7.72],
          [114.42, -7.92],
          [114.56, -8.46],
          [114.34, -8.72],
          [113.68, -8.48],
          [112.92, -8.36],
          [112.18, -8.31],
          [111.54, -8.28],
          [110.92, -8.14],
          [111.24, -7.65],
          [111.62, -7.22],
          [111.68, -6.76],
        ],
      ],
    },
    properties: {
      id: 'prov-jatim',
      name: 'Jawa Timur',
      category: 'provinsi',
      layerId: 'provinces',
      city: 'Surabaya',
      province: 'Jawa Timur',
      population: 41520000,
      areaKm2: 47799,
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'prov-madura',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [112.74, -7.08],
          [112.98, -6.88],
          [113.54, -6.9],
          [114.06, -6.95],
          [114.02, -7.12],
          [113.48, -7.18],
          [112.92, -7.16],
          [112.74, -7.08],
        ],
      ],
    },
    properties: {
      id: 'prov-madura',
      name: 'Pulau Madura',
      category: 'provinsi',
      layerId: 'provinces',
      city: 'Pamekasan',
      province: 'Jawa Timur',
      population: 4120000,
      areaKm2: 5379,
      status: 'aktif',
    },
  },
];

// Road network: Trans-Java Tollway, Southern Corridor, & Greater Jakarta Arterials
export const ROAD_FEATURES: GeoFeature<GeoJSON.LineString>[] = [
  {
    type: 'Feature',
    id: 'road-jkt-merak',
    geometry: {
      type: 'LineString',
      coordinates: [
        [105.99, -5.93],
        [106.05, -6.02],
        [106.15, -6.12],
        [106.42, -6.19],
        [106.63, -6.2],
        [106.79, -6.18],
      ],
    },
    properties: {
      id: 'road-jkt-merak',
      name: 'Tol Tangerang–Merak',
      category: 'jalan_tol',
      layerId: 'roads',
      city: 'Tangerang–Merak',
      province: 'Banten',
      roadClass: 'tol_nasional',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-jagorawi',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.87, -6.25],
        [106.87, -6.34],
        [106.86, -6.46],
        [106.81, -6.59],
      ],
    },
    properties: {
      id: 'road-jagorawi',
      name: 'Tol Jagorawi',
      category: 'jalan_tol',
      layerId: 'roads',
      city: 'Jakarta–Bogor',
      province: 'Jawa Barat',
      roadClass: 'tol_nasional',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-jkt-bandung',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.87, -6.25],
        [107.01, -6.26],
        [107.31, -6.36],
        [107.46, -6.41],
        [107.44, -6.56],
        [107.55, -6.82],
        [107.61, -6.91],
      ],
    },
    properties: {
      id: 'road-jkt-bandung',
      name: 'Tol Jakarta–Cikampek & Cipularang',
      category: 'jalan_tol',
      layerId: 'roads',
      city: 'Jakarta–Bandung',
      province: 'Jawa Barat',
      roadClass: 'tol_nasional',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-transjawa-west',
    geometry: {
      type: 'LineString',
      coordinates: [
        [107.46, -6.41],
        [107.78, -6.52],
        [108.16, -6.66],
        [108.56, -6.73],
        [108.88, -6.84],
        [109.14, -6.88],
        [109.67, -6.91],
        [110.18, -6.97],
        [110.42, -6.99],
      ],
    },
    properties: {
      id: 'road-transjawa-west',
      name: 'Tol Trans-Jawa (Cipali–Semarang)',
      category: 'jalan_tol',
      layerId: 'roads',
      city: 'Cikampek–Semarang',
      province: 'Jawa Tengah',
      roadClass: 'tol_nasional',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-transjawa-east',
    geometry: {
      type: 'LineString',
      coordinates: [
        [110.42, -6.99],
        [110.49, -7.28],
        [110.82, -7.54],
        [111.18, -7.42],
        [111.45, -7.41],
        [111.68, -7.55],
        [112.11, -7.58],
        [112.44, -7.48],
        [112.73, -7.27],
      ],
    },
    properties: {
      id: 'road-transjawa-east',
      name: 'Tol Trans-Jawa (Semarang–Solo–Surabaya)',
      category: 'jalan_tol',
      layerId: 'roads',
      city: 'Semarang–Surabaya',
      province: 'Jawa Timur',
      roadClass: 'tol_nasional',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-sby-malang-probo',
    geometry: {
      type: 'LineString',
      coordinates: [
        [112.73, -7.27],
        [112.72, -7.45],
        [112.71, -7.65],
        [112.69, -7.84],
        [112.63, -7.98],
      ],
    },
    properties: {
      id: 'road-sby-malang-probo',
      name: 'Tol Pandaan–Malang',
      category: 'jalan_tol',
      layerId: 'roads',
      city: 'Surabaya–Malang',
      province: 'Jawa Timur',
      roadClass: 'tol_nasional',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-sby-banyuwangi',
    geometry: {
      type: 'LineString',
      coordinates: [
        [112.71, -7.65],
        [112.91, -7.66],
        [113.22, -7.77],
        [113.68, -8.17],
        [114.37, -8.22],
      ],
    },
    properties: {
      id: 'road-sby-banyuwangi',
      name: 'Koridor Pasuruan–Probolinggo–Banyuwangi',
      category: 'jalan_arteri',
      layerId: 'roads',
      city: 'Pasuruan–Banyuwangi',
      province: 'Jawa Timur',
      roadClass: 'arteri_primer',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-lintas-selatan',
    geometry: {
      type: 'LineString',
      coordinates: [
        [107.61, -6.91],
        [107.91, -7.22],
        [108.22, -7.33],
        [108.53, -7.35],
        [109.02, -7.48],
        [109.24, -7.43],
        [109.66, -7.67],
        [110.01, -7.71],
        [110.37, -7.79],
        [110.82, -7.56],
      ],
    },
    properties: {
      id: 'road-lintas-selatan',
      name: 'Jalan Lintas Selatan (Bandung–Yogyakarta–Solo)',
      category: 'jalan_arteri',
      layerId: 'roads',
      city: 'Bandung–Yogyakarta',
      province: 'DI Yogyakarta',
      roadClass: 'arteri_primer',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-yogya-semarang',
    geometry: {
      type: 'LineString',
      coordinates: [
        [110.37, -7.79],
        [110.22, -7.47],
        [110.41, -7.28],
        [110.42, -6.99],
      ],
    },
    properties: {
      id: 'road-yogya-semarang',
      name: 'Koridor Yogyakarta–Magelang–Semarang',
      category: 'jalan_arteri',
      layerId: 'roads',
      city: 'Yogyakarta–Semarang',
      province: 'Jawa Tengah',
      roadClass: 'arteri_primer',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-yogya-pacitan-malang',
    geometry: {
      type: 'LineString',
      coordinates: [
        [110.37, -7.79],
        [110.61, -7.96],
        [111.1, -8.2],
        [111.72, -8.06],
        [112.16, -8.1],
        [112.63, -7.98],
      ],
    },
    properties: {
      id: 'road-yogya-pacitan-malang',
      name: 'Jalur Pantai Selatan & Blitar–Malang',
      category: 'jalan_arteri',
      layerId: 'roads',
      city: 'Yogyakarta–Malang',
      province: 'Jawa Timur',
      roadClass: 'arteri_primer',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-jkt-ring',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.74, -6.16],
        [106.82, -6.12],
        [106.89, -6.15],
        [106.92, -6.24],
        [106.88, -6.31],
        [106.78, -6.29],
        [106.74, -6.23],
        [106.74, -6.16],
      ],
    },
    properties: {
      id: 'road-jkt-ring',
      name: 'Lingkar Luar Jakarta (JORR)',
      category: 'jalan_tol',
      layerId: 'roads',
      city: 'Jakarta',
      province: 'DKI Jakarta',
      roadClass: 'tol_lingkar',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-jkt-sudirman',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.823, -6.175],
        [106.823, -6.195],
        [106.82, -6.215],
        [106.803, -6.228],
        [106.798, -6.244],
      ],
    },
    properties: {
      id: 'road-jkt-sudirman',
      name: 'Koridor Sudirman–Thamrin',
      category: 'jalan_arteri',
      layerId: 'roads',
      city: 'Jakarta Pusat–Selatan',
      province: 'DKI Jakarta',
      roadClass: 'arteri_primer',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'road-suramadu',
    geometry: {
      type: 'LineString',
      coordinates: [
        [112.78, -7.21],
        [112.78, -7.14],
        [112.92, -7.08],
        [113.48, -7.16],
        [113.86, -7.01],
      ],
    },
    properties: {
      id: 'road-suramadu',
      name: 'Jembatan Suramadu & Lintas Madura',
      category: 'jalan_arteri',
      layerId: 'roads',
      city: 'Surabaya–Sumenep',
      province: 'Jawa Timur',
      roadClass: 'arteri_primer',
      status: 'operasional',
    },
  },
];

// Railway corridors
export const RAILWAY_FEATURES: GeoFeature<GeoJSON.LineString>[] = [
  {
    type: 'Feature',
    id: 'rail-kcic-whoosh',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.885, -6.246],
        [107.28, -6.37],
        [107.49, -6.86],
        [107.619, -6.968],
      ],
    },
    properties: {
      id: 'rail-kcic-whoosh',
      name: 'Kereta Cepat Jakarta–Bandung',
      category: 'rel',
      layerId: 'railways',
      city: 'Jakarta–Bandung',
      province: 'Jawa Barat',
      capacity: '350 km/jam',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'rail-pantura',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.83, -6.176],
        [107.45, -6.39],
        [108.555, -6.706],
        [109.14, -6.868],
        [109.67, -6.888],
        [110.415, -6.965],
        [111.02, -6.99],
        [111.88, -7.15],
        [112.731, -7.245],
      ],
    },
    properties: {
      id: 'rail-pantura',
      name: 'Jalur KA Lintas Utara Jawa',
      category: 'rel',
      layerId: 'railways',
      city: 'Jakarta–Surabaya',
      province: 'Lintas Provinsi',
      capacity: 'ganda',
      status: 'operasional',
    },
  },
  {
    type: 'Feature',
    id: 'rail-selatan',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.83, -6.176],
        [107.602, -6.912],
        [108.22, -7.326],
        [109.222, -7.419],
        [110.02, -7.72],
        [110.363, -7.789],
        [110.822, -7.557],
        [111.525, -7.619],
        [112.22, -7.56],
        [112.752, -7.265],
      ],
    },
    properties: {
      id: 'rail-selatan',
      name: 'Jalur KA Lintas Selatan Jawa',
      category: 'rel',
      layerId: 'railways',
      city: 'Jakarta–Yogyakarta–Surabaya',
      province: 'Lintas Provinsi',
      capacity: 'ganda',
      status: 'operasional',
    },
  },
];

// Major Rivers
export const RIVER_FEATURES: GeoFeature<GeoJSON.LineString>[] = [
  {
    type: 'Feature',
    id: 'river-ciliwung',
    geometry: {
      type: 'LineString',
      coordinates: [
        [106.92, -6.68],
        [106.84, -6.58],
        [106.84, -6.38],
        [106.86, -6.24],
        [106.81, -6.12],
      ],
    },
    properties: {
      id: 'river-ciliwung',
      name: 'Sungai Ciliwung',
      category: 'sungai',
      layerId: 'rivers',
      city: 'Bogor–Jakarta',
      province: 'DKI Jakarta',
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'river-citarum',
    geometry: {
      type: 'LineString',
      coordinates: [
        [107.68, -7.12],
        [107.52, -6.96],
        [107.35, -6.78],
        [107.31, -6.56],
        [107.22, -6.28],
        [107.01, -5.97],
      ],
    },
    properties: {
      id: 'river-citarum',
      name: 'Sungai Citarum',
      category: 'sungai',
      layerId: 'rivers',
      city: 'Bandung–Karawang',
      province: 'Jawa Barat',
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'river-serayu',
    geometry: {
      type: 'LineString',
      coordinates: [
        [109.92, -7.24],
        [109.68, -7.39],
        [109.26, -7.52],
        [109.12, -7.69],
      ],
    },
    properties: {
      id: 'river-serayu',
      name: 'Sungai Serayu',
      category: 'sungai',
      layerId: 'rivers',
      city: 'Wonosobo–Cilacap',
      province: 'Jawa Tengah',
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'river-bengawan-solo',
    geometry: {
      type: 'LineString',
      coordinates: [
        [110.92, -7.95],
        [110.85, -7.58],
        [111.12, -7.38],
        [111.58, -7.18],
        [112.14, -7.08],
        [112.56, -6.98],
      ],
    },
    properties: {
      id: 'river-bengawan-solo',
      name: 'Bengawan Solo',
      category: 'sungai',
      layerId: 'rivers',
      city: 'Solo–Gresik',
      province: 'Jawa Tengah–Timur',
      status: 'aktif',
    },
  },
  {
    type: 'Feature',
    id: 'river-brantas',
    geometry: {
      type: 'LineString',
      coordinates: [
        [112.54, -7.86],
        [112.35, -8.13],
        [111.98, -7.94],
        [112.01, -7.69],
        [112.42, -7.46],
        [112.74, -7.22],
      ],
    },
    properties: {
      id: 'river-brantas',
      name: 'Sungai Brantas',
      category: 'sungai',
      layerId: 'rivers',
      city: 'Malang–Surabaya',
      province: 'Jawa Timur',
      status: 'aktif',
    },
  },
];

// Rich POI points across Jakarta & Java (72+ authentic landmarks & infrastructure points)
const RAW_POIS: Array<
  [
    string,
    string,
    SpatialFeatureProps['category'],
    number,
    number,
    string,
    string,
    string?,
  ]
> = [
  // DKI Jakarta
  ['poi-monas', 'Monumen Nasional (Monas)', 'pemerintahan', 106.8272, -6.1754, 'Jakarta Pusat', 'DKI Jakarta', 'Ikon & pusat pemerintahan'],
  ['poi-gambir', 'Stasiun Gambir', 'transportasi', 106.8306, -6.1767, 'Jakarta Pusat', 'DKI Jakarta', 'Stasiun antarkota'],
  ['poi-rscm', 'RSUPN Dr. Cipto Mangunkusumo', 'kesehatan', 106.8471, -6.1972, 'Jakarta Pusat', 'DKI Jakarta', 'RS rujukan nasional'],
  ['poi-sudirman', 'Kawasan Bisnis Sudirman (SCBD)', 'niaga', 106.809, -6.2255, 'Jakarta Selatan', 'DKI Jakarta', 'Pusat finansial'],
  ['poi-blokm', 'Terminal & Hub MRT Blok M', 'transportasi', 106.8012, -6.2442, 'Jakarta Selatan', 'DKI Jakarta', 'Transit terpadu'],
  ['poi-kuningan', 'Mega Kuningan', 'niaga', 106.8266, -6.2292, 'Jakarta Selatan', 'DKI Jakarta', 'Kawasan perkantoran'],
  ['poi-senayan', 'Gelora Bung Karno', 'niaga', 106.802, -6.2186, 'Jakarta Pusat', 'DKI Jakarta', 'Kompleks publik'],
  ['poi-halim', 'Bandara & Stasiun Whoosh Halim', 'transportasi', 106.8906, -6.2666, 'Jakarta Timur', 'DKI Jakarta', 'Hub udara & kereta cepat'],
  ['poi-priok', 'Pelabuhan Tanjung Priok', 'logistik', 106.8834, -6.1032, 'Jakarta Utara', 'DKI Jakarta', 'Pelabuhan peti kemas utama'],
  ['poi-marunda', 'Kawasan Logistik Marunda', 'logistik', 106.9562, -6.1049, 'Jakarta Utara', 'DKI Jakarta', 'Gudang distribusi'],
  ['poi-pluit', 'PLTU Muara Karang', 'energi', 106.786, -6.1095, 'Jakarta Utara', 'DKI Jakarta', 'Pembangkit listrik'],
  ['poi-ui', 'Universitas Indonesia', 'pendidikan', 106.827, -6.3628, 'Depok', 'Jawa Barat', 'Kampus utama'],
  ['poi-dharmais', 'RS Kanker Dharmais', 'kesehatan', 106.798, -6.1869, 'Jakarta Barat', 'DKI Jakarta', 'RS rujukan'],
  ['poi-centralpark', 'Kawasan Niaga Slipi–Tomang', 'niaga', 106.7907, -6.1774, 'Jakarta Barat', 'DKI Jakarta', 'Sentra komersial'],
  ['poi-cengkareng', 'Bandara Soekarno-Hatta (CGK)', 'transportasi', 106.6559, -6.1256, 'Tangerang', 'Banten', 'Bandara internasional'],
  ['poi-tangerang-ind', 'Kawasan Industri Cikupa', 'logistik', 106.517, -6.23, 'Tangerang', 'Banten', 'Hub manufaktur'],
  ['poi-bsd', 'BSD City Digital Hub', 'niaga', 106.6512, -6.3016, 'Tangerang Selatan', 'Banten', 'Pusat teknologi'],
  ['poi-bekasi-hub', 'Kawasan Industri Jababeka', 'logistik', 107.147, -6.292, 'Bekasi', 'Jawa Barat', 'Zona industri'],
  ['poi-bekasi-st', 'Stasiun Bekasi Timur', 'transportasi', 107.0185, -6.245, 'Bekasi', 'Jawa Barat', 'KRL & komuter'],
  ['poi-bogor-st', 'Stasiun Bogor', 'transportasi', 106.7906, -6.5955, 'Bogor', 'Jawa Barat', 'Simpul selatan Jabodetabek'],
  ['poi-ipb', 'IPB University Dramaga', 'pendidikan', 106.726, -6.5579, 'Bogor', 'Jawa Barat', 'Kampus riset'],
  ['poi-salak', 'PLTP Gunung Salak', 'energi', 106.705, -6.716, 'Sukabumi', 'Jawa Barat', 'Energi panas bumi'],

  // Banten
  ['poi-merak', 'Pelabuhan Merak', 'transportasi', 105.998, -5.932, 'Cilegon', 'Banten', 'Penyeberangan Jawa–Sumatera'],
  ['poi-cilegon-p', 'Kompleks Energi Suralaya', 'energi', 106.028, -5.891, 'Cilegon', 'Banten', 'PLTU utama Banten'],
  ['poi-serang-gov', 'KP3B Pemprov Banten', 'pemerintahan', 106.157, -6.173, 'Serang', 'Banten', 'Pusat pemerintahan'],
  ['poi-serang-rs', 'RSUD Banten', 'kesehatan', 106.156, -6.164, 'Serang', 'Banten', 'RS provinsi'],

  // Jawa Barat
  ['poi-karawang', 'Kawasan Industri Karawang', 'logistik', 107.302, -6.34, 'Karawang', 'Jawa Barat', 'Manufaktur otomotif'],
  ['poi-jatiluhur', 'PLTA Ir. H. Djuanda (Jatiluhur)', 'energi', 107.391, -6.525, 'Purwakarta', 'Jawa Barat', 'Waduk & pembangkit hidro'],
  ['poi-itb', 'Institut Teknologi Bandung', 'pendidikan', 107.6107, -6.8915, 'Bandung', 'Jawa Barat', 'Kampus teknik'],
  ['poi-gedungsate', 'Gedung Sate', 'pemerintahan', 107.6186, -6.9025, 'Bandung', 'Jawa Barat', 'Pemprov Jawa Barat'],
  ['poi-bandung-st', 'Stasiun Bandung', 'transportasi', 107.6025, -6.9126, 'Bandung', 'Jawa Barat', 'Stasiun utama'],
  ['poi-tegalluar', 'Stasiun Whoosh Tegalluar', 'transportasi', 107.717, -6.968, 'Bandung', 'Jawa Barat', 'Terminal kereta cepat'],
  ['poi-rshs', 'RSUP Dr. Hasan Sadikin', 'kesehatan', 107.5994, -6.8977, 'Bandung', 'Jawa Barat', 'RS rujukan Jawa Barat'],
  ['poi-kamojang', 'PLTP Kamojang', 'energi', 107.798, -7.125, 'Garut', 'Jawa Barat', 'Pembangkit panas bumi'],
  ['poi-patimban', 'Pelabuhan Patimban', 'logistik', 107.902, -6.245, 'Subang', 'Jawa Barat', 'Pelabuhan ekspor'],
  ['poi-kertajati', 'Bandara Kertajati (KJT)', 'transportasi', 108.155, -6.657, 'Majalengka', 'Jawa Barat', 'Bandara Jawa Barat'],
  ['poi-cirebon-p', 'Pelabuhan Cirebon', 'logistik', 108.573, -6.716, 'Cirebon', 'Jawa Barat', 'Pelabuhan Pantura'],
  ['poi-cirebon-st', 'Stasiun Cirebon Kejaksan', 'transportasi', 108.555, -6.7055, 'Cirebon', 'Jawa Barat', 'Simpul lintas utara'],
  ['poi-tasik', 'Sentra Niaga Tasikmalaya', 'niaga', 108.221, -7.327, 'Tasikmalaya', 'Jawa Barat', 'Hub Priangan Timur'],
  ['poi-sukabumi', 'RSUD R. Syamsudin SH', 'kesehatan', 106.935, -6.916, 'Sukabumi', 'Jawa Barat', 'RS regional'],

  // Jawa Tengah
  ['poi-tegal-p', 'Pelabuhan & Logistik Tegal', 'logistik', 109.133, -6.849, 'Tegal', 'Jawa Tengah', 'Hub Pantura barat'],
  ['poi-pekalongan', 'Sentra Batik & Niaga Pekalongan', 'niaga', 109.675, -6.889, 'Pekalongan', 'Jawa Tengah', 'Ekonomi kreatif'],
  ['poi-batang', 'Kawasan Industri Terpadu Batang', 'logistik', 109.947, -6.956, 'Batang', 'Jawa Tengah', 'Kawasan industri nasional'],
  ['poi-purwokerto', 'Universitas Jenderal Soedirman', 'pendidikan', 109.254, -7.406, 'Purwokerto', 'Jawa Tengah', 'Kampus negeri'],
  ['poi-cilacap-e', 'Kilang & Pelabuhan Cilacap', 'energi', 109.02, -7.734, 'Cilacap', 'Jawa Tengah', 'Terminal energi selatan'],
  ['poi-semarang-tawang', 'Stasiun Semarang Tawang', 'transportasi', 110.427, -6.964, 'Semarang', 'Jawa Tengah', 'Simpul KA utara'],
  ['poi-ahmad-yani', 'Bandara Ahmad Yani (SRG)', 'transportasi', 110.375, -6.971, 'Semarang', 'Jawa Tengah', 'Bandara provinsi'],
  ['poi-tanjung-emas', 'Pelabuhan Tanjung Emas', 'logistik', 110.424, -6.942, 'Semarang', 'Jawa Tengah', 'Pelabuhan utama Jateng'],
  ['poi-undip', 'Universitas Diponegoro', 'pendidikan', 110.44, -7.051, 'Semarang', 'Jawa Tengah', 'Kampus Tembalang'],
  ['poi-kariadi', 'RSUP Dr. Kariadi', 'kesehatan', 110.408, -6.994, 'Semarang', 'Jawa Tengah', 'RS rujukan Jateng'],
  ['poi-jateng-gov', 'Kantor Gubernur Jawa Tengah', 'pemerintahan', 110.42, -6.993, 'Semarang', 'Jawa Tengah', 'Pusat pemerintahan'],
  ['poi-dieng', 'PLTP Dieng', 'energi', 109.908, -7.207, 'Banjarnegara', 'Jawa Tengah', 'Energi panas bumi'],
  ['poi-solo-balapan', 'Stasiun Solo Balapan', 'transportasi', 110.821, -7.557, 'Surakarta', 'Jawa Tengah', 'Simpul Solo Raya'],
  ['poi-uns', 'Universitas Sebelas Maret', 'pendidikan', 110.856, -7.56, 'Surakarta', 'Jawa Tengah', 'Kampus utama'],
  ['poi-magelang', 'RSUP dr. Soerojo Magelang', 'kesehatan', 110.223, -7.454, 'Magelang', 'Jawa Tengah', 'RS vertikal'],
  ['poi-rembang', 'PLTU Rembang', 'energi', 111.495, -6.649, 'Rembang', 'Jawa Tengah', 'Pembangkit pesisir utara'],

  // DI Yogyakarta
  ['poi-ugm', 'Universitas Gadjah Mada', 'pendidikan', 110.3775, -7.7713, 'Yogyakarta', 'DI Yogyakarta', 'Kampus nasional'],
  ['poi-tugu-st', 'Stasiun Yogyakarta (Tugu)', 'transportasi', 110.3636, -7.7892, 'Yogyakarta', 'DI Yogyakarta', 'Stasiun utama'],
  ['poi-sardjito', 'RSUP Dr. Sardjito', 'kesehatan', 110.3735, -7.7686, 'Sleman', 'DI Yogyakarta', 'RS rujukan DIY'],
  ['poi-yia', 'Bandara Internasional Yogyakarta (YIA)', 'transportasi', 110.056, -7.901, 'Kulon Progo', 'DI Yogyakarta', 'Bandara selatan Jawa'],
  ['poi-kepatihan', 'Kompleks Kepatihan', 'pemerintahan', 110.366, -7.795, 'Yogyakarta', 'DI Yogyakarta', 'Pemda DIY'],
  ['poi-malioboro', 'Koridor Niaga Malioboro', 'niaga', 110.3658, -7.7926, 'Yogyakarta', 'DI Yogyakarta', 'Pusat pariwisata & niaga'],

  // Jawa Timur
  ['poi-madiun', 'Industri Kereta Api (INKA)', 'logistik', 111.527, -7.619, 'Madiun', 'Jawa Timur', 'Manufaktur perkeretaapian'],
  ['poi-kediri', 'Sentra Niaga & Bandara Dhoho', 'transportasi', 111.961, -7.778, 'Kediri', 'Jawa Timur', 'Hub selatan Jatim'],
  ['poi-bojonegoro', 'Blok Energi Cepu–Bojonegoro', 'energi', 111.716, -7.196, 'Bojonegoro', 'Jawa Timur', 'Lapangan energi'],
  ['poi-gresik-ind', 'Kawasan Industri JIIPE Gresik', 'logistik', 112.601, -7.081, 'Gresik', 'Jawa Timur', 'Industri & pelabuhan dalam'],
  ['poi-tanjung-perak', 'Pelabuhan Tanjung Perak', 'logistik', 112.732, -7.2, 'Surabaya', 'Jawa Timur', 'Hub timur Indonesia'],
  ['poi-juanda', 'Bandara Internasional Juanda (SUB)', 'transportasi', 112.787, -7.379, 'Sidoarjo', 'Jawa Timur', 'Bandara utama Jatim'],
  ['poi-gubeng', 'Stasiun Surabaya Gubeng', 'transportasi', 112.752, -7.265, 'Surabaya', 'Jawa Timur', 'Stasiun utama'],
  ['poi-its', 'Institut Teknologi Sepuluh Nopember', 'pendidikan', 112.794, -7.282, 'Surabaya', 'Jawa Timur', 'Kampus teknologi'],
  ['poi-soetomo', 'RSUD Dr. Soetomo', 'kesehatan', 112.758, -7.268, 'Surabaya', 'Jawa Timur', 'RS rujukan Jatim'],
  ['poi-pahlawan', 'Kantor Gubernur Jawa Timur', 'pemerintahan', 112.738, -7.246, 'Surabaya', 'Jawa Timur', 'Pemprov Jawa Timur'],
  ['poi-tunjungan', 'Pusat Bisnis Tunjungan', 'niaga', 112.739, -7.262, 'Surabaya', 'Jawa Timur', 'Distrik komersial'],
  ['poi-ub', 'Universitas Brawijaya', 'pendidikan', 112.613, -7.952, 'Malang', 'Jawa Timur', 'Kampus utama Malang'],
  ['poi-malang-st', 'Stasiun Malang Kotabaru', 'transportasi', 112.637, -7.977, 'Malang', 'Jawa Timur', 'Transit Malang Raya'],
  ['poi-paiton', 'Kompleks PLTU Paiton', 'energi', 113.575, -7.716, 'Probolinggo', 'Jawa Timur', 'Pembangkit listrik utama'],
  ['poi-jember', 'Universitas Jember', 'pendidikan', 113.716, -8.165, 'Jember', 'Jawa Timur', 'Kampus Tapal Kuda'],
  ['poi-ketapang', 'Pelabuhan Ketapang', 'transportasi', 114.398, -8.144, 'Banyuwangi', 'Jawa Timur', 'Penyeberangan Jawa–Bali'],
  ['poi-pamekasan', 'Sentra Niaga Pamekasan', 'niaga', 113.474, -7.16, 'Pamekasan', 'Jawa Timur', 'Hub Pulau Madura'],
];

export const POI_FEATURES: GeoFeature<GeoJSON.Point>[] = RAW_POIS.map(
  ([id, name, category, lng, lat, city, province, capacity]) => ({
    type: 'Feature',
    id,
    geometry: {
      type: 'Point',
      coordinates: [lng, lat],
    },
    properties: {
      id,
      name,
      category,
      layerId: 'pois',
      city,
      province,
      capacity,
      status: 'aktif',
    },
  })
);

export const ALL_SPATIAL_FEATURES: GeoFeature[] = [
  ...PROVINCE_FEATURES,
  ...ROAD_FEATURES,
  ...RAILWAY_FEATURES,
  ...RIVER_FEATURES,
  ...POI_FEATURES,
];

export interface LayerDefinition {
  id: 'coastline' | 'provinces' | 'roads' | 'railways' | 'rivers' | 'pois';
  name: string;
  description: string;
  geometryType: 'Polygon' | 'LineString' | 'Point';
  color: string;
  opacity: number;
  lineWidth: number;
  visible: boolean;
  clustered: boolean;
  count: number;
}

export const DEFAULT_LAYERS: LayerDefinition[] = [
  {
    id: 'coastline',
    name: 'Garis Pantai Indonesia',
    description: '264 pulau & 19.548 simpul garis pantai Natural Earth 1:10m (zoom maksimal)',
    geometryType: 'Polygon',
    color: '#0f766e',
    opacity: 0.96,
    lineWidth: 1.2,
    visible: true,
    clustered: false,
    count: 264,
  },
  {
    id: 'provinces',
    name: 'Sorotan Provinsi Jawa',
    description: 'Overlay batas Banten, DKI Jakarta, Jabar, Jateng, DIY, Jatim & Madura',
    geometryType: 'Polygon',
    color: '#64748b',
    opacity: 0.16,
    lineWidth: 1.0,
    visible: false,
    clustered: false,
    count: PROVINCE_FEATURES.length,
  },
  {
    id: 'rivers',
    name: 'Jaringan Sungai Utama',
    description: 'Ciliwung, Citarum, Serayu, Bengawan Solo & Brantas',
    geometryType: 'LineString',
    color: '#0284c7',
    opacity: 0.78,
    lineWidth: 1.8,
    visible: true,
    clustered: false,
    count: RIVER_FEATURES.length,
  },
  {
    id: 'roads',
    name: 'Jalan Tol & Arteri Jawa',
    description: 'Tol Trans-Jawa, Cipularang, JORR & koridor lintas selatan',
    geometryType: 'LineString',
    color: '#475569',
    opacity: 0.9,
    lineWidth: 2.2,
    visible: true,
    clustered: false,
    count: ROAD_FEATURES.length,
  },
  {
    id: 'railways',
    name: 'Jalur Kereta & Whoosh',
    description: 'Kereta Cepat Jakarta–Bandung serta lintas utara & selatan',
    geometryType: 'LineString',
    color: '#d97706',
    opacity: 0.85,
    lineWidth: 1.6,
    visible: true,
    clustered: false,
    count: RAILWAY_FEATURES.length,
  },
  {
    id: 'pois',
    name: 'Titik POI Infrastruktur',
    description: 'Transportasi, kesehatan, pendidikan, pemerintahan, niaga, energi & logistik',
    geometryType: 'Point',
    color: '#0f766e',
    opacity: 0.95,
    lineWidth: 1.5,
    visible: true,
    clustered: true,
    count: POI_FEATURES.length,
  },
];

// Routing Graph (Nodes = major hubs in Java & Jakarta)
export interface RouteNode {
  id: string;
  name: string;
  province: string;
  lng: number;
  lat: number;
}

export const ROUTE_NODES: RouteNode[] = [
  { id: 'merak', name: 'Merak', province: 'Banten', lng: 105.998, lat: -5.932 },
  { id: 'serang', name: 'Serang', province: 'Banten', lng: 106.157, lat: -6.12 },
  { id: 'tangerang', name: 'Tangerang / Soekarno-Hatta', province: 'Banten', lng: 106.6559, lat: -6.1256 },
  { id: 'jakarta', name: 'Jakarta Pusat (Monas)', province: 'DKI Jakarta', lng: 106.8272, lat: -6.1754 },
  { id: 'halim', name: 'Jakarta Timur (Halim)', province: 'DKI Jakarta', lng: 106.8906, lat: -6.2666 },
  { id: 'depok', name: 'Depok (UI)', province: 'Jawa Barat', lng: 106.827, lat: -6.3628 },
  { id: 'bogor', name: 'Bogor', province: 'Jawa Barat', lng: 106.7906, lat: -6.5955 },
  { id: 'bekasi', name: 'Bekasi', province: 'Jawa Barat', lng: 107.0185, lat: -6.245 },
  { id: 'karawang', name: 'Karawang', province: 'Jawa Barat', lng: 107.302, lat: -6.34 },
  { id: 'purwakarta', name: 'Purwakarta', province: 'Jawa Barat', lng: 107.44, lat: -6.56 },
  { id: 'bandung', name: 'Bandung', province: 'Jawa Barat', lng: 107.6107, lat: -6.9126 },
  { id: 'tasikmalaya', name: 'Tasikmalaya', province: 'Jawa Barat', lng: 108.221, lat: -7.327 },
  { id: 'subang', name: 'Subang (Patimban)', province: 'Jawa Barat', lng: 107.902, lat: -6.245 },
  { id: 'cirebon', name: 'Cirebon', province: 'Jawa Barat', lng: 108.555, lat: -6.706 },
  { id: 'tegal', name: 'Tegal', province: 'Jawa Tengah', lng: 109.14, lat: -6.868 },
  { id: 'pekalongan', name: 'Pekalongan', province: 'Jawa Tengah', lng: 109.675, lat: -6.889 },
  { id: 'purwokerto', name: 'Purwokerto', province: 'Jawa Tengah', lng: 109.254, lat: -7.406 },
  { id: 'cilacap', name: 'Cilacap', province: 'Jawa Tengah', lng: 109.02, lat: -7.734 },
  { id: 'semarang', name: 'Semarang', province: 'Jawa Tengah', lng: 110.427, lat: -6.964 },
  { id: 'magelang', name: 'Magelang', province: 'Jawa Tengah', lng: 110.223, lat: -7.454 },
  { id: 'yogyakarta', name: 'Yogyakarta', province: 'DI Yogyakarta', lng: 110.3636, lat: -7.7892 },
  { id: 'solo', name: 'Surakarta (Solo)', province: 'Jawa Tengah', lng: 110.821, lat: -7.557 },
  { id: 'madiun', name: 'Madiun', province: 'Jawa Timur', lng: 111.527, lat: -7.619 },
  { id: 'kediri', name: 'Kediri', province: 'Jawa Timur', lng: 111.961, lat: -7.778 },
  { id: 'bojonegoro', name: 'Bojonegoro', province: 'Jawa Timur', lng: 111.716, lat: -7.196 },
  { id: 'surabaya', name: 'Surabaya', province: 'Jawa Timur', lng: 112.752, lat: -7.265 },
  { id: 'malang', name: 'Malang', province: 'Jawa Timur', lng: 112.637, lat: -7.977 },
  { id: 'probolinggo', name: 'Probolinggo', province: 'Jawa Timur', lng: 113.22, lat: -7.77 },
  { id: 'jember', name: 'Jember', province: 'Jawa Timur', lng: 113.716, lat: -8.165 },
  { id: 'banyuwangi', name: 'Banyuwangi (Ketapang)', province: 'Jawa Timur', lng: 114.398, lat: -8.144 },
];

export const ROUTE_EDGES: Array<[string, string, number]> = [
  ['merak', 'serang', 90],
  ['serang', 'tangerang', 100],
  ['tangerang', 'jakarta', 80],
  ['jakarta', 'halim', 60],
  ['jakarta', 'depok', 55],
  ['depok', 'bogor', 75],
  ['halim', 'bekasi', 85],
  ['bekasi', 'karawang', 95],
  ['karawang', 'purwakarta', 95],
  ['purwakarta', 'bandung', 85],
  ['karawang', 'subang', 80],
  ['subang', 'cirebon', 95],
  ['karawang', 'cirebon', 100],
  ['bandung', 'cirebon', 75],
  ['bandung', 'tasikmalaya', 65],
  ['bogor', 'bandung', 55],
  ['tasikmalaya', 'purwokerto', 65],
  ['tasikmalaya', 'cilacap', 60],
  ['cilacap', 'purwokerto', 65],
  ['cirebon', 'tegal', 100],
  ['tegal', 'purwokerto', 60],
  ['tegal', 'pekalongan', 100],
  ['pekalongan', 'semarang', 100],
  ['semarang', 'magelang', 70],
  ['magelang', 'yogyakarta', 65],
  ['purwokerto', 'yogyakarta', 70],
  ['semarang', 'solo', 100],
  ['yogyakarta', 'solo', 70],
  ['semarang', 'bojonegoro', 70],
  ['bojonegoro', 'surabaya', 75],
  ['solo', 'madiun', 100],
  ['madiun', 'kediri', 75],
  ['madiun', 'surabaya', 100],
  ['kediri', 'malang', 65],
  ['kediri', 'surabaya', 80],
  ['surabaya', 'malang', 95],
  ['surabaya', 'probolinggo', 95],
  ['malang', 'probolinggo', 65],
  ['probolinggo', 'jember', 65],
  ['jember', 'banyuwangi', 65],
];

export const POI_CATEGORY_COLORS: Record<string, string> = {
  transportasi: '#0284c7',
  kesehatan: '#dc2626',
  pendidikan: '#7c3aed',
  pemerintahan: '#0f172a',
  niaga: '#0f766e',
  energi: '#d97706',
  logistik: '#475569',
};

export const POI_CATEGORY_LABELS: Record<string, string> = {
  transportasi: 'Transportasi',
  kesehatan: 'Kesehatan',
  pendidikan: 'Pendidikan',
  pemerintahan: 'Pemerintahan',
  niaga: 'Pusat Niaga',
  energi: 'Energi',
  logistik: 'Logistik & Industri',
};
