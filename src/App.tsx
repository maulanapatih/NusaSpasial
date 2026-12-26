import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BarChart3,
  Code2,
  KeyRound,
  Loader2,
  LogOut,
  Map as MapIcon,
  Menu,
  Settings2,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  logOut,
  OperationType,
  signInWithGoogle,
  testConnection,
} from './lib/firebase.ts';
import { DEFAULT_LAYERS, type LayerDefinition } from './shared/javaSpatialData.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate, type LocalAuthUser } from './components/AuthGate.tsx';
import { MapStudioView } from './components/MapStudioView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { DeveloperPortalView } from './components/DeveloperPortalView.tsx';
import { SecurityAccessView } from './components/SecurityAccessView.tsx';
import { AdminSystemView } from './components/AdminSystemView.tsx';

type NavSection = 'map' | 'analytics' | 'developer' | 'security' | 'admin';

interface ToastItem {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'error';
}

interface WsEventItem {
  id: string;
  event: string;
  summary: string;
  timestamp: string;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; breadcrumb: string; icon: typeof MapIcon }> = [
  { id: 'map', label: 'Studio Peta', breadcrumb: 'Studio Peta Vektor', icon: MapIcon },
  { id: 'analytics', label: 'Analitik & Server', breadcrumb: 'Analitik & Pemantauan Server', icon: BarChart3 },
  { id: 'developer', label: 'API & SDK', breadcrumb: 'Portal API & SDK Multi-Platform', icon: Code2 },
  { id: 'security', label: 'Kunci & Webhook', breadcrumb: 'Keamanan, API Key & Webhook', icon: KeyRound },
  { id: 'admin', label: 'Admin & Docker', breadcrumb: 'Admin, Pengujian & Deployment', icon: Settings2 },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('map');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [layers, setLayers] = useState<LayerDefinition[]>(DEFAULT_LAYERS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Unified auth state (Firebase Google OAuth2 OR server-verified scrypt+JWT in React memory)
  const [user, setUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<LocalAuthUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [userRole, setUserRole] = useState<string>('viewer');
  const [userPlan, setUserPlan] = useState<'gratis' | 'pro' | 'enterprise'>('gratis');
  const [billingCycle, setBillingCycle] = useState<'bulanan' | 'tahunan'>('bulanan');

  // WebSocket live connection
  const [wsConnected, setWsConnected] = useState(false);
  const [wsEvents, setWsEvents] = useState<WsEventItem[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  const notify = useCallback(
    (title: string, message: string, severity: 'info' | 'warning' | 'error' = 'info') => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, message, severity }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Startup Firestore connectivity probe
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener & profile sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthChecking(false);
      if (!fbUser) {
        return;
      }
      // Google session supersedes any temporary local session
      setLocalUser(null);
      setSessionToken(null);

      const userRef = doc(db, 'users', fbUser.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const isBootstrapAdmin =
            fbUser.email === BOOTSTRAP_ADMIN_EMAIL && fbUser.emailVerified;
          const initialRole = isBootstrapAdmin ? 'admin' : 'viewer';
          if (fbUser.emailVerified) {
            await setDoc(userRef, {
              uid: fbUser.uid,
              email: fbUser.email || '',
              displayName: fbUser.displayName || 'Pengguna NusaSpasial',
              role: initialRole,
              plan: 'gratis',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          setUserRole(initialRole);
          setUserPlan('gratis');
        } else {
          const data = snap.data();
          setUserRole(String(data.role || 'viewer'));
          const p = data.plan;
          if (p === 'gratis' || p === 'pro' || p === 'enterprise') {
            setUserPlan(p);
          }
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
        } catch {
          // keep UI responsive even if Firestore rejects
        }
      }
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isAuthenticated = Boolean(user || localUser);

  // Live WebSocket connection to Express server on same port (only once authenticated)
  useEffect(() => {
    if (!isAuthenticated) {
      setWsConnected(false);
      return;
    }
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => setWsConnected(true);

      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            event: string;
            payload?: Record<string, unknown>;
            timestamp?: string;
          };
          let summary = msg.event;
          if (msg.event === 'connected') {
            summary = `Terhubung (${msg.payload?.activeClients ?? 1} klien aktif)`;
          } else if (msg.event === 'presence') {
            summary = `Pembaruan klien aktif: ${msg.payload?.activeClients ?? 1}`;
          } else if (msg.event === 'api:hit') {
            summary = `${msg.payload?.method ?? 'GET'} ${msg.payload?.endpoint ?? ''} · ${msg.payload?.statusCode ?? 200} · ${msg.payload?.cache ?? ''} (${msg.payload?.latencyMs ?? 0} ms)`;
          } else if (msg.event === 'alert:triggered') {
            summary = `${msg.payload?.title ?? 'Peringatan'}: ${msg.payload?.message ?? ''}`;
            notify(
              String(msg.payload?.title || 'Peringatan Server'),
              String(msg.payload?.message || ''),
              msg.payload?.severity === 'error'
                ? 'error'
                : msg.payload?.severity === 'warning'
                  ? 'warning'
                  : 'info'
            );
          } else if (msg.event === 'notification:new') {
            summary = `${msg.payload?.title ?? 'Notifikasi'}: ${msg.payload?.message ?? ''}`;
          } else if (msg.event === 'webhook:sent') {
            summary = `Webhook ${msg.payload?.name ?? ''}: ${msg.payload?.note ?? ''}`;
          }

          setWsEvents((prev) => [
            {
              id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              event: msg.event,
              summary,
              timestamp: msg.timestamp || new Date().toISOString(),
            },
            ...prev.slice(0, 39),
          ]);
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [notify, isAuthenticated]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      notify('Berhasil Masuk', 'Akun Google terhubung untuk sinkronisasi cloud.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk.';
      notify('Login Dibatalkan', msg, 'warning');
      throw err;
    }
  };

  const handleLocalAuthenticated = (authenticatedUser: LocalAuthUser, token: string) => {
    setLocalUser(authenticatedUser);
    setSessionToken(token);
    setUserRole(authenticatedUser.role);
    setUserPlan(authenticatedUser.plan);
    const label =
      authenticatedUser.provider === 'admin-bootstrap'
        ? 'Akun admin pertama kali berhasil diaktifkan.'
        : `Selamat datang, ${authenticatedUser.displayName}.`;
    notify('Berhasil Masuk', label, 'info');
  };

  const handleSignOut = async () => {
    if (user) {
      await logOut();
    }
    setLocalUser(null);
    setSessionToken(null);
    setUserRole('viewer');
    setUserPlan('gratis');
    setActiveNav('map');
    notify('Keluar Akun', 'Sesi Anda telah ditutup.', 'info');
  };

  const handleSaveAnalysis = async (payload: {
    title: string;
    analysisType: 'buffer' | 'route';
    summary: string;
    lat: number;
    lng: number;
    radiusKm: number;
  }) => {
    if (!user || !user.emailVerified) {
      notify('Perlu Login', 'Masuk dengan akun Google untuk menyimpan riwayat analisis ke cloud.', 'warning');
      return;
    }
    try {
      await addDoc(collection(db, 'saved_analyses'), {
        ownerId: user.uid,
        title: payload.title.slice(0, 120),
        analysisType: payload.analysisType,
        summary: payload.summary.slice(0, 400),
        lat: payload.lat,
        lng: payload.lng,
        radiusKm: payload.radiusKm,
        createdAt: serverTimestamp(),
      });
      notify('Analisis Tersimpan', payload.title, 'info');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'saved_analyses');
      } catch {
        notify('Gagal Menyimpan', 'Periksa izin akun Anda.', 'error');
      }
    }
  };

  const handleSyncApiKeyMeta = async (meta: {
    id: string;
    name: string;
    prefix: string;
    scope: string;
    rateLimitPerMin: number;
  }) => {
    if (!user || !user.emailVerified) return;
    try {
      await setDoc(doc(db, 'api_keys', meta.id), {
        ownerId: user.uid,
        name: meta.name.slice(0, 80),
        prefix: meta.prefix.slice(0, 24),
        scope: meta.scope,
        rateLimitPerMin: meta.rateLimitPerMin,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // non-blocking metadata sync
    }
  };

  const handleSyncWebhookMeta = async (meta: {
    id: string;
    name: string;
    url: string;
    events: string[];
  }) => {
    if (!user || !user.emailVerified) return;
    try {
      await setDoc(doc(db, 'webhooks', meta.id), {
        ownerId: user.uid,
        name: meta.name.slice(0, 80),
        url: meta.url.slice(0, 300),
        events: meta.events.slice(0, 10),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // non-blocking metadata sync
    }
  };

  const handleChangePlan = async (
    plan: 'gratis' | 'pro' | 'enterprise',
    cycle: 'bulanan' | 'tahunan'
  ) => {
    setUserPlan(plan);
    setBillingCycle(cycle);
    const quotaMap = { gratis: 50000, pro: 2500000, enterprise: 25000000 };
    const basePrice = { gratis: 0, pro: 490000, enterprise: 2450000 };
    const priceIdr = cycle === 'tahunan' ? Math.round(basePrice[plan] * 0.8) : basePrice[plan];

    if (user && user.emailVerified) {
      try {
        const subRef = doc(db, 'subscriptions', `sub-${user.uid}`);
        const existing = await getDoc(subRef);
        if (existing.exists()) {
          await updateDoc(subRef, {
            planId: plan,
            billingCycle: cycle,
            monthlyQuota: quotaMap[plan],
            priceIdr,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(subRef, {
            ownerId: user.uid,
            planId: plan,
            billingCycle: cycle,
            status: 'active',
            monthlyQuota: quotaMap[plan],
            priceIdr,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // ignore if Firestore permission blocks
      }
    }
    notify('Paket Diperbarui', `Langganan beralih ke paket ${plan.toUpperCase()} (${cycle}).`, 'info');
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];
  const activeDisplayName = user?.displayName || localUser?.displayName || user?.email || localUser?.email || 'Pengguna';
  const effectiveRole = user ? userRole : localUser?.role || 'viewer';
  const effectivePlan = user ? userPlan : localUser?.plan || userPlan;

  if (authChecking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-slate-600">
        <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
        <p className="text-xs font-medium">Memeriksa sesi autentikasi NusaSpasial...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <ErrorBoundary>
        <AuthGate onGoogleSignIn={handleSignIn} onAuthenticated={handleLocalAuthenticated} />
      </ErrorBoundary>
    );
  }

  return (
    <div className="flex h-full min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[236px] shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-14 items-center border-b border-slate-200 px-5">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            NusaSpasial
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-500'}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-[11px] text-slate-500">
          <div className="font-medium text-slate-700">Wilayah Aktif</div>
          <div className="mt-0.5">Kepulauan Indonesia (1:10m)</div>
          <div className="mt-1 tabular-nums">
            264 pulau · Detail Jakarta &amp; Jawa
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/30" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="font-display text-base font-bold text-slate-900">NusaSpasial</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
                aria-label="Tutup menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active ? 'bg-teal-50 text-teal-800' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Single-Row Top Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate text-sm text-slate-600">
              <span className="hidden text-slate-400 sm:inline">NusaSpasial / </span>
              <span className="font-semibold text-slate-900">{currentNav.breadcrumb}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="hidden text-right sm:block">
                <div className="text-xs font-medium text-slate-800">{activeDisplayName}</div>
                <div className="font-mono text-[10px] font-medium tracking-wider text-teal-700 uppercase">
                  {effectiveRole}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <ErrorBoundary>
            {activeNav === 'map' && (
              <MapStudioView
                layers={layers}
                onLayersChange={setLayers}
                onNotify={notify}
                onSaveAnalysis={handleSaveAnalysis}
              />
            )}
            {activeNav === 'analytics' && (
              <AnalyticsView wsConnected={wsConnected} wsEvents={wsEvents} onNotify={notify} />
            )}
            {activeNav === 'developer' && <DeveloperPortalView />}
            {activeNav === 'security' && (
              <SecurityAccessView
                onNotify={notify}
                onSyncApiKeyMeta={handleSyncApiKeyMeta}
                onSyncWebhookMeta={handleSyncWebhookMeta}
              />
            )}
            {activeNav === 'admin' && (
              <AdminSystemView
                user={user}
                localUser={localUser}
                sessionToken={sessionToken}
                userRole={effectiveRole}
                userPlan={effectivePlan}
                billingCycle={billingCycle}
                onChangePlan={handleChangePlan}
                onSignIn={handleSignIn}
                onNotify={notify}
              />
            )}
          </ErrorBoundary>
        </main>
      </div>

      {/* Transient Toast Notifications */}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg border bg-white p-3 shadow-md ${
              t.severity === 'error'
                ? 'border-red-200'
                : t.severity === 'warning'
                  ? 'border-amber-200'
                  : 'border-slate-200'
            }`}
          >
            <div className="text-xs font-semibold text-slate-900">{t.title}</div>
            <div className="mt-0.5 text-[11px] text-slate-600">{t.message}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
