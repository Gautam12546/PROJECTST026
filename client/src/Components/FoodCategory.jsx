import React, { useState } from 'react';
import { useCookies } from 'react-cookie';
import { FaMinus } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { api, authConfig } from '../api';
import MenuImage from './MenuImage';

const FoodCategory = ({ pic, name, onClick, minus, id, setChange, selected = false }) => {
  const [cookies] = useCookies(['token']);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = (e, itemId) => {
    e.stopPropagation();
    if (deleting) return;
    setDeleting(true);

    api
      .delete(`/category/${itemId}`, authConfig(cookies.token))
      .then((response) => {
        toast.success(response.data.message);
        setChange((prevState) => !prevState);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || 'Failed to delete category');
        console.log(err);
      })
      .finally(() => {
        setDeleting(false);
      });
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={onClick}
        className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
          selected
            ? 'border-[#F9671F] bg-[#F9671F]/15 text-white'
            : 'border-white/10 bg-[#1B1C1E] text-zinc-200 hover:border-white/25'
        }`}
      >
        <MenuImage
          className="h-10 w-10 rounded-xl border border-white/10 object-cover shrink-0"
          src={pic}
          alt={name || ''}
        />
        <span className="text-sm font-medium whitespace-nowrap">{name}</span>
      </button>

      {minus && (
        <button
          type="button"
          disabled={deleting}
          aria-label={`Delete ${name} category`}
          onClick={(e) => handleDelete(e, id)}
          className="absolute -top-1.5 -right-1.5 rounded-full border border-white/20 bg-[#101010] p-1 text-zinc-200 hover:border-red-400 hover:text-red-300 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
        >
          <FaMinus size={10} />
        </button>
      )}
    </div>
  );
};

export default FoodCategory;
