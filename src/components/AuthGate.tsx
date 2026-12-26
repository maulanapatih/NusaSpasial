import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase.ts';

export type AuthTab = 'login' | 'register';

export interface LocalAuthUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'analyst' | 'developer' | 'viewer';
  plan: 'gratis' | 'pro' | 'enterprise';
  provider: 'password' | 'admin-bootstrap' | 'admin-env';
  createdAt?: string;
  lastLoginAt?: string;
}

interface AuthStatusResponse {
  adminBootstrapRequired: boolean;
  adminEnvConfigured: boolean;
  adminClaimed: boolean;
  adminEmailHint: string | null;
  registeredUserCount: number;
}

interface AuthGateProps {
  onGoogleSignIn: () => Promise<void>;
  onAuthenticated: (user: LocalAuthUser, token: string) => void;
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthGate({ onGoogleSignIn, onAuthenticated }: AuthGateProps) {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [setupFirstAdmin, setSetupFirstAdmin] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const fetchStatus = async () => {
      try {
        const resp = await fetch('/api/v1/auth/status');
        if (!resp.ok) return;
        const data = (await resp.json()) as AuthStatusResponse;
        if (!active) return;
        setAuthStatus(data);
        if (data.adminBootstrapRequired && data.registeredUserCount === 0) {
          setSetupFirstAdmin(true);
          setDisplayName('Administrator Utama');
          setEmail(BOOTSTRAP_ADMIN_EMAIL);
        }
      } catch {
        // leave null; user can still use Login / Register / Google
      } finally {
        if (active) setStatusLoading(false);
      }
    };
    void fetchStatus();
    return () => {
      active = false;
    };
  }, []);

  const bootstrapOpen = Boolean(authStatus?.adminBootstrapRequired);
  const isFirstAdminMode = bootstrapOpen && setupFirstAdmin;

  const switchTab = (next: AuthTab) => {
    setActiveTab(next);
    setErrorMsg(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    if (next === 'register' && displayName === 'Administrator Utama') {
      setDisplayName('');
      setEmail('');
    }
  };

  const handleToggleFirstAdmin = (checked: boolean) => {
    setSetupFirstAdmin(checked);
    setErrorMsg(null);
    setPassword('');
    setConfirmPassword('');
    if (checked) {
      if (!displayName) setDisplayName('Administrator Utama');
      if (!email) setEmail(BOOTSTRAP_ADMIN_EMAIL);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isFirstAdminMode) {
      if (password.length < 8) {
        setErrorMsg('Kata sandi admin minimal 8 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi kata sandi admin tidak cocok.');
        return;
      }
      setSubmitting(true);
      try {
        const resp = await fetch('/api/v1/auth/bootstrap-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: displayName.trim() || 'Administrator Utama',
            email: email.trim(),
            password,
            confirmPassword,
          }),
        });
        const data = (await resp.json()) as {
          user?: LocalAuthUser;
          accessToken?: string;
          error?: string;
        };
        if (!resp.ok || !data.user || !data.accessToken) {
          setErrorMsg(data.error || 'Penyiapan admin pertama kali gagal.');
          return;
        }
        onAuthenticated(data.user, data.accessToken);
      } catch {
        setErrorMsg('Tidak dapat terhubung ke server autentikasi.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await resp.json()) as {
        user?: LocalAuthUser;
        accessToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.user || !data.accessToken) {
        setErrorMsg(data.error || 'Email atau kata sandi tidak sesuai.');
        return;
      }
      onAuthenticated(data.user, data.accessToken);
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 8) {
      setErrorMsg('Kata sandi minimal 8 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          confirmPassword,
        }),
      });
      const data = (await resp.json()) as {
        user?: LocalAuthUser;
        accessToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.user || !data.accessToken) {
        setErrorMsg(data.error || 'Pendaftaran gagal. Silakan periksa kembali data Anda.');
        return;
      }
      onAuthenticated(data.user, data.accessToken);
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setErrorMsg(null);
    setGoogleSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login dengan Google dibatalkan.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Left Brand / Studio Technical Column */}
      <aside className="relative hidden w-[44%] max-w-[520px] flex-col justify-between overflow-hidden border-r border-slate-200 bg-white p-10 lg:flex">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.45]"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <pattern id="gis-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e2e8f0" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#gis-grid)" />
          <g fill="none" stroke="#99f6e4" strokeWidth="1.2">
            <path d="M -20 420 Q 120 380 230 430 T 520 390" />
            <path d="M -20 450 Q 140 410 260 460 T 520 425" />
            <path d="M -20 480 Q 160 445 290 490 T 520 460" />
          </g>
        </svg>

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-teal-700">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
            </svg>
          </div>
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-slate-900">NusaSpasial</div>
            <div className="font-mono text-[10px] tracking-wider text-slate-500 uppercase">
              GIS Studio Mandiri
            </div>
          </div>
        </div>

        <div className="relative z-10 max-w-sm space-y-5">
          <h1 className="font-display text-3xl leading-tight font-bold tracking-tight text-slate-900">
            Akses terpadu untuk peta vektor &amp; analitik spasial Indonesia.
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Kelola layer garis pantai 1:10m offline, jalankan analisis buffer dan rute secara real-time,
            serta pantau kunci API dan webhook dari satu ruang kerja teknis.
          </p>

          <dl className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-5 text-xs">
            <div>
              <dt className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">Cakupan Dasar</dt>
              <dd className="mt-1 font-semibold text-slate-800 tabular-nums">264 pulau · 19.548 simpul</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">Format Ekspor</dt>
              <dd className="mt-1 font-semibold text-slate-800">GeoJSON &amp; Shapefile (.zip)</dd>
            </div>
          </dl>
        </div>

        <div className="relative z-10 font-mono text-[11px] text-slate-400 tabular-nums">
          EPSG:4326 / WGS 84 · Autentikasi Terenkripsi
        </div>
      </aside>

      {/* Right Authentication Form Area */}
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-[440px]">
          {/* Mobile Brand Header */}
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-200 bg-teal-50 text-teal-700">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
              </svg>
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">NusaSpasial</span>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="mb-5">
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
                {activeTab === 'register'
                  ? 'Daftar Pengguna Baru'
                  : isFirstAdminMode
                    ? 'Masuk & Aktifkan Admin Awal'
                    : 'Masuk ke Studio'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {activeTab === 'register'
                  ? 'Buat akun baru untuk mengakses Studio Peta & API spasial.'
                  : isFirstAdminMode
                    ? 'Tentukan kata sandi administrator utama untuk pertama kali. Setelah aktif, form ini kembali menjadi login biasa untuk semua pengguna & admin.'
                    : 'Gunakan email & kata sandi (pengguna maupun admin) atau akun Google Anda.'}
              </p>
            </div>

            {/* Unified Two-Tab Switcher: Masuk | Daftar */}
            <div
              role="tablist"
              aria-label="Pilih masuk atau daftar"
              className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'login'}
                onClick={() => switchTab('login')}
                className={`rounded-md py-1.5 transition-colors ${
                  activeTab === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'register'}
                onClick={() => switchTab('register')}
                className={`rounded-md py-1.5 transition-colors ${
                  activeTab === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Daftar
              </button>
            </div>

            {/* Inline Error Alert */}
            {errorMsg && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Unified Masuk Form (handles regular login, admin login, and first-time admin setup) */}
            {activeTab === 'login' && (
              <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-3.5">
                {bootstrapOpen && !statusLoading && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-2.5 text-xs text-teal-900">
                    <input
                      type="checkbox"
                      checked={setupFirstAdmin}
                      onChange={(e) => handleToggleFirstAdmin(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-teal-400 text-teal-700 focus:ring-teal-600"
                    />
                    <span>
                      <span className="font-semibold">Aktifkan sebagai admin pertama kali</span>
                      <span className="block text-[11px] text-teal-800/80">
                        Hanya berlaku satu kali sebelum administrator utama ditetapkan.
                      </span>
                    </span>
                  </label>
                )}

                {isFirstAdminMode && (
                  <div>
                    <label htmlFor="login-admin-name" className="mb-1 block text-xs font-medium text-slate-700">
                      Nama Administrator
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="login-admin-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Administrator Utama"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="login-email" className="mb-1 block text-xs font-medium text-slate-700">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@instansi.go.id"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="mb-1 block text-xs font-medium text-slate-700">
                    {isFirstAdminMode ? 'Buat Kata Sandi Admin (min. 8 karakter)' : 'Kata Sandi'}
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={isFirstAdminMode ? 8 : 1}
                      maxLength={128}
                      autoComplete={isFirstAdminMode ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isFirstAdminMode ? 'Tentukan kata sandi yang kuat' : 'Masukkan kata sandi'}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {isFirstAdminMode && (
                  <div>
                    <label htmlFor="login-admin-confirm" className="mb-1 block text-xs font-medium text-slate-700">
                      Konfirmasi Kata Sandi Admin
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="login-admin-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi admin"
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || googleSubmitting}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    isFirstAdminMode ? 'bg-slate-900 hover:bg-slate-800' : 'bg-teal-700 hover:bg-teal-800'
                  }`}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isFirstAdminMode ? (
                    <ShieldCheck className="h-4 w-4" />
                  ) : null}
                  {isFirstAdminMode ? 'Aktifkan & Masuk sebagai Admin' : 'Masuk'}
                </button>
              </form>
            )}

            {/* Daftar Pengguna Form */}
            {activeTab === 'register' && (
              <form onSubmit={(e) => void handleRegister(e)} className="space-y-3.5">
                <div>
                  <label htmlFor="reg-name" className="mb-1 block text-xs font-medium text-slate-700">
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Budi Santoso"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="mb-1 block text-xs font-medium text-slate-700">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="budi@instansi.go.id"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-password" className="mb-1 block text-xs font-medium text-slate-700">
                    Kata Sandi (minimal 8 karakter)
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-confirm" className="mb-1 block text-xs font-medium text-slate-700">
                    Konfirmasi Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi kata sandi"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || googleSubmitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                  Buat Akun Baru
                </button>
              </form>
            )}

            {/* Divider */}
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-medium text-slate-400 uppercase">atau</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            {/* Real Google OAuth2 Sign-In Button */}
            <button
              type="button"
              disabled={submitting || googleSubmitting}
              onClick={() => void handleGoogleClick()}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {googleSubmitting ? <Loader2 className="h-4 w-4 animate-spin text-slate-600" /> : <GoogleMark />}
              Masuk dengan Google
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
