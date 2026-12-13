import React, { useEffect, useState } from 'react';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import {
  ORDER_STATUSES,
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_LABELS,
} from '../utils/orderStatus';

function OrdersManager() {
  const [cookies] = useCookies(['token']);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);

  const fetchOrders = () => {
    if (!cookies.token) return;
    api
      .get('/orders', authConfig(cookies.token))
      .then((response) => {
        setOrders(response.data.data || []);
      })
      .catch((err) => {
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
    return <p className='text-center text-gray-500 py-8'>Loading orders...</p>;
  }

  if (orders.length === 0) {
    return <p className='text-center text-gray-500 py-8'>No orders yet.</p>;
  }

  return (
    <div className='p-4 flex flex-col gap-4 max-w-3xl mx-auto'>
      {orders.map((order) => {
        const displayNum = order.orderNumber || String(order._id).slice(-6).toUpperCase();
        return (
          <div
            key={order._id}
            className='border rounded-xl p-4 bg-white shadow-sm flex flex-col gap-3'
          >
            <div className='flex items-center justify-between flex-wrap gap-2'>
              <div>
                <h3 className='font-bold text-lg text-black'>
                  Order #{displayNum} · Table {order.tableNumber}
                </h3>
                <p className='text-xs text-gray-500'>
                  {new Date(order.createdAt).toLocaleString()}
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-sm font-semibold ${
                  ORDER_STATUS_BADGE_CLASSES[order.status] || 'bg-gray-100 text-gray-800'
                }`}
              >
                {ORDER_STATUS_LABELS[order.status] || order.status}
              </span>
            </div>

            <div className='border-t border-b py-2 flex flex-col gap-1'>
              {order.items.map((item, idx) => (
                <div key={idx} className='flex justify-between text-sm text-gray-800'>
                  <span>
                    {item.quantity} × {item.name}
                  </span>
                  <span>₹ {(item.price * item.quantity).toFixed(2)}</span>
                </div>
              ))}
            </div>

            <div className='text-sm text-gray-700 flex flex-col gap-0.5'>
              <div className='flex justify-between'>
                <span>Subtotal</span>
                <span>₹ {Number(order.subtotal).toFixed(2)}</span>
              </div>
              <div className='flex justify-between'>
                <span>Tax ({order.taxRate}%)</span>
                <span>₹ {Number(order.tax).toFixed(2)}</span>
              </div>
              <div className='flex justify-between font-bold text-base text-black'>
                <span>Total</span>
                <span>₹ {Number(order.total).toFixed(2)}</span>
              </div>
            </div>

            <div className='grid grid-cols-4 gap-2 pt-1'>
              {ORDER_STATUSES.map((statusOption) => {
                const isCurrent = order.status === statusOption;
                return (
                  <button
                    key={statusOption}
                    type='button'
                    disabled={isCurrent || updatingId === order._id}
                    onClick={() => handleStatusChange(order._id, statusOption)}
                    className={`py-1.5 px-2 rounded-lg text-xs sm:text-sm font-semibold border transition ${
                      isCurrent
                        ? 'bg-orange-500 text-white border-orange-500 cursor-default'
                        : 'bg-gray-100 text-black border-gray-300 hover:bg-gray-200 disabled:opacity-50'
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
