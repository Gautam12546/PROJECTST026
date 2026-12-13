import React from 'react';

function SlowLoadingNotice({ show, className = '' }) {
  if (!show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border border-[#F9671F]/35 bg-[#F9671F]/10 px-4 py-2.5 text-sm text-[#F9671F] ${className}`}
    >
      Waking up server — this can take a few seconds...
    </div>
  );
}

export default SlowLoadingNotice;
