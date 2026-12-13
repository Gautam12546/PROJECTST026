import React, { useEffect, useState } from 'react';
import Card from './Card';
import FoodCategory from './FoodCategory';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { FaRegStar } from 'react-icons/fa';
import { toast } from 'react-toastify';
import All from '../assets/All.jpg';
import MenuImage from './MenuImage';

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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { id, token } = useParams();
  const isTableOrderMode = Boolean(token);

  useEffect(() => {
    const endpoint = token ? `/public/table/${token}` : `/public/menu/${id}`;
    api
      .get(endpoint)
      .then((response) => {
        setUserData(response.data.data);
        setMenuItems(response.data.data.menu || []);
      })
      .catch((err) => {
        navigate('/');
        toast.error('Invalid QR code');
        console.log(err);
      });
  }, [id, token]);

  const handleCategoryClick = (selected) => {
    setSelectedCategory(selected);
  };

  const totalSelectedQty = Object.values(quantities).reduce((sum, q) => sum + q, 0);

  const handleUpdateQty = (itemId, delta) => {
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
        toast.error(err.response?.data?.message || 'Failed to send order');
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

  return (
    <>
      <Card shopName={userData.shopName} tableNumber={userData.tableNumber} />

      <div className="grid grid-cols-4 gap-4 flex-wrap">
        <FoodCategory pic={All} name='All' minus={false} onClick={() => handleCategoryClick('All')} />
        {userData.category &&
          userData.category.slice().reverse().map((cat, index) => (
            <FoodCategory
              key={index}
              pic={cat.categoryImage}
              name={cat.categoryName}
              minus={false}
              onClick={() => handleCategoryClick(cat.categoryName)}
            />
          ))}
      </div>
      <hr />

      <div className={`w-full h-auto flex flex-col my-4 ${isTableOrderMode && cartCount > 0 ? 'pb-28' : ''}`}>
        {filteredItems.slice().reverse().map((item, index) => {
          const isInStock = item.inStock !== false;
          const qty = quantities[item._id] || 0;

          return (
            <div
              key={item._id || index}
              className={`flex flex-col my-3 justify-center items-center ${!isInStock ? 'opacity-60' : ''}`}
            >
              <MenuImage
                className='w-[90%] rounded-lg'
                src={item.productImage}
                alt={item.productName}
              />
              <div className='flex flex-col justify-between w-full'>
                <div className='w-[90%] mx-5 flex items-center justify-between'>
                  <p className='text-xl mx-2 my-1 font-medium'>{item.productName}</p>
                  {!isInStock && (
                    <span className='px-2.5 py-0.5 text-xs font-semibold bg-red-100 text-red-700 rounded-full'>
                      Sold Out
                    </span>
                  )}
                </div>
                {item.description && (
                  <div className='w-[90%] mx-5'>
                    <p className='text-sm text-gray-600 mx-2 mb-1'>{item.description}</p>
                  </div>
                )}
                <div className='flex items-center justify-between mx-5'>
                  <div>
                    <p className='text-xl mx-2 my-1'>₹ {item.productPrice}</p>
                  </div>
                  {isTableOrderMode ? (
                    <div className='flex items-center mx-2'>
                      {!isInStock ? (
                        <button
                          type='button'
                          disabled
                          className='px-4 py-1.5 rounded-lg bg-gray-300 text-gray-600 font-semibold cursor-not-allowed'
                        >
                          Sold Out
                        </button>
                      ) : qty === 0 ? (
                        <button
                          type='button'
                          onClick={() => handleUpdateQty(item._id, 1)}
                          className='px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold'
                        >
                          + Add
                        </button>
                      ) : (
                        <div className='flex items-center border-2 border-orange-500 rounded-lg overflow-hidden'>
                          <button
                            type='button'
                            onClick={() => handleUpdateQty(item._id, -1)}
                            className='px-3 py-1 bg-orange-500 text-white font-bold text-lg'
                          >
                            -
                          </button>
                          <span className='px-3 py-1 font-semibold text-base bg-white text-black'>
                            {qty}
                          </span>
                          <button
                            type='button'
                            onClick={() => handleUpdateQty(item._id, 1)}
                            className='px-3 py-1 bg-orange-500 text-white font-bold text-lg'
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className='flex'>
                      {[...Array(5)].map((_, i) => (
                        <FaRegStar key={i} className='text-2xl mx-2' />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {isTableOrderMode && cartCount > 0 && (
        <div className='fixed bottom-0 left-0 right-0 bg-white border-t-2 border-orange-500 shadow-lg z-20 p-3'>
          {isCartOpen && (
            <div className='mb-3 max-h-60 overflow-y-auto border-b pb-3'>
              <div className='flex justify-between items-center mb-2'>
                <h3 className='font-bold text-lg text-black'>Your Cart</h3>
                <button
                  type='button'
                  onClick={() => setIsCartOpen(false)}
                  className='text-sm text-gray-600 underline'
                >
                  Close
                </button>
              </div>
              <div className='flex flex-col gap-2'>
                {cartItems.map((item) => (
                  <div key={item._id} className='flex justify-between items-center text-sm'>
                    <span className='font-medium text-black'>
                      {item.productName} (₹ {item.productPrice})
                    </span>
                    <div className='flex items-center gap-2'>
                      <button
                        type='button'
                        onClick={() => handleUpdateQty(item._id, -1)}
                        className='px-2 py-0.5 bg-gray-200 rounded font-bold'
                      >
                        -
                      </button>
                      <span className='font-semibold'>{item.quantity}</span>
                      <button
                        type='button'
                        onClick={() => handleUpdateQty(item._id, 1)}
                        className='px-2 py-0.5 bg-gray-200 rounded font-bold'
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className='mt-3 pt-2 border-t text-sm text-gray-700 flex flex-col gap-0.5'>
                <div className='flex justify-between'>
                  <span>Subtotal</span>
                  <span>₹ {subtotal.toFixed(2)}</span>
                </div>
                <div className='flex justify-between'>
                  <span>Tax ({taxRate}%)</span>
                  <span>₹ {tax.toFixed(2)}</span>
                </div>
                <div className='flex justify-between font-bold text-base text-black'>
                  <span>Total</span>
                  <span>₹ {total.toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}

          <div className='flex items-center justify-between gap-3'>
            <button
              type='button'
              onClick={() => setIsCartOpen((prev) => !prev)}
              className='text-left flex-1'
            >
              <p className='text-sm text-gray-600'>
                {cartCount} {cartCount === 1 ? 'item' : 'items'} · {isCartOpen ? 'Hide' : 'View'} cart
              </p>
              <p className='text-lg font-bold text-black'>₹ {total.toFixed(2)}</p>
            </button>
            <button
              type='button'
              disabled={isSubmitting || cartItems.length === 0}
              onClick={handleSendOrder}
              className='px-5 py-2.5 bg-orange-500 text-white font-bold rounded-xl text-base disabled:opacity-50'
            >
              {isSubmitting ? 'Sending...' : 'Send order'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default Belowbx;
