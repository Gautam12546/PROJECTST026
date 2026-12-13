import React, { useEffect, useRef, useState } from 'react';
import { BsThreeDotsVertical } from 'react-icons/bs';
import { useCookies } from 'react-cookie';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import { useSlowLoading } from '../utils/useSlowLoading';
import Editmenu from './Editmenu';
import MenuImage from './MenuImage';
import Model from './Model';
import SlowLoadingNotice from './SlowLoadingNotice';

function AdminFoodCard({
  change,
  category,
  searchQuery = '',
  setChange,
  onAddItem,
  onClearFilters,
}) {
  const [cookies] = useCookies(['token']);
  const [menuitem, setMenuItem] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [togglingStockId, setTogglingStockId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [showModel2, setShowModel2] = useState(false);
  const [itemId, setItemId] = useState('');
  const menuContainerRef = useRef(null);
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

  useEffect(() => {
    if (!openMenuId) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null);
      }
    };

    const handlePointerDown = (event) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target)) {
        setOpenMenuId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [openMenuId]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredItems = menuitem.filter((item) => {
    const matchesCategory = category === 'All' || item.productCategory === category;
    if (!matchesCategory) return false;
    if (!normalizedQuery) return true;
    const nameMatch = (item.productName || '').toLowerCase().includes(normalizedQuery);
    const descMatch = (item.description || '').toLowerCase().includes(normalizedQuery);
    return nameMatch || descMatch;
  });

  const handleToggleStock = (item) => {
    if (togglingStockId === item._id) return;
    const currentInStock = item.inStock !== false;
    const nextInStock = !currentInStock;

    setTogglingStockId(item._id);
    api
      .put(
        `/menu/${item._id}`,
        {
          itemname: item.productName,
          price: item.productPrice,
          categorys: item.productCategory,
          inStock: nextInStock,
        },
        authConfig(cookies.token)
      )
      .then((response) => {
        const updatedItem = response.data.data;
        setMenuItem((prev) =>
          prev.map((entry) => (entry._id === item._id ? updatedItem : entry))
        );
        toast.success(updatedItem.inStock ? 'Marked In stock' : 'Marked Sold out');
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to update stock status');
        console.log(err);
      })
      .finally(() => {
        setTogglingStockId(null);
      });
  };

  const handleDelete = (item) => {
    setOpenMenuId(null);
    if (deletingId) return;
    const confirmed = window.confirm(
      `Delete "${item.productName}"? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingId(item._id);
    api
      .delete(`/menu/${item._id}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setMenuItem((prev) => prev.filter((entry) => entry._id !== item._id));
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
      <div className="flex flex-col gap-3 py-2">
        <SlowLoadingNotice show={isSlow} />
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="h-24 rounded-2xl bg-[#1B1C1E] border border-white/10 animate-pulse"
          />
        ))}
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

  if (menuitem.length === 0) {
    return (
      <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-8 text-center flex flex-col items-center gap-3">
        <h3 className="text-base font-bold text-white">No dishes yet</h3>
        <p className="text-sm text-zinc-400 max-w-sm">
          Add your first dish with a photo, price, and stock status so customers can browse your menu.
        </p>
        {onAddItem && (
          <button
            type="button"
            onClick={onAddItem}
            className="mt-1 min-h-[44px] rounded-2xl bg-[#F9671F] px-5 py-2.5 text-sm font-semibold text-[#101010] hover:brightness-110 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            Add item
          </button>
        )}
      </div>
    );
  }

  if (filteredItems.length === 0) {
    return (
      <div className="rounded-3xl bg-[#1B1C1E] border border-white/10 p-8 text-center flex flex-col items-center gap-3">
        <h3 className="text-base font-bold text-white">No matching dishes</h3>
        <p className="text-sm text-zinc-400">
          Try a different search term or switch back to all categories.
        </p>
        {onClearFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-1 min-h-[44px] rounded-2xl border border-white/15 bg-[#101010] px-4 py-2 text-sm font-semibold text-zinc-100 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
          >
            Clear filters
          </button>
        )}
      </div>
    );
  }

  const reversedItems = filteredItems.slice().reverse();

  return (
    <>
      <div className="flex flex-col gap-3">
        {reversedItems.map((item, index) => {
          const isInStock = item.inStock !== false;
          const isToggling = togglingStockId === item._id;
          const isDeleting = deletingId === item._id;
          const isMenuOpen = openMenuId === item._id;
          const openUpward =
            reversedItems.length > 1 && index >= reversedItems.length - 2;

          return (
            <article
              key={item._id || index}
              className="relative rounded-2xl bg-[#1B1C1E] border border-white/10 p-3 sm:p-4 flex items-center gap-3 overflow-visible"
            >
              <MenuImage
                className="w-[72px] h-[72px] rounded-xl object-cover shrink-0 border border-white/10 bg-[#101010]"
                src={item.productImage}
                alt={item.productName}
              />

              <div className="min-w-0 flex-1 flex flex-col justify-between gap-1.5">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm sm:text-base font-semibold text-white truncate">
                      {item.productName}
                    </h3>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {item.productCategory}
                      {item.description ? ` · ${item.description}` : ''}
                    </p>
                  </div>

                  <div
                    className="relative shrink-0"
                    ref={isMenuOpen ? menuContainerRef : null}
                  >
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      aria-label={`Actions for ${item.productName}`}
                      disabled={isDeleting}
                      onClick={() =>
                        setOpenMenuId((prev) => (prev === item._id ? null : item._id))
                      }
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-white/15 bg-[#101010] text-zinc-200 hover:border-white/30 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                    >
                      <BsThreeDotsVertical className="text-base" />
                    </button>

                    {isMenuOpen && (
                      <div
                        role="menu"
                        className={`absolute right-0 z-50 w-40 rounded-2xl border border-white/15 bg-[#1B1C1E] shadow-2xl py-1.5 ${
                          openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                        }`}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            setItemId(item._id);
                            setShowModel2(true);
                          }}
                          className="w-full min-h-[44px] text-left px-4 py-2 text-sm font-medium text-zinc-100 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={isDeleting}
                          onClick={() => handleDelete(item)}
                          className="w-full min-h-[44px] text-left px-4 py-2 text-sm font-medium text-red-300 hover:bg-white/5 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                        >
                          {isDeleting ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-zinc-200 truncate">
                    ₹ {item.productPrice}
                  </p>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isInStock}
                    aria-label={`${item.productName}: ${isInStock ? 'In stock' : 'Sold out'}`}
                    disabled={isToggling || isDeleting}
                    onClick={() => handleToggleStock(item)}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-white/5 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
                  >
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 inline-flex items-center transition-colors shrink-0 ${
                        isInStock ? 'bg-[#F9671F]' : 'bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full transition-transform ${
                          isInStock
                            ? 'translate-x-4 bg-[#101010]'
                            : 'translate-x-0 bg-zinc-200'
                        }`}
                      />
                    </span>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        isInStock ? 'text-emerald-300' : 'text-red-300'
                      }`}
                    >
                      {isToggling ? 'Saving' : isInStock ? 'In stock' : 'Sold out'}
                    </span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {showModel2 && (
        <Model onClose={() => setShowModel2(false)}>
          <Editmenu setShowModel2={setShowModel2} itemId={itemId} setChange={setChange} />
        </Model>
      )}
    </>
  );
}

export default AdminFoodCard;
