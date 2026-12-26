import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  Trash2,
  Wifi,
} from 'lucide-react';
import { POI_CATEGORY_LABELS } from '../shared/javaSpatialData.ts';

interface MetricsResponse {
  server: {
    uptimeSec: number;
    nodeVersion: string;
    memoryRssMb: number;
    heapUsedMb: number;
    cpuLoad1m: number;
    wsClients: number;
    totalRequests: number;
    totalErrors: number;
    avgLatencyMs: number;
  };
  cache: {
    engine: string;
    entries: number;
    maxEntries: number;
    hits: number;
    misses: number;
    evictions: number;
    hitRatePct: number;
    memoryKb: number;
  };
  datasets: {
    totalFeatures: number;
    provinces: number;
    roads: number;
    railways: number;
    rivers: number;
    pois: number;
    routingNodes: number;
    categoryDistribution: Record<string, number>;
    provinceDistribution: Record<string, number>;
  };
  traffic: Array<{ time: string; requests: number; cacheHits: number; errors: number; avgMs: number }>;
  logs: Array<{
    id: string;
    timestamp: string;
    method: string;
    endpoint: string;
    statusCode: number;
    latencyMs: number;
    cache: 'HIT' | 'MISS' | 'BYPASS';
    client: string;
  }>;
  alerts: Array<{
    id: string;
    severity: 'info' | 'warning' | 'error';
    title: string;
    message: string;
    timestamp: string;
    acknowledged: boolean;
  }>;
}

interface AnalyticsViewProps {
  wsConnected: boolean;
  wsEvents: Array<{ id: string; event: string; summary: string; timestamp: string }>;
  onNotify: (title: string, message: string, severity?: 'info' | 'warning' | 'error') => void;
}

export function AnalyticsView({ wsConnected, wsEvents, onNotify }: AnalyticsViewProps) {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [logFilter, setLogFilter] = useState('');
  const [cacheFilter, setCacheFilter] = useState<'ALL' | 'HIT' | 'MISS' | 'BYPASS'>('ALL');
  const [flushing, setFlushing] = useState(false);

  const loadMetrics = async () => {
    try {
      const resp = await fetch('/api/v1/metrics');
      if (!resp.ok) throw new Error('Gagal memuat metrik server.');
      const data = (await resp.json()) as MetricsResponse;
      setMetrics(data);
    } catch (err) {
      onNotify('Gagal Memuat Metrik', err instanceof Error ? err.message : 'Error server.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMetrics();
    const timer = setInterval(() => {
      void loadMetrics();
    }, 8000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFlushCache = async () => {
    setFlushing(true);
    try {
      const resp = await fetch('/api/v1/cache/flush', { method: 'POST' });
      if (!resp.ok) throw new Error('Gagal membersihkan cache.');
      const data = (await resp.json()) as { cleared: number };
      onNotify('Cache Dibersihkan', `${data.cleared} entri cache spasial berhasil dikosongkan.`, 'info');
      await loadMetrics();
    } catch (err) {
      onNotify('Gagal Bersihkan Cache', err instanceof Error ? err.message : 'Error.', 'error');
    } finally {
      setFlushing(false);
    }
  };

  const handleAckAlert = async (id: string) => {
    try {
      await fetch(`/api/v1/alerts/${id}/ack`, { method: 'POST' });
      await loadMetrics();
    } catch {
      // silent
    }
  };

  const categoryChartData = useMemo(() => {
    if (!metrics) return [];
    return Object.entries(metrics.datasets.categoryDistribution).map(([k, v]) => ({
      name: POI_CATEGORY_LABELS[k] || k,
      total: v,
    }));
  }, [metrics]);

  const provinceChartData = useMemo(() => {
    if (!metrics) return [];
    return Object.entries(metrics.datasets.provinceDistribution).map(([name, total]) => ({
      name: name.replace('DKI ', '').replace('DI ', ''),
      total,
    }));
  }, [metrics]);

  const filteredLogs = useMemo(() => {
    if (!metrics) return [];
    return metrics.logs.filter((l) => {
      if (cacheFilter !== 'ALL' && l.cache !== cacheFilter) return false;
      if (logFilter.trim()) {
        const q = logFilter.toLowerCase();
        return l.endpoint.toLowerCase().includes(q) || l.client.toLowerCase().includes(q);
      }
      return true;
    });
  }, [metrics, logFilter, cacheFilter]);

  if (loading && !metrics) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Data metrik belum tersedia.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Analitik &amp; Pemantauan Server Real-Time</h2>
          <p className="text-xs text-slate-600">
            Uptime {metrics.server.uptimeSec}s · Node {metrics.server.nodeVersion} · {metrics.datasets.totalFeatures} fitur vektor aktif
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={flushing}
            onClick={handleFlushCache}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Bersihkan Cache
          </button>
          <button
            type="button"
            onClick={() => void loadMetrics()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Segarkan
          </button>
        </div>
      </div>

      {/* KPI Row (Single-elevation flat borders) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Permintaan API</span>
            <Activity className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.server.totalRequests.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Error: {metrics.server.totalErrors} · Rata-rata {metrics.server.avgLatencyMs} ms
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Rasio Cache HIT</span>
            <Database className="h-4 w-4 text-sky-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.cache.hitRatePct}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {metrics.cache.entries}/{metrics.cache.maxEntries} entri · {metrics.cache.memoryKb} KB
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Memori Proses Server</span>
            <Server className="h-4 w-4 text-slate-700" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.server.memoryRssMb} MB
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Heap {metrics.server.heapUsedMb} MB · Beban CPU {metrics.server.cpuLoad1m}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Klien WebSocket Aktif</span>
            <Wifi className={`h-4 w-4 ${wsConnected ? 'text-emerald-600' : 'text-amber-600'}`} />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.server.wsClients}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {wsConnected ? 'Saluran /ws terhubung langsung' : 'Menyambungkan ulang /ws…'}
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Trafik Permintaan &amp; Cache HIT</h3>
          <p className="mt-0.5 text-xs text-slate-500">Aktivitas endpoint spasial per menit (data langsung server)</p>
          <div className="mt-4 h-60 w-full">
            {metrics.traffic.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Belum ada trafik API terekam. Coba jalankan pencarian, buffer, atau routing dari menu Peta.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics.traffic}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="requests" name="Permintaan" stroke="#0f766e" fill="#ccfbf1" strokeWidth={2} />
                  <Area type="monotone" dataKey="cacheHits" name="Cache HIT" stroke="#0284c7" fill="#e0f2fe" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Distribusi POI per Provinsi</h3>
          <p className="mt-0.5 text-xs text-slate-500">Cakupan data vektor offline Pulau Jawa &amp; Jakarta</p>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={provinceChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="total" name="Titik POI" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Distribution + Alerts + WS Feed */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Komposisi Kategori POI</h3>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={105} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip />
                <Bar dataKey="total" name="Jumlah" fill="#0284c7" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Peringatan Sistem Otomatis</h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
            {metrics.alerts.map((a) => (
              <div
                key={a.id}
                className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 text-xs last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-medium text-slate-900">
                    {a.severity === 'error' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                    ) : a.severity === 'warning' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                    )}
                    <span className="truncate">{a.title}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600">{a.message}</p>
                </div>
                {!a.acknowledged && (
                  <button
                    type="button"
                    onClick={() => void handleAckAlert(a.id)}
                    className="shrink-0 whitespace-nowrap rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                  >
                    Tandai
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Umpan WebSocket Langsung</h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
            {wsEvents.length === 0 ? (
              <p className="text-xs text-slate-500">Menunggu event real-time dari server…</p>
            ) : (
              wsEvents.slice(0, 12).map((ev) => (
                <div key={ev.id} className="border-b border-slate-100 pb-2 text-xs last:border-b-0">
                  <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                    <span className="font-medium text-teal-800">{ev.event}</span>
                    <span className="tabular-nums">{new Date(ev.timestamp).toLocaleTimeString('id-ID')}</span>
                  </div>
                  <div className="mt-0.5 text-slate-700">{ev.summary}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Activity Log Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Log Aktivitas Akses Spasial</h3>
            <p className="text-xs text-slate-500">Engine Cache: {metrics.cache.engine}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              placeholder="Filter endpoint atau klien…"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
            />
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['ALL', 'HIT', 'MISS', 'BYPASS'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCacheFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    cacheFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {st === 'ALL' ? 'Semua' : st}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-600">
              <tr>
                <th className="px-5 py-2.5">Waktu</th>
                <th className="px-3 py-2.5">Metode</th>
                <th className="px-3 py-2.5">Endpoint</th>
                <th className="px-3 py-2.5">Klien</th>
                <th className="px-3 py-2.5">Cache</th>
                <th className="px-3 py-2.5 text-right">Status</th>
                <th className="px-5 py-2.5 text-right">Latensi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-6 text-center text-slate-500">
                    Belum ada log sesuai filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString('id-ID')}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-medium text-slate-800">{log.method}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{log.endpoint}</td>
                    <td className="px-3 py-2.5 text-slate-600">{log.client}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] font-medium text-slate-700">{log.cache}</td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-medium tabular-nums ${
                        log.statusCode >= 400 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {log.statusCode}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {log.latencyMs} ms
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
