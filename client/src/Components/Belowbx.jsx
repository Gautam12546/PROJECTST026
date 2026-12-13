import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { api } from '../api';
import All from '../assets/All.jpg';
import Card from './Card';
import FoodCategory from './FoodCategory';
import MenuImage from './MenuImage';
import SlowLoadingNotice from './SlowLoadingNotice';
import { useSlowLoading } from '../utils/useSlowLoading';

const MAX_ITEM_QTY = 20;
const MAX_TOTAL_QTY = 50;

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function Belowbx() {
  const navigate = useNavigate();
  const [menuitem, setMenuItems] = useState([]);
  const [userData, setUserData] = useState({});
  const [category, setSelectedCategory] = useState('All');
  const [quantities, setQuantities] = useState({});
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isLoadingMenu, setIsLoadingMenu] = useState(true);
  const [menuError, setMenuError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const { id, token } = useParams();
  const isTableOrderMode = Boolean(token);

  const isSlowMenu = useSlowLoading(isLoadingMenu, 5000);
  const isSlowOrder = useSlowLoading(isSubmitting, 5000);

  useEffect(() => {
    setIsLoadingMenu(true);
    setMenuError('');
    const endpoint = token ? `/public/table/${token}` : `/public/menu/${id}`;

    api
      .get(endpoint)
      .then((response) => {
        setUserData(response.data.data);
        setMenuItems(response.data.data.menu || []);
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Invalid QR code';
        setMenuError(msg);
        toast.error('Invalid QR code');
        console.log(err);
      })
      .finally(() => {
        setIsLoadingMenu(false);
      });
  }, [id, token]);

  const handleCategoryClick = (selected) => {
    setSelectedCategory(selected);
  };

  const totalSelectedQty = Object.values(quantities).reduce((sum, q) => sum + q, 0);

  const handleUpdateQty = (itemId, delta) => {
    setOrderError('');
    setQuantities((prev) => {
      const current = prev[itemId] || 0;
      const next = current + delta;

      if (delta > 0) {
        if (current >= MAX_ITEM_QTY) {
          toast.info(`Maximum ${MAX_ITEM_QTY} per item`);
          return prev;
        }
        if (totalSelectedQty >= MAX_TOTAL_QTY) {
          toast.info(`Maximum ${MAX_TOTAL_QTY} items per order`);
          return prev;
        }
      }

      if (next <= 0) {
        const updated = { ...prev };
        delete updated[itemId];
        return updated;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const cartItems = isTableOrderMode
    ? menuitem
        .filter((item) => item.inStock !== false && (quantities[item._id] || 0) > 0)
        .map((item) => ({
          ...item,
          quantity: quantities[item._id],
        }))
    : [];

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const taxRate = typeof userData.taxRate === 'number' ? userData.taxRate : 5;
  const subtotal = round2(
    cartItems.reduce((sum, item) => sum + Number(item.productPrice) * item.quantity, 0)
  );
  const tax = round2(subtotal * (taxRate / 100));
  const total = round2(subtotal + tax);

  const handleSendOrder = () => {
    if (!isTableOrderMode || cartItems.length === 0 || isSubmitting) return;

    setOrderError('');
    setIsSubmitting(true);
    const payload = {
      token,
      items: cartItems.map((item) => ({
        itemId: item._id,
        quantity: item.quantity,
      })),
    };

    api
      .post('/public/orders', payload)
      .then((response) => {
        const orderData = response.data.data;
        setQuantities({});
        setIsCartOpen(false);
        toast.success(response.data.message || 'Order sent');
        navigate(`/order/${orderData.orderToken}`, {
          state: { tableToken: token },
        });
      })
      .catch((err) => {
        const msg = err.response?.data?.message || 'Failed to send order. Please try again.';
        setOrderError(msg);
        toast.error(msg);
        console.log(err);
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  };

  const filteredItems =
    category === 'All'
      ? menuitem
      : menuitem.filter((item) => item.productCategory === category);

  if (isLoadingMenu) {
    return (
      <div className="min-h-screen bg-[#101010] text-zinc-100">
        <Card shopName="Loading menu..." />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-4">
          <SlowLoadingNotice show={isSlowMenu} />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-72 rounded-3xl bg-[#1B1C1E] border border-white/10 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (menuError) {
    return (
      <div className="min-h-screen bg-[#101010] text-zinc-100 flex flex-col">
        <Card shopName="Menu Unavailable" />
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1B1C1E] border border-white/10 p-6 text-center flex flex-col gap-4">
            <h2 className="text-xl font-bold text-white">{menuError}</h2>
            <p className="text-sm text-zinc-400">
              Please scan a valid restaurant or table QR code to view the menu.
            </p>
            <Link
              to="/"
              className="rounded-2xl bg-[#F9671F] px-5 py-3 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#101010] text-zinc-100">
      <Card shopName={userData.shopName} tableNumber={userData.tableNumber} />

      <main className={`max-w-6xl mx-auto px-4 sm:px-6 py-5 ${isTableOrderMode && cartCount > 0 ? 'pb-36' : 'pb-12'}`}>
        <div className="flex items-center gap-2.5 overflow-x-auto pb-3 mb-5 border-b border-white/10">
          <FoodCategory
            pic={All}
            name="All"
            minus={false}
            selected={category === 'All'}
            onClick={() => handleCategoryClick('All')}
          />
          {userData.category &&
            userData.category.slice().reverse().map((cat, index) => (
              <FoodCategory
                key={cat._id || index}
                pic={cat.categoryImage}
                name={cat.categoryName}
                minus={false}
                selected={category === cat.categoryName}
                onClick={() => handleCategoryClick(cat.categoryName)}
              />
            ))}
        </div>

        {filteredItems.length === 0 ? (
          <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-8 text-center">
            <p className="text-zinc-400 text-sm">No dishes found in this category.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredItems.slice().reverse().map((item, index) => {
              const isInStock = item.inStock !== false;
              const qty = quantities[item._id] || 0;

              return (
                <article
                  key={item._id || index}
                  className={`rounded-3xl bg-[#1B1C1E] border border-white/10 overflow-hidden flex flex-col ${
                    !isInStock ? 'opacity-65' : ''
                  }`}
                >
                  <div className="aspect-[16/10] w-full bg-[#101010] overflow-hidden">
                    <MenuImage
                      className="w-full h-full object-cover"
                      src={item.productImage}
                      alt={item.productName}
                    />
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-lg font-semibold text-white">{item.productName}</h2>
                        {!isInStock && (
                          <span className="shrink-0 rounded-full border border-red-500/35 bg-red-500/15 px-2.5 py-0.5 text-xs font-semibold text-red-300">
                            Sold Out
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                      <span className="text-lg font-bold text-white">₹ {item.productPrice}</span>

                      {isTableOrderMode && (
                        <div>
                          {!isInStock ? (
                            <button
                              type="button"
                              disabled
                              className="rounded-2xl border border-white/10 bg-[#101010] px-4 py-2 text-xs font-semibold text-zinc-500 cursor-not-allowed"
                            >
                              Sold Out
                            </button>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(item._id, 1)}
                              className="rounded-2xl bg-[#F9671F] px-4 py-2 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                            >
                              + Add
                            </button>
                          ) : (
                            <div className="inline-flex items-center rounded-2xl border border-[#F9671F]/50 bg-[#101010] overflow-hidden">
                              <button
                                type="button"
                                aria-label={`Decrease ${item.productName}`}
                                onClick={() => handleUpdateQty(item._id, -1)}
                                className="px-3 py-1.5 bg-[#F9671F] text-[#101010] font-bold text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                              >
                                -
                              </button>
                              <span className="px-3.5 py-1.5 text-sm font-semibold text-white">
                                {qty}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase ${item.productName}`}
                                onClick={() => handleUpdateQty(item._id, 1)}
                                className="px-3 py-1.5 bg-[#F9671F] text-[#101010] font-bold text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {isTableOrderMode && cartCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 p-3 sm:p-4 pointer-events-none">
          <div className="max-w-2xl mx-auto rounded-3xl bg-[#1B1C1E] border border-white/15 shadow-2xl p-4 pointer-events-auto">
            {isCartOpen && (
              <div className="mb-3 max-h-60 overflow-y-auto border-b border-white/10 pb-3">
                <div className="flex justify-between items-center mb-3">
                  <h3 className="font-bold text-base text-white">Your Cart</h3>
                  <button
                    type="button"
                    onClick={() => setIsCartOpen(false)}
                    className="text-xs font-medium text-zinc-400 hover:text-white underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] rounded"
                  >
                    Hide
                  </button>
                </div>
                <div className="flex flex-col gap-2.5">
                  {cartItems.map((item) => (
                    <div key={item._id} className="flex justify-between items-center gap-3 text-sm">
                      <span className="font-medium text-zinc-100 truncate">
                        {item.productName} (₹ {item.productPrice})
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-label={`Remove one ${item.productName}`}
                          onClick={() => handleUpdateQty(item._id, -1)}
                          className="h-7 w-7 rounded-xl border border-white/15 bg-[#101010] text-zinc-100 font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                        >
                          -
                        </button>
                        <span className="font-semibold text-white w-5 text-center">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Add one ${item.productName}`}
                          onClick={() => handleUpdateQty(item._id, 1)}
                          className="h-7 w-7 rounded-xl border border-white/15 bg-[#101010] text-zinc-100 font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 pt-3 border-t border-white/10 text-sm text-zinc-300 flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>₹ {subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tax ({taxRate}%)</span>
                    <span>₹ {tax.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-base text-white pt-1">
                    <span>Total</span>
                    <span>₹ {total.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            )}

            {orderError && (
              <p
                role="alert"
                className="mb-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300"
              >
                {orderError}
              </p>
            )}

            <SlowLoadingNotice show={isSlowOrder} className="mb-3" />

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsCartOpen((prev) => !prev)}
                className="text-left flex-1 rounded-2xl px-2 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              >
                <p className="text-xs text-zinc-400">
                  {cartCount} {cartCount === 1 ? 'item' : 'items'} · {isCartOpen ? 'Hide' : 'View'} cart
                </p>
                <p className="text-lg font-bold text-white">₹ {total.toFixed(2)}</p>
              </button>
              <button
                type="button"
                disabled={isSubmitting || cartItems.length === 0}
                onClick={handleSendOrder}
                className="rounded-2xl bg-[#F9671F] px-5 py-3 text-sm sm:text-base font-semibold text-[#101010] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              >
                {isSubmitting ? 'Sending...' : 'Send order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Belowbx;
