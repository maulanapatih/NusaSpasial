import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FlaskConical,
  Play,
  ServerCog,
  Users,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { DEPLOY_FILES } from '../shared/deployTemplates.ts';
import type { LocalAuthUser } from './AuthGate.tsx';

interface TestRunResponse {
  summary: { total: number; passed: number; failed: number; executedAt: string };
  results: Array<{ id: string; suite: string; name: string; passed: boolean; durationMs: number; detail: string }>;
}

interface AdminSystemViewProps {
  user: User | null;
  localUser?: LocalAuthUser | null;
  sessionToken?: string | null;
  userRole: string;
  userPlan: 'gratis' | 'pro' | 'enterprise';
  billingCycle: 'bulanan' | 'tahunan';
  onChangePlan: (plan: 'gratis' | 'pro' | 'enterprise', cycle: 'bulanan' | 'tahunan') => Promise<void>;
  onSignIn: () => Promise<void>;
  onNotify: (title: string, message: string, severity?: 'info' | 'warning' | 'error') => void;
}

const PLANS = [
  {
    id: 'gratis' as const,
    name: 'Gratis',
    target: 'Untuk eksplorasi & prototipe tim kecil',
    monthlyIdr: 0,
    quota: '50.000 req / bulan',
    rateLimit: '60 req / menit',
    features: ['Peta vektor offline Jakarta & Jawa', 'Ekspor GeoJSON & Shapefile', '1 kunci API aktif', 'Dokumentasi & SDK penuh'],
  },
  {
    id: 'pro' as const,
    name: 'Pro Studio',
    target: 'Untuk tim GIS & aplikasi produksi berkembang',
    monthlyIdr: 490000,
    quota: '2.500.000 req / bulan',
    rateLimit: '600 req / menit',
    features: ['Clustering & routing tanpa batas', 'Cache Redis berkecepatan tinggi', '15 kunci API & 10 webhook', 'WebSocket real-time & notifikasi push'],
  },
  {
    id: 'enterprise' as const,
    name: 'Enterprise',
    target: 'Untuk instansi & korporasi skala nasional',
    monthlyIdr: 2450000,
    quota: '25.000.000 req / bulan',
    rateLimit: '3.000 req / menit',
    features: ['Cluster PostGIS seluruh Indonesia', 'Dukungan impor osm2pgsql khusus', 'Kunci API & webhook tidak terbatas', 'Audit RBAC & SLA khusus'],
  },
];

export function AdminSystemView({
  user,
  localUser = null,
  sessionToken = null,
  userRole,
  userPlan,
  billingCycle,
  onChangePlan,
  onSignIn,
  onNotify,
}: AdminSystemViewProps) {
  const [tab, setTab] = useState<'deploy' | 'tests' | 'billing' | 'users'>('deploy');
  const [selectedFileId, setSelectedFileId] = useState(DEPLOY_FILES[0].id);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [serverAccounts, setServerAccounts] = useState<LocalAuthUser[]>([]);

  useEffect(() => {
    if (tab !== 'users' || !sessionToken || userRole !== 'admin') return;
    let active = true;
    const loadAccounts = async () => {
      try {
        const resp = await fetch('/api/v1/auth/accounts', {
          headers: { Authorization: `Bearer ${sessionToken}` },
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as { accounts?: LocalAuthUser[] };
        if (active && Array.isArray(data.accounts)) {
          setServerAccounts(data.accounts);
        }
      } catch {
        // ignore if unreachable
      }
    };
    void loadAccounts();
    return () => {
      active = false;
    };
  }, [tab, sessionToken, userRole]);

  const [testing, setTesting] = useState(false);
  const [testRun, setTestRun] = useState<TestRunResponse | null>(null);

  const activeFile = DEPLOY_FILES.find((f) => f.id === selectedFileId) || DEPLOY_FILES[0];

  const runUnitTests = async () => {
    setTesting(true);
    try {
      const resp = await fetch('/api/v1/tests/run');
      if (!resp.ok) throw new Error('Gagal menjalankan pengujian.');
      const data = (await resp.json()) as TestRunResponse;
      setTestRun(data);
      onNotify(
        'Pengujian Otomatis Selesai',
        `${data.summary.passed} dari ${data.summary.total} pengujian lulus.`,
        data.summary.failed > 0 ? 'warning' : 'info'
      );
    } catch (err) {
      onNotify('Pengujian Gagal', err instanceof Error ? err.message : 'Error.', 'error');
    } finally {
      setTesting(false);
    }
  };

  const copyContent = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedFile(activeFile.id);
    setTimeout(() => setCopiedFile(null), 1800);
  };

  const downloadDeployFile = (id: string, filename: string) => {
    const a = document.createElement('a');
    a.href = `/api/v1/deploy-files/${id}/download`;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Admin, Pengujian Otomatis, Langganan &amp; Deployment</h2>
          <p className="text-xs text-slate-600">
            Kelola berkas Docker Compose PostGIS/Redis, skrip impor indonesia.osm.pbf, paket langganan, serta hasil pengujian sistem.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {[
            { id: 'deploy' as const, label: 'Docker & osm2pgsql', icon: ServerCog },
            { id: 'tests' as const, label: 'Pengujian Otomatis', icon: FlaskConical },
            { id: 'billing' as const, label: 'Langganan & Tagihan', icon: CreditCard },
            { id: 'users' as const, label: 'Akses & RBAC', icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                  tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'deploy' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            {DEPLOY_FILES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFileId(f.id)}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                  f.id === activeFile.id
                    ? 'border-teal-700 bg-teal-50/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="font-mono text-xs font-semibold text-teal-800">{f.filename}</div>
                <div className="mt-1 text-xs font-medium text-slate-900">{f.title}</div>
                <p className="mt-0.5 text-[11px] text-slate-500">{f.description}</p>
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-mono text-xs text-teal-800">{activeFile.filename}</div>
                <h3 className="mt-0.5 text-base font-semibold text-slate-900">{activeFile.title}</h3>
                <p className="mt-0.5 text-xs text-slate-600">{activeFile.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyContent()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedFile === activeFile.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  Salin
                </button>
                <button
                  type="button"
                  onClick={() => downloadDeployFile(activeFile.id, activeFile.filename)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh File
                </button>
              </div>
            </div>
            <pre className="mt-4 max-h-[540px] overflow-auto rounded-lg bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
              {activeFile.content}
            </pre>
          </div>
        </div>
      )}

      {tab === 'tests' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Suite Pengujian Otomatis Unit &amp; Integrasi</h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Memvalidasi akurasi Haversine, poligon buffer, clustering, routing Dijkstra, pencarian, Shapefile biner, JWT HS256, dan guard SSRF webhook.
              </p>
            </div>
            <button
              type="button"
              disabled={testing}
              onClick={() => void runUnitTests()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {testing ? 'Menjalankan Suite…' : 'Jalankan Semua Pengujian'}
            </button>
          </div>

          {testRun && (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-4 border-y border-slate-100 py-3 text-xs tabular-nums">
                <span className="font-semibold text-slate-900">Total: {testRun.summary.total} pengujian</span>
                <span className="text-emerald-700">Lulus: {testRun.summary.passed}</span>
                <span className={testRun.summary.failed > 0 ? 'text-red-600' : 'text-slate-500'}>
                  Gagal: {testRun.summary.failed}
                </span>
                <span className="text-slate-500">
                  Dijalankan {new Date(testRun.summary.executedAt).toLocaleTimeString('id-ID')}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {testRun.results.map((r) => (
                  <div key={r.id} className="flex items-start justify-between gap-3 py-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-medium text-slate-900">
                        {r.passed ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-600" />
                        )}
                        <span>{r.name}</span>
                      </div>
                      <div className="mt-0.5 pl-6 text-[11px] text-slate-600">
                        {r.suite} · {r.detail}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                      {r.durationMs} ms
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-600">
              Paket aktif saat ini: <span className="font-semibold text-slate-900 uppercase">{userPlan}</span> · Siklus:{' '}
              <span className="font-medium text-slate-800">{billingCycle}</span>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => void onChangePlan(userPlan, 'bulanan')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  billingCycle === 'bulanan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Bulanan
              </button>
              <button
                type="button"
                onClick={() => void onChangePlan(userPlan, 'tahunan')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  billingCycle === 'tahunan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Tahunan (Hemat 20%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {PLANS.map((p) => {
              const price = billingCycle === 'tahunan' ? Math.round(p.monthlyIdr * 0.8) : p.monthlyIdr;
              const isCurrent = userPlan === p.id;
              return (
                <div
                  key={p.id}
                  className={`flex flex-col rounded-xl border bg-white p-5 ${
                    isCurrent ? 'border-teal-700' : 'border-slate-200'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{p.name}</div>
                  <p className="mt-0.5 text-xs text-slate-500">{p.target}</p>
                  <div className="mt-4 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {price === 0 ? 'Rp 0' : `Rp ${price.toLocaleString('id-ID')}`}
                    <span className="font-sans text-xs font-normal text-slate-500"> / bulan</span>
                  </div>
                  <div className="mt-3 space-y-1 border-y border-slate-100 py-3 text-xs text-slate-700 tabular-nums">
                    <div>Kuota: {p.quota}</div>
                    <div>Batas laju: {p.rateLimit}</div>
                  </div>
                  <ul className="mt-3 flex-1 space-y-1.5 text-xs text-slate-600">
                    {p.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => void onChangePlan(p.id, billingCycle)}
                    className={`mt-5 w-full rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                      isCurrent
                        ? 'bg-slate-100 text-slate-500'
                        : 'bg-teal-700 text-white hover:bg-teal-800'
                    }`}
                  >
                    {isCurrent ? 'Paket Aktif' : `Pilih ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">Manajemen Pengguna &amp; Otorisasi Peran (RBAC)</h3>
          <p className="mt-1 text-xs text-slate-600">
            Autentikasi terintegrasi Google OAuth2 dengan pemisahan peran Admin, Analis GIS, Developer, dan Viewer.
          </p>

          {!user && !localUser ? (
            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
              <p className="text-sm font-medium text-slate-900">Masuk untuk Menyinkronkan Profil &amp; Preferensi</p>
              <p className="mt-1 text-xs text-slate-600">
                Simpan konfigurasi layer, riwayat analisis buffer, metadata kunci API, webhook, dan status langganan Anda di cloud.
              </p>
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="mt-4 rounded-lg bg-teal-700 px-5 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                Masuk dengan Akun Google
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-y border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-600">
                    <tr>
                      <th className="py-2.5 pr-3">Nama</th>
                      <th className="px-3 py-2.5">Email</th>
                      <th className="px-3 py-2.5">Peran RBAC</th>
                      <th className="px-3 py-2.5">Paket</th>
                      <th className="py-2.5 pl-3">Metode Autentikasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-3 pr-3 font-medium text-slate-900">
                        {user?.displayName || localUser?.displayName || 'Pengguna'}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600">{user?.email || localUser?.email}</td>
                      <td className="px-3 py-3 font-medium text-teal-800 uppercase">{userRole}</td>
                      <td className="px-3 py-3 text-slate-700 uppercase">{userPlan}</td>
                      <td className="py-3 pl-3 text-emerald-700">
                        {user
                          ? user.emailVerified
                            ? 'OAuth2 Google Terverifikasi'
                            : 'Menunggu Verifikasi'
                          : localUser?.provider === 'admin-bootstrap'
                            ? 'Admin Pertama Kali (scrypt + JWT)'
                            : localUser?.provider === 'admin-env'
                              ? 'Admin Server (ENV + JWT)'
                              : 'Email & Sandi (scrypt + JWT)'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {userRole === 'admin' && serverAccounts.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold text-slate-800">
                    Daftar Akun Terdaftar di Server ({serverAccounts.length})
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Nama</th>
                          <th className="px-3 py-2">Email</th>
                          <th className="px-3 py-2">Peran</th>
                          <th className="px-3 py-2">Paket</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {serverAccounts.map((acc) => (
                          <tr key={acc.uid}>
                            <td className="px-3 py-2 font-medium text-slate-900">{acc.displayName}</td>
                            <td className="px-3 py-2 font-mono text-slate-600">{acc.email}</td>
                            <td className="px-3 py-2 font-medium text-teal-800 uppercase">{acc.role}</td>
                            <td className="px-3 py-2 text-slate-600 uppercase">{acc.plan}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
