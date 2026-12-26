import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Play, Terminal } from 'lucide-react';
import { SDK_PACKAGES } from '../shared/sdkTemplates.ts';

interface ApiEndpointDoc {
  id: string;
  method: 'GET' | 'POST';
  path: string;
  title: string;
  description: string;
  defaultQuery?: string;
  defaultBody?: string;
}

const ENDPOINTS: ApiEndpointDoc[] = [
  {
    id: 'search',
    method: 'GET',
    path: '/api/v1/search',
    title: 'Pencarian Spasial & Geocoding',
    description: 'Cari POI, stasiun, pelabuhan, jalan tol, sungai, atau provinsi di wilayah Jakarta dan Jawa.',
    defaultQuery: 'q=Pelabuhan&category=semua&limit=10',
  },
  {
    id: 'routing',
    method: 'GET',
    path: '/api/v1/routing',
    title: 'Routing Jaringan Jalan (Dijkstra)',
    description: 'Hitung rute tercepat atau terpendek antarkota besar di Jawa beserta segmen dan geometri GeoJSON.',
    defaultQuery: 'from=jakarta&to=yogyakarta&mode=fastest',
  },
  {
    id: 'buffer',
    method: 'POST',
    path: '/api/v1/buffer',
    title: 'Analisis Buffer Geodesic',
    description: 'Buat poligon jangkauan radius (km) dan kembalikan seluruh titik POI di dalam zona tersebut.',
    defaultBody: JSON.stringify({ lng: 106.8272, lat: -6.1754, radiusKm: 18, category: 'semua' }, null, 2),
  },
  {
    id: 'clusters',
    method: 'GET',
    path: '/api/v1/clusters',
    title: 'Clustering Titik Real-Time',
    description: 'Ambil agregasi cluster titik POI berbasis tingkat zoom peta.',
    defaultQuery: 'zoom=7',
  },
  {
    id: 'features',
    method: 'GET',
    path: '/api/v1/features',
    title: 'Data Vektor GeoJSON Layer',
    description: 'Mengambil FeatureCollection GeoJSON offline untuk provinsi, jalan, rel, sungai, atau POI.',
    defaultQuery: 'layerId=provinces',
  },
  {
    id: 'health',
    method: 'GET',
    path: '/api/v1/health',
    title: 'Kesehatan Sistem & Statistik Cache',
    description: 'Status server, jumlah fitur terindeks, klien WebSocket aktif, dan performa cache.',
  },
];

type CodeLang = 'curl' | 'typescript' | 'python' | 'go' | 'dart';

export function DeveloperPortalView() {
  const [section, setSection] = useState<'api' | 'sdk'>('api');
  const [selectedEndpointId, setSelectedEndpointId] = useState<string>(ENDPOINTS[0].id);
  const [queryText, setQueryText] = useState(ENDPOINTS[0].defaultQuery || '');
  const [bodyText, setBodyText] = useState(ENDPOINTS[0].defaultBody || '');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [codeLang, setCodeLang] = useState<CodeLang>('curl');

  const [testing, setTesting] = useState(false);
  const [testResp, setTestResp] = useState<{
    status: number;
    latencyMs: number;
    cacheHeader: string;
    rateLimitRemaining: string;
    body: string;
  } | null>(null);

  const [selectedSdkId, setSelectedSdkId] = useState(SDK_PACKAGES[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const endpoint = ENDPOINTS.find((e) => e.id === selectedEndpointId) || ENDPOINTS[0];
  const activeSdk = SDK_PACKAGES.find((s) => s.id === selectedSdkId) || SDK_PACKAGES[0];

  const handleSelectEndpoint = (ep: ApiEndpointDoc) => {
    setSelectedEndpointId(ep.id);
    setQueryText(ep.defaultQuery || '');
    setBodyText(ep.defaultBody || '');
    setTestResp(null);
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://gis.domainanda.id';

  const codeSnippet = useMemo(() => {
    const url = `${origin}${endpoint.path}${endpoint.method === 'GET' && queryText.trim() ? `?${queryText.trim()}` : ''}`;
    const keyVal = apiKeyInput.trim() || 'ns_live_api_key_anda';

    if (codeLang === 'curl') {
      return endpoint.method === 'POST'
        ? `curl -X POST "${url}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: ${keyVal}" \\\n  -d '${bodyText.replace(/\n/g, ' ')}'`
        : `curl -X GET "${url}" \\\n  -H "X-API-Key: ${keyVal}"`;
    }
    if (codeLang === 'typescript') {
      return endpoint.method === 'POST'
        ? `const res = await fetch("${url}", {\n  method: "POST",\n  headers: {\n    "Content-Type": "application/json",\n    "X-API-Key": "${keyVal}"\n  },\n  body: JSON.stringify(${bodyText || '{}'})\n});\nconst data = await res.json();`
        : `const res = await fetch("${url}", {\n  headers: { "X-API-Key": "${keyVal}" }\n});\nconst data = await res.json();`;
    }
    if (codeLang === 'python') {
      return endpoint.method === 'POST'
        ? `import requests\n\nresp = requests.post(\n    "${url}",\n    headers={"X-API-Key": "${keyVal}"},\n    json=${bodyText || '{}'}\n)\nprint(resp.json())`
        : `import requests\n\nresp = requests.get("${url}", headers={"X-API-Key": "${keyVal}"})\nprint(resp.json())`;
    }
    if (codeLang === 'go') {
      return `req, _ := http.NewRequest("${endpoint.method}", "${url}", nil)\nreq.Header.Set("X-API-Key", "${keyVal}")\nresp, err := http.DefaultClient.Do(req)\n// Baca JSON dari resp.Body`;
    }
    return `final res = await http.get(\n  Uri.parse("${url}"),\n  headers: {"X-API-Key": "${keyVal}"},\n);\nfinal data = jsonDecode(res.body);`;
  }, [origin, endpoint, queryText, bodyText, apiKeyInput, codeLang]);

  const executePlayground = async () => {
    setTesting(true);
    const t0 = performance.now();
    try {
      const url = `${endpoint.path}${endpoint.method === 'GET' && queryText.trim() ? `?${queryText.trim()}` : ''}`;
      const headers: Record<string, string> = {};
      if (apiKeyInput.trim()) headers['X-API-Key'] = apiKeyInput.trim();
      if (endpoint.method === 'POST') headers['Content-Type'] = 'application/json';

      const resp = await fetch(url, {
        method: endpoint.method,
        headers,
        body: endpoint.method === 'POST' ? bodyText : undefined,
      });
      const text = await resp.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave plain text
      }
      setTestResp({
        status: resp.status,
        latencyMs: Number((performance.now() - t0).toFixed(1)),
        cacheHeader: resp.headers.get('X-Cache') || 'BYPASS',
        rateLimitRemaining: resp.headers.get('X-RateLimit-Remaining') || '-',
        body: formatted.slice(0, 12000),
      });
    } catch (err) {
      setTestResp({
        status: 0,
        latencyMs: Number((performance.now() - t0).toFixed(1)),
        cacheHeader: '-',
        rateLimitRemaining: '-',
        body: err instanceof Error ? err.message : 'Permintaan gagal.',
      });
    } finally {
      setTesting(false);
    }
  };

  const copyText = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const downloadSdk = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Portal Developer, API Interaktif &amp; SDK</h2>
          <p className="text-xs text-slate-600">
            Uji coba endpoint pencarian, routing, dan buffer langsung dari browser serta unduh SDK lintas platform.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSection('api')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              section === 'api' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            Dokumentasi &amp; Playground
          </button>
          <button
            type="button"
            onClick={() => setSection('sdk')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              section === 'sdk' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            SDK Multi-Platform
          </button>
        </div>
      </div>

      {section === 'api' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Endpoint List */}
          <div className="space-y-2 lg:col-span-4">
            {ENDPOINTS.map((ep) => (
              <button
                key={ep.id}
                type="button"
                onClick={() => handleSelectEndpoint(ep)}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                  ep.id === endpoint.id
                    ? 'border-teal-700 bg-teal-50/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className={`font-semibold ${ep.method === 'POST' ? 'text-amber-700' : 'text-teal-700'}`}>
                    {ep.method}
                  </span>
                  <span className="truncate text-slate-900">{ep.path}</span>
                </div>
                <div className="mt-1 text-xs font-medium text-slate-800">{ep.title}</div>
                <p className="mt-0.5 text-[11px] text-slate-500">{ep.description}</p>
              </button>
            ))}
          </div>

          {/* Interactive Playground & Snippets */}
          <div className="space-y-4 lg:col-span-8">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-xs text-teal-800">
                    {endpoint.method} {endpoint.path}
                  </div>
                  <h3 className="mt-0.5 text-base font-semibold text-slate-900">{endpoint.title}</h3>
                </div>
                <button
                  type="button"
                  disabled={testing}
                  onClick={executePlayground}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {testing ? 'Menjalankan…' : 'Jalankan Permintaan'}
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Header X-API-Key (Opsional)</span>
                  <input
                    type="text"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="ns_live_…"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none"
                  />
                </label>
                {endpoint.method === 'GET' && (
                  <label className="block text-xs">
                    <span className="mb-1 block text-[11px] font-medium text-slate-600">Parameter Query</span>
                    <input
                      type="text"
                      value={queryText}
                      onChange={(e) => setQueryText(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs focus:border-teal-700 focus:outline-none"
                    />
                  </label>
                )}
              </div>

              {endpoint.method === 'POST' && (
                <label className="mt-3 block text-xs">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600">Body JSON</span>
                  <textarea
                    rows={5}
                    value={bodyText}
                    onChange={(e) => setBodyText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs focus:border-teal-700 focus:outline-none"
                  />
                </label>
              )}

              {testResp && (
                <div className="mt-4 border-t border-slate-200 pt-4">
                  <div className="mb-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600 tabular-nums">
                    <span className={`font-semibold ${testResp.status >= 400 || testResp.status === 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                      HTTP {testResp.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{testResp.latencyMs} ms</span>
                    <span aria-hidden="true">·</span>
                    <span>Cache: {testResp.cacheHeader}</span>
                    <span aria-hidden="true">·</span>
                    <span>Sisa Kuota/menit: {testResp.rateLimitRemaining}</span>
                  </div>
                  <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                    {testResp.body}
                  </pre>
                </div>
              )}
            </div>

            {/* Multi-language Code Example */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['curl', 'typescript', 'python', 'go', 'dart'] as CodeLang[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setCodeLang(lang)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                        codeLang === lang ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {lang === 'typescript' ? 'JS/TS' : lang.toUpperCase()}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(codeSnippet, 'snippet')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedId === 'snippet' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === 'snippet' ? 'Tersalin' : 'Salin Kode'}
                </button>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
                {codeSnippet}
              </pre>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SDK_PACKAGES.map((sdk) => (
              <button
                key={sdk.id}
                type="button"
                onClick={() => setSelectedSdkId(sdk.id)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  sdk.id === activeSdk.id
                    ? 'border-teal-700 bg-teal-50/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">{sdk.name}</div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">{sdk.filename}</div>
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">{activeSdk.name}</h3>
                <p className="mt-0.5 text-xs text-slate-600">{activeSdk.description}</p>
                <div className="mt-2 font-mono text-[11px] text-teal-800">{activeSdk.installCmd}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(activeSdk.code, `sdk-${activeSdk.id}`)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedId === `sdk-${activeSdk.id}` ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  Salin SDK
                </button>
                <button
                  type="button"
                  onClick={() => downloadSdk(activeSdk.filename, activeSdk.code)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh File
                </button>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 text-xs font-semibold text-slate-800">Contoh Penggunaan</div>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
                {activeSdk.usageExample}
              </pre>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 text-xs font-semibold text-slate-800">Kode Lengkap SDK ({activeSdk.filename})</div>
              <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
                {activeSdk.code}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
