import React, { lazy, Suspense, useMemo, useState } from 'react';
import { MdQrCodeScanner } from 'react-icons/md';
import { Link, useNavigate } from 'react-router-dom';
import { useCookies } from 'react-cookie';
import jwtDecode from 'jwt-decode';
import { toast } from 'react-toastify';
import { SITE_URL } from '../../api';
import Loginsign from '../Loginsign';
import Model from '../Model';
import Register from '../Register';

const QrScannerModal = lazy(() => import('../QrScannerModal'));

function parseScannedQr(rawResult) {
  if (typeof rawResult !== 'string') return null;
  const trimmed = rawResult.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const allowedOrigins = new Set([window.location.origin]);
      try {
        allowedOrigins.add(new URL(SITE_URL).origin);
      } catch {
        // Ignore invalid SITE_URL config
      }

      if (!allowedOrigins.has(parsed.origin)) {
        return null;
      }

      const pathname = parsed.pathname.replace(/\/+$/, '');

      const tableMatch = pathname.match(/^\/t\/([a-f0-9]+)$/i);
      if (tableMatch) return `/t/${tableMatch[1]}`;

      const homeMatch = pathname.match(/^\/home\/([a-f0-9]{24})$/i);
      if (homeMatch) return `/home/${homeMatch[1]}`;

      return null;
    } catch {
      return null;
    }
  }

  const relativeTableMatch = trimmed.match(/^\/t\/([a-f0-9]+)$/i);
  if (relativeTableMatch) return `/t/${relativeTableMatch[1]}`;

  const relativeHomeMatch = trimmed.match(/^\/home\/([a-f0-9]{24})$/i);
  if (relativeHomeMatch) return `/home/${relativeHomeMatch[1]}`;

  if (/^[a-f0-9]{24}$/i.test(trimmed)) {
    return `/home/${trimmed}`;
  }

  return null;
}

function hasValidSession(token) {
  if (!token) return false;
  try {
    const decoded = jwtDecode(token);
    return Boolean(decoded?.exp && decoded.exp > Date.now() / 1000);
  } catch {
    return false;
  }
}

const DEMO_TABLES = [
  { label: 'Table 1', state: 'Ready', dotClass: 'bg-emerald-400', chipClass: 'border-emerald-500/30 text-emerald-300' },
  { label: 'Table 2', state: 'Preparing', dotClass: 'bg-[#F9671F]', chipClass: 'border-[#F9671F]/40 text-[#F9671F]' },
  { label: 'Table 3', state: 'Received', dotClass: 'bg-sky-400', chipClass: 'border-sky-500/30 text-sky-300' },
  { label: 'Table 4', state: 'Open', dotClass: 'bg-zinc-500', chipClass: 'border-white/10 text-zinc-400' },
];

const Home = () => {
  const navigate = useNavigate();
  const [cookies] = useCookies(['token']);
  const [showModel, setShowModel] = useState(false);
  const [showModel1, setShowModel1] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  const isLoggedIn = useMemo(() => hasValidSession(cookies.token), [cookies.token]);

  const handleScanResult = (result) => {
    setShowScanner(false);
    const targetPath = parseScannedQr(result);
    if (targetPath) {
      navigate(targetPath);
    } else {
      toast.error('Invalid QR code');
    }
  };

  return (
    <div className="min-h-screen bg-[#101010] text-zinc-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#101010]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-bold text-xl tracking-tight text-white rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            <span className="h-8 w-8 rounded-xl bg-[#F9671F] text-[#101010] inline-flex items-center justify-center font-extrabold text-base">
              R
            </span>
            <span>Restro</span>
          </Link>

          <nav aria-label="Primary" className="hidden sm:flex items-center gap-6 text-sm font-medium text-zinc-300">
            <a
              href="#demo"
              className="hover:text-white transition rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Demo preview
            </a>
            <a
              href="#workflow"
              className="hover:text-white transition rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              How it works
            </a>
          </nav>

          {isLoggedIn ? (
            <Link
              to="/admin"
              className="rounded-2xl bg-[#F9671F] px-4 sm:px-5 py-2 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#101010]"
            >
              Dashboard
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setShowModel(true)}
              className="rounded-2xl bg-[#F9671F] px-4 sm:px-5 py-2 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#101010]"
            >
              Login
            </button>
          )}
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-12 sm:pt-16 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 flex flex-col items-start text-left">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#1B1C1E] px-3.5 py-1 text-xs font-medium text-zinc-300 mb-5">
                <span className="h-2 w-2 rounded-full bg-[#F9671F]" />
                QR menus, table ordering & live kitchen board
              </span>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
                Run every table from a single QR menu.
              </h1>

              <p className="mt-4 text-base sm:text-lg text-zinc-400 max-w-xl leading-relaxed">
                Publish your menu, print unique table QR codes, and route orders straight to your
                kitchen display in real time.
              </p>

              <div className="mt-7 flex flex-col sm:flex-row w-full sm:w-auto gap-3">
                <button
                  type="button"
                  onClick={() => setShowModel1(true)}
                  className="w-full sm:w-auto rounded-2xl bg-[#F9671F] px-6 py-3.5 text-base font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#101010]"
                >
                  Create Your Shop
                </button>

                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#1B1C1E] px-6 py-3.5 text-base font-semibold text-zinc-100 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#101010]"
                >
                  <MdQrCodeScanner className="text-xl text-[#F9671F]" />
                  <span>Scan Table QR</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div
                aria-hidden="true"
                className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-5 sm:p-6 shadow-xl"
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Floor Layout
                  </span>
                  <span className="rounded-full border border-white/10 bg-[#101010] px-2.5 py-0.5 text-xs text-zinc-400">
                    Illustration
                  </span>
                </div>

                <div className="rounded-2xl bg-[#101010] border border-white/10 p-4">
                  <div className="rounded-xl border border-[#F9671F]/30 bg-[#F9671F]/10 px-3 py-2 text-center text-xs font-semibold text-[#F9671F] mb-4">
                    Kitchen Pass
                  </div>

                  <svg
                    viewBox="0 0 320 180"
                    className="w-full h-auto block"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M80 48 H240 M80 48 V132 M240 48 V132"
                      stroke="#2A2B2E"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                      fill="none"
                    />
                    <g>
                      <rect x="30" y="20" width="96" height="56" rx="16" fill="#1B1C1E" stroke="#2F3136" />
                      <circle cx="48" cy="38" r="5" fill="#34D399" />
                      <text x="60" y="42" fill="#F4F4F5" fontSize="12" fontWeight="600" fontFamily="Inter, sans-serif">
                        Table 1
                      </text>
                      <text x="43" y="61" fill="#A1A1AA" fontSize="10" fontFamily="Inter, sans-serif">
                        Ready
                      </text>
                    </g>

                    <g>
                      <rect x="194" y="20" width="96" height="56" rx="16" fill="#1B1C1E" stroke="#F9671F" strokeOpacity="0.6" />
                      <circle cx="212" cy="38" r="5" fill="#F9671F" />
                      <text x="224" y="42" fill="#F4F4F5" fontSize="12" fontWeight="600" fontFamily="Inter, sans-serif">
                        Table 2
                      </text>
                      <text x="207" y="61" fill="#F9671F" fontSize="10" fontFamily="Inter, sans-serif">
                        Preparing
                      </text>
                    </g>

                    <g>
                      <rect x="30" y="104" width="96" height="56" rx="16" fill="#1B1C1E" stroke="#2F3136" />
                      <circle cx="48" cy="122" r="5" fill="#38BDF8" />
                      <text x="60" y="126" fill="#F4F4F5" fontSize="12" fontWeight="600" fontFamily="Inter, sans-serif">
                        Table 3
                      </text>
                      <text x="43" y="145" fill="#A1A1AA" fontSize="10" fontFamily="Inter, sans-serif">
                        Received
                      </text>
                    </g>

                    <g>
                      <rect x="194" y="104" width="96" height="56" rx="16" fill="#1B1C1E" stroke="#2F3136" />
                      <circle cx="212" cy="122" r="5" fill="#71717A" />
                      <text x="224" y="126" fill="#F4F4F5" fontSize="12" fontWeight="600" fontFamily="Inter, sans-serif">
                        Table 4
                      </text>
                      <text x="207" y="145" fill="#71717A" fontSize="10" fontFamily="Inter, sans-serif">
                        Open
                      </text>
                    </g>
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="demo" className="max-w-6xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16">
          <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div>
                <span className="inline-block rounded-full border border-[#F9671F]/40 bg-[#F9671F]/10 px-3 py-0.5 text-xs font-semibold text-[#F9671F] mb-2">
                  Demo Preview
                </span>
                <h2 className="text-lg sm:text-xl font-bold text-white">
                  Sample table statuses & live ticket view
                </h2>
              </div>
              <p className="text-xs text-zinc-400">
                Illustrative sample only — create a shop to manage your own tables
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 mb-5">
              {DEMO_TABLES.map((chip) => (
                <div
                  key={chip.label}
                  className={`inline-flex items-center gap-2 rounded-2xl border bg-[#101010] px-3.5 py-2 text-sm font-medium ${chip.chipClass}`}
                >
                  <span className={`h-2 w-2 rounded-full ${chip.dotClass}`} />
                  <span className="text-zinc-100">{chip.label}</span>
                  <span className="text-xs opacity-90">· {chip.state}</span>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-[#101010] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-base font-bold text-white">Sample Ticket · Table 2</span>
                  <span className="rounded-full bg-[#F9671F]/15 border border-[#F9671F]/35 px-2.5 py-0.5 text-xs font-semibold text-[#F9671F]">
                    Demo · Preparing
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-zinc-400">
                  2 × Sample Entree · 1 × Sample Beverage
                </p>
              </div>
              <span className="text-xs font-medium text-zinc-400 rounded-xl border border-white/10 px-3 py-1.5 self-start sm:self-center">
                Updates live in Kitchen Display
              </span>
            </div>
          </div>
        </section>

        <section id="workflow" className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-5">
              <p className="text-xs font-semibold text-[#F9671F] mb-1.5">01 · Menu</p>
              <h3 className="text-base font-bold text-white">Build categories & dishes</h3>
              <p className="mt-1.5 text-sm text-zinc-400">
                Add descriptions, prices, stock toggles, and optimized dish photos.
              </p>
            </div>
            <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-5">
              <p className="text-xs font-semibold text-[#F9671F] mb-1.5">02 · Tables</p>
              <h3 className="text-base font-bold text-white">Print per-table QR codes</h3>
              <p className="mt-1.5 text-sm text-zinc-400">
                Generate downloadable black-on-white QR codes tied to each table.
              </p>
            </div>
            <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-5">
              <p className="text-xs font-semibold text-[#F9671F] mb-1.5">03 · Kitchen</p>
              <h3 className="text-base font-bold text-white">Move tickets in one tap</h3>
              <p className="mt-1.5 text-sm text-zinc-400">
                Track new, cooking, and ready orders live with sound alerts.
              </p>
            </div>
          </div>
        </section>
      </main>

      {showScanner && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 text-zinc-200 text-sm">
              Loading camera scanner...
            </div>
          }
        >
          <QrScannerModal
            onClose={() => setShowScanner(false)}
            onScanResult={handleScanResult}
          />
        </Suspense>
      )}

      {showModel1 && (
        <Model onClose={() => setShowModel1(false)}>
          <Register
            setShowModel1={setShowModel1}
            onSwitchToLogin={() => {
              setShowModel1(false);
              setShowModel(true);
            }}
          />
        </Model>
      )}

      {showModel && (
        <Model onClose={() => setShowModel(false)}>
          <Loginsign
            setShowModel={setShowModel}
            onSwitchToRegister={() => {
              setShowModel(false);
              setShowModel1(true);
            }}
          />
        </Model>
      )}
    </div>
  );
};

export default Home;
