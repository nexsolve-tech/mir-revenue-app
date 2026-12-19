import React from 'react';
import { RotateCcw } from 'lucide-react';

/**
 * Consistent Filter Reset button used across operational view toolbars.
 */
export default function ResetFiltersButton({ activeCount = 0, onClick }) {
  const hasFilters = activeCount > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!hasFilters}
      title={hasFilters ? `Reset ${activeCount} active filter(s)` : 'No active filters'}
      className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
        hasFilters
          ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
          : 'border-slate-200 bg-white text-slate-400 cursor-default opacity-75'
      }`}
    >
      <RotateCcw className="h-3.5 w-3.5" />
      <span>Reset Filters</span>
      {hasFilters && (
        <span className="rounded-full bg-indigo-600 px-1.5 py-0.2 text-[10px] font-bold text-white leading-tight">
          {activeCount}
        </span>
      )}
    </button>
  );
}
