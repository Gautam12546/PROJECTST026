import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BsArrowLeft } from 'react-icons/bs';
import { useCookies } from 'react-cookie';
import jwtDecode from 'jwt-decode';
import { toast } from 'react-toastify';
import { api, authConfig, clearTokenCookie, createSocket } from '../api';
import { useSlowLoading } from '../utils/useSlowLoading';
import SlowLoadingNotice from './SlowLoadingNotice';

const COLUMNS = [
  { status: 'received', title: 'New', nextStatus: 'preparing', actionLabel: 'Start Cooking' },
  { status: 'preparing', title: 'Cooking', nextStatus: 'ready', actionLabel: 'Mark Ready' },
  { status: 'ready', title: 'Ready', nextStatus: 'served', actionLabel: 'Mark Served' },
];

const CONNECTION_BADGES = {
  connected: {
    label: 'Live',
    classes: 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  connecting: {
    label: 'Connecting',
    classes: 'border border-[#F9671F]/40 bg-[#F9671F]/15 text-[#F9671F]',
  },
  reconnecting: {
    label: 'Reconnecting',
    classes: 'border border-[#F9671F]/40 bg-[#F9671F]/15 text-[#F9671F]',
  },
};

function formatElapsed(createdAt, nowMs) {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(createdAt).getTime()) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function getTimerColorClass(createdAt, nowMs) {
  const diffMin = (nowMs - new Date(createdAt).getTime()) / 60000;
  if (diffMin >= 20) return 'text-red-400';
  if (diffMin >= 10) return 'text-[#F9671F]';
  return 'text-zinc-300';
}

function upsertActiveOrder(prevOrders, incomingOrder) {
  const map = new Map(prevOrders.map((o) => [String(o._id), o]));
  const id = String(incomingOrder._id);
  if (incomingOrder.status === 'served') {
    map.delete(id);
  } else {
    map.set(id, incomingOrder);
  }
  return Array.from(map.values());
}

function mergeActiveOrders(serverOrders, recentSocketOrders, fetchStartedAt) {
  const map = new Map();
  for (const order of serverOrders) {
    if (order && order.status !== 'served') {
      map.set(String(order._id), order);
    }
  }
  for (const [id, entry] of recentSocketOrders.entries()) {
    if (entry.at >= fetchStartedAt && entry.order.status !== 'served' && !map.has(id)) {
      map.set(id, entry.order);
    } else if (entry.at < fetchStartedAt) {
      recentSocketOrders.delete(id);
    }
  }
  return Array.from(map.values());
}

function KitchenDisplay() {
  const navigate = useNavigate();
  const [cookies, , removeCookie] = useCookies(['token']);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isSlowLoading = useSlowLoading(loading, 5000);

  const hasLoadedInitialRef = useRef(false);
  const seenOrderIdsRef = useRef(new Set());
  const soundEnabledRef = useRef(false);
  const audioCtxRef = useRef(null);
  const socketRef = useRef(null);
  const recentSocketOrdersRef = useRef(new Map());

  const playChime = useCallback((delayMs = 0) => {
    if (!soundEnabledRef.current) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const startTime = ctx.currentTime + delayMs / 1000;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime + idx * 0.14);
      gain.gain.setValueAtTime(0.001, startTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.25, startTime + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime + idx * 0.14);
      osc.stop(startTime + idx * 0.14 + 0.3);
    });
  }, []);

  const handleToggleSound = () => {
    if (soundEnabled) {
      soundEnabledRef.current = false;
      setSoundEnabled(false);
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      audioCtxRef.current.resume().catch(() => {});
    }
    soundEnabledRef.current = true;
    setSoundEnabled(true);
    playChime();
  };

  const handleAuthFailure = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    clearTokenCookie();
    removeCookie('token', { path: '/' });
    navigate('/');
  }, [navigate, removeCookie]);

  const fetchOrders = useCallback(() => {
    if (!cookies.token) return;
    const fetchStartedAt = Date.now();
    api
      .get('/orders', authConfig(cookies.token))
      .then((response) => {
        const list = response.data.data || [];
        setFetchError('');

        if (!hasLoadedInitialRef.current) {
          for (const order of list) {
            seenOrderIdsRef.current.add(String(order._id));
          }
          hasLoadedInitialRef.current = true;
        } else {
          let unseenCount = 0;
          for (const order of list) {
            const id = String(order._id);
            if (!seenOrderIdsRef.current.has(id)) {
              seenOrderIdsRef.current.add(id);
              if (order.status === 'received') {
                if (unseenCount < 3) {
                  playChime(unseenCount * 380);
                }
                unseenCount += 1;
              }
            }
          }
        }

        setOrders(mergeActiveOrders(list, recentSocketOrdersRef.current, fetchStartedAt));
      })
      .catch((err) => {
        setFetchError(err.response?.data?.message || 'Unable to load kitchen orders');
        console.log(err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [cookies.token, playChime]);

  useEffect(() => {
    const timerId = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timerId);
  }, []);

  useEffect(() => {
    if (!cookies.token) {
      handleAuthFailure();
      return undefined;
    }

    let expiryTimer = null;
    try {
      const decoded = jwtDecode(cookies.token);
      const remainingMs = decoded?.exp ? decoded.exp * 1000 - Date.now() : 0;
      if (!decoded?.exp || remainingMs <= 0) {
        handleAuthFailure();
        return undefined;
      }
      expiryTimer = setTimeout(handleAuthFailure, Math.min(remainingMs, 2147483647));
    } catch {
      handleAuthFailure();
      return undefined;
    }

    let isDisposed = false;
    setConnectionStatus('connecting');
    fetchOrders();

    const socket = createSocket({ token: cookies.token });
    socketRef.current = socket;

    socket.on('connect', () => {
      if (isDisposed) return;
      setConnectionStatus('connected');
      fetchOrders();
    });

    socket.on('disconnect', () => {
      if (isDisposed) return;
      setConnectionStatus('reconnecting');
    });

    socket.on('connect_error', (err) => {
      if (isDisposed) return;
      const isAuthError =
        err?.data?.code === 'AUTH_ERROR' ||
        String(err?.message || '').startsWith('AUTH_ERROR');
      if (isAuthError) {
        handleAuthFailure();
        return;
      }
      setConnectionStatus('reconnecting');
    });

    socket.on('auth_expired', () => {
      if (isDisposed) return;
      handleAuthFailure();
    });

    socket.on('order:created', (order) => {
      if (isDisposed || !order || !order._id) return;
      const id = String(order._id);
      const isNewUnseen = hasLoadedInitialRef.current && !seenOrderIdsRef.current.has(id);
      seenOrderIdsRef.current.add(id);
      recentSocketOrdersRef.current.set(id, { order, at: Date.now() });

      setOrders((prev) => upsertActiveOrder(prev, order));
      if (isNewUnseen && order.status === 'received') {
        playChime();
      }
    });

    socket.on('order:updated', (order) => {
      if (isDisposed || !order || !order._id) return;
      const id = String(order._id);
      seenOrderIdsRef.current.add(id);
      recentSocketOrdersRef.current.set(id, { order, at: Date.now() });
      setOrders((prev) => upsertActiveOrder(prev, order));
    });

    const fallbackPollId = setInterval(fetchOrders, 15000);

    return () => {
      isDisposed = true;
      clearInterval(fallbackPollId);
      if (expiryTimer) clearTimeout(expiryTimer);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [cookies.token, fetchOrders, handleAuthFailure, playChime]);

  const handleAdvanceStatus = (order, nextStatus) => {
    if (updatingId) return;
    setUpdatingId(order._id);
    api
      .patch(`/orders/${order._id}/status`, { status: nextStatus }, authConfig(cookies.token))
      .then((response) => {
        const updated = response.data.data;
        if (updated) {
          seenOrderIdsRef.current.add(String(updated._id));
          setOrders((prev) => upsertActiveOrder(prev, updated));
        }
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to update order');
        console.log(err);
      })
      .finally(() => {
        setUpdatingId(null);
      });
  };

  const badge = CONNECTION_BADGES[connectionStatus] || CONNECTION_BADGES.reconnecting;

  return (
    <div className="min-h-screen bg-[#101010] text-zinc-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#101010]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/admin"
              className="inline-flex items-center gap-2 min-h-[44px] rounded-2xl border border-white/15 bg-[#1B1C1E] px-3.5 py-2 text-sm font-semibold text-zinc-100 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              <BsArrowLeft className="text-base" />
              <span>Back to dashboard</span>
            </Link>
            <h1 className="text-lg sm:text-xl font-bold text-white">Kitchen Display</h1>
          </div>

          <div className="flex items-center gap-2.5">
            <span className={`px-3 py-1 rounded-full text-xs font-semibold ${badge.classes}`}>
              {badge.label}
            </span>
            <button
              type="button"
              onClick={handleToggleSound}
              className={`rounded-2xl px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
                soundEnabled
                  ? 'bg-[#F9671F] text-[#101010]'
                  : 'border border-white/15 bg-[#1B1C1E] text-zinc-100 hover:border-white/30'
              }`}
            >
              {soundEnabled ? 'Sound On' : 'Enable sound'}
            </button>
          </div>
        </div>
      </header>

      {loading ? (
        <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 flex flex-col gap-4">
          <SlowLoadingNotice show={isSlowLoading} />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-72 rounded-3xl bg-[#1B1C1E] border border-white/10 animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-4">
          {fetchError && (
            <p
              role="alert"
              className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300"
            >
              {fetchError}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 flex-1">
            {COLUMNS.map((col) => {
              const colOrders = orders
                .filter((o) => o.status === col.status)
                .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

              return (
                <section
                  key={col.status}
                  className="rounded-3xl bg-[#1B1C1E] border border-white/10 flex flex-col md:max-h-[calc(100vh-7rem)]"
                >
                  <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
                    <h2 className="text-base sm:text-lg font-bold text-white">{col.title}</h2>
                    <span className="px-2.5 py-0.5 rounded-full border border-[#F9671F]/40 bg-[#F9671F]/15 text-[#F9671F] font-bold text-xs">
                      {colOrders.length}
                    </span>
                  </div>

                  <div className="p-3.5 flex flex-col gap-3 overflow-y-auto flex-1">
                    {colOrders.length === 0 ? (
                      <p className="text-center text-zinc-500 py-8 text-sm">No orders</p>
                    ) : (
                      colOrders.map((order) => {
                        const displayNum =
                          order.orderNumber || String(order._id).slice(-6).toUpperCase();
                        const isUpdating = updatingId === order._id;

                        return (
                          <div
                            key={order._id}
                            className="rounded-2xl border border-white/10 bg-[#101010] p-4 flex flex-col gap-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-base sm:text-lg font-bold text-white">
                                #{displayNum} · Table {order.tableNumber}
                              </h3>
                              <span
                                className={`font-mono text-sm sm:text-base font-bold shrink-0 ${getTimerColorClass(
                                  order.createdAt,
                                  nowMs
                                )}`}
                              >
                                {formatElapsed(order.createdAt, nowMs)}
                              </span>
                            </div>

                            <ul className="border-t border-b border-white/10 py-2.5 flex flex-col gap-1.5">
                              {order.items.map((item, idx) => (
                                <li
                                  key={idx}
                                  className="text-sm sm:text-base font-medium text-zinc-100"
                                >
                                  <span className="font-bold text-[#F9671F]">
                                    {item.quantity} ×
                                  </span>{' '}
                                  {item.name}
                                </li>
                              ))}
                            </ul>

                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleAdvanceStatus(order, col.nextStatus)}
                              className="w-full rounded-2xl bg-[#F9671F] py-3 px-4 text-sm sm:text-base font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                            >
                              {isUpdating ? 'Updating...' : col.actionLabel}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </main>
      )}
    </div>
  );
}

export default KitchenDisplay;
