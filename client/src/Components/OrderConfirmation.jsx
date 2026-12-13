import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, createSocket } from '../api';
import Card from './Card';
import SlowLoadingNotice from './SlowLoadingNotice';
import { useSlowLoading } from '../utils/useSlowLoading';
import {
  ORDER_STATUSES,
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_LABELS,
} from '../utils/orderStatus';

function OrderConfirmation() {
  const { orderToken } = useParams();
  const location = useLocation();
  const tableToken = location.state?.tableToken;
  const [order, setOrder] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);

  const isSlowLoading = useSlowLoading(loading, 5000);

  useEffect(() => {
    if (!orderToken) return undefined;

    let isMounted = true;
    let pollIntervalId = null;
    let socket = null;
    let hasConnectedOnce = false;

    const stopLiveUpdates = () => {
      if (pollIntervalId) {
        clearInterval(pollIntervalId);
        pollIntervalId = null;
      }
      if (socket) {
        socket.disconnect();
        socket = null;
      }
      if (isMounted) {
        setSocketConnected(false);
      }
    };

    const fetchOrder = () => {
      api
        .get(`/public/orders/${orderToken}`)
        .then((response) => {
          if (!isMounted) return;
          const data = response.data.data;
          setOrder(data);
          setErrorMessage('');
          if (data?.status === 'served') {
            stopLiveUpdates();
          }
        })
        .catch((err) => {
          if (!isMounted) return;
          setErrorMessage(err.response?.data?.message || 'Order not found');
          stopLiveUpdates();
        })
        .finally(() => {
          if (isMounted) setLoading(false);
        });
    };

    fetchOrder();

    socket = createSocket({ orderToken });
    socket.on('connect', () => {
      if (!isMounted) return;
      setSocketConnected(true);
      if (hasConnectedOnce) {
        fetchOrder();
      }
      hasConnectedOnce = true;
    });

    socket.on('disconnect', () => {
      if (isMounted) setSocketConnected(false);
    });

    socket.on('connect_error', () => {
      if (isMounted) setSocketConnected(false);
    });

    socket.on('order:status', (payload) => {
      if (!isMounted || !payload?.status) return;
      setOrder((prev) => (prev ? { ...prev, status: payload.status } : prev));
      if (payload.status === 'served') {
        stopLiveUpdates();
      }
    });

    pollIntervalId = setInterval(fetchOrder, 15000);

    return () => {
      isMounted = false;
      stopLiveUpdates();
    };
  }, [orderToken]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#101010] text-zinc-100 flex flex-col">
        <Card shopName="Order Status" />
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-[#1B1C1E] border border-white/10 p-6 flex flex-col gap-4">
            <p className="text-base font-medium text-zinc-300">Loading order details...</p>
            <SlowLoadingNotice show={isSlowLoading} />
            <div className="h-28 rounded-2xl bg-[#101010] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (errorMessage || !order) {
    return (
      <div className="min-h-screen bg-[#101010] text-zinc-100 flex flex-col">
        <Card shopName="Order Status" />
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1B1C1E] border border-white/10 p-6 text-center flex flex-col gap-4">
            <h2 className="text-xl font-bold text-white">{errorMessage || 'Order not found'}</h2>
            <p className="text-sm text-zinc-400">
              This order link may be invalid or no longer available.
            </p>
            <Link
              to="/"
              className="rounded-2xl bg-[#F9671F] px-5 py-3 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Go Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentStepIndex = Math.max(0, ORDER_STATUSES.indexOf(order.status));

  return (
    <div className="min-h-screen bg-[#101010] text-zinc-100 flex flex-col">
      <Card shopName={order.shopName} tableNumber={order.tableNumber} />

      <main className="flex-1 w-full max-w-xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-5 sm:p-7 flex flex-col gap-5 shadow-xl">
          <div className="flex items-start justify-between flex-wrap gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Order Confirmed
              </p>
              <h2 className="text-2xl font-bold text-white mt-0.5">
                Order #{order.orderNumber}
              </h2>
            </div>
            <span
              className={`px-3.5 py-1 rounded-full text-xs font-semibold ${
                ORDER_STATUS_BADGE_CLASSES[order.status] || 'border border-white/15 text-zinc-200'
              }`}
            >
              {ORDER_STATUS_LABELS[order.status] || order.status}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {ORDER_STATUSES.map((step, idx) => {
              const isReached = idx <= currentStepIndex;
              return (
                <div key={step} className="flex flex-col gap-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      isReached ? 'bg-[#F9671F]' : 'bg-white/10'
                    }`}
                  />
                  <span
                    className={`text-[11px] sm:text-xs font-medium text-center ${
                      isReached ? 'text-white' : 'text-zinc-500'
                    }`}
                  >
                    {ORDER_STATUS_LABELS[step]}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-zinc-400">
            {order.status === 'served'
              ? 'Your order has been served.'
              : socketConnected
                ? 'Connected for live kitchen updates.'
                : 'Reconnecting for live updates...'}
          </p>

          <div className="border-t border-b border-white/10 py-4 flex flex-col gap-2.5">
            {order.items.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-3 text-sm sm:text-base text-zinc-200">
                <span>
                  <span className="font-semibold text-[#F9671F]">{item.quantity} ×</span>{' '}
                  {item.name}
                </span>
                <span className="font-medium text-white shrink-0">
                  ₹ {(item.price * item.quantity).toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1.5 text-sm text-zinc-400">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="text-zinc-200">₹ {Number(order.subtotal).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Tax ({order.taxRate}%)</span>
              <span className="text-zinc-200">₹ {Number(order.tax).toFixed(2)}</span>
            </div>
            <div className="flex justify-between font-bold text-lg text-white pt-2 mt-1 border-t border-white/10">
              <span>Total</span>
              <span>₹ {Number(order.total).toFixed(2)}</span>
            </div>
          </div>

          <Link
            to={tableToken ? `/t/${tableToken}` : '/'}
            className="mt-1 text-center w-full rounded-2xl bg-[#F9671F] px-5 py-3 text-sm sm:text-base font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            {tableToken ? 'Back to Menu' : 'Home'}
          </Link>
        </div>
      </main>
    </div>
  );
}

export default OrderConfirmation;
