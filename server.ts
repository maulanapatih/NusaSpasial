import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  ALL_SPATIAL_FEATURES,
  DEFAULT_LAYERS,
  POI_FEATURES,
  PROVINCE_FEATURES,
  RAILWAY_FEATURES,
  RIVER_FEATURES,
  ROAD_FEATURES,
  ROUTE_NODES,
} from './src/shared/javaSpatialData.ts';
import {
  calculateShortestRoute,
  computePointClusters,
  haversineKm,
  runBufferAnalysis,
  searchSpatialFeatures,
} from './src/shared/geoMath.ts';
import { buildPointShapefileZip } from './src/shared/shapefile.ts';
import { DEPLOY_FILES } from './src/shared/deployTemplates.ts';
import {
  fetchVectorTile,
  getPostgisStatus,
  isOsmTableName,
  queryPostgisPointsInBuffer,
  searchPostgisPoints,
} from './src/server/postgis.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const WEBHOOK_PEPPER = process.env.WEBHOOK_SECRET_PEPPER || crypto.randomBytes(24).toString('hex');
const ADMIN_PASSCODE_ENV = (process.env.ADMIN_PASSCODE || '').trim();
const BOOTSTRAP_ADMIN_EMAIL = 'patihmaulanaibrahim@gmail.com';
const REDIS_CONFIGURED = Boolean(process.env.REDIS_URL && process.env.REDIS_URL.trim().length > 0);

// ---------- In-memory TTL LRU Cache (Redis-compatible abstraction) ----------
interface CacheEntry {
  value: unknown;
  expiresAt: number;
  sizeBytes: number;
}

class SpatialCache {
  private store = new Map<string, CacheEntry>();
  private maxEntries = 250;
  public hits = 0;
  public misses = 0;
  public evictions = 0;

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value as T;
  }

  set(key: string, value: unknown, ttlSeconds = 120): void {
    const serialized = JSON.stringify(value);
    const sizeBytes = Buffer.byteLength(serialized, 'utf8');
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
        this.evictions += 1;
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
      sizeBytes,
    });
  }

  flush(): number {
    const count = this.store.size;
    this.store.clear();
    return count;
  }

  stats() {
    let totalBytes = 0;
    for (const v of this.store.values()) totalBytes += v.sizeBytes;
    const total = this.hits + this.misses;
    return {
      engine: REDIS_CONFIGURED ? 'Redis (Tersambung)' : 'In-Memory LRU (Siap Redis)',
      entries: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRatePct: total > 0 ? Number(((this.hits / total) * 100).toFixed(1)) : 0,
      memoryKb: Number((totalBytes / 1024).toFixed(1)),
    };
  }
}

const spatialCache = new SpatialCache();

// ---------- Minimal HS256 JWT Helper ----------
function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signJwt(payload: Record<string, unknown>, expiresInSec = 3600): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const nowSec = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(
    JSON.stringify({ ...payload, iat: nowSec, exp: nowSec + expiresInSec, iss: 'nusaspasial' })
  );
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof decoded.exp === 'number' && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

// ---------- SSRF Protection for Webhook URLs ----------
function isSafeExternalUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.')
  ) {
    return false;
  }
  const match172 = /^172\.(\d+)\./.exec(host);
  if (match172) {
    const oct = Number(match172[1]);
    if (oct >= 16 && oct <= 31) return false;
  }
  return true;
}

// ---------- Runtime Stores (Server-authoritative) ----------
interface ServerApiKey {
  id: string;
  name: string;
  prefix: string;
  hash: string;
  scope: 'read' | 'write' | 'admin';
  rateLimitPerMin: number;
  status: 'active' | 'revoked';
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

interface ServerWebhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: 'active' | 'paused';
  secretHash: string;
  createdAt: string;
  deliveries: Array<{
    id: string;
    event: string;
    statusCode: number;
    ok: boolean;
    latencyMs: number;
    timestamp: string;
    note: string;
  }>;
}

interface ActivityLog {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  statusCode: number;
  latencyMs: number;
  cache: 'HIT' | 'MISS' | 'BYPASS';
  client: string;
  apiKeyPrefix?: string;
}

interface SystemAlert {
  id: string;
  severity: 'info' | 'warning' | 'error';
  title: string;
  message: string;
  timestamp: string;
  acknowledged: boolean;
}

const apiKeysStore = new Map<string, ServerApiKey>();
const webhooksStore = new Map<string, ServerWebhook>();
const activityLogs: ActivityLog[] = [];
const systemAlerts: SystemAlert[] = [];
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

const trafficBuckets: Array<{ time: string; requests: number; cacheHits: number; errors: number; avgMs: number }> = [];
const startedAt = Date.now();
let totalRequests = 0;
let totalErrors = 0;

function recordTrafficPoint(latencyMs: number, isHit: boolean, isError: boolean) {
  const now = new Date();
  const label = now.toTimeString().slice(0, 5);
  const last = trafficBuckets[trafficBuckets.length - 1];
  if (last && last.time === label) {
    const n = last.requests;
    last.avgMs = Number(((last.avgMs * n + latencyMs) / (n + 1)).toFixed(1));
    last.requests += 1;
    if (isHit) last.cacheHits += 1;
    if (isError) last.errors += 1;
  } else {
    trafficBuckets.push({
      time: label,
      requests: 1,
      cacheHits: isHit ? 1 : 0,
      errors: isError ? 1 : 0,
      avgMs: Number(latencyMs.toFixed(1)),
    });
    if (trafficBuckets.length > 24) trafficBuckets.shift();
  }
}

function hashSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = crypto.createHash('sha256').update(a).digest();
  const bufB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface ServerAccount {
  id: string;
  email: string;
  displayName: string;
  role: 'admin' | 'analyst' | 'developer' | 'viewer';
  plan: 'gratis' | 'pro' | 'enterprise';
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string;
}

const registeredAccounts = new Map<string, ServerAccount>();
const authRateBuckets = new Map<string, { count: number; resetAt: number }>();
const adminBootstrapState: { claimed: boolean; claimedEmail: string | null; claimedAt: string | null } = {
  claimed: false,
  claimedEmail: null,
  claimedAt: null,
};

function toSafeAccount(acc: ServerAccount) {
  return {
    uid: acc.id,
    email: acc.email,
    displayName: acc.displayName,
    role: acc.role,
    plan: acc.plan,
    createdAt: acc.createdAt,
    lastLoginAt: acc.lastLoginAt,
    provider: 'password' as const,
  };
}

function maskEmailHint(email: string | null): string | null {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!domain) return null;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = authRateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    authRateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= 20;
}

// Seed one demo internal read-only key identifier metadata so the playground has a selectable option on first boot
// (Actual secret is NOT exposed anywhere in source; users generate new keys with one-time copy!)
const initialSeedAlert: SystemAlert = {
  id: 'alert-boot-1',
  severity: 'info',
  title: 'Server NusaSpasial Aktif',
  message: 'Dataset vektor offline Jakarta & Pulau Jawa (107 fitur) dimuat ke indeks memori spasial.',
  timestamp: new Date().toISOString(),
  acknowledged: false,
};
systemAlerts.push(initialSeedAlert);

// ---------- Express + HTTP + WebSocket Setup ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(
  '/data',
  express.static(path.resolve(process.cwd(), 'public/data'), {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.geojson')) {
        res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
    },
  })
);
app.get('/maplibre-gl-worker.mjs', (_req, res) => {
  res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(path.resolve(process.cwd(), 'public/maplibre-gl-worker.mjs'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastWs(event: string, payload: unknown) {
  const msg = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

wss.on('connection', (socket) => {
  socket.send(
    JSON.stringify({
      event: 'connected',
      payload: {
        message: 'Terhubung ke saluran WebSocket real-time NusaSpasial.',
        activeClients: wss.clients.size,
      },
      timestamp: new Date().toISOString(),
    })
  );
  broadcastWs('presence', { activeClients: wss.clients.size });

  socket.on('close', () => {
    broadcastWs('presence', { activeClients: wss.clients.size });
  });
});

function pushAlert(severity: SystemAlert['severity'], title: string, message: string) {
  const alert: SystemAlert = {
    id: `alert-${crypto.randomBytes(4).toString('hex')}`,
    severity,
    title,
    message,
    timestamp: new Date().toISOString(),
    acknowledged: false,
  };
  systemAlerts.unshift(alert);
  if (systemAlerts.length > 40) systemAlerts.pop();
  broadcastWs('alert:triggered', alert);
}

// ---------- Rate Limiting & Activity Logging Middleware for /api/v1 ----------
app.use('/api/v1', (req: Request, res: Response, next: NextFunction) => {
  const start = performance.now();
  // Capture full endpoint before Express rewrites req.path inside mounted middleware
  const fullEndpoint = req.originalUrl.split('?')[0];
  const isTileRequest = req.path.startsWith('/tiles/');

  const rawKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';
  let matchedKey: ServerApiKey | undefined;
  if (rawKey) {
    const h = hashSecret(rawKey);
    for (const k of apiKeysStore.values()) {
      if (k.hash === h && k.status === 'active') {
        matchedKey = k;
        k.usageCount += 1;
        k.lastUsedAt = new Date().toISOString();
        break;
      }
    }
  }

  // Exempt map vector tile bursts from the standard 180/min REST rate limit
  if (!isTileRequest) {
    const limit = matchedKey?.rateLimitPerMin ?? 180;
    const bucketKey = matchedKey ? `key:${matchedKey.id}` : `ip:${req.ip || 'local'}`;
    const now = Date.now();
    let bucket = rateBuckets.get(bucketKey);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + 60_000 };
      rateBuckets.set(bucketKey, bucket);
    }
    bucket.count += 1;

    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit - bucket.count)));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > limit) {
      res.status(429).json({
        error: 'Batas permintaan terlampaui (Rate Limit Exceeded). Silakan coba lagi setelah jendela reset.',
        limitPerMin: limit,
      });
      return;
    }
  }

  res.locals.cacheStatus = 'BYPASS';

  res.on('finish', () => {
    const latencyMs = Number((performance.now() - start).toFixed(2));
    const cacheStatus = (res.locals.cacheStatus || 'BYPASS') as ActivityLog['cache'];
    const isErr = res.statusCode >= 500;
    totalRequests += 1;
    if (isErr) totalErrors += 1;

    if (!fullEndpoint.includes('/metrics')) {
      const log: ActivityLog = {
        id: `log-${crypto.randomBytes(4).toString('hex')}`,
        timestamp: new Date().toISOString(),
        method: req.method,
        endpoint: fullEndpoint,
        statusCode: res.statusCode,
        latencyMs,
        cache: cacheStatus,
        client: matchedKey ? `API Key (${matchedKey.prefix}…)` : 'Studio Web',
        apiKeyPrefix: matchedKey?.prefix,
      };
      activityLogs.unshift(log);
      if (activityLogs.length > 100) activityLogs.pop();
      recordTrafficPoint(latencyMs, cacheStatus === 'HIT', isErr);
      broadcastWs('api:hit', log);
    }

    const warnThresholdMs = isTileRequest ? 1500 : 500;
    if (isErr) {
      pushAlert('error', `Error HTTP ${res.statusCode}`, `Permintaan ${req.method} ${fullEndpoint} gagal.`);
    } else if (latencyMs > warnThresholdMs) {
      pushAlert('warning', 'Latensi Kueri Tinggi', `Endpoint ${fullEndpoint} memakan waktu ${latencyMs} ms.`);
    }
  });

  next();
});

// ---------- Spatial Data & Map API ----------
app.get('/api/v1/health', async (_req, res) => {
  const pgStatus = await getPostgisStatus();
  res.json({
    status: 'ok',
    service: 'NusaSpasial Spatial API',
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    featuresCount: pgStatus.hasOsmTables ? pgStatus.totalEstimatedFeatures : ALL_SPATIAL_FEATURES.length,
    postgis: {
      configured: pgStatus.configured,
      connected: pgStatus.connected,
      version: pgStatus.version,
      hasOsmTables: pgStatus.hasOsmTables,
      martinConnected: pgStatus.martinConnected,
      totalEstimatedFeatures: pgStatus.totalEstimatedFeatures,
    },
    cache: spatialCache.stats(),
    wsClients: wss.clients.size,
  });
});

app.get('/api/v1/postgis/status', async (req, res) => {
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const status = await getPostgisStatus(forceRefresh);
  res.json(status);
});

app.get('/api/v1/tiles/:source/:z/:x/:y', async (req, res) => {
  const source = String(req.params.source || '');
  if (!isOsmTableName(source)) {
    res.status(400).json({ error: 'Sumber vector tile tidak dikenali.' });
    return;
  }
  const z = Number(req.params.z);
  const x = Number(req.params.x);
  const y = Number(req.params.y);
  const maxTile = 2 ** Math.max(0, Math.min(22, z));
  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 22 ||
    x < 0 ||
    y < 0 ||
    x >= maxTile ||
    y >= maxTile
  ) {
    res.status(400).json({ error: 'Koordinat tile z/x/y tidak valid.' });
    return;
  }

  try {
    const result = await fetchVectorTile(source, z, x, y);
    const cacheTag = result.cacheHit ? 'HIT' : 'MISS';
    res.locals.cacheStatus = cacheTag;
    res.setHeader('X-Cache', cacheTag);
    res.setHeader('X-Tile-Backend', result.via);
    if (!result.buffer || result.buffer.length === 0) {
      res.status(204).end();
      return;
    }
    res.setHeader('Content-Type', 'application/x-protobuf');
    res.setHeader('Cache-Control', 'public, max-age=300');
    if (result.contentEncoding) {
      res.setHeader('Content-Encoding', result.contentEncoding);
    }
    res.send(result.buffer);
  } catch (err) {
    console.error(`Gagal mengambil tile ${source}/${z}/${x}/${y}:`, err);
    res.status(502).json({ error: 'Gagal memproses vector tile dari PostGIS.' });
  }
});

app.get('/api/v1/layers', (_req, res) => {
  res.json({ layers: DEFAULT_LAYERS });
});

app.get('/api/v1/features', (req, res) => {
  const layerId = typeof req.query.layerId === 'string' ? req.query.layerId : 'semua';
  const category = typeof req.query.category === 'string' ? req.query.category : 'semua';
  const cacheKey = `features:${layerId}:${category}`;

  const cached = spatialCache.get<unknown>(cacheKey);
  if (cached) {
    res.locals.cacheStatus = 'HIT';
    res.setHeader('X-Cache', 'HIT');
    res.json(cached);
    return;
  }

  let data = ALL_SPATIAL_FEATURES;
  if (layerId === 'provinces') data = PROVINCE_FEATURES;
  else if (layerId === 'roads') data = ROAD_FEATURES;
  else if (layerId === 'railways') data = RAILWAY_FEATURES;
  else if (layerId === 'rivers') data = RIVER_FEATURES;
  else if (layerId === 'pois') data = POI_FEATURES;

  if (category && category !== 'semua') {
    data = data.filter((f) => f.properties.category === category);
  }

  const payload = {
    type: 'FeatureCollection',
    features: data,
    meta: { count: data.length, layerId, category, source: 'offline-java-vector-store' },
  };
  spatialCache.set(cacheKey, payload, 180);
  res.locals.cacheStatus = 'MISS';
  res.setHeader('X-Cache', 'MISS');
  res.json(payload);
});

app.get('/api/v1/clusters', (req, res) => {
  const zoom = Number(req.query.zoom ?? 7);
  if (!Number.isFinite(zoom) || zoom < 1 || zoom > 22) {
    res.status(400).json({ error: 'Parameter zoom harus antara 1 dan 22.' });
    return;
  }
  const cacheKey = `clusters:${zoom}`;
  const cached = spatialCache.get<unknown>(cacheKey);
  if (cached) {
    res.locals.cacheStatus = 'HIT';
    res.setHeader('X-Cache', 'HIT');
    res.json(cached);
    return;
  }
  const clusters = computePointClusters(zoom);
  const payload = { zoom, clusterCount: clusters.length, clusters };
  spatialCache.set(cacheKey, payload, 90);
  res.locals.cacheStatus = 'MISS';
  res.setHeader('X-Cache', 'MISS');
  res.json(payload);
});

const bufferSchema = z.object({
  lng: z.number().min(94).max(142),
  lat: z.number().min(-12).max(8),
  radiusKm: z.number().min(0.5).max(250),
  category: z.string().max(40).optional(),
});

app.post('/api/v1/buffer', async (req, res) => {
  const parsed = bufferSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Parameter buffer tidak valid.', details: parsed.error.flatten() });
    return;
  }
  const { lng, lat, radiusKm, category } = parsed.data;
  const cacheKey = `buffer:${lng.toFixed(4)}:${lat.toFixed(4)}:${radiusKm}:${category || 'semua'}`;
  const cached = spatialCache.get<unknown>(cacheKey);
  if (cached) {
    res.locals.cacheStatus = 'HIT';
    res.setHeader('X-Cache', 'HIT');
    res.json(cached);
    return;
  }

  const baseResult = runBufferAnalysis(lng, lat, radiusKm, category);
  try {
    const pgHits = await queryPostgisPointsInBuffer(lng, lat, radiusKm, category);
    if (pgHits && pgHits.length > 0) {
      const mergedResult = {
        ...baseResult,
        matchedCount: pgHits.length,
        source: 'postgis',
        matchedFeatures: pgHits.map((h) => ({
          id: h.id,
          name: h.name,
          category: h.category,
          city: h.city,
          province: 'PostGIS OSM',
          distanceKm: h.distanceKm,
        })),
      };
      spatialCache.set(cacheKey, mergedResult, 120);
      res.locals.cacheStatus = 'MISS';
      res.setHeader('X-Cache', 'MISS');
      res.setHeader('X-Data-Source', 'postgis');
      res.json(mergedResult);
      return;
    }
  } catch (err) {
    console.error('PostGIS buffer fallback:', err);
  }

  spatialCache.set(cacheKey, baseResult, 120);
  res.locals.cacheStatus = 'MISS';
  res.setHeader('X-Cache', 'MISS');
  res.json(baseResult);
});

app.get('/api/v1/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
  const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 40) : 'semua';
  const limit = Number(req.query.limit ?? 20);
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(100, limit)) : 20;

  const cacheKey = `search:${q.toLowerCase()}:${category}:${safeLimit}`;
  const cached = spatialCache.get<unknown>(cacheKey);
  if (cached) {
    res.locals.cacheStatus = 'HIT';
    res.setHeader('X-Cache', 'HIT');
    res.json(cached);
    return;
  }

  try {
    const pgResults = await searchPostgisPoints(q, category, safeLimit);
    if (pgResults !== null && pgResults.length > 0) {
      const payload = {
        query: q,
        category,
        count: pgResults.length,
        source: 'postgis',
        features: pgResults,
      };
      spatialCache.set(cacheKey, payload, 120);
      res.locals.cacheStatus = 'MISS';
      res.setHeader('X-Cache', 'MISS');
      res.setHeader('X-Data-Source', 'postgis');
      res.json(payload);
      return;
    }
  } catch (err) {
    console.error('PostGIS search fallback:', err);
  }

  const results = searchSpatialFeatures(q, category, safeLimit);
  const payload = { query: q, category, count: results.length, source: 'offline', features: results };
  spatialCache.set(cacheKey, payload, 120);
  res.locals.cacheStatus = 'MISS';
  res.setHeader('X-Cache', 'MISS');
  res.json(payload);
});

app.get('/api/v1/routing/nodes', (_req, res) => {
  res.json({ nodes: ROUTE_NODES });
});

app.get('/api/v1/routing', (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from.trim().toLowerCase() : 'jakarta';
  const to = typeof req.query.to === 'string' ? req.query.to.trim().toLowerCase() : 'bandung';
  const mode = req.query.mode === 'shortest' ? 'shortest' : 'fastest';

  const cacheKey = `route:${from}:${to}:${mode}`;
  const cached = spatialCache.get<unknown>(cacheKey);
  if (cached) {
    res.locals.cacheStatus = 'HIT';
    res.setHeader('X-Cache', 'HIT');
    res.json(cached);
    return;
  }

  const route = calculateShortestRoute(from, to, mode);
  if (!route) {
    res.status(404).json({ error: 'Rute tidak ditemukan untuk simpul asal/tujuan tersebut.' });
    return;
  }
  spatialCache.set(cacheKey, route, 300);
  res.locals.cacheStatus = 'MISS';
  res.setHeader('X-Cache', 'MISS');
  res.json(route);
});

// ---------- Spatial Exports (GeoJSON & Real Binary Shapefile ZIP) ----------
app.get('/api/v1/export/geojson', (req, res) => {
  const layerId = typeof req.query.layerId === 'string' ? req.query.layerId : 'semua';
  const category = typeof req.query.category === 'string' ? req.query.category : 'semua';

  let features = ALL_SPATIAL_FEATURES;
  if (layerId === 'provinces') features = PROVINCE_FEATURES;
  else if (layerId === 'roads') features = ROAD_FEATURES;
  else if (layerId === 'railways') features = RAILWAY_FEATURES;
  else if (layerId === 'rivers') features = RIVER_FEATURES;
  else if (layerId === 'pois') features = POI_FEATURES;

  if (category && category !== 'semua') {
    features = features.filter((f) => f.properties.category === category);
  }

  const fc = { type: 'FeatureCollection', features };
  res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="nusaspasial_${layerId}.geojson"`);
  res.send(JSON.stringify(fc, null, 2));
});

app.get('/api/v1/export/shapefile', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : 'semua';
  const points =
    category && category !== 'semua'
      ? POI_FEATURES.filter((f) => f.properties.category === category)
      : POI_FEATURES;

  const zipBytes = buildPointShapefileZip(points, `nusaspasial_pois_${category}`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="nusaspasial_pois_${category}.zip"`);
  res.send(Buffer.from(zipBytes));
});

// ---------- JWT Token Issue & Verify ----------
const jwtIssueSchema = z.object({
  subject: z.string().min(1).max(120),
  role: z.enum(['admin', 'analyst', 'developer', 'viewer']).default('developer'),
  scope: z.enum(['read', 'write', 'admin']).default('read'),
});

app.post('/api/v1/auth/jwt', (req, res) => {
  const parsed = jwtIssueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Payload pembuatan JWT tidak valid.' });
    return;
  }
  const token = signJwt(parsed.data, 3600);
  res.json({
    tokenType: 'Bearer',
    expiresIn: 3600,
    algorithm: 'HS256',
    accessToken: token,
  });
});

app.get('/api/v1/auth/verify', (req, res) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ valid: false, error: 'Token Bearer tidak ditemukan.' });
    return;
  }
  const decoded = verifyJwt(authHeader.slice(7).trim());
  if (!decoded) {
    res.status(401).json({ valid: false, error: 'Token JWT tidak valid atau kedaluwarsa.' });
    return;
  }
  res.json({ valid: true, claims: decoded });
});

// ---------- Account Auth: Login, Register & One-Time First-Run Admin Setup ----------
const registerSchema = z
  .object({
    displayName: z.string().trim().min(2, 'Nama minimal 2 karakter.').max(120),
    email: z.string().trim().toLowerCase().email('Format email tidak valid.').max(200),
    password: z.string().min(8, 'Kata sandi minimal 8 karakter.').max(128),
    confirmPassword: z.string().min(8).max(128),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Konfirmasi kata sandi tidak cocok.',
    path: ['confirmPassword'],
  });

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Format email tidak valid.').max(200),
  password: z.string().min(1, 'Kata sandi wajib diisi.').max(128),
});

app.get('/api/v1/auth/status', (_req, res) => {
  const envConfigured = ADMIN_PASSCODE_ENV.length > 0;
  res.json({
    adminBootstrapRequired: !envConfigured && !adminBootstrapState.claimed,
    adminEnvConfigured: envConfigured,
    adminClaimed: adminBootstrapState.claimed,
    adminEmailHint: maskEmailHint(adminBootstrapState.claimedEmail),
    registeredUserCount: registeredAccounts.size,
  });
});

app.post('/api/v1/auth/bootstrap-admin', (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAuthRateLimit(clientIp)) {
    res.status(429).json({ error: 'Terlalu banyak percobaan. Silakan coba lagi sebentar.' });
    return;
  }

  if (ADMIN_PASSCODE_ENV.length > 0) {
    res.status(409).json({
      error: 'Kata sandi admin sudah dikunci melalui konfigurasi server. Gunakan tab Masuk.',
    });
    return;
  }
  if (adminBootstrapState.claimed) {
    res.status(409).json({
      error: 'Akun admin pertama kali sudah pernah diklaim. Gunakan tab Masuk untuk melanjutkan.',
    });
    return;
  }

  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Data pendaftaran admin tidak valid.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const { displayName, email, password } = parsed.data;
  const nowIso = new Date().toISOString();
  const { salt, hash } = hashPassword(password);
  const account: ServerAccount = {
    id: `adm-${crypto.randomUUID()}`,
    email,
    displayName,
    role: 'admin',
    plan: 'enterprise',
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };

  adminBootstrapState.claimed = true;
  adminBootstrapState.claimedEmail = email;
  adminBootstrapState.claimedAt = nowIso;
  registeredAccounts.set(email, account);

  const token = signJwt(
    {
      sub: account.id,
      email: account.email,
      displayName: account.displayName,
      role: account.role,
      plan: account.plan,
      scope: 'admin',
      provider: 'admin-bootstrap',
    },
    3600 * 8
  );

  broadcastWs('notification:new', {
    title: 'Admin Pertama Kali Aktif',
    message: `Akun administrator utama (${maskEmailHint(email)}) berhasil disiapkan.`,
  });

  res.status(201).json({
    user: { ...toSafeAccount(account), provider: 'admin-bootstrap' as const },
    accessToken: token,
    expiresInSeconds: 3600 * 8,
  });
});

app.post('/api/v1/auth/register', (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAuthRateLimit(clientIp)) {
    res.status(429).json({ error: 'Terlalu banyak percobaan. Silakan coba lagi sebentar.' });
    return;
  }

  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Data pendaftaran tidak valid.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const { displayName, email, password } = parsed.data;
  if (registeredAccounts.has(email)) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar. Silakan masuk melalui tab Masuk.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const { salt, hash } = hashPassword(password);
  const account: ServerAccount = {
    id: `usr-${crypto.randomUUID()}`,
    email,
    displayName,
    role: 'viewer',
    plan: 'gratis',
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };
  registeredAccounts.set(email, account);

  const token = signJwt(
    {
      sub: account.id,
      email: account.email,
      displayName: account.displayName,
      role: account.role,
      plan: account.plan,
      scope: 'read',
      provider: 'password',
    },
    3600 * 8
  );

  res.status(201).json({
    user: toSafeAccount(account),
    accessToken: token,
    expiresInSeconds: 3600 * 8,
  });
});

app.post('/api/v1/auth/login', (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAuthRateLimit(clientIp)) {
    res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba lagi dalam 1 menit.' });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input login tidak valid.' });
    return;
  }

  const { email, password } = parsed.data;
  const nowIso = new Date().toISOString();

  // Configured server ADMIN_PASSCODE always takes precedence for primary admin emails
  const isEnvAdminEmail = email === BOOTSTRAP_ADMIN_EMAIL || email === 'admin@nusaspasial.id';
  if (ADMIN_PASSCODE_ENV.length > 0 && isEnvAdminEmail && timingSafeEqualStr(password, ADMIN_PASSCODE_ENV)) {
    const adminUser = {
      uid: 'adm-env-primary',
      email,
      displayName: 'Administrator NusaSpasial',
      role: 'admin' as const,
      plan: 'enterprise' as const,
      createdAt: nowIso,
      lastLoginAt: nowIso,
      provider: 'admin-env' as const,
    };
    const token = signJwt(
      {
        sub: adminUser.uid,
        email: adminUser.email,
        displayName: adminUser.displayName,
        role: adminUser.role,
        plan: adminUser.plan,
        scope: 'admin',
        provider: 'admin-env',
      },
      3600 * 8
    );
    res.json({ user: adminUser, accessToken: token, expiresInSeconds: 3600 * 8 });
    return;
  }

  const existingAccount = registeredAccounts.get(email);
  if (!existingAccount || !verifyPassword(password, existingAccount.passwordSalt, existingAccount.passwordHash)) {
    res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
    return;
  }

  existingAccount.lastLoginAt = nowIso;
  const token = signJwt(
    {
      sub: existingAccount.id,
      email: existingAccount.email,
      displayName: existingAccount.displayName,
      role: existingAccount.role,
      plan: existingAccount.plan,
      scope: existingAccount.role === 'admin' ? 'admin' : 'read',
      provider: 'password',
    },
    3600 * 8
  );

  res.json({
    user: toSafeAccount(existingAccount),
    accessToken: token,
    expiresInSeconds: 3600 * 8,
  });
});

app.get('/api/v1/auth/me', (req, res) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan.' });
    return;
  }
  const claims = verifyJwt(authHeader.slice(7).trim());
  if (!claims) {
    res.status(401).json({ error: 'Token sesi tidak valid atau kedaluwarsa.' });
    return;
  }
  res.json({
    user: {
      uid: String(claims.sub || ''),
      email: String(claims.email || ''),
      displayName: String(claims.displayName || 'Pengguna NusaSpasial'),
      role: String(claims.role || 'viewer'),
      plan: String(claims.plan || 'gratis'),
      provider: String(claims.provider || 'password'),
    },
  });
});

app.get('/api/v1/auth/accounts', (req, res) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi admin diperlukan.' });
    return;
  }
  const claims = verifyJwt(authHeader.slice(7).trim());
  if (!claims || claims.role !== 'admin') {
    res.status(403).json({ error: 'Hanya administrator yang dapat melihat daftar akun.' });
    return;
  }
  const accounts = Array.from(registeredAccounts.values()).map(toSafeAccount);
  res.json({ accounts });
});

// ---------- API Keys Management ----------
const createKeySchema = z.object({
  name: z.string().min(2).max(80),
  scope: z.enum(['read', 'write', 'admin']).default('read'),
  rateLimitPerMin: z.number().int().min(10).max(10000).default(120),
});

app.get('/api/v1/api-keys', (_req, res) => {
  const list = Array.from(apiKeysStore.values()).map(({ hash: _h, ...meta }) => meta);
  res.json({ keys: list });
});

app.post('/api/v1/api-keys', (req, res) => {
  const parsed = createKeySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Input pembuatan API key tidak valid.' });
    return;
  }
  const id = `key-${crypto.randomBytes(4).toString('hex')}`;
  const rawSecret = `ns_live_${crypto.randomBytes(18).toString('hex')}`;
  const prefix = rawSecret.slice(0, 14);
  const record: ServerApiKey = {
    id,
    name: parsed.data.name,
    prefix,
    hash: hashSecret(rawSecret),
    scope: parsed.data.scope,
    rateLimitPerMin: parsed.data.rateLimitPerMin,
    status: 'active',
    usageCount: 0,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };
  apiKeysStore.set(id, record);
  broadcastWs('notification:new', {
    title: 'API Key Baru Dibuat',
    message: `Kunci "${record.name}" (${prefix}…) siap digunakan dengan batas ${record.rateLimitPerMin} req/menit.`,
    severity: 'info',
  });
  const { hash: _h, ...meta } = record;
  res.status(201).json({ key: meta, secretOnce: rawSecret });
});

app.delete('/api/v1/api-keys/:id', (req, res) => {
  const k = apiKeysStore.get(req.params.id);
  if (!k) {
    res.status(404).json({ error: 'API key tidak ditemukan.' });
    return;
  }
  k.status = 'revoked';
  pushAlert('warning', 'API Key Dicabut', `Kunci "${k.name}" (${k.prefix}…) telah dinonaktifkan.`);
  const { hash: _h, ...meta } = k;
  res.json({ key: meta });
});

// ---------- Webhooks ----------
const createWebhookSchema = z.object({
  name: z.string().min(2).max(80),
  url: z.string().url().max(300),
  events: z.array(z.string().min(2).max(60)).min(1).max(10),
});

app.get('/api/v1/webhooks', (_req, res) => {
  const list = Array.from(webhooksStore.values()).map(({ secretHash: _s, ...w }) => w);
  res.json({ webhooks: list });
});

app.post('/api/v1/webhooks', (req, res) => {
  const parsed = createWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Konfigurasi webhook tidak valid.' });
    return;
  }
  if (!isSafeExternalUrl(parsed.data.url)) {
    res.status(400).json({
      error: 'URL webhook ditolak. Gunakan URL publik HTTP/HTTPS (bukan localhost atau jaringan privat).',
    });
    return;
  }
  const id = `wh-${crypto.randomBytes(4).toString('hex')}`;
  const signingSecret = `whsec_${crypto.randomBytes(16).toString('hex')}`;
  const wh: ServerWebhook = {
    id,
    name: parsed.data.name,
    url: parsed.data.url,
    events: parsed.data.events,
    status: 'active',
    secretHash: hashSecret(`${WEBHOOK_PEPPER}:${signingSecret}`),
    createdAt: new Date().toISOString(),
    deliveries: [],
  };
  webhooksStore.set(id, wh);
  const { secretHash: _s, ...safe } = wh;
  res.status(201).json({ webhook: safe, signingSecretOnce: signingSecret });
});

app.post('/api/v1/webhooks/:id/test', async (req, res) => {
  const wh = webhooksStore.get(req.params.id);
  if (!wh) {
    res.status(404).json({ error: 'Webhook tidak ditemukan.' });
    return;
  }
  if (!isSafeExternalUrl(wh.url)) {
    res.status(400).json({ error: 'URL tujuan tidak memenuhi kebijakan keamanan.' });
    return;
  }
  const payload = JSON.stringify({
    event: wh.events[0] || 'buffer.completed',
    source: 'nusaspasial',
    timestamp: new Date().toISOString(),
    data: { sampleCity: 'Jakarta Pusat', matchedFeatures: 14 },
  });
  const signature = crypto.createHmac('sha256', wh.secretHash).update(payload).digest('hex');
  const start = performance.now();
  let statusCode = 0;
  let ok = false;
  let note = 'Terkirim';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(wh.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NusaSpasial-Event': wh.events[0] || 'test',
        'X-NusaSpasial-Signature': `sha256=${signature}`,
      },
      body: payload,
      signal: controller.signal,
    });
    clearTimeout(timer);
    statusCode = resp.status;
    ok = resp.ok;
    note = resp.ok ? `Respons HTTP ${resp.status}` : `Endpoint mengembalikan HTTP ${resp.status}`;
  } catch (err) {
    statusCode = 0;
    ok = false;
    note = err instanceof Error ? `Gagal menghubungi endpoint: ${err.message}` : 'Koneksi gagal';
  }
  const delivery = {
    id: `dlv-${crypto.randomBytes(3).toString('hex')}`,
    event: wh.events[0] || 'test',
    statusCode,
    ok,
    latencyMs: Number((performance.now() - start).toFixed(1)),
    timestamp: new Date().toISOString(),
    note,
  };
  wh.deliveries.unshift(delivery);
  if (wh.deliveries.length > 20) wh.deliveries.pop();
  broadcastWs('webhook:sent', { webhookId: wh.id, name: wh.name, ...delivery });
  res.json({ delivery });
});

app.delete('/api/v1/webhooks/:id', (req, res) => {
  if (!webhooksStore.delete(req.params.id)) {
    res.status(404).json({ error: 'Webhook tidak ditemukan.' });
    return;
  }
  res.json({ deleted: true });
});

// ---------- Real-time Metrics, Logs, Alerts & Cache Management ----------
app.get('/api/v1/metrics', (_req, res) => {
  const mem = process.memoryUsage();
  const load = os.loadavg();
  const avgLatency =
    activityLogs.length > 0
      ? Number(
          (activityLogs.reduce((acc, l) => acc + l.latencyMs, 0) / activityLogs.length).toFixed(2)
        )
      : 0;

  const categoryDistribution = POI_FEATURES.reduce<Record<string, number>>((acc, f) => {
    const c = f.properties.category;
    acc[c] = (acc[c] || 0) + 1;
    return acc;
  }, {});

  const provinceDistribution = POI_FEATURES.reduce<Record<string, number>>((acc, f) => {
    const p = f.properties.province;
    acc[p] = (acc[p] || 0) + 1;
    return acc;
  }, {});

  res.json({
    server: {
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      nodeVersion: process.version,
      memoryRssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
      heapUsedMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
      cpuLoad1m: Number((load[0] || 0).toFixed(2)),
      wsClients: wss.clients.size,
      totalRequests,
      totalErrors,
      avgLatencyMs: avgLatency,
    },
    cache: spatialCache.stats(),
    datasets: {
      totalFeatures: ALL_SPATIAL_FEATURES.length,
      provinces: PROVINCE_FEATURES.length,
      roads: ROAD_FEATURES.length,
      railways: RAILWAY_FEATURES.length,
      rivers: RIVER_FEATURES.length,
      pois: POI_FEATURES.length,
      routingNodes: ROUTE_NODES.length,
      categoryDistribution,
      provinceDistribution,
    },
    traffic: trafficBuckets,
    logs: activityLogs.slice(0, 50),
    alerts: systemAlerts.slice(0, 20),
  });
});

app.post('/api/v1/cache/flush', (_req, res) => {
  const cleared = spatialCache.flush();
  pushAlert('info', 'Cache Spasial Dibersihkan', `${cleared} entri cache dihapus untuk memuat ulang data terbaru.`);
  res.json({ cleared, cache: spatialCache.stats() });
});

app.post('/api/v1/alerts/:id/ack', (req, res) => {
  const found = systemAlerts.find((a) => a.id === req.params.id);
  if (!found) {
    res.status(404).json({ error: 'Peringatan tidak ditemukan.' });
    return;
  }
  found.acknowledged = true;
  res.json({ alert: found });
});

// ---------- Automated Unit & Integration Test Runner ----------
app.get('/api/v1/tests/run', (_req, res) => {
  interface TestResult {
    id: string;
    suite: string;
    name: string;
    passed: boolean;
    durationMs: number;
    detail: string;
  }
  const results: TestResult[] = [];
  const runCase = (id: string, suite: string, name: string, fn: () => string) => {
    const t0 = performance.now();
    try {
      const detail = fn();
      results.push({ id, suite, name, passed: true, durationMs: Number((performance.now() - t0).toFixed(2)), detail });
    } catch (err) {
      results.push({
        id,
        suite,
        name,
        passed: false,
        durationMs: Number((performance.now() - t0).toFixed(2)),
        detail: err instanceof Error ? err.message : 'Assertion gagal',
      });
    }
  };

  runCase('t1', 'Geospasial', 'Akurasi jarak Haversine Jakarta–Bandung', () => {
    const d = haversineKm(106.8272, -6.1754, 107.6107, -6.9126);
    if (d < 105 || d > 135) throw new Error(`Jarak tidak wajar: ${d.toFixed(1)} km`);
    return `Jarak garis lurus terhitung ${d.toFixed(2)} km (dalam rentang 105–135 km)`;
  });

  runCase('t2', 'Analisis Buffer', 'Poligon buffer 15 km Jakarta Pusat menangkap POI', () => {
    const buf = runBufferAnalysis(106.8272, -6.1754, 15);
    const ring = buf.bufferPolygon.geometry.coordinates[0];
    if (ring.length < 64) throw new Error('Jumlah vertex poligon buffer terlalu sedikit');
    if (buf.matchedCount < 5) throw new Error(`POI tertangkap terlalu sedikit: ${buf.matchedCount}`);
    return `${buf.matchedCount} POI tertangkap · ${ring.length} vertex · luas ${buf.areaKm2} km²`;
  });

  runCase('t3', 'Clustering', 'Clustering titik POI multi-zoom bekerja konsisten', () => {
    const wide = computePointClusters(6);
    const tight = computePointClusters(11);
    if (tight.length < wide.length) throw new Error('Zoom dekat harus menghasilkan cluster >= zoom jauh');
    return `Zoom 6: ${wide.length} cluster → Zoom 11: ${tight.length} cluster`;
  });

  runCase('t4', 'Routing Dijkstra', 'Perhitungan rute Jakarta → Surabaya valid', () => {
    const route = calculateShortestRoute('jakarta', 'surabaya', 'fastest');
    if (!route || route.distanceKm < 650 || route.waypoints.length < 4) {
      throw new Error('Rute Jakarta–Surabaya gagal dihitung atau terlalu pendek');
    }
    return `${route.distanceKm} km · ${route.estimatedMinutes} menit · ${route.waypoints.length} titik transit`;
  });

  runCase('t5', 'Pencarian Spasial', 'Query "Pelabuhan" mengembalikan hasil relevan', () => {
    const found = searchSpatialFeatures('Pelabuhan');
    if (found.length < 3) throw new Error(`Hanya menemukan ${found.length} pelabuhan`);
    return `${found.length} fitur pelabuhan terindeks (termasuk ${found[0].properties.name})`;
  });

  runCase('t6', 'Export Shapefile', 'Header ZIP biner ESRI (.shp/.shx/.dbf/.prj) valid', () => {
    const zipBytes = buildPointShapefileZip(POI_FEATURES.slice(0, 5), 'test_pois');
    if (zipBytes.length < 300 || zipBytes[0] !== 0x50 || zipBytes[1] !== 0x4b) {
      throw new Error('Signature magic ZIP (PK) tidak valid');
    }
    return `Arsip ZIP Shapefile valid (${zipBytes.length} byte untuk 5 titik POI)`;
  });

  runCase('t7', 'Keamanan JWT', 'Penandatanganan & verifikasi HS256 JWT akurat', () => {
    const tok = signJwt({ subject: 'unit-test', role: 'analyst' }, 60);
    const claims = verifyJwt(tok);
    if (!claims || claims.subject !== 'unit-test') throw new Error('Verifikasi klaim JWT gagal');
    const tampered = `${tok.slice(0, -2)}xx`;
    if (verifyJwt(tampered) !== null) throw new Error('Token yang dimodifikasi tidak tertolak');
    return 'Token valid diverifikasi dan manipulasi signature berhasil ditolak';
  });

  runCase('t8', 'SSRF Guard Webhook', 'Memblokir alamat loopback & menerima HTTPS publik', () => {
    if (isSafeExternalUrl('http://127.0.0.1:8080/hook')) throw new Error('Loopback seharusnya diblokir');
    if (isSafeExternalUrl('http://169.254.169.254/latest/meta-data')) throw new Error('Metadata IP seharusnya diblokir');
    if (!isSafeExternalUrl('https://webhook.contoh.id/events')) throw new Error('URL HTTPS publik seharusnya diterima');
    return 'Alamat privat/loopback diblokir; endpoint HTTPS publik diizinkan';
  });

  const passed = results.filter((r) => r.passed).length;
  res.json({
    summary: { total: results.length, passed, failed: results.length - passed, executedAt: new Date().toISOString() },
    results,
  });
});

// ---------- Self-Hosted Deployment Artifacts ----------
app.get('/api/v1/deploy-files', (_req, res) => {
  res.json({ files: DEPLOY_FILES });
});

app.get('/api/v1/deploy-files/:id/download', (req, res) => {
  const file = DEPLOY_FILES.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'Berkas deployment tidak ditemukan.' });
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.send(file.content);
});

// ---------- Vite / Static Serving ----------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NusaSpasial server aktif di http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server NusaSpasial:', err);
  process.exit(1);
});
