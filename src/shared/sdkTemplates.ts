export interface SdkPackage {
  id: 'web' | 'android' | 'flutter' | 'ios';
  name: string;
  language: string;
  filename: string;
  installCmd: string;
  description: string;
  code: string;
  usageExample: string;
}

export const SDK_PACKAGES: SdkPackage[] = [
  {
    id: 'web',
    name: 'Web (TypeScript / JS)',
    language: 'typescript',
    filename: 'nusaspasial-sdk.ts',
    installCmd: 'npm install maplibre-gl',
    description: 'Klien ringan TypeScript untuk pencarian spasial, buffer, routing, ekspor GeoJSON, serta langganan notifikasi WebSocket.',
    code: `export interface NusaSpasialOptions {
  baseUrl: string;
  apiKey: string;
}

export class NusaSpasialClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(options: NusaSpasialOptions) {
    this.baseUrl = options.baseUrl.replace(/\\/$/, '');
    this.apiKey = options.apiKey;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(\`\${this.baseUrl}\${path}\`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': this.apiKey,
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(\`NusaSpasial API error (\${res.status})\`);
    }
    return res.json() as Promise<T>;
  }

  async search(query: string, category = 'semua', limit = 20) {
    const params = new URLSearchParams({ q: query, category, limit: String(limit) });
    return this.request(\`/api/v1/search?\${params.toString()}\`);
  }

  async buffer(lng: number, lat: number, radiusKm: number, category = 'semua') {
    return this.request('/api/v1/buffer', {
      method: 'POST',
      body: JSON.stringify({ lng, lat, radiusKm, category }),
    });
  }

  async route(from: string, to: string, mode: 'fastest' | 'shortest' = 'fastest') {
    const params = new URLSearchParams({ from, to, mode });
    return this.request(\`/api/v1/routing?\${params.toString()}\`);
  }

  connectEvents(onMessage: (event: unknown) => void): WebSocket {
    const wsUrl = this.baseUrl.replace(/^http/, 'ws') + '/ws';
    const socket = new WebSocket(wsUrl);
    socket.onmessage = (ev) => onMessage(JSON.parse(ev.data));
    return socket;
  }
}`,
    usageExample: `import { NusaSpasialClient } from './nusaspasial-sdk';

const gis = new NusaSpasialClient({
  baseUrl: window.location.origin,
  apiKey: 'ns_live_ganti_dengan_api_key_anda',
});

const hasil = await gis.search('Stasiun', 'transportasi');
const zona = await gis.buffer(106.8272, -6.1754, 10);
const rute = await gis.route('jakarta', 'bandung', 'fastest');`,
  },
  {
    id: 'android',
    name: 'Android Native (Kotlin)',
    language: 'kotlin',
    filename: 'NusaSpasialClient.kt',
    installCmd: 'implementation("com.squareup.okhttp3:okhttp:4.12.0")',
    description: 'SDK Kotlin berbasis OkHttp + Coroutines untuk aplikasi Android native dengan dukungan MapLibre Android.',
    code: `package id.nusaspasial.sdk

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder

class NusaSpasialClient(
    private val baseUrl: String,
    private val apiKey: String,
    private val client: OkHttpClient = OkHttpClient()
) {
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    suspend fun search(query: String, category: String = "semua"): String =
        withContext(Dispatchers.IO) {
            val encoded = URLEncoder.encode(query, "UTF-8")
            val req = Request.Builder()
                .url("\${baseUrl.trimEnd('/')}/api/v1/search?q=$encoded&category=$category")
                .addHeader("X-API-Key", apiKey)
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("API Error: \${resp.code}")
                resp.body?.string().orEmpty()
            }
        }

    suspend fun buffer(lng: Double, lat: Double, radiusKm: Double): String =
        withContext(Dispatchers.IO) {
            val body = """{"lng":$lng,"lat":$lat,"radiusKm":$radiusKm}""".toRequestBody(jsonType)
            val req = Request.Builder()
                .url("\${baseUrl.trimEnd('/')}/api/v1/buffer")
                .addHeader("X-API-Key", apiKey)
                .post(body)
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("API Error: \${resp.code}")
                resp.body?.string().orEmpty()
            }
        }

    suspend fun route(from: String, to: String, mode: String = "fastest"): String =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url("\${baseUrl.trimEnd('/')}/api/v1/routing?from=$from&to=$to&mode=$mode")
                .addHeader("X-API-Key", apiKey)
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("API Error: \${resp.code}")
                resp.body?.string().orEmpty()
            }
        }
}`,
    usageExample: `val sdk = NusaSpasialClient(
    baseUrl = "https://gis.domainanda.id",
    apiKey = BuildConfig.NUSASPASIAL_API_KEY
)

lifecycleScope.launch {
    val poiJson = sdk.search("Pelabuhan", "logistik")
    val ruteJson = sdk.route("jakarta", "surabaya", "fastest")
}`,
  },
  {
    id: 'flutter',
    name: 'Flutter (Dart)',
    language: 'dart',
    filename: 'nusaspasial_client.dart',
    installCmd: 'flutter pub add http maplibre_gl web_socket_channel',
    description: 'Paket Dart lengkap untuk Flutter Android, iOS, dan Web dengan integrasi langsung MapLibre GL.',
    code: `import 'dart:convert';
import 'package:http/http.dart' as http;

class NusaSpasialClient {
  final String baseUrl;
  final String apiKey;

  NusaSpasialClient({required this.baseUrl, required this.apiKey});

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
      };

  Future<Map<String, dynamic>> search(String query, {String category = 'semua'}) async {
    final uri = Uri.parse('\$baseUrl/api/v1/search').replace(queryParameters: {
      'q': query,
      'category': category,
    });
    final res = await http.get(uri, headers: _headers);
    if (res.statusCode != 200) throw Exception('API error \${res.statusCode}');
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> buffer({
    required double lng,
    required double lat,
    required double radiusKm,
  }) async {
    final uri = Uri.parse('\$baseUrl/api/v1/buffer');
    final res = await http.post(
      uri,
      headers: _headers,
      body: jsonEncode({'lng': lng, 'lat': lat, 'radiusKm': radiusKm}),
    );
    if (res.statusCode != 200) throw Exception('API error \${res.statusCode}');
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> route(String from, String to, {String mode = 'fastest'}) async {
    final uri = Uri.parse('\$baseUrl/api/v1/routing').replace(queryParameters: {
      'from': from,
      'to': to,
      'mode': mode,
    });
    final res = await http.get(uri, headers: _headers);
    if (res.statusCode != 200) throw Exception('API error \${res.statusCode}');
    return jsonDecode(res.body) as Map<String, dynamic>;
  }
}`,
    usageExample: `final client = NusaSpasialClient(
  baseUrl: 'https://gis.domainanda.id',
  apiKey: const String.fromEnvironment('NUSASPASIAL_API_KEY'),
);

final buffer = await client.buffer(lng: 107.6107, lat: -6.9126, radiusKm: 15);
final route = await client.route('bandung', 'yogyakarta');`,
  },
  {
    id: 'ios',
    name: 'iOS Native (Swift)',
    language: 'swift',
    filename: 'NusaSpasialClient.swift',
    installCmd: 'Tambahkan MapLibre Native via Swift Package Manager',
    description: 'Klien async/await Swift native menggunakan URLSession untuk integrasi iOS & macOS.',
    code: `import Foundation

public struct NusaSpasialClient {
    public let baseURL: URL
    public let apiKey: String

    public init(baseURL: URL, apiKey: String) {
        self.baseURL = baseURL
        self.apiKey = apiKey
    }

    public func search(query: String, category: String = "semua") async throws -> Data {
        var components = URLComponents(url: baseURL.appendingPathComponent("api/v1/search"), resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "category", value: category)
        ]
        var req = URLRequest(url: components.url!)
        req.setValue(apiKey, forHTTPHeaderField: "X-API-Key")
        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw URLError(.badServerResponse)
        }
        return data
    }

    public func buffer(lng: Double, lat: Double, radiusKm: Double) async throws -> Data {
        var req = URLRequest(url: baseURL.appendingPathComponent("api/v1/buffer"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(apiKey, forHTTPHeaderField: "X-API-Key")
        req.httpBody = try JSONSerialization.data(withJSONObject: [
            "lng": lng,
            "lat": lat,
            "radiusKm": radiusKm
        ])
        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw URLError(.badServerResponse)
        }
        return data
    }

    public func route(from: String, to: String, mode: String = "fastest") async throws -> Data {
        var components = URLComponents(url: baseURL.appendingPathComponent("api/v1/routing"), resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "from", value: from),
            URLQueryItem(name: "to", value: to),
            URLQueryItem(name: "mode", value: mode)
        ]
        var req = URLRequest(url: components.url!)
        req.setValue(apiKey, forHTTPHeaderField: "X-API-Key")
        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw URLError(.badServerResponse)
        }
        return data
    }
}`,
    usageExample: `let client = NusaSpasialClient(
    baseURL: URL(string: "https://gis.domainanda.id")!,
    apiKey: ProcessInfo.processInfo.environment["NUSASPASIAL_API_KEY"] ?? ""
)

let routeData = try await client.route(from: "jakarta", to: "semarang")
let bufferData = try await client.buffer(lng: 112.752, lat: -7.265, radiusKm: 12)`,
  },
];
