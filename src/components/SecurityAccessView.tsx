import React, { useEffect, useState } from 'react';
import { Bell, Check, Copy, KeyRound, Plus, Send, ShieldCheck, Trash2, Webhook } from 'lucide-react';

interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  scope: 'read' | 'write' | 'admin';
  rateLimitPerMin: number;
  status: 'active' | 'revoked';
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

interface WebhookItem {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: 'active' | 'paused';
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

interface SecurityAccessViewProps {
  onNotify: (title: string, message: string, severity?: 'info' | 'warning' | 'error') => void;
  onSyncApiKeyMeta?: (meta: { id: string; name: string; prefix: string; scope: string; rateLimitPerMin: number }) => Promise<void>;
  onSyncWebhookMeta?: (meta: { id: string; name: string; url: string; events: string[] }) => Promise<void>;
}

const WEBHOOK_EVENTS = [
  'buffer.completed',
  'routing.calculated',
  'layer.updated',
  'server.alert',
  'export.generated',
];

export function SecurityAccessView({ onNotify, onSyncApiKeyMeta, onSyncWebhookMeta }: SecurityAccessViewProps) {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScope, setNewKeyScope] = useState<'read' | 'write' | 'admin'>('read');
  const [newKeyRate, setNewKeyRate] = useState(120);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // JWT Generator state
  const [jwtSubject, setJwtSubject] = useState('aplikasi-mobile-logistik');
  const [jwtRole, setJwtRole] = useState<'developer' | 'analyst' | 'admin' | 'viewer'>('developer');
  const [issuedJwt, setIssuedJwt] = useState('');
  const [jwtVerifyResult, setJwtVerifyResult] = useState<string | null>(null);

  // Webhooks state
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(['buffer.completed', 'server.alert']);
  const [testingWhId, setTestingWhId] = useState<string | null>(null);

  // Push Notification state
  const [pushPerm, setPushPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const loadAll = async () => {
    const [kRes, wRes] = await Promise.all([fetch('/api/v1/api-keys'), fetch('/api/v1/webhooks')]);
    if (kRes.ok) {
      const kData = (await kRes.json()) as { keys: ApiKeyItem[] };
      setKeys(kData.keys);
    }
    if (wRes.ok) {
      const wData = (await wRes.json()) as { webhooks: WebhookItem[] };
      setWebhooks(wData.webhooks);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const createApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newKeyName.trim().length < 2) return;
    const resp = await fetch('/api/v1/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newKeyName.trim(), scope: newKeyScope, rateLimitPerMin: newKeyRate }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      onNotify('Gagal Membuat API Key', data.error || 'Terjadi kesalahan.', 'error');
      return;
    }
    setRevealedSecret(data.secretOnce);
    setNewKeyName('');
    if (onSyncApiKeyMeta) {
      void onSyncApiKeyMeta({
        id: data.key.id,
        name: data.key.name,
        prefix: data.key.prefix,
        scope: data.key.scope,
        rateLimitPerMin: data.key.rateLimitPerMin,
      });
    }
    onNotify('API Key Dibuat', 'Salin kunci rahasia Anda sekarang; kunci penuh hanya tampil satu kali.', 'info');
    await loadAll();
  };

  const revokeKey = async (id: string) => {
    const resp = await fetch(`/api/v1/api-keys/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      onNotify('API Key Dicabut', 'Kunci tidak lagi dapat digunakan untuk akses API.', 'warning');
      await loadAll();
    }
  };

  const issueJwt = async () => {
    const resp = await fetch('/api/v1/auth/jwt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: jwtSubject, role: jwtRole, scope: 'read' }),
    });
    const data = await resp.json();
    if (resp.ok) {
      setIssuedJwt(data.accessToken);
      setJwtVerifyResult(null);
      onNotify('JWT HS256 Diterbitkan', 'Token berlaku selama 60 menit.', 'info');
    }
  };

  const verifyCurrentJwt = async () => {
    if (!issuedJwt) return;
    const resp = await fetch('/api/v1/auth/verify', {
      headers: { Authorization: `Bearer ${issuedJwt}` },
    });
    const data = await resp.json();
    setJwtVerifyResult(JSON.stringify(data, null, 2));
  };

  const createWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim() || whEvents.length === 0) return;
    const resp = await fetch('/api/v1/webhooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: whName.trim(), url: whUrl.trim(), events: whEvents }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      onNotify('Webhook Ditolak', data.error || 'Periksa kembali URL Anda.', 'error');
      return;
    }
    if (onSyncWebhookMeta) {
      void onSyncWebhookMeta({
        id: data.webhook.id,
        name: data.webhook.name,
        url: data.webhook.url,
        events: data.webhook.events,
      });
    }
    setWhName('');
    setWhUrl('');
    onNotify('Webhook Terdaftar', `Endpoint "${data.webhook.name}" aktif dengan signature HMAC-SHA256.`, 'info');
    await loadAll();
  };

  const testWebhook = async (id: string) => {
    setTestingWhId(id);
    try {
      const resp = await fetch(`/api/v1/webhooks/${id}/test`, { method: 'POST' });
      const data = await resp.json();
      if (resp.ok) {
        onNotify(
          data.delivery.ok ? 'Webhook Berhasil Terkirim' : 'Pengiriman Webhook Gagal',
          data.delivery.note,
          data.delivery.ok ? 'info' : 'warning'
        );
      }
      await loadAll();
    } finally {
      setTestingWhId(null);
    }
  };

  const deleteWebhook = async (id: string) => {
    await fetch(`/api/v1/webhooks/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const toggleEvent = (ev: string) => {
    setWhEvents((curr) => (curr.includes(ev) ? curr.filter((x) => x !== ev) : [...curr, ev]));
  };

  const requestPush = async () => {
    if (!('Notification' in window)) {
      onNotify('Tidak Didukung', 'Browser ini tidak mendukung Web Push Notification API.', 'warning');
      return;
    }
    const perm = await Notification.requestPermission();
    setPushPerm(perm);
    if (perm === 'granted') {
      new Notification('NusaSpasial Aktif', {
        body: 'Notifikasi push berhasil diaktifkan untuk pemantauan peta dan server.',
      });
      onNotify('Notifikasi Push Aktif', 'Izin notifikasi browser berhasil diaktifkan.', 'info');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Keamanan, Kunci API, JWT &amp; Webhook</h2>
        <p className="text-xs text-slate-600">
          Kelola akses integrasi lintas platform dengan rate limiting mandiri, penandatanganan JWT HS256, dan pengiriman webhook HMAC.
        </p>
      </div>

      {/* API Keys Management */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <KeyRound className="h-4 w-4 text-teal-700" />
          Manajemen Kunci API &amp; Rate Limiting
        </div>

        <form onSubmit={createApiKey} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input
            type="text"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Nama kunci (mis. Aplikasi Flutter Kurir)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none sm:col-span-5"
          />
          <select
            value={newKeyScope}
            onChange={(e) => setNewKeyScope(e.target.value as 'read' | 'write' | 'admin')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-teal-700 focus:outline-none sm:col-span-2"
          >
            <option value="read">Scope: Read</option>
            <option value="write">Scope: Write</option>
            <option value="admin">Scope: Admin</option>
          </select>
          <input
            type="number"
            min={10}
            max={10000}
            value={newKeyRate}
            onChange={(e) => setNewKeyRate(Number(e.target.value))}
            className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums focus:border-teal-700 focus:outline-none sm:col-span-2"
            title="Batas permintaan per menit"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 sm:col-span-3"
          >
            <Plus className="h-3.5 w-3.5" />
            Buat Kunci Baru
          </button>
        </form>

        {revealedSecret && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-700/30 bg-teal-50 p-3 text-xs">
            <div className="min-w-0">
              <div className="font-medium text-teal-900">Salin kunci ini sekarang (hanya ditampilkan sekali):</div>
              <code className="mt-1 block break-all font-mono text-teal-950">{revealedSecret}</code>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(revealedSecret);
                setCopiedSecret(true);
                setTimeout(() => setCopiedSecret(false), 1800);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-teal-700/40 bg-white px-3 py-1.5 font-medium text-teal-900 hover:bg-teal-100/50"
            >
              {copiedSecret ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSecret ? 'Tersalin' : 'Salin'}
            </button>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-600">
              <tr>
                <th className="py-2.5 pr-3">Nama Kunci</th>
                <th className="px-3 py-2.5">Prefix</th>
                <th className="px-3 py-2.5">Scope</th>
                <th className="px-3 py-2.5 text-right">Batas / Menit</th>
                <th className="px-3 py-2.5 text-right">Pemakaian</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="py-2.5 pl-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {keys.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    Belum ada API key. Buat kunci baru untuk mengautentikasi SDK Web, Android, Flutter, atau iOS.
                  </td>
                </tr>
              ) : (
                keys.map((k) => (
                  <tr key={k.id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{k.name}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-600">{k.prefix}…</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{k.scope}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{k.rateLimitPerMin}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{k.usageCount}</td>
                    <td className={`px-3 py-2.5 font-medium ${k.status === 'active' ? 'text-emerald-700' : 'text-red-600'}`}>
                      {k.status === 'active' ? 'Aktif' : 'Dicabut'}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {k.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void revokeKey(k.id)}
                          className="rounded border border-slate-200 px-2.5 py-1 text-[11px] text-red-600 hover:bg-red-50"
                        >
                          Cabut
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* JWT & Browser Push Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-teal-700" />
            Penerbitan &amp; Verifikasi Token JWT (HS256)
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <input
              type="text"
              value={jwtSubject}
              onChange={(e) => setJwtSubject(e.target.value)}
              placeholder="Subjek / Service ID"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
            />
            <select
              value={jwtRole}
              onChange={(e) => setJwtRole(e.target.value as 'developer' | 'analyst' | 'admin' | 'viewer')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-teal-700 focus:outline-none"
            >
              <option value="developer">Peran: Developer</option>
              <option value="analyst">Peran: Analis GIS</option>
              <option value="viewer">Peran: Viewer</option>
              <option value="admin">Peran: Admin</option>
            </select>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void issueJwt()}
              className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
            >
              Terbitkan JWT
            </button>
            <button
              type="button"
              disabled={!issuedJwt}
              onClick={() => void verifyCurrentJwt()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Verifikasi Token
            </button>
          </div>
          {issuedJwt && (
            <textarea
              readOnly
              rows={3}
              value={issuedJwt}
              className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-700"
            />
          )}
          {jwtVerifyResult && (
            <pre className="mt-2 max-h-36 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-200">
              {jwtVerifyResult}
            </pre>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Bell className="h-4 w-4 text-teal-700" />
            Notifikasi Push Browser &amp; WebSocket
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Terima pemberitahuan instan saat terjadi lonjakan trafik, error server, pembaruan layer, atau hasil analisis selesai.
          </p>
          <div className="mt-3 text-xs text-slate-700">
            Status izin browser saat ini:{' '}
            <span className="font-mono font-medium">
              {pushPerm === 'granted' ? 'Diizinkan' : pushPerm === 'denied' ? 'Ditolak' : 'Belum Diminta'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void requestPush()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <Bell className="h-3.5 w-3.5" />
            {pushPerm === 'granted' ? 'Kirim Notifikasi Uji' : 'Aktifkan Notifikasi Push'}
          </button>
        </div>
      </div>

      {/* Webhooks */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Webhook className="h-4 w-4 text-teal-700" />
          Webhook Event Real-Time (HMAC-SHA256)
        </div>

        <form onSubmit={createWebhook} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder="Nama endpoint (mis. Server Monitoring)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-teal-700 focus:outline-none sm:col-span-4"
            />
            <input
              type="url"
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              placeholder="https://api.domainanda.id/webhooks/gis"
              className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-teal-700 focus:outline-none sm:col-span-6"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 sm:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" />
              Daftar
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {WEBHOOK_EVENTS.map((ev) => (
              <button
                key={ev}
                type="button"
                onClick={() => toggleEvent(ev)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  whEvents.includes(ev)
                    ? 'border-teal-700 bg-teal-50 text-teal-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {ev}
              </button>
            ))}
          </div>
        </form>

        <div className="mt-4 divide-y divide-slate-100 border-t border-slate-200">
          {webhooks.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Belum ada webhook terdaftar. URL publik divalidasi untuk memblokir alamat jaringan internal.
            </div>
          ) : (
            webhooks.map((wh) => (
              <div key={wh.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">{wh.name}</div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-slate-600">{wh.url}</div>
                  <div className="mt-1 text-[11px] text-slate-500">Event: {wh.events.join(' · ')}</div>
                  {wh.deliveries[0] && (
                    <div className="mt-1 font-mono text-[11px] text-slate-600">
                      Uji terakhir: {wh.deliveries[0].note} ({wh.deliveries[0].latencyMs} ms)
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={testingWhId === wh.id}
                    onClick={() => void testWebhook(wh.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Send className="h-3 w-3" />
                    {testingWhId === wh.id ? 'Mengirim…' : 'Uji Kirim'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteWebhook(wh.id)}
                    className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                    aria-label="Hapus webhook"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
