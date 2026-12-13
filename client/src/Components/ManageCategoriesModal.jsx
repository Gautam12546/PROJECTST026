import React, { useState } from 'react';
import { useCookies } from 'react-cookie';
import { FaTrash } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import CreateCategory from './CreateCategory';
import MenuImage from './MenuImage';

function ManageCategoriesModal({ categories = [], setShowCategoriesModal, setChange }) {
  const [cookies] = useCookies(['token']);
  const [showAddForm, setShowAddForm] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  if (showAddForm) {
    return (
      <CreateCategory
        setShowModel2={() => setShowAddForm(false)}
        setChange={setChange}
      />
    );
  }

  const handleDeleteCategory = (cat) => {
    if (deletingId) return;
    const confirmed = window.confirm(
      `Delete category "${cat.categoryName}"? Existing dishes in this category will remain on your menu.`
    );
    if (!confirmed) return;

    setDeletingId(cat._id);
    api
      .delete(`/category/${cat._id}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange((prev) => !prev);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to delete category');
        console.log(err);
      })
      .finally(() => {
        setDeletingId(null);
      });
  };

  return (
    <div className="p-6 text-zinc-100">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-white truncate">Manage Categories</h2>
          <p className="text-xs text-zinc-400">Add or remove menu categories</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCategoriesModal(false)}
          className="min-h-[44px] rounded-2xl border border-white/15 bg-[#101010] px-4 py-2 text-sm font-semibold text-zinc-100 hover:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] shrink-0"
        >
          Close
        </button>
      </div>

      <button
        type="button"
        onClick={() => setShowAddForm(true)}
        className="w-full min-h-[44px] rounded-2xl bg-[#F9671F] px-4 py-2.5 text-sm font-semibold text-[#101010] hover:brightness-110 transition mb-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
      >
        + Add Category
      </button>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#101010] p-6 text-center">
          <p className="text-sm font-medium text-zinc-300">No categories yet</p>
          <p className="text-xs text-zinc-400 mt-1">
            Add categories like Starters, Mains, or Drinks to organize your menu.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {categories.slice().reverse().map((cat) => (
            <div
              key={cat._id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#101010] p-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <MenuImage
                  src={cat.categoryImage}
                  alt={cat.categoryName}
                  className="w-12 h-12 rounded-xl object-cover border border-white/10 shrink-0"
                />
                <span className="text-sm font-semibold text-white truncate">
                  {cat.categoryName}
                </span>
              </div>

              <button
                type="button"
                disabled={deletingId === cat._id}
                onClick={() => handleDeleteCategory(cat)}
                aria-label={`Delete category ${cat.categoryName}`}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-white/15 bg-[#1B1C1E] text-red-300 hover:border-red-400/50 disabled:opacity-50 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
              >
                <FaTrash className="text-sm" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default ManageCategoriesModal;
