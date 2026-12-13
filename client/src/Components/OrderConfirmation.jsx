import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, createSocket } from '../api';
import Card from './Card';
import {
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
      <div className='min-h-screen flex items-center justify-center bg-gray-50'>
        <p className='text-lg text-gray-600'>Loading order details...</p>
      </div>
    );
  }

  if (errorMessage || !order) {
    return (
      <div className='min-h-screen flex flex-col items-center justify-center bg-gray-50 p-6 text-center gap-4'>
        <h2 className='text-2xl font-bold text-black'>{errorMessage || 'Order not found'}</h2>
        <Link
          to='/'
          className='px-5 py-2.5 bg-orange-500 text-white rounded-xl font-semibold'
        >
          Go Home
        </Link>
      </div>
    );
  }

  return (
    <div className='min-h-screen bg-gray-50'>
      <Card shopName={order.shopName} tableNumber={order.tableNumber} />

      <div className='max-w-lg mx-auto p-4 my-4'>
        <div className='bg-white rounded-xl shadow p-5 flex flex-col gap-4'>
          <div className='flex items-center justify-between flex-wrap gap-2'>
            <div>
              <p className='text-sm text-gray-500'>Order Confirmed</p>
              <h2 className='text-2xl font-bold text-black'>Order #{order.orderNumber}</h2>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-sm font-semibold ${
                ORDER_STATUS_BADGE_CLASSES[order.status] || 'bg-gray-100 text-gray-800'
              }`}
            >
              {ORDER_STATUS_LABELS[order.status] || order.status}
            </span>
          </div>

          <p className='text-sm text-gray-500'>
            {order.status === 'served'
              ? 'Your order has been served.'
              : socketConnected
                ? 'Live status updates connected.'
                : 'Reconnecting for live updates...'}
          </p>

          <div className='border-t border-b py-3 flex flex-col gap-2'>
            {order.items.map((item, idx) => (
              <div key={idx} className='flex justify-between text-base text-gray-800'>
                <span>
                  {item.quantity} × {item.name}
                </span>
                <span>₹ {(item.price * item.quantity).toFixed(2)}</span>
              </div>
            ))}
          </div>

          <div className='flex flex-col gap-1 text-sm text-gray-700'>
            <div className='flex justify-between'>
              <span>Subtotal</span>
              <span>₹ {Number(order.subtotal).toFixed(2)}</span>
            </div>
            <div className='flex justify-between'>
              <span>Tax ({order.taxRate}%)</span>
              <span>₹ {Number(order.tax).toFixed(2)}</span>
            </div>
            <div className='flex justify-between font-bold text-lg text-black pt-1 border-t'>
              <span>Total</span>
              <span>₹ {Number(order.total).toFixed(2)}</span>
            </div>
          </div>

          <Link
            to={tableToken ? `/t/${tableToken}` : '/'}
            className='mt-2 text-center w-full py-2.5 bg-orange-500 text-white rounded-xl font-semibold'
          >
            {tableToken ? 'Back to Menu' : 'Home'}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default OrderConfirmation;
