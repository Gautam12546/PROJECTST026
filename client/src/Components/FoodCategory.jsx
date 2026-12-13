import React from 'react';
import MenuImage from './MenuImage';

const FoodCategory = ({ pic, name, onClick, selected = false }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 min-h-[44px] flex items-center gap-2.5 rounded-2xl border px-3 py-1.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F] ${
        selected
          ? 'border-[#F9671F] bg-[#F9671F]/15 text-white'
          : 'border-white/10 bg-[#1B1C1E] text-zinc-200 hover:border-white/25'
      }`}
    >
      <MenuImage
        className="h-8 w-8 rounded-xl border border-white/10 object-cover shrink-0"
        src={pic}
        alt={name || ''}
      />
      <span className="text-sm font-medium whitespace-nowrap">{name}</span>
    </button>
  );
};

export default FoodCategory;
