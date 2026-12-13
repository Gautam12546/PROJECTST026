import React from 'react';
import { AiFillHome } from 'react-icons/ai';
import { Link } from 'react-router-dom';

const Card = ({ shopName, tableNumber }) => {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#101010]/90 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-white truncate">
            {shopName || 'Menu'}
          </h1>
          {tableNumber && (
            <span className="shrink-0 rounded-full border border-[#F9671F]/40 bg-[#F9671F]/15 px-3 py-0.5 text-xs font-semibold text-[#F9671F]">
              Table {tableNumber}
            </span>
          )}
        </div>
        <Link
          to="/"
          aria-label="Home"
          className="shrink-0 inline-flex items-center justify-center rounded-2xl border border-white/15 bg-[#1B1C1E] p-2.5 text-zinc-100 hover:border-white/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F9671F]"
        >
          <AiFillHome className="text-lg" />
        </Link>
      </div>
    </header>
  );
};

export default Card;
