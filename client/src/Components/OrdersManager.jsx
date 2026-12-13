import React, { useEffect, useState } from 'react';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import { useSlowLoading } from '../utils/useSlowLoading';
import SlowLoadingNotice from './SlowLoadingNotice';
import {
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_LABELS,
} from '../utils/orderStatus';

const NEXT_ORDER_ACTION = {
  received: { nextStatus: 'preparing', label: 'Start cooking' },
  preparing: { nextStatus: 'ready', label: 'Mark ready' },
  ready: { nextStatus: 'served', label: 'Mark served' },
};

const ORDER_FILTERS = [
  { key: 'active', label: 'Active' },
  { key: 'all', label: 'All' },
  { key: 'received', label: 'Received' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'served', label: 'Served' },
];

function OrdersManager() {
  const [cookies] = useCookies(['token']);
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('active');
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

  const getCountForFilter = (filterKey) => {
    if (filterKey === 'all') return orders.length;
    if (filterKey === 'active') return orders.filter((o) => o.status !== 'served').length;
    return orders.filter((o) => o.status === filterKey).length;
  };

  const visibleOrders = orders.filter((order) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'active') return order.status !== 'served';
    return order.status === statusFilter;
  });

  if (loading) {
    return (
      <div className="flex flex-col gap-4 py-2">
        <SlowLoadingNotice show={isSlow} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-52 rounded-3xl bg-[#1B1C1E] border border-white/10 animate-pulse"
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
        className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center text-sm text-red-300"
      >
        {errorMessage}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {ORDER_FILTERS.map((filter) => {
          const isSelected = statusFilter === filter.key;
          const count = getCountForFilter(filter.key);
          return (
            <button
              key={filter.key}
              type="button"
              onClick={() => setStatusFilter(filter.key)}
              className={`shrink-0 min-h-[44px] inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
                isSelected
                  ? 'border-[#F9671F] bg-[#F9671F] text-[#101010]'
                  : 'border-white/10 bg-[#1B1C1E] text-zinc-200 hover:border-white/25'
              }`}
            >
              <span>{filter.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                  isSelected
                    ? 'bg-[#101010]/15 text-[#101010]'
                    : 'bg-[#101010] text-zinc-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {orders.length === 0 ? (
        <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-8 text-center flex flex-col items-center gap-2">
          <h3 className="text-base font-bold text-white">No orders yet</h3>
          <p className="text-sm text-zinc-400 max-w-sm">
            Orders sent from your table QR codes will show up here automatically.
          </p>
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-8 text-center flex flex-col items-center gap-3">
          <h3 className="text-base font-bold text-white">
            No {statusFilter === 'active' ? 'active' : statusFilter} orders
          </h3>
          <p className="text-sm text-zinc-400">
            Switch to All orders to view completed history.
          </p>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className="min-h-[44px] rounded-2xl border border-white/15 bg-[#101010] px-4 py-2 text-sm font-semibold text-zinc-100 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            Show all orders
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleOrders.map((order) => {
            const displayNum = order.orderNumber || String(order._id).slice(-6).toUpperCase();
            const action = NEXT_ORDER_ACTION[order.status];

            return (
              <article
                key={order._id}
                className="rounded-3xl border border-white/10 bg-[#1B1C1E] p-5 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-base sm:text-lg text-white truncate">
                      Order #{displayNum} · Table {order.tableNumber}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold ${
                      ORDER_STATUS_BADGE_CLASSES[order.status] ||
                      'border border-white/15 text-zinc-300'
                    }`}
                  >
                    {ORDER_STATUS_LABELS[order.status] || order.status}
                  </span>
                </div>

                <div className="border-t border-b border-white/10 py-3 flex flex-col gap-1.5">
                  {order.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-sm text-zinc-200">
                      <span className="min-w-0 truncate">
                        <span className="font-semibold text-[#F9671F]">{item.quantity} ×</span>{' '}
                        {item.name}
                      </span>
                      <span className="font-medium text-white shrink-0">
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

                {action ? (
                  <button
                    type="button"
                    disabled={updatingId === order._id}
                    onClick={() => handleStatusChange(order._id, action.nextStatus)}
                    className="w-full min-h-[44px] rounded-2xl bg-[#F9671F] px-4 py-2.5 text-sm sm:text-base font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    {updatingId === order._id ? 'Updating...' : action.label}
                  </button>
                ) : (
                  <div className="min-h-[44px] rounded-2xl border border-white/10 bg-[#101010] px-4 py-2.5 flex items-center justify-center text-xs font-semibold text-zinc-400">
                    Order served
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default OrdersManager;
