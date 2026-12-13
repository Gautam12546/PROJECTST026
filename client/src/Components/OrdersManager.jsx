import React, { useEffect, useState } from 'react';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import { useSlowLoading } from '../utils/useSlowLoading';
import SlowLoadingNotice from './SlowLoadingNotice';
import {
  ORDER_STATUSES,
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_LABELS,
} from '../utils/orderStatus';

function OrdersManager() {
  const [cookies] = useCookies(['token']);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [updatingId, setUpdatingId] = useState(null);
  const isSlow = useSlowLoading(loading, 5000);

  const fetchOrders = () => {
    if (!cookies.token) return;
    api
      .get('/orders', authConfig(cookies.token))
      .then((response) => {
        setOrders(response.data.data || []);
        setErrorMessage('');
      })
      .catch((err) => {
        setErrorMessage(err.response?.data?.message || 'Failed to load orders');
        console.log(err);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchOrders();
    const intervalId = setInterval(fetchOrders, 5000);
    return () => clearInterval(intervalId);
  }, [cookies.token]);

  const handleStatusChange = (orderId, nextStatus) => {
    if (updatingId) return;
    setUpdatingId(orderId);
    api
      .patch(`/orders/${orderId}/status`, { status: nextStatus }, authConfig(cookies.token))
      .then((response) => {
        const updated = response.data.data;
        toast.success(response.data.message);
        setOrders((prev) => {
          const next = prev.map((order) => (order._id === orderId ? updated : order));
          return next.sort((a, b) => {
            const aServed = a.status === 'served' ? 1 : 0;
            const bServed = b.status === 'served' ? 1 : 0;
            if (aServed !== bServed) return aServed - bServed;
            return new Date(b.createdAt) - new Date(a.createdAt);
          });
        });
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to update status');
        console.log(err);
      })
      .finally(() => {
        setUpdatingId(null);
      });
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-4 py-4">
        <SlowLoadingNotice show={isSlow} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-56 rounded-3xl bg-[#1B1C1E] border border-white/10 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="rounded-3xl border border-red-500/30 bg-red-500/10 p-6 text-center text-sm text-red-300"
      >
        {errorMessage}
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-8 text-center">
        <p className="text-zinc-400 text-sm">No orders yet.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {orders.map((order) => {
        const displayNum = order.orderNumber || String(order._id).slice(-6).toUpperCase();
        return (
          <div
            key={order._id}
            className="rounded-3xl border border-white/10 bg-[#1B1C1E] p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between flex-wrap gap-2">
              <div>
                <h3 className="font-bold text-lg text-white">
                  Order #{displayNum} · Table {order.tableNumber}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {new Date(order.createdAt).toLocaleString()}
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  ORDER_STATUS_BADGE_CLASSES[order.status] || 'border border-white/15 text-zinc-300'
                }`}
              >
                {ORDER_STATUS_LABELS[order.status] || order.status}
              </span>
            </div>

            <div className="border-t border-b border-white/10 py-3 flex flex-col gap-1.5">
              {order.items.map((item, idx) => (
                <div key={idx} className="flex justify-between text-sm text-zinc-200">
                  <span>
                    <span className="font-semibold text-[#F9671F]">{item.quantity} ×</span>{' '}
                    {item.name}
                  </span>
                  <span className="font-medium text-white">
                    ₹ {(item.price * item.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="text-xs sm:text-sm text-zinc-400 flex flex-col gap-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="text-zinc-200">₹ {Number(order.subtotal).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tax ({order.taxRate}%)</span>
                <span className="text-zinc-200">₹ {Number(order.tax).toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold text-base text-white pt-1">
                <span>Total</span>
                <span>₹ {Number(order.total).toFixed(2)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {ORDER_STATUSES.map((statusOption) => {
                const isCurrent = order.status === statusOption;
                return (
                  <button
                    key={statusOption}
                    type="button"
                    disabled={isCurrent || updatingId === order._id}
                    onClick={() => handleStatusChange(order._id, statusOption)}
                    className={`py-2 px-2.5 rounded-2xl text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
                      isCurrent
                        ? 'bg-[#F9671F] text-[#101010] cursor-default'
                        : 'border border-white/15 bg-[#101010] text-zinc-200 hover:border-white/30 disabled:opacity-50'
                    }`}
                  >
                    {ORDER_STATUS_LABELS[statusOption]}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default OrdersManager;
