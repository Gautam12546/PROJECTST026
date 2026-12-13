import React, { useEffect, useState } from 'react';
import { FaTrash } from 'react-icons/fa';
import { MdOutlineModeEditOutline } from 'react-icons/md';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import { useSlowLoading } from '../utils/useSlowLoading';
import Editmenu from './Editmenu';
import MenuImage from './MenuImage';
import Model from './Model';
import SlowLoadingNotice from './SlowLoadingNotice';

function AdminFoodCard({ change, category, setChange }) {
  const [cookies] = useCookies(['token']);
  const [menuitem, setMenuItem] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const [showModel2, setShowModel2] = useState(false);
  const [itemId, setItemId] = useState('');
  const isSlow = useSlowLoading(loading, 5000);

  useEffect(() => {
    setLoading(true);
    setErrorMessage('');
    api
      .get('/menu', authConfig(cookies.token))
      .then((response) => {
        setMenuItem(response.data.data || []);
      })
      .catch((err) => {
        setErrorMessage(err.response?.data?.message || 'Failed to load menu items');
        console.log(err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [cookies.token, change]);

  const filteredItems =
    category === 'All'
      ? menuitem
      : menuitem.filter((item) => item.productCategory === category);

  const handleDelete = (targetId) => {
    if (deletingId) return;
    setDeletingId(targetId);

    api
      .delete(`/menu/${targetId}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setMenuItem((prev) => prev.filter((item) => item._id !== targetId));
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to delete item');
        console.log(err);
      })
      .finally(() => {
        setDeletingId(null);
      });
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-4 py-4">
        <SlowLoadingNotice show={isSlow} />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-64 rounded-3xl bg-[#1B1C1E] border border-white/10 animate-pulse"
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

  return (
    <>
      {filteredItems.length === 0 ? (
        <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-8 text-center">
          <p className="text-sm text-zinc-400">
            No menu items in this category yet. Click Add Menu to create one.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.slice().reverse().map((item, index) => (
            <article
              key={item._id || index}
              className="rounded-3xl bg-[#1B1C1E] border border-white/10 overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] w-full bg-[#101010] overflow-hidden">
                <MenuImage
                  className="w-full h-full object-cover"
                  src={item.productImage}
                  alt={item.productName}
                />
              </div>

              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-lg font-semibold text-white">{item.productName}</h3>
                      {item.inStock === false && (
                        <span className="rounded-full border border-red-500/35 bg-red-500/15 px-2.5 py-0.5 text-xs font-semibold text-red-300">
                          Sold Out
                        </span>
                      )}
                    </div>
                  </div>
                  {item.description && (
                    <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                  <span className="text-lg font-bold text-white">₹ {item.productPrice}</span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Edit ${item.productName}`}
                      onClick={() => {
                        setItemId(item._id);
                        setShowModel2(true);
                      }}
                      className="rounded-xl border border-white/15 bg-[#101010] p-2 text-zinc-200 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                    >
                      <MdOutlineModeEditOutline className="text-lg" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === item._id}
                      aria-label={`Delete ${item.productName}`}
                      onClick={() => handleDelete(item._id)}
                      className="rounded-xl border border-white/15 bg-[#101010] p-2 text-red-300 hover:border-red-400/50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                    >
                      <FaTrash className="text-sm" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {showModel2 && (
        <Model onClose={() => setShowModel2(false)}>
          <Editmenu setShowModel2={setShowModel2} itemId={itemId} setChange={setChange} />
        </Model>
      )}
    </>
  );
}

export default AdminFoodCard;
